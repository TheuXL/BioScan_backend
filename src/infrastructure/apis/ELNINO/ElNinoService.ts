import axios, { AxiosInstance } from 'axios';
import { createHash } from 'crypto';
import * as cron from 'node-cron';
import { FilterQuery } from 'mongoose';
import {
  AGREEMENT_INDICES,
  API_CONFIG,
  ATMOSPHERIC_FILES,
  EnsoAgreement,
  EnsoAlertStatus,
  EnsoEpisode,
  EnsoForecast,
  EnsoFrequency,
  EnsoIndex,
  EnsoIndexPoint,
  EnsoIntensity,
  EnsoOutlookSnapshot,
  EnsoPhase,
  EnsoProbability,
  EnsoSeries,
  EnsoStatus,
  EnsoSyncTask,
  EnsoTrend,
  EnsoValue,
  EnsoVote,
  GetSeriesOptions,
  HTML_ENTITIES,
  INVERTED_INDICES,
  MEI_BIMONTHLY_LABELS,
  MONTH_LABELS,
  MONTH_NUMBER,
  OutlookSyncResult,
  PRIMARY_INDEX,
  PSL_SOURCE_NAME,
  SEASON_CENTER_MONTH,
  SOURCE_NAME,
  STANDARDIZED_SECTION,
  STATUS_LOOKBACK,
  SYNC_CONFIG,
  SourceSyncResult,
  SyncResult,
  SyncStatus,
  TaskState,
  TaskSyncStatus,
  THRESHOLDS,
  WEEKLY_INDEX_ORDER
} from './ElNinoTypes';
import { EnsoIndexSeriesModel, EnsoOutlookModel, IEnsoIndexSeries } from './ElNinoModels';

interface SourceFile {
  url: string;
  parse: (raw: string, sourceUrl: string) => EnsoIndexPoint[];
}

interface SourceFileOutcome {
  upserted: number;
  modified: number;
  source: SourceSyncResult;
}

interface YearTable {
  index: EnsoIndex;
  frequency: EnsoFrequency;
  labels: string[];
  source: string;
  sourceUrl: string;
}

interface TaskOutcome<T> {
  result: T;
  error: string | null;
}

type StoredPoint = Pick<IEnsoIndexSeries, 'date' | 'label' | 'value' | 'total'>;

export class ElNinoService {
  private client: AxiosInstance;
  private baseUrl: string;
  private cronJobs: cron.ScheduledTask[] = [];
  private isRunning = false;
  private sourceHashes = new Map<string, string>();
  private taskState: Record<EnsoSyncTask, TaskState> = {
    [EnsoSyncTask.INDICES]: { isSyncing: false, lastSyncTime: null, lastError: null },
    [EnsoSyncTask.OUTLOOK]: { isSyncing: false, lastSyncTime: null, lastError: null }
  };

  constructor(config?: { baseUrl?: string }) {
    this.baseUrl = config?.baseUrl || API_CONFIG.BASE_URL;
    this.client = axios.create({
      timeout: 60000,
      responseType: 'text',
      headers: {
        'User-Agent': 'BioScan-Backend/1.0',
        'Accept': 'text/plain, text/html'
      }
    });
  }

  private get sourceFiles(): SourceFile[] {
    const cpcUrl = (endpoint: string) => `${this.baseUrl}${endpoint}`;

    return [
      {
        url: cpcUrl(API_CONFIG.ENDPOINTS.RONI),
        parse: (raw, sourceUrl) => this.parseSeasonalIndex(raw, EnsoIndex.RONI, sourceUrl)
      },
      {
        url: cpcUrl(API_CONFIG.ENDPOINTS.ONI),
        parse: (raw, sourceUrl) => this.parseSeasonalIndex(raw, EnsoIndex.ONI, sourceUrl)
      },
      {
        url: cpcUrl(API_CONFIG.ENDPOINTS.WEEKLY_SST),
        parse: (raw, sourceUrl) => this.parseWeeklySst(raw, sourceUrl)
      },
      {
        url: API_CONFIG.MEI_URL,
        parse: (raw, sourceUrl) => this.parseYearTable(raw, {
          index: EnsoIndex.MEI,
          frequency: EnsoFrequency.BIMONTHLY,
          labels: MEI_BIMONTHLY_LABELS,
          source: PSL_SOURCE_NAME,
          sourceUrl
        })
      },
      ...ATMOSPHERIC_FILES.map(({ index, endpoint }) => ({
        url: cpcUrl(endpoint),
        parse: (raw: string, sourceUrl: string) => this.parseYearTable(this.standardizedSection(raw), {
          index,
          frequency: EnsoFrequency.MONTHLY,
          labels: MONTH_LABELS,
          source: SOURCE_NAME,
          sourceUrl
        })
      }))
    ];
  }

