import axios, { AxiosInstance } from 'axios';
import { createHash } from 'crypto';
import * as cron from 'node-cron';
import { FilterQuery } from 'mongoose';
import {
  API_CONFIG,
  EnsoEpisode,
  EnsoFrequency,
  EnsoIndex,
  EnsoIndexPoint,
  EnsoIntensity,
  EnsoPhase,
  EnsoSeries,
  EnsoStatus,
  EnsoTrend,
  EnsoValue,
  GetSeriesOptions,
  MONTH_NUMBER,
  PRIMARY_INDEX,
  SEASON_CENTER_MONTH,
  SOURCE_NAME,
  STATUS_LOOKBACK,
  SYNC_CONFIG,
  SourceSyncResult,
  SyncResult,
  SyncStatus,
  THRESHOLDS,
  WEEKLY_INDEX_ORDER
} from './ElNinoTypes';
import { EnsoIndexSeriesModel, IEnsoIndexSeries } from './ElNinoModels';

interface SourceFile {
  endpoint: string;
  parse: (raw: string, sourceUrl: string) => EnsoIndexPoint[];
}

interface SourceFileOutcome {
  upserted: number;
  modified: number;
  source: SourceSyncResult;
}

type StoredPoint = Pick<IEnsoIndexSeries, 'date' | 'label' | 'value' | 'total'>;

export class ElNinoService {
  private client: AxiosInstance;
  private baseUrl: string;
  private cronJob: cron.ScheduledTask | null = null;
  private isRunning = false;
  private isSyncing = false;
  private lastSyncTime: Date | null = null;
  private lastError: string | null = null;
  private sourceHashes = new Map<string, string>();

  constructor(config?: { baseUrl?: string }) {
    this.baseUrl = config?.baseUrl || API_CONFIG.BASE_URL;
    this.client = axios.create({
      baseURL: this.baseUrl,
      timeout: 60000,
      responseType: 'text',
      headers: {
        'User-Agent': 'BioScan-Backend/1.0',
        'Accept': 'text/plain'
      }
    });
  }

  private get sourceFiles(): SourceFile[] {
    return [
      {
        endpoint: API_CONFIG.ENDPOINTS.RONI,
        parse: (raw, sourceUrl) => this.parseSeasonalIndex(raw, EnsoIndex.RONI, sourceUrl)
      },
      {
        endpoint: API_CONFIG.ENDPOINTS.ONI,
        parse: (raw, sourceUrl) => this.parseSeasonalIndex(raw, EnsoIndex.ONI, sourceUrl)
      },
      {
        endpoint: API_CONFIG.ENDPOINTS.WEEKLY_SST,
        parse: (raw, sourceUrl) => this.parseWeeklySst(raw, sourceUrl)
      }
    ];
  }

  async syncIndices(): Promise<SyncResult> {
    if (this.isSyncing) {
      throw new Error('ENSO sync already in progress.');
    }

    this.isSyncing = true;
    try {
      const outcomes = await Promise.all(this.sourceFiles.map((file) => this.syncSourceFile(file)));
      const result: SyncResult = {
        upserted: outcomes.reduce((sum, outcome) => sum + outcome.upserted, 0),
        modified: outcomes.reduce((sum, outcome) => sum + outcome.modified, 0),
        sources: outcomes.map((outcome) => outcome.source)
      };
      const failed = result.sources.filter((source) => source.state === 'failed');

      this.lastError = failed.length > 0
        ? failed.map((source) => `${source.file}: ${source.error}`).join('; ')
        : null;
      this.lastSyncTime = new Date();
      console.log(`[${this.lastSyncTime.toISOString()}] ENSO sync completed: ${result.upserted} upserted, ${result.modified} modified, ${failed.length} failed.`);

      return result;
    } finally {
      this.isSyncing = false;
    }
  }