  private async runTask<T>(task: EnsoSyncTask, work: () => Promise<TaskOutcome<T>>): Promise<T> {
    const state = this.taskState[task];
    if (state.isSyncing) {
      throw new Error(`ENSO ${task} sync already in progress.`);
    }

    state.isSyncing = true;
    try {
      const { result, error } = await work();
      state.lastError = error;
      state.lastSyncTime = new Date();
      return result;
    } catch (error: unknown) {
      state.lastError = error instanceof Error ? error.message : String(error);
      throw error;
    } finally {
      state.isSyncing = false;
    }
  }

  syncTask(task: EnsoSyncTask): Promise<SyncResult | OutlookSyncResult> {
    return task === EnsoSyncTask.OUTLOOK ? this.syncOutlook() : this.syncIndices();
  }

  async syncIndices(): Promise<SyncResult> {
    return this.runTask(EnsoSyncTask.INDICES, async () => {
      const outcomes = await Promise.all(this.sourceFiles.map((file) => this.syncSourceFile(file)));
      const result: SyncResult = {
        upserted: outcomes.reduce((sum, outcome) => sum + outcome.upserted, 0),
        modified: outcomes.reduce((sum, outcome) => sum + outcome.modified, 0),
        sources: outcomes.map((outcome) => outcome.source)
      };
      const failed = result.sources.filter((source) => source.state === 'failed');

      console.log(`[${new Date().toISOString()}] ENSO indices sync completed: ${result.upserted} upserted, ${result.modified} modified, ${failed.length} failed.`);

      return {
        result,
        error: failed.length > 0 ? failed.map((source) => `${source.file}: ${source.error}`).join('; ') : null
      };
    });
  }

  async syncOutlook(): Promise<OutlookSyncResult> {
    return this.runTask(EnsoSyncTask.OUTLOOK, async () => {
      const [discussionHtml, probabilitiesHtml] = await Promise.all([
        this.fetchText(API_CONFIG.DISCUSSION_URL),
        this.fetchText(API_CONFIG.PROBABILITIES_URL)
      ]);
      const snapshot: EnsoOutlookSnapshot = {
        ...this.parseDiscussion(discussionHtml),
        ...this.parseProbabilities(probabilitiesHtml),
        sources: [
          { name: 'CPC ENSO Diagnostic Discussion', url: API_CONFIG.DISCUSSION_URL },
          { name: 'CPC ENSO Probabilities', url: API_CONFIG.PROBABILITIES_URL }
        ]
      };

      await EnsoOutlookModel.updateOne({ issuedAt: snapshot.issuedAt }, { $set: snapshot }, { upsert: true });
      console.log(`[${new Date().toISOString()}] ENSO outlook sync completed: issued ${snapshot.issuedAt.toISOString().slice(0, 10)}, ${snapshot.probabilities.length} seasons.`);

      return {
        result: { issuedAt: snapshot.issuedAt, probabilities: snapshot.probabilities.length },
        error: null
      };
    });
  }

  private async fetchText(url: string): Promise<string> {
    const response = await this.client.get<string>(url);
    return response.data;
  }

  private async syncSourceFile(file: SourceFile): Promise<SourceFileOutcome> {
    try {
      const raw = await this.fetchText(file.url);
      const hash = createHash('sha1').update(raw).digest('hex');

      if (this.sourceHashes.get(file.url) === hash) {
        return { upserted: 0, modified: 0, source: { file: file.url, state: 'unchanged', records: 0 } };
      }

      const points = file.parse(raw, file.url);
      if (points.length === 0) {
        throw new Error('No records parsed.');
      }

      const written = await this.savePoints(points);
      this.sourceHashes.set(file.url, hash);

      return { ...written, source: { file: file.url, state: 'updated', records: points.length } };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`ElNino syncSourceFile ${file.url}:`, message);
      return { upserted: 0, modified: 0, source: { file: file.url, state: 'failed', records: 0, error: message } };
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

  private standardizedSection(raw: string): string {
    const start = raw.indexOf(STANDARDIZED_SECTION);
    return start === -1 ? raw : raw.slice(start);
  }

  private parseYearTable(raw: string, table: YearTable): EnsoIndexPoint[] {
    const points: EnsoIndexPoint[] = [];

    for (const line of raw.split(/\r?\n/)) {
      const match = line.match(/^\s*(\d{4})(?=[\s-])/);
      if (!match) {
        continue;
      }

      const numbers = this.extractNumbers(line.slice(match[0].length));
      if (numbers.length !== table.labels.length) {
        continue;
      }

      const year = Number(match[1]);
      numbers.forEach((value, position) => {
        if (this.isMissing(value)) {
          return;
        }

        points.push({
          index: table.index,
          frequency: table.frequency,
          date: new Date(Date.UTC(year, position, 1)),
          label: `${table.labels[position]} ${year}`,
          value,
          source: table.source,
          sourceUrl: table.sourceUrl
        });
      });
    }

    return points;
  }

  private parseDiscussion(html: string): Omit<EnsoOutlookSnapshot, 'probabilitiesIssuedAt' | 'probabilities' | 'sources'> {
    const text = this.htmlToText(html);
    const issued = text.match(/CLIMATE PREDICTION CENTER\/NCEP\/NWS\s+(\d{1,2}\s+[A-Za-z]+\s+\d{4})/i);
    const nextIssue = text.match(/next ENSO Diagnostics Discussion is scheduled for\s+(\d{1,2}\s+[A-Za-z]+\s+\d{4})/i);
    const alert = html.match(/ENSO Alert System Status:([\s\S]*?)<\/p>/i);
    const body = html.match(/Synopsis:([\s\S]*?)<\/p>([\s\S]*?)This discussion is a consolidated effort/i);

    const issuedAt = issued ? this.parseLongDate(issued[1]) : null;
    const alertStatus = alert ? this.htmlToText(alert[1]) : '';
    const synopsis = body ? this.htmlToText(body[1]) : '';

    if (!issuedAt || !alertStatus || !synopsis || !body) {
      throw new Error('Could not parse the ENSO diagnostic discussion.');
    }

    return {
      issuedAt,
      alertStatus,
      synopsis,
      discussionText: this.htmlToText(body[2]).replace(/\s*\[Figs?\.[^\]]*\]/g, ''),
      nextIssue: nextIssue ? this.parseLongDate(nextIssue[1]) : null
    };
  }

  private parseProbabilities(html: string): Pick<EnsoOutlookSnapshot, 'probabilitiesIssuedAt' | 'probabilities'> {
    const issued = html.match(/Issued\s+([A-Za-z]+)\s+(\d{4})/);
    const issuedMonth = issued ? MONTH_NUMBER[issued[1].slice(0, 3).toUpperCase()] : undefined;
    if (!issued || !issuedMonth) {
      throw new Error('Could not parse the ENSO probabilities issue date.');
    }

    const issuedYear = Number(issued[2]);
    const rows = html.matchAll(/<abbr>\s*([A-Z]{3})\b[\s\S]*?<\/abbr>\s*<\/th>\s*<td>(\d+)<\/td>\s*<td>(\d+)<\/td>\s*<td>(\d+)<\/td>/g);
    const probabilities: EnsoProbability[] = [];
    let year = issuedYear;
    let previousMonth: number | null = null;

    for (const row of rows) {
      const month = SEASON_CENTER_MONTH[row[1]];
      if (!month) {
        continue;
      }

      if (previousMonth === null) {
        year += this.seasonYearShift(issuedMonth, month);
      } else if (month <= previousMonth) {
        year += 1;
      }
      previousMonth = month;

      const [laNina, neutral, elNino] = [row[2], row[3], row[4]].map(Number);
      if (Math.abs(laNina + neutral + elNino - THRESHOLDS.PROBABILITY_TOTAL) > THRESHOLDS.PROBABILITY_TOLERANCE) {
        throw new Error(`Invalid ENSO probabilities for ${row[1]}.`);
      }

      probabilities.push({ season: row[1], date: new Date(Date.UTC(year, month - 1, 1)), laNina, neutral, elNino });
    }

    if (probabilities.length === 0) {
      throw new Error('Could not parse the ENSO probabilities table.');
    }

    return {
      probabilitiesIssuedAt: new Date(Date.UTC(issuedYear, issuedMonth - 1, 1)),
      probabilities
    };
  }