  private async syncSourceFile(file: SourceFile): Promise<SourceFileOutcome> {
    try {
      const response = await this.client.get<string>(file.endpoint);
      const hash = createHash('sha1').update(response.data).digest('hex');

      if (this.sourceHashes.get(file.endpoint) === hash) {
        return { upserted: 0, modified: 0, source: { file: file.endpoint, state: 'unchanged', records: 0 } };
      }

      const points = file.parse(response.data, `${this.baseUrl}${file.endpoint}`);
      if (points.length === 0) {
        throw new Error('No records parsed.');
      }

      const written = await this.savePoints(points);
      this.sourceHashes.set(file.endpoint, hash);

      return { ...written, source: { file: file.endpoint, state: 'updated', records: points.length } };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`ElNino syncSourceFile ${file.endpoint}:`, message);
      return { upserted: 0, modified: 0, source: { file: file.endpoint, state: 'failed', records: 0, error: message } };
    }
  }

  private async savePoints(points: EnsoIndexPoint[]): Promise<{ upserted: number; modified: number }> {
    const result = await EnsoIndexSeriesModel.bulkWrite(
      points.map((point) => ({
        updateOne: {
          filter: { index: point.index, date: point.date },
          update: {
            $set: {
              frequency: point.frequency,
              label: point.label,
              value: point.value,
              source: point.source,
              sourceUrl: point.sourceUrl,
              ...(point.total !== undefined ? { total: point.total } : {})
            }
          },
          upsert: true
        }
      })),
      { ordered: false }
    );

    return { upserted: result.upsertedCount, modified: result.modifiedCount };
  }

  private parseSeasonalIndex(raw: string, index: EnsoIndex, sourceUrl: string): EnsoIndexPoint[] {
    const points: EnsoIndexPoint[] = [];

    for (const line of raw.split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Z]{3})\s+(\d{4})\s/);
      const month = match ? SEASON_CENTER_MONTH[match[1]] : undefined;
      if (!match || !month) {
        continue;
      }

      const numbers = this.extractNumbers(line.slice(match[0].length));
      const value = numbers[numbers.length - 1];
      if (value === undefined || this.isMissing(value)) {
        continue;
      }

      const year = Number(match[2]);
      const total = numbers.length > 1 && !this.isMissing(numbers[0]) ? numbers[0] : undefined;

      points.push({
        index,
        frequency: EnsoFrequency.SEASONAL,
        date: new Date(Date.UTC(year, month - 1, 1)),
        label: `${match[1]} ${year}`,
        value,
        ...(total !== undefined ? { total } : {}),
        source: SOURCE_NAME,
        sourceUrl
      });
    }

    return points;
  }

  private parseWeeklySst(raw: string, sourceUrl: string): EnsoIndexPoint[] {
    const points: EnsoIndexPoint[] = [];

    for (const line of raw.split(/\r?\n/)) {
      const match = line.match(/^\s*(\d{2})([A-Z]{3})(\d{4})/);
      const month = match ? MONTH_NUMBER[match[2]] : undefined;
      if (!match || !month) {
        continue;
      }

      const numbers = this.extractNumbers(line.slice(match[0].length));
      if (numbers.length < WEEKLY_INDEX_ORDER.length * 2) {
        continue;
      }

      const date = new Date(Date.UTC(Number(match[3]), month - 1, Number(match[1])));
      const label = `${match[1]}${match[2]}${match[3]}`;

      WEEKLY_INDEX_ORDER.forEach((index, position) => {
        const total = numbers[position * 2];
        const value = numbers[position * 2 + 1];
        if (this.isMissing(value)) {
          return;
        }

        points.push({
          index,
          frequency: EnsoFrequency.WEEKLY,
          date,
          label,
          value,
          ...(this.isMissing(total) ? {} : { total }),
          source: SOURCE_NAME,
          sourceUrl
        });
      });
    }

    return points;
  }

  private extractNumbers(text: string): number[] {
    return (text.match(/-?\d+\.\d+/g) || []).map(Number);
  }

  private isMissing(value: number): boolean {
    return Math.abs(value) >= THRESHOLDS.MISSING_VALUE;
  }

  async getSeries(index: EnsoIndex, options: GetSeriesOptions = {}): Promise<EnsoSeries> {
    const query: FilterQuery<IEnsoIndexSeries> = { index };

    if (options.from || options.to) {
      query.date = {
        ...(options.from ? { $gte: options.from } : {}),
        ...(options.to ? { $lte: options.to } : {})
      };
    }

    const documents = await EnsoIndexSeriesModel.find(query).sort({ date: 1 }).lean();

    return {
      index,
      frequency: documents[0]?.frequency ?? null,
      source: SOURCE_NAME,
      sourceUrl: documents[0]?.sourceUrl ?? null,
      count: documents.length,
      points: documents.map((document) => this.toValue(document))
    };
  }

  async getSeriesList(indices: EnsoIndex[], options: GetSeriesOptions = {}): Promise<EnsoSeries[]> {
    return Promise.all(indices.map((index) => this.getSeries(index, options)));
  }

  async getStatus(): Promise<EnsoStatus | null> {
    const [primaryDocuments, oniLatest, weeklyDocuments] = await Promise.all([
      EnsoIndexSeriesModel.find({ index: PRIMARY_INDEX }).sort({ date: -1 }).limit(STATUS_LOOKBACK.SEASONS).lean(),
      EnsoIndexSeriesModel.findOne({ index: EnsoIndex.ONI }).sort({ date: -1 }).lean(),
      EnsoIndexSeriesModel.find({ index: EnsoIndex.NINO34_WEEKLY }).sort({ date: -1 }).limit(STATUS_LOOKBACK.WEEKS).lean()
    ]);

    const latestPrimary = primaryDocuments[0];
    if (!latestPrimary) {
      return null;
    }

    const phase = this.classifyPhase(latestPrimary.value);
    const episode = phase === EnsoPhase.NEUTRAL ? null : this.buildEpisode(primaryDocuments, phase);

    return {
      phase,
      intensity: episode ? this.classifyIntensity(episode.peak.value) : null,
      established: episode ? episode.seasons >= THRESHOLDS.ESTABLISHED_SEASONS : false,
      trend: this.computeTrend(weeklyDocuments),
      primaryIndex: PRIMARY_INDEX,
      episode,
      latest: {
        roni: this.toValue(latestPrimary),
        oni: oniLatest ? this.toValue(oniLatest) : null,
        nino34Weekly: weeklyDocuments[0] ? this.toValue(weeklyDocuments[0]) : null
      },
      source: SOURCE_NAME,
      sourceUrl: latestPrimary.sourceUrl,
      updatedAt: latestPrimary.updatedAt ?? null
    };
  }

  private classifyPhase(value: number): EnsoPhase {
    if (value >= THRESHOLDS.PHASE) {
      return EnsoPhase.EL_NINO;
    }
    if (value <= -THRESHOLDS.PHASE) {
      return EnsoPhase.LA_NINA;
    }
    return EnsoPhase.NEUTRAL;
  }

  private classifyIntensity(value: number): EnsoIntensity {
    const magnitude = Math.abs(value);
    if (magnitude >= THRESHOLDS.VERY_STRONG) {
      return EnsoIntensity.VERY_STRONG;
    }
    if (magnitude >= THRESHOLDS.STRONG) {
      return EnsoIntensity.STRONG;
    }
    if (magnitude >= THRESHOLDS.MODERATE) {
      return EnsoIntensity.MODERATE;
    }
    return EnsoIntensity.WEAK;
  }

  private buildEpisode(documentsDesc: StoredPoint[], phase: EnsoPhase): EnsoEpisode {
    const run: StoredPoint[] = [];
    for (const document of documentsDesc) {
      if (this.classifyPhase(document.value) !== phase) {
        break;
      }
      run.push(document);
    }

    const peak = run.reduce((best, document) => (Math.abs(document.value) > Math.abs(best.value) ? document : best));

    return {
      start: this.toValue(run[run.length - 1]),
      seasons: run.length,
      peak: this.toValue(peak)
    };
  }

  private computeTrend(weeklyDesc: StoredPoint[]): EnsoTrend | null {
    if (weeklyDesc.length < THRESHOLDS.TREND_WEEKS + 1) {
      return null;
    }

    const previous = weeklyDesc.slice(1, THRESHOLDS.TREND_WEEKS + 1);
    const average = previous.reduce((sum, document) => sum + document.value, 0) / previous.length;
    const difference = weeklyDesc[0].value - average;

    if (difference > THRESHOLDS.TREND_TOLERANCE) {
      return EnsoTrend.RISING;
    }
    if (difference < -THRESHOLDS.TREND_TOLERANCE) {
      return EnsoTrend.FALLING;
    }
    return EnsoTrend.STABLE;
  }

  private toValue(document: StoredPoint): EnsoValue {
    return {
      date: document.date,
      label: document.label,
      value: document.value,
      ...(document.total !== undefined && document.total !== null ? { total: document.total } : {})
    };
  }

  startSync(interval: string = SYNC_CONFIG.INTERVAL): void {
    if (this.isRunning) {
      console.log('ENSO sync service is already running.');
      return;
    }

    console.log(`Starting ENSO Sync Service (interval: ${interval})`);

    this.syncIndices().catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      console.error('Initial ENSO sync failed:', message);
    });

    this.cronJob = cron.schedule(
      interval,
      async () => {
        try {
          await this.syncIndices();
        } catch (error: unknown) {
          const message = error instanceof Error ? error.message : String(error);
          console.error('Scheduled ENSO sync failed:', message);
        }
      },
      { timezone: SYNC_CONFIG.TIMEZONE }
    );

    this.isRunning = true;
  }

  stopSync(): void {
    if (this.cronJob) {
      this.cronJob.stop();
      this.cronJob = null;
      this.isRunning = false;
    }
  }

  getSyncStatus(): SyncStatus {
    return {
      isRunning: this.isRunning,
      isSyncing: this.isSyncing,
      lastSyncTime: this.lastSyncTime,
      lastError: this.lastError,
      interval: SYNC_CONFIG.INTERVAL
    };
  }
}