  private seasonYearShift(issuedMonth: number, seasonMonth: number): number {
    const difference = seasonMonth - issuedMonth;
    if (difference > 6) {
      return -1;
    }
    if (difference < -6) {
      return 1;
    }
    return 0;
  }

  private parseLongDate(text: string): Date | null {
    const match = text.match(/(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/);
    const month = match ? MONTH_NUMBER[match[2].slice(0, 3).toUpperCase()] : undefined;
    return match && month ? new Date(Date.UTC(Number(match[3]), month - 1, Number(match[1]))) : null;
  }

  private htmlToText(html: string): string {
    return html
      .replace(/<[^>]*>/g, ' ')
      .replace(/&#(\d+);/g, (_entity, code: string) => String.fromCharCode(Number(code)))
      .replace(/&([a-z]+);/gi, (entity, name: string) => HTML_ENTITIES[name] ?? entity)
      .replace(/\s+/g, ' ')
      .replace(/\s+([.,;:)])/g, '$1')
      .trim();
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
      source: documents[0]?.source ?? SOURCE_NAME,
      sourceUrl: documents[0]?.sourceUrl ?? null,
      count: documents.length,
      points: documents.map((document) => this.toValue(document))
    };
  }

  async getSeriesList(indices: EnsoIndex[], options: GetSeriesOptions = {}): Promise<EnsoSeries[]> {
    return Promise.all(indices.map((index) => this.getSeries(index, options)));
  }

  private findLatest(index: EnsoIndex) {
    return EnsoIndexSeriesModel.findOne({ index }).sort({ date: -1 }).lean();
  }

  async getStatus(): Promise<EnsoStatus | null> {
    const [primaryDocuments, weeklyDocuments, oni, mei, soi, outlook] = await Promise.all([
      EnsoIndexSeriesModel.find({ index: PRIMARY_INDEX }).sort({ date: -1 }).limit(STATUS_LOOKBACK.SEASONS).lean(),
      EnsoIndexSeriesModel.find({ index: EnsoIndex.NINO34_WEEKLY }).sort({ date: -1 }).limit(STATUS_LOOKBACK.WEEKS).lean(),
      this.findLatest(EnsoIndex.ONI),
      this.findLatest(EnsoIndex.MEI),
      this.findLatest(EnsoIndex.SOI),
      EnsoOutlookModel.findOne().sort({ issuedAt: -1 }).lean()
    ]);

    const latestPrimary = primaryDocuments[0];
    if (!latestPrimary) {
      return null;
    }

    const phase = this.classifyPhase(latestPrimary.value);
    const lastEpisode = this.buildEpisodes([...primaryDocuments].reverse()).pop();
    const episode = lastEpisode?.ongoing ? lastEpisode : null;
    const latestWeekly = weeklyDocuments[0] ?? null;

    return {
      phase,
      intensity: episode ? episode.intensity : null,
      established: episode ? episode.established : false,
      trend: this.computeTrend(weeklyDocuments),
      agreement: this.buildAgreement(phase, {
        [EnsoIndex.ONI]: oni,
        [EnsoIndex.MEI]: mei,
        [EnsoIndex.NINO34_WEEKLY]: latestWeekly,
        [EnsoIndex.SOI]: soi
      }),
      officialStatus: this.toAlertStatus(outlook?.alertStatus),
      nextOutlookAt: outlook?.nextIssue ?? null,
      primaryIndex: PRIMARY_INDEX,
      episode,
      latest: {
        roni: this.toValue(latestPrimary),
        oni: oni ? this.toValue(oni) : null,
        nino34Weekly: latestWeekly ? this.toValue(latestWeekly) : null,
        mei: mei ? this.toValue(mei) : null,
        soi: soi ? this.toValue(soi) : null
      },
      source: SOURCE_NAME,
      sourceUrl: latestPrimary.sourceUrl,
      updatedAt: latestPrimary.updatedAt ?? null
    };
  }

  async getEpisodes(limit: number): Promise<EnsoEpisode[]> {
    const documents = await EnsoIndexSeriesModel.find({ index: PRIMARY_INDEX }).sort({ date: 1 }).lean();

    return this.buildEpisodes(documents)
      .filter((episode) => episode.established || episode.ongoing)
      .reverse()
      .slice(0, limit);
  }

  async getForecast(): Promise<EnsoForecast | null> {
    const outlook = await EnsoOutlookModel.findOne().sort({ issuedAt: -1 }).lean();
    if (!outlook) {
      return null;
    }

    return {
      issuedAt: outlook.issuedAt,
      alertStatus: outlook.alertStatus,
      officialStatus: this.toAlertStatus(outlook.alertStatus),
      synopsis: outlook.synopsis,
      discussionText: outlook.discussionText,
      nextIssue: outlook.nextIssue ?? null,
      probabilitiesIssuedAt: outlook.probabilitiesIssuedAt,
      probabilities: outlook.probabilities.map(({ season, date, laNina, neutral, elNino }) => ({
        season,
        date,
        laNina,
        neutral,
        elNino
      })),
      sources: outlook.sources.map(({ name, url }) => ({ name, url })),
      iriUrl: API_CONFIG.IRI_PLUME_URL,
      updatedAt: outlook.updatedAt ?? null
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

  private buildEpisodes(documentsAsc: StoredPoint[]): EnsoEpisode[] {
    const episodes: EnsoEpisode[] = [];
    let run: StoredPoint[] = [];
    let runPhase = EnsoPhase.NEUTRAL;

    for (const document of documentsAsc) {
      const phase = this.classifyPhase(document.value);
      if (phase !== runPhase && run.length > 0) {
        episodes.push(this.toEpisode(run, runPhase, false));
        run = [];
      }
      runPhase = phase;
      if (phase !== EnsoPhase.NEUTRAL) {
        run.push(document);
      }
    }

    if (run.length > 0) {
      episodes.push(this.toEpisode(run, runPhase, true));
    }

    return episodes;
  }

  private toEpisode(run: StoredPoint[], phase: EnsoPhase, ongoing: boolean): EnsoEpisode {
    const peak = run.reduce((best, document) => (Math.abs(document.value) > Math.abs(best.value) ? document : best));

    return {
      phase,
      start: this.toValue(run[0]),
      end: this.toValue(run[run.length - 1]),
      seasons: run.length,
      peak: this.toValue(peak),
      intensity: this.classifyIntensity(peak.value),
      established: run.length >= THRESHOLDS.ESTABLISHED_SEASONS,
      ongoing
    };
  }

  private buildAgreement(phase: EnsoPhase, latestByIndex: Partial<Record<EnsoIndex, StoredPoint | null>>): EnsoAgreement {
    const votes: EnsoVote[] = AGREEMENT_INDICES.flatMap((index) => {
      const point = latestByIndex[index];
      if (!point) {
        return [];
      }

      const votePhase = this.classifyPhase(INVERTED_INDICES.includes(index) ? -point.value : point.value);
      return [{ index, value: point.value, phase: votePhase, agrees: votePhase === phase }];
    });

    return {
      agreeing: votes.filter((vote) => vote.agrees).length,
      total: votes.length,
      votes
    };
  }

  private toAlertStatus(text?: string | null): EnsoAlertStatus | null {
    if (!text) {
      return null;
    }

    const key = text
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z]+/g, '_')
      .replace(/^_+|_+$/g, '');

    return (Object.values(EnsoAlertStatus) as string[]).includes(key) ? key as EnsoAlertStatus : null;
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

  private async runScheduledTask(task: EnsoSyncTask, trigger: string): Promise<void> {
    try {
      await this.syncTask(task);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`${trigger} ENSO ${task} sync failed:`, message);
    }
  }

  startSync(): void {
    if (this.isRunning) {
      console.log('ENSO sync service is already running.');
      return;
    }

    const tasks = Object.values(EnsoSyncTask);
    console.log(`Starting ENSO Sync Service (${tasks.map((task) => `${task}: ${SYNC_CONFIG[task].INTERVAL}`).join(', ')})`);

    this.cronJobs = tasks.map((task) => {
      this.runScheduledTask(task, 'Initial');
      return cron.schedule(
        SYNC_CONFIG[task].INTERVAL,
        () => this.runScheduledTask(task, 'Scheduled'),
        { timezone: SYNC_CONFIG[task].TIMEZONE }
      );
    });

    this.isRunning = true;
  }

  stopSync(): void {
    this.cronJobs.forEach((job) => job.stop());
    this.cronJobs = [];
    this.isRunning = false;
  }

  getSyncStatus(): SyncStatus {
    const tasks = Object.fromEntries(
      Object.values(EnsoSyncTask).map((task) => [task, { ...this.taskState[task], interval: SYNC_CONFIG[task].INTERVAL }])
    ) as Record<EnsoSyncTask, TaskSyncStatus>;

    return {
      isRunning: this.isRunning,
      tasks
    };
  }
}
