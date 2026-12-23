import axios, { AxiosInstance } from 'axios';
import { createHash } from 'crypto';
import * as cron from 'node-cron';
import { FilterQuery } from 'mongoose';
import {
  AGREEMENT_INDICES,
  ALERT_GROUP_KEYWORDS,
  ALERT_SEVERITY_BY_NAME,
  ALERT_SEVERITY_LEVEL,
  API_BUDGET,
  API_CONFIG,
  ATMOSPHERIC_FILES,
  AlertFilters,
  AlertGroup,
  AlertSeverity,
  AlertsSyncResult,
  ApiBudgetStatus,
  ApiProvider,
  BRAZIL_BBOX,
  BRAZIL_IMPACT_RULES,
  BRAZIL_REGION_BBOXES,
  BRAZIL_REGION_POINTS,
  BRAZIL_REGION_PRIORITY,
  Bbox,
  BrazilMapGrid,
  BrazilMapVariable,
  BrazilMapsResponse,
  BrazilOutlook,
  BrazilRegion,
  CEMADEN_URL,
  CHART_CONFIG,
  CPTEC_URL,
  ChartsSyncResult,
  ClimateSeason,
  EONET_CONFIG,
  EnsoAgreement,
  EnsoAlert,
  EnsoAlertStatus,
  EnsoAlertGeometryFeature,
  EnsoAlertGeometryResponse,
  EnsoAlertsResponse,
  EnsoNewsItem,
  EnsoNewsResponse,
  EnsoSignals,
  EonetSignalEvent,
  NewsSyncResult,
  ForecastAgreement,
  GISTEMP_SOURCE_NAME,
  INMET_CONFIG,
  ImpactLevel,
  NEWS_CONFIG,
  REGIONAL_CONFIG,
  REGION_BY_NAME,
  RegionCount,
  RegionOutlook,
  RegionalMonth,
  RegionalPointForecast,
  RegionalSyncResult,
  SEASON_BY_MONTH,
  SignalStatus,
  SyncTaskOptions,
  UF_BY_STATE_NAME,
  EnsoEpisode,
  EnsoForecast,
  EnsoFrequency,
  EnsoIndex,
  EnsoIndexPoint,
  EnsoIntensity,
  EnsoOutlookSnapshot,
  EnsoPhase,
  EnsoPlume,
  EnsoPlumeModel,
  EnsoPlumePoint,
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
import {
  EnsoAlertModel,
  EnsoApiUsageModel,
  EnsoChartCacheModel,
  EnsoIndexSeriesModel,
  EnsoNewsModel,
  EnsoOutlookModel,
  EnsoRegionalOutlookModel,
  IEnsoAlert,
  IEnsoIndexSeries,
  IEnsoNews,
  IEnsoRegionalOutlook
} from './ElNinoModels';
import { OpenMeteoService } from '../OpenMeteo/OpenMeteoService';
import { NasaEonetService } from '../NASA/NasaEonet/NasaEonetService';
import { NasaFireModel } from '../NASA/NasaFire/NasaFireModels';
import { GlobalTemperatureModel } from '../NASA/NasaGistemp/NasaGistempModels';
import { StationType } from '../NASA/NasaGistemp/NasaGistempTypes';

const MS_PER_DAY = 86400000;
const MS_PER_MINUTE = 60000;

interface ElNinoServiceConfig {
  baseUrl?: string;
  openMeteoService?: Pick<OpenMeteoService, 'getSeasonal'>;
  nasaEonetService?: Pick<NasaEonetService, 'getEvents'>;
}

interface GnewsArticle {
  title?: string;
  url?: string;
  publishedAt?: string;
  description?: string;
  image?: string;
  source?: { name?: string };
}

interface InmetRawAlert {
  id: number;
  descricao: string;
  severidade: string;
  aviso_cor: string;
  inicio: string;
  fim: string;
  estados?: string;
  regioes?: string;
  riscos?: string[];
  instrucoes?: string[];
  poligono?: string;
  encerrado?: boolean;
}

interface InmetResponse {
  hoje?: InmetRawAlert[];
  futuro?: InmetRawAlert[];
}

interface SeasonalLocation {
  monthly?: {
    time?: string[];
    precipitation_anomaly?: (number | null)[];
    temperature_2m_anomaly?: (number | null)[];
  };
}

interface EonetRawEvent {
  id: string;
  title: string;
  link?: string;
  categories?: { id: number | string; title: string }[];
  geometries?: { date: string; type: string; coordinates: unknown }[];
}

interface AlertStats {
  total: number;
  byRegion: { region: BrazilRegion; count: number; maxLevel: number }[];
  bySeverity: { severity: AlertSeverity; count: number }[];
}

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
  private inmetClient: AxiosInstance;
  private newsClient: AxiosInstance;
  private binaryClient: AxiosInstance;
  private baseUrl: string;
  private openMeteoService: Pick<OpenMeteoService, 'getSeasonal'>;
  private nasaEonetService: Pick<NasaEonetService, 'getEvents'>;
  private cronJobs: cron.ScheduledTask[] = [];
  private isRunning = false;
  private sourceHashes = new Map<string, string>();
  private alertsFetchedAt: Date | null = null;
  private newsFetchedAt: Date | null = null;
  private eonetEvents: EonetSignalEvent[] = [];
  private eonetFetchedAt: Date | null = null;
  private budgetUsage: Record<ApiProvider, { day: string; count: number }> = {
    [ApiProvider.OPEN_METEO]: { day: '', count: 0 },
    [ApiProvider.GNEWS]: { day: '', count: 0 }
  };
  private taskState: Record<EnsoSyncTask, TaskState> = {
    [EnsoSyncTask.INDICES]: { isSyncing: false, lastSyncTime: null, lastError: null },
    [EnsoSyncTask.OUTLOOK]: { isSyncing: false, lastSyncTime: null, lastError: null },
    [EnsoSyncTask.REGIONAL]: { isSyncing: false, lastSyncTime: null, lastError: null },
    [EnsoSyncTask.ALERTS]: { isSyncing: false, lastSyncTime: null, lastError: null },
    [EnsoSyncTask.NEWS]: { isSyncing: false, lastSyncTime: null, lastError: null },
    [EnsoSyncTask.CHARTS]: { isSyncing: false, lastSyncTime: null, lastError: null }
  };

  constructor(config?: ElNinoServiceConfig) {
    this.baseUrl = config?.baseUrl || API_CONFIG.BASE_URL;
    this.openMeteoService = config?.openMeteoService ?? new OpenMeteoService();
    this.nasaEonetService = config?.nasaEonetService ?? new NasaEonetService();
    this.client = axios.create({
      timeout: 60000,
      responseType: 'text',
      headers: {
        'User-Agent': 'BioScan-Backend/1.0',
        'Accept': 'text/plain, text/html'
      }
    });
    this.inmetClient = axios.create({
      timeout: INMET_CONFIG.TIMEOUT_MS,
      headers: {
        'Accept': 'application/json'
      }
    });
    this.newsClient = axios.create({
      timeout: NEWS_CONFIG.TIMEOUT_MS,
      headers: {
        'Accept': 'application/json, application/rss+xml, application/xml, text/xml'
      }
    });
    this.binaryClient = axios.create({
      timeout: 60000,
      responseType: 'arraybuffer',
      headers: {
        'User-Agent': 'BioScan-Backend/1.0'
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

  syncTask(
    task: EnsoSyncTask,
    options: SyncTaskOptions = { force: false }
  ): Promise<SyncResult | OutlookSyncResult | RegionalSyncResult | AlertsSyncResult | NewsSyncResult | ChartsSyncResult> {
    switch (task) {
      case EnsoSyncTask.OUTLOOK:
        return this.syncOutlook();
      case EnsoSyncTask.REGIONAL:
        return this.syncRegional(options.force);
      case EnsoSyncTask.ALERTS:
        return this.syncAlerts();
      case EnsoSyncTask.NEWS:
        return this.syncNews(options.force);
      case EnsoSyncTask.CHARTS:
        return this.syncCharts(options.force);
      default:
        return this.syncIndices();
    }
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

  async syncRegional(force: boolean): Promise<RegionalSyncResult> {
    return this.runTask<RegionalSyncResult>(EnsoSyncTask.REGIONAL, async () => {
      const runDate = new Date(`${this.utcDay()}T00:00:00Z`);
      const regions = Object.values(BrazilRegion);
      const points = regions.flatMap((region) => BRAZIL_REGION_POINTS[region].map((point) => ({ region, point })));

      if (!force && await EnsoRegionalOutlookModel.exists({ runDate })) {
        return { result: { runDate, skipped: true, regions: 0, points: 0, apiCalls: 0 }, error: null };
      }

      const apiCalls = points.length * Math.ceil(REGIONAL_CONFIG.FORECAST_DAYS / REGIONAL_CONFIG.DAYS_PER_CALL);
      await this.reserveApiCalls(ApiProvider.OPEN_METEO, apiCalls);

      const data = await this.openMeteoService.getSeasonal({
        latitude: points.map(({ point }) => point.lat).join(','),
        longitude: points.map(({ point }) => point.lon).join(','),
        monthly: REGIONAL_CONFIG.VARIABLES
      });
      const locations = (Array.isArray(data) ? data : [data]) as SeasonalLocation[];
      if (locations.length !== points.length) {
        throw new Error(`Open-Meteo seasonal returned ${locations.length} locations for ${points.length} points.`);
      }

      const forecasts = points.map(({ region, point }, position) => ({
        region,
        forecast: { ...point, months: this.parseSeasonalMonths(locations[position]) }
      }));

      await EnsoRegionalOutlookModel.bulkWrite(
        regions.map((region) => {
          const regionPoints = forecasts.filter((item) => item.region === region).map((item) => item.forecast);
          return {
            updateOne: {
              filter: { region, runDate },
              update: {
                $set: {
                  months: this.averageMonths(regionPoints),
                  points: regionPoints,
                  source: REGIONAL_CONFIG.SOURCE_NAME,
                  sourceUrl: REGIONAL_CONFIG.SOURCE_URL
                }
              },
              upsert: true
            }
          };
        }),
        { ordered: false }
      );
      console.log(`[${new Date().toISOString()}] ENSO regional sync completed: ${regions.length} regions, ${points.length} points, ${apiCalls} Open-Meteo calls.`);

      return {
        result: { runDate, skipped: false, regions: regions.length, points: points.length, apiCalls },
        error: null
      };
    });
  }

  async syncAlerts(): Promise<AlertsSyncResult> {
    return this.runTask(EnsoSyncTask.ALERTS, async () => {
      const [inmet, eonet] = await Promise.allSettled([this.syncInmetAlerts(), this.syncEonetEvents()]);
      const errors = [
        inmet.status === 'rejected' ? `INMET: ${this.toMessage(inmet.reason)}` : null,
        eonet.status === 'rejected' ? `EONET: ${this.toMessage(eonet.reason)}` : null
      ].filter((error): error is string => error !== null);
      const result: AlertsSyncResult = {
        alerts: inmet.status === 'fulfilled' ? inmet.value.alerts : 0,
        removed: inmet.status === 'fulfilled' ? inmet.value.removed : 0,
        events: eonet.status === 'fulfilled' ? eonet.value : 0
      };

      console.log(`[${new Date().toISOString()}] ENSO alerts sync completed: ${result.alerts} INMET alerts, ${result.removed} removed, ${result.events} EONET events, ${errors.length} failed.`);

      return { result, error: errors.length > 0 ? errors.join('; ') : null };
    });
  }

  async syncNews(force = false): Promise<NewsSyncResult> {
    return this.runTask<NewsSyncResult>(EnsoSyncTask.NEWS, async () => {
      const fetchedAt = await this.getNewsFetchedAt();
      if (!force && this.isNewsFresh(fetchedAt)) {
        return {
          result: { skipped: true, upserted: 0, sources: [] },
          error: null
        };
      }

      const collectedAt = new Date();
      const outcomes = await Promise.all([
        ...NEWS_CONFIG.RSS_FEEDS.map((feed) => this.syncRssFeed(feed)),
        this.syncGnews()
      ]);
      const items = this.dedupeNews(outcomes.flatMap((outcome) => outcome.items));
      const upserted = await this.persistNews(items, collectedAt);
      await this.dropUnrelatedNews(items);
      await this.trimNewsCache();
      this.newsFetchedAt = collectedAt;

      const sources = outcomes.map((outcome) => outcome.source);
      const failed = sources.filter((source) => source.state === 'failed');
      console.log(`[${new Date().toISOString()}] ENSO news sync completed: ${upserted} upserted, ${failed.length} failed.`);

      return {
        result: { skipped: false, upserted, sources },
        error: failed.length > 0 ? failed.map((source) => `${source.file}: ${source.error}`).join('; ') : null
      };
    });
  }

  async getNews(limit: number): Promise<EnsoNewsResponse> {
    const [documents, fetchedAt] = await Promise.all([
      EnsoNewsModel.find()
        .select('-_id -__v -fetchedAt')
        .sort({ publishedAt: -1 })
        .limit(limit)
        .lean(),
      this.getNewsFetchedAt()
    ]);
    const gnewsEnabled = Boolean(process.env.GNEWS_API_KEY);

    return {
      count: documents.length,
      limit,
      stale: this.isNewsStale(fetchedAt),
      fetchedAt,
      source: gnewsEnabled ? `${NEWS_CONFIG.GNEWS_SOURCE_NAME}, Agência Brasil` : 'Agência Brasil',
      sourceUrl: gnewsEnabled ? NEWS_CONFIG.GNEWS_SOURCE_URL : NEWS_CONFIG.RSS_FEEDS[0].sourceUrl,
      items: documents.map((document) => this.toNewsItem(document))
    };
  }

  private async syncRssFeed(
    feed: (typeof NEWS_CONFIG.RSS_FEEDS)[number]
  ): Promise<{ items: EnsoNewsItem[]; source: SourceSyncResult }> {
    try {
      const response = await this.newsClient.get<string>(feed.url, { responseType: 'text' });
      if (response.status !== 200 || typeof response.data !== 'string') {
        throw new Error(`HTTP ${response.status}`);
      }
      const items = this.parseRssItems(response.data, feed.name);
      return {
        items,
        source: { file: feed.url, state: 'updated', records: items.length }
      };
    } catch (error: unknown) {
      return {
        items: [],
        source: { file: feed.url, state: 'failed', records: 0, error: this.toMessage(error) }
      };
    }
  }

  private async syncGnews(): Promise<{ items: EnsoNewsItem[]; source: SourceSyncResult }> {
    const apiKey = process.env.GNEWS_API_KEY;
    if (!apiKey) {
      return {
        items: [],
        source: { file: NEWS_CONFIG.GNEWS_URL, state: 'unchanged', records: 0 }
      };
    }

    try {
      await this.reserveApiCalls(ApiProvider.GNEWS, 1);
    } catch (error: unknown) {
      return {
        items: [],
        source: { file: NEWS_CONFIG.GNEWS_URL, state: 'failed', records: 0, error: this.toMessage(error) }
      };
    }

    try {
      const response = await this.newsClient.get<{ articles?: GnewsArticle[] }>(NEWS_CONFIG.GNEWS_URL, {
        params: {
          q: NEWS_CONFIG.GNEWS_QUERY,
          lang: NEWS_CONFIG.GNEWS_LANG,
          country: NEWS_CONFIG.GNEWS_COUNTRY,
          max: NEWS_CONFIG.GNEWS_MAX,
          apikey: apiKey
        }
      });
      if (response.status === 403) {
        await this.markGnewsBudgetExhausted();
        throw new Error('GNews quota exhausted.');
      }
      if (response.status !== 200) {
        throw new Error(`HTTP ${response.status}`);
      }
      const items = (response.data.articles ?? [])
        .map((article) => this.toGnewsItem(article))
        .filter((item): item is EnsoNewsItem => item !== null);
      return {
        items,
        source: { file: NEWS_CONFIG.GNEWS_URL, state: 'updated', records: items.length }
      };
    } catch (error: unknown) {
      if (axios.isAxiosError(error) && error.response?.status === 403) {
        await this.markGnewsBudgetExhausted();
      }
      return {
        items: [],
        source: { file: NEWS_CONFIG.GNEWS_URL, state: 'failed', records: 0, error: this.toMessage(error) }
      };
    }
  }

  private parseRssItems(xml: string, sourceName: string): EnsoNewsItem[] {
    return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)]
      .map((match) => this.toRssItem(match[1], sourceName))
      .filter((item): item is EnsoNewsItem => item !== null);
  }

  private toRssItem(block: string, sourceName: string): EnsoNewsItem | null {
    const title = this.decodeXml(this.rssField(block, 'title'));
    const link = this.decodeXml(this.rssField(block, 'link'));
    const publishedAt = new Date(this.rssField(block, 'pubDate'));
    const rawDescription = this.rssField(block, 'description');
    const description = this.rssPlainText(rawDescription);
    if (!title || !link || Number.isNaN(publishedAt.getTime()) || !this.matchesNewsKeywords(`${title} ${description}`)) {
      return null;
    }
    return {
      title,
      sourceName,
      publishedAt,
      link,
      description: this.newsExcerpt(description),
      imageUrl: this.newsImageUrl(this.rssField(block, 'imagem-destaque') || this.rssImageFromHtml(rawDescription))
    };
  }

  private toGnewsItem(article: GnewsArticle): EnsoNewsItem | null {
    const title = article.title?.trim();
    const link = article.url?.trim();
    const publishedAt = article.publishedAt ? new Date(article.publishedAt) : null;
    const sourceName = article.source?.name?.trim() || NEWS_CONFIG.GNEWS_SOURCE_NAME;
    if (!title || !link || !publishedAt || Number.isNaN(publishedAt.getTime())) {
      return null;
    }
    return {
      title,
      sourceName,
      publishedAt,
      link,
      description: this.newsExcerpt(article.description ?? ''),
      imageUrl: this.newsImageUrl(article.image)
    };
  }

  private newsExcerpt(value: string): string | null {
    const plain = value.replace(/\s+/g, ' ').trim();
    if (!plain) return null;
    if (plain.length <= NEWS_CONFIG.EXCERPT_MAX) return plain;
    return `${plain.slice(0, NEWS_CONFIG.EXCERPT_MAX - 1).trim()}…`;
  }

  private newsImageUrl(value?: string): string | null {
    const url = this.decodeXml(value ?? '').trim();
    if (!/^https:\/\//i.test(url)) return null;
    if (/logo|ebc\.(png|gif)|width:\s*1px/i.test(url)) return null;
    return url;
  }

  private rssImageFromHtml(value: string): string {
    const decoded = this.decodeXml(value);
    const matches = [...decoded.matchAll(/<img[^>]+src=["']([^"']+)["']/gi)];
    const image = matches
      .map((match) => match[1])
      .find((src) => this.newsImageUrl(src));
    return image ?? '';
  }

  private rssField(block: string, tag: string): string {
    const match = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i'));
    return match ? match[1].replace(/^<!\[CDATA\[/, '').replace(/\]\]>$/, '').trim() : '';
  }

  private rssPlainText(value: string): string {
    return this.decodeXml(value)
      .replace(/<h3>[\s\S]*$/i, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private decodeXml(value: string): string {
    return value
      .replace(/&([a-z]+);/gi, (entity, name: string) => HTML_ENTITIES[name] ?? entity)
      .replace(/&#(\d+);/g, (_entity, code: string) => String.fromCharCode(Number(code)))
      .trim();
  }

  private matchesNewsKeywords(text: string): boolean {
    const normalized = this.normalizeText(text);
    return NEWS_CONFIG.KEYWORDS.some((keyword) => new RegExp(`\\b${keyword}\\b`).test(normalized));
  }

  private dedupeNews(items: EnsoNewsItem[]): EnsoNewsItem[] {
    const byLink = new Map<string, EnsoNewsItem>();
    items.forEach((item) => {
      if (!byLink.has(item.link)) {
        byLink.set(item.link, item);
      }
    });
    return [...byLink.values()]
      .sort((left, right) => right.publishedAt.getTime() - left.publishedAt.getTime())
      .slice(0, NEWS_CONFIG.CACHE_LIMIT);
  }

  private async persistNews(items: EnsoNewsItem[], fetchedAt: Date): Promise<number> {
    if (items.length === 0) {
      return 0;
    }
    const result = await EnsoNewsModel.bulkWrite(
      items.map((item) => ({
        updateOne: {
          filter: { link: item.link },
          update: { $set: { ...item, fetchedAt } },
          upsert: true
        }
      })),
      { ordered: false }
    );
    return result.upsertedCount + result.modifiedCount;
  }

  private async dropUnrelatedNews(kept: EnsoNewsItem[]): Promise<void> {
    const keep = new Set(kept.map((item) => item.link));
    const documents = await EnsoNewsModel.find().select('title link').lean();
    const unrelated = documents
      .filter((document) => !keep.has(document.link) && !this.matchesNewsKeywords(document.title))
      .map((document) => document.link);
    if (unrelated.length > 0) {
      await EnsoNewsModel.deleteMany({ link: { $in: unrelated } });
    }
  }

  private async trimNewsCache(): Promise<void> {
    const overflow = await EnsoNewsModel.find()
      .sort({ publishedAt: -1 })
      .skip(NEWS_CONFIG.CACHE_LIMIT)
      .select('_id')
      .lean();
    if (overflow.length > 0) {
      await EnsoNewsModel.deleteMany({ _id: { $in: overflow.map((document) => document._id) } });
    }
  }

  private async markGnewsBudgetExhausted(): Promise<void> {
    const day = this.utcDay();
    const { DAILY_BUDGET } = API_BUDGET[ApiProvider.GNEWS];
    await EnsoApiUsageModel.findOneAndUpdate(
      { provider: ApiProvider.GNEWS, day },
      { $set: { count: DAILY_BUDGET, lastCallAt: new Date() } },
      { upsert: true }
    );
    this.budgetUsage[ApiProvider.GNEWS] = { day, count: DAILY_BUDGET };
  }

  private async getNewsFetchedAt(): Promise<Date | null> {
    if (this.newsFetchedAt) {
      return this.newsFetchedAt;
    }
    const latest = await EnsoNewsModel.findOne().sort({ fetchedAt: -1 }).select('fetchedAt').lean();
    return latest?.fetchedAt ?? null;
  }

  private isNewsFresh(fetchedAt: Date | null): boolean {
    return Boolean(fetchedAt && Date.now() - fetchedAt.getTime() < NEWS_CONFIG.STARTUP_FRESH_MINUTES * MS_PER_MINUTE);
  }

  private isNewsStale(fetchedAt: Date | null): boolean {
    return !fetchedAt || Date.now() - fetchedAt.getTime() > NEWS_CONFIG.STALE_MINUTES * MS_PER_MINUTE;
  }

  private toNewsItem(
    document: Pick<IEnsoNews, 'title' | 'sourceName' | 'publishedAt' | 'link' | 'description' | 'imageUrl'>
  ): EnsoNewsItem {
    return {
      title: document.title,
      sourceName: document.sourceName,
      publishedAt: document.publishedAt,
      link: document.link,
      description: document.description ?? null,
      imageUrl: document.imageUrl ?? null
    };
  }

  private async syncInmetAlerts(): Promise<{ alerts: number; removed: number }> {
    const fetchedAt = new Date();
    const alerts = this.normalizeInmetAlerts(await this.fetchInmetAlerts(), fetchedAt);

    if (alerts.length > 0) {
      await EnsoAlertModel.bulkWrite(
        alerts.map((alert) => ({
          updateOne: { filter: { alertId: alert.alertId }, update: { $set: alert }, upsert: true }
        })),
        { ordered: false }
      );
    }
    const { deletedCount } = await EnsoAlertModel.deleteMany({ alertId: { $nin: alerts.map((alert) => alert.alertId) } });
    this.alertsFetchedAt = fetchedAt;

    return { alerts: alerts.length, removed: deletedCount };
  }

  private async fetchInmetAlerts(): Promise<InmetResponse> {
    const delays = INMET_CONFIG.RETRY_DELAYS_MS;

    for (let attempt = 0; ; attempt += 1) {
      try {
        const response = await this.inmetClient.get<InmetResponse>(INMET_CONFIG.ALERTS_URL);
        if (!response.data || typeof response.data !== 'object') {
          throw new Error('Invalid INMET alerts response.');
        }
        return response.data;
      } catch (error: unknown) {
        if (attempt >= delays.length) {
          throw error;
        }
        await new Promise((resolve) => setTimeout(resolve, delays[attempt]));
      }
    }
  }

  private normalizeInmetAlerts(data: InmetResponse, fetchedAt: Date): EnsoAlert[] {
    const unique = new Map<number, InmetRawAlert>();
    [...(data.hoje ?? []), ...(data.futuro ?? [])]
      .filter((raw) => !raw.encerrado)
      .forEach((raw) => unique.set(raw.id, raw));

    return [...unique.values()].flatMap((raw) => {
      const severity = ALERT_SEVERITY_BY_NAME[this.normalizeText(raw.severidade ?? '')];
      const start = this.parseInmetDate(raw.inicio);
      const end = this.parseInmetDate(raw.fim);
      if (!severity || !start || !end) {
        return [];
      }

      return [{
        alertId: raw.id,
        event: raw.descricao,
        group: this.classifyAlertGroup(raw.descricao),
        severity,
        severityLevel: ALERT_SEVERITY_LEVEL[severity],
        color: raw.aviso_cor,
        start,
        end,
        states: this.splitList(raw.estados).flatMap((name) => UF_BY_STATE_NAME[this.normalizeText(name)] ?? []),
        regions: this.splitList(raw.regioes).flatMap((name) => REGION_BY_NAME[this.normalizeText(name)] ?? []),
        risks: (raw.riscos ?? []).map((text) => text.trim()).filter(Boolean),
        instructions: (raw.instrucoes ?? []).map((text) => text.trim()).filter(Boolean),
        geometry: this.parseGeometry(raw.poligono),
        source: INMET_CONFIG.SOURCE_NAME,
        fetchedAt,
        expiresAt: new Date(end.getTime() + INMET_CONFIG.EXPIRY_GRACE_DAYS * MS_PER_DAY)
      }];
    });
  }

  private parseInmetDate(text?: string): Date | null {
    const match = text?.match(/^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2})/);
    const date = match ? new Date(`${match[1]}T${match[2]}:00${INMET_CONFIG.UTC_OFFSET}`) : null;
    return date && !Number.isNaN(date.getTime()) ? date : null;
  }

  private parseGeometry(text?: string): Record<string, unknown> | null {
    if (!text) {
      return null;
    }
    try {
      const geometry: unknown = JSON.parse(text);
      return geometry && typeof geometry === 'object' && 'type' in geometry ? geometry as Record<string, unknown> : null;
    } catch {
      return null;
    }
  }

  private classifyAlertGroup(event: string): AlertGroup {
    const key = this.normalizeText(event);
    const match = (Object.entries(ALERT_GROUP_KEYWORDS) as [AlertGroup, string[]][])
      .find(([, keywords]) => keywords.some((keyword) => key.includes(keyword)));
    return match ? match[0] : AlertGroup.OTHER;
  }

  private splitList(text?: string): string[] {
    return (text ?? '').split(',').map((item) => item.trim()).filter(Boolean);
  }

  private async syncEonetEvents(): Promise<number> {
    const data = await this.nasaEonetService.getEvents({ status: 'open', days: String(EONET_CONFIG.DAYS) }) as { events?: EonetRawEvent[] };
    const categoryIds = EONET_CONFIG.CATEGORY_IDS.map(String);

    this.eonetEvents = (data.events ?? []).flatMap((event) => {
      const categories = event.categories ?? [];
      const position = this.eventPosition(event);
      if (!categories.some((category) => categoryIds.includes(String(category.id)))
        || !position
        || !this.insideBbox(position.lon, position.lat, BRAZIL_BBOX)) {
        return [];
      }

      return [{
        id: event.id,
        title: event.title,
        categories: categories.map((category) => category.title),
        date: position.date,
        lat: position.lat,
        lon: position.lon,
        region: this.findRegion(position.lon, position.lat),
        link: event.link ?? EONET_CONFIG.SOURCE_URL
      }];
    });
    this.eonetFetchedAt = new Date();

    return this.eonetEvents.length;
  }

  private eventPosition(event: EonetRawEvent): { lon: number; lat: number; date: Date } | null {
    const geometry = event.geometries?.[event.geometries.length - 1];
    if (!geometry || !Array.isArray(geometry.coordinates)) {
      return null;
    }

    const ring = geometry.type === 'Point'
      ? [geometry.coordinates as number[]]
      : (geometry.coordinates as number[][][])[0] ?? [];
    const lon = this.average(ring.map((coordinate) => coordinate[0]));
    const lat = this.average(ring.map((coordinate) => coordinate[1]));

    return lon !== null && lat !== null ? { lon, lat, date: new Date(geometry.date) } : null;
  }

  private insideBbox(lon: number, lat: number, [west, south, east, north]: Bbox): boolean {
    return lon >= west && lon <= east && lat >= south && lat <= north;
  }

  private findRegion(lon: number, lat: number): BrazilRegion | null {
    return BRAZIL_REGION_PRIORITY.find((region) => this.insideBbox(lon, lat, BRAZIL_REGION_BBOXES[region])) ?? null;
  }

  private parseSeasonalMonths(location: SeasonalLocation): RegionalMonth[] {
    const times = location?.monthly?.time ?? [];
    if (times.length === 0) {
      throw new Error('Open-Meteo seasonal returned no monthly data.');
    }

    return times.map((time, position) => ({
      month: new Date(`${time.slice(0, 10)}T00:00:00Z`),
      precipitationAnomaly: this.average([location.monthly?.precipitation_anomaly?.[position]]),
      temperatureAnomaly: this.average([location.monthly?.temperature_2m_anomaly?.[position]])
    }));
  }

  private averageMonths(points: RegionalPointForecast[]): RegionalMonth[] {
    return (points[0]?.months ?? []).map((month, position) => ({
      month: month.month,
      precipitationAnomaly: this.average(points.map((point) => point.months[position]?.precipitationAnomaly)),
      temperatureAnomaly: this.average(points.map((point) => point.months[position]?.temperatureAnomaly))
    }));
  }

  private average(values: (number | null | undefined)[]): number | null {
    const valid = values.filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
    if (valid.length === 0) {
      return null;
    }
    return Math.round((valid.reduce((sum, value) => sum + value, 0) / valid.length) * 100) / 100;
  }

  private async reserveApiCalls(provider: ApiProvider, calls: number): Promise<void> {
    const day = this.utcDay();
    const { DAILY_BUDGET } = API_BUDGET[provider];
    const usage = await EnsoApiUsageModel.findOneAndUpdate(
      { provider, day },
      { $inc: { count: calls }, $set: { lastCallAt: new Date() } },
      { upsert: true, new: true }
    ).lean();

    if (usage.count > DAILY_BUDGET) {
      const restored = await EnsoApiUsageModel.findOneAndUpdate({ provider, day }, { $inc: { count: -calls } }, { new: true }).lean();
      this.budgetUsage[provider] = { day, count: restored?.count ?? usage.count - calls };
      throw new Error(`${provider} daily budget exhausted (${this.budgetUsage[provider].count}/${DAILY_BUDGET}).`);
    }

    this.budgetUsage[provider] = { day, count: usage.count };
  }

  private async loadBudgetUsage(): Promise<void> {
    const day = this.utcDay();
    const documents = await EnsoApiUsageModel.find({ day }).lean();
    documents.forEach((document) => {
      this.budgetUsage[document.provider] = { day, count: document.count };
    });
  }

  private utcDay(date: Date = new Date()): string {
    return date.toISOString().slice(0, 10);
  }

  private toMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }

  private async fetchText(url: string): Promise<string> {
    const response = await this.client.get<string>(url);
    return response.data;
  }

  private async fetchBuffer(url: string): Promise<Buffer> {
    const response = await this.binaryClient.get<ArrayBuffer>(url);
    return Buffer.from(response.data);
  }

  private async chartsAreFresh(): Promise<boolean> {
    const today = this.utcDay();
    const documents = await EnsoChartCacheModel.find({ key: { $in: ['plume', 'brazil_maps'] } }).lean();
    return documents.length === 2 && documents.every((document) => document.updatedAt && this.utcDay(document.updatedAt) === today);
  }

  private listLinks(html: string): string[] {
    return [...html.matchAll(/href="([^"]+)"/gi)].map((match) => match[1]);
  }

  private async syncPlume(): Promise<number> {
    const listing = await this.fetchText(CHART_CONFIG.NMME_BASE);
    const issues = this.listLinks(listing)
      .map((link) => link.replace(/\/$/, '').split('/').pop() ?? '')
      .filter((name) => /^\d{10}$/.test(name))
      .sort();
    const issue = issues[issues.length - 1];
    if (!issue) {
      throw new Error('NMME issue folder not found.');
    }

    const issueUrl = `${CHART_CONFIG.NMME_BASE}${issue}/`;
    const files = this.listLinks(await this.fetchText(issueUrl))
      .map((link) => link.split('/').pop() ?? '')
      .filter((name) => /\.tmpsfc\.\d{6}\.ENSMEAN\.anom\.nc$/i.test(name));

    if (files.length === 0) {
      throw new Error('NMME ensemble files not found.');
    }

    const models: EnsoPlumeModel[] = [];
    for (const file of files) {
      const buffer = await this.fetchBuffer(`${issueUrl}${file}`);
      const points = this.readNino34Plume(buffer);
      if (points.length === 0) {
        continue;
      }
      const id = file.replace(/\.tmpsfc\.\d{6}\.ENSMEAN\.anom\.nc$/i, '');
      models.push({ id, name: id === 'NMME' ? 'NMME' : id, points });
    }

    models.sort((left, right) => Number(right.id === 'NMME') - Number(left.id === 'NMME') || left.id.localeCompare(right.id));
    if (models.length === 0) {
      throw new Error('NMME Niño 3.4 plume is empty.');
    }

    const issuedAt = new Date(`${issue.slice(0, 4)}-${issue.slice(4, 6)}-${issue.slice(6, 8)}T00:00:00Z`);
    await EnsoChartCacheModel.updateOne(
      { key: 'plume' },
      {
        $set: {
          issuedAt,
          source: { name: CHART_CONFIG.NMME_SOURCE, url: 'https://www.cpc.ncep.noaa.gov/products/NMME/' },
          models
        }
      },
      { upsert: true }
    );

    return models.length;
  }

  private async syncBrazilMaps(): Promise<number> {
    const maps: BrazilMapGrid[] = [];
    const seasons = new Map<string, { season: string; year: number; start: Date }>();

    for (const season of CHART_CONFIG.SEASONS) {
      const folder = `${CHART_CONFIG.CPTEC_BASE}${season}/`;
      const listing = await this.fetchText(folder);
      const years = [...new Set(
        this.listLinks(listing)
          .map((link) => /previsao_anomalia_cptec1\.2_inmet_funceme_(\d{4})_prec\.ctl$/i.exec(link)?.[1])
          .filter((year): year is string => Boolean(year))
      )].sort();
      const year = years[years.length - 1];
      if (!year) {
        continue;
      }

      const precipitation = await this.readCptecMap(folder, season, Number(year), 'precipitation');
      if (!precipitation || !this.isCurrentBrazilSeason(precipitation.start)) {
        continue;
      }

      const temperature = await this.readCptecMap(folder, season, Number(year), 'temperature');
      maps.push(precipitation);
      if (temperature) {
        maps.push(temperature);
      }
      seasons.set(`${season}-${year}`, { season, year: Number(year), start: precipitation.start });
    }

    if (maps.length === 0) {
      throw new Error('CPTEC seasonal maps not found.');
    }

    const seasonList = [...seasons.values()].sort((left, right) => left.start.getTime() - right.start.getTime());
    await EnsoChartCacheModel.updateOne(
      { key: 'brazil_maps' },
      {
        $set: {
          issuedAt: seasonList[0].start,
          source: { name: CHART_CONFIG.CPTEC_SOURCE, url: CPTEC_URL },
          license: CHART_CONFIG.CPTEC_LICENSE,
          seasons: seasonList,
          maps
        }
      },
      { upsert: true }
    );

    return maps.length;
  }

  private isCurrentBrazilSeason(start: Date): boolean {
    const now = new Date();
    const current = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
    const min = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - CHART_CONFIG.LOOKBACK_MONTHS, 1);
    const max = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + CHART_CONFIG.LOOKAHEAD_MONTHS, 1);
    const time = start.getTime();
    return time >= min && time <= max && time + 62 * MS_PER_DAY >= current;
  }

  private pickBrazilSeason(
    seasons: Array<{ season: string; year: number; start: Date }>,
    season?: string,
    year?: number
  ): { season: string; year: number; start: Date } | undefined {
    if (season && year) {
      return seasons.find((item) => item.season === season && item.year === year);
    }

    const now = new Date();
    const current = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
    const started = seasons.filter((item) => item.start.getTime() <= current);
    return started[started.length - 1] ?? seasons[0];
  }

  private async readCptecMap(
    folder: string,
    season: string,
    year: number,
    variable: BrazilMapVariable
  ): Promise<BrazilMapGrid | null> {
    const suffix = variable === 'precipitation' ? 'prec' : 'tmp';
    const base = `${folder}previsao_anomalia_cptec1.2_inmet_funceme_${year}_${suffix}`;
    const ctl = await this.fetchText(`${base}.ctl`);
    const header = this.parseCptecCtl(ctl);
    if (!header) {
      return null;
    }

    const buffer = await this.fetchBuffer(`${base}.bin`);
    const cells = header.columns * header.rows;
    const offset = header.variables > 1 ? cells : 0;
    if (buffer.length < (offset + cells) * 4) {
      throw new Error(`CPTEC grid is shorter than expected: ${base}.bin`);
    }

    const values: Array<number | null> = [];
    for (let index = 0; index < cells; index += 1) {
      const value = buffer.readFloatLE((offset + index) * 4);
      values.push(!Number.isFinite(value) || Math.abs(value) >= 1e6 || value === header.undef ? null : Math.round(value * 100) / 100);
    }

    return {
      season,
      year,
      start: header.start,
      variable,
      unit: variable === 'precipitation' ? 'mm' : 'C',
      lonStart: header.lonStart,
      latStart: header.latStart,
      step: header.step,
      columns: header.columns,
      rows: header.rows,
      values
    };
  }

  private parseCptecCtl(ctl: string): {
    undef: number;
    lonStart: number;
    latStart: number;
    step: number;
    columns: number;
    rows: number;
    variables: number;
    start: Date;
  } | null {
    const undef = Number(/UNDEF\s+(\S+)/i.exec(ctl)?.[1]);
    const xdef = /XDEF\s+(\d+)\s+LINEAR\s+(-?\d+(?:\.\d*)?)\s+(-?\d+(?:\.\d*)?)/i.exec(ctl);
    const ydef = /YDEF\s+(\d+)\s+LINEAR\s+(-?\d+(?:\.\d*)?)\s+(-?\d+(?:\.\d*)?)/i.exec(ctl);
    const tdef = /TDEF\s+\d+\s+LINEAR\s+([a-z]{3})(\d{4})/i.exec(ctl);
    const variables = Number(/VARS\s+(\d+)/i.exec(ctl)?.[1]);
    if (!xdef || !ydef || !tdef || !Number.isFinite(undef) || !Number.isFinite(variables)) {
      return null;
    }

    const month = CHART_CONFIG.MONTHS.indexOf(tdef[1].toLowerCase() as typeof CHART_CONFIG.MONTHS[number]);
    if (month < 0) {
      return null;
    }

    return {
      undef,
      columns: Number(xdef[1]),
      lonStart: Number(xdef[2]),
      step: Number(xdef[3]),
      rows: Number(ydef[1]),
      latStart: Number(ydef[2]),
      variables,
      start: new Date(Date.UTC(Number(tdef[2]), month, 1))
    };
  }

  private readNino34Plume(buffer: Buffer): EnsoPlumePoint[] {
    const dataset = this.readClassicNetcdf(buffer);
    const lat = dataset.variables.lat;
    const lon = dataset.variables.lon;
    const target = dataset.variables.target;
    const fcst = dataset.variables.fcst;
    if (!lat || !lon || !target || !fcst || fcst.dimensions.join(',') !== 'target,lat,lon') {
      throw new Error('Unexpected NMME NetCDF layout.');
    }

    const latValues = this.readNetcdfFloats(buffer, lat.begin, lat.count);
    const lonValues = this.readNetcdfFloats(buffer, lon.begin, lon.count);
    const targetValues = this.readNetcdfFloats(buffer, target.begin, target.count);
    const latIndex = latValues.flatMap((value, index) => (
      value >= CHART_CONFIG.NINO34_BOX.latMin && value <= CHART_CONFIG.NINO34_BOX.latMax ? [index] : []
    ));
    const lonIndex = lonValues.flatMap((value, index) => (
      value >= CHART_CONFIG.NINO34_BOX.lonMin && value <= CHART_CONFIG.NINO34_BOX.lonMax ? [index] : []
    ));
    const points: EnsoPlumePoint[] = [];

    targetValues.forEach((monthIndex, timeIndex) => {
      let sum = 0;
      let count = 0;
      let zeros = 0;
      latIndex.forEach((row) => {
        lonIndex.forEach((column) => {
          const offset = fcst.begin + ((timeIndex * latValues.length + row) * lonValues.length + column) * 4;
          const value = buffer.readFloatBE(offset);
          if (!Number.isFinite(value) || Math.abs(value) >= 1e6) {
            return;
          }
          if (value === 0) {
            zeros += 1;
          }
          sum += value;
          count += 1;
        });
      });

      if (count === 0 || zeros === count) {
        return;
      }

      points.push({
        date: new Date(Date.UTC(1960, Math.round(monthIndex), 1)),
        value: Math.round((sum / count) * 100) / 100
      });
    });

    return points;
  }

  private readClassicNetcdf(buffer: Buffer): {
    variables: Record<string, { dimensions: string[]; begin: number; count: number }>;
  } {
    if (buffer.subarray(0, 3).toString('ascii') !== 'CDF' || buffer[3] !== 1) {
      throw new Error('Unsupported NetCDF file.');
    }

    let offset = 4;
    const readU32 = () => {
      const value = buffer.readUInt32BE(offset);
      offset += 4;
      return value;
    };
    const readName = () => {
      const length = readU32();
      const value = buffer.subarray(offset, offset + length).toString('latin1');
      offset += length + ((4 - (length % 4)) % 4);
      return value;
    };
    const skipAttributes = (count: number) => {
      for (let index = 0; index < count; index += 1) {
        readName();
        const type = readU32();
        const elements = readU32();
        const size = type === 1 || type === 2 ? 1 : type === 3 ? 2 : type === 4 || type === 5 ? 4 : type === 6 ? 8 : 0;
        if (size === 0) {
          throw new Error('Unsupported NetCDF attribute.');
        }
        const bytes = size * elements;
        offset += bytes + ((4 - (bytes % 4)) % 4);
      }
    };

    readU32();
    const dimensionTag = readU32();
    const dimensionCount = dimensionTag === 0 ? 0 : readU32();
    if (dimensionTag !== 0 && dimensionTag !== 10) {
      throw new Error('Invalid NetCDF dimension list.');
    }
    const dimensions = Array.from({ length: dimensionCount }, () => ({ name: readName(), size: readU32() }));

    const attributeTag = readU32();
    const attributeCount = attributeTag === 0 ? 0 : readU32();
    if (attributeTag !== 0 && attributeTag !== 12) {
      throw new Error('Invalid NetCDF attribute list.');
    }
    skipAttributes(attributeCount);

    const variableTag = readU32();
    const variableCount = variableTag === 0 ? 0 : readU32();
    if (variableTag !== 0 && variableTag !== 11) {
      throw new Error('Invalid NetCDF variable list.');
    }

    const variables: Record<string, { dimensions: string[]; begin: number; count: number }> = {};
    for (let index = 0; index < variableCount; index += 1) {
      const name = readName();
      const dimensionIds = Array.from({ length: readU32() }, () => readU32());
      const nestedTag = readU32();
      const nestedCount = nestedTag === 0 ? 0 : readU32();
      skipAttributes(nestedCount);
      const type = readU32();
      readU32();
      const begin = readU32();
      if (type !== 5) {
        continue;
      }
      const names = dimensionIds.map((id) => dimensions[id]?.name ?? '');
      const count = dimensionIds.reduce((total, id) => total * (dimensions[id]?.size || 1), 1);
      variables[name] = { dimensions: names, begin, count };
    }

    return { variables };
  }

  private readNetcdfFloats(buffer: Buffer, begin: number, count: number): number[] {
    return Array.from({ length: count }, (_, index) => buffer.readFloatBE(begin + index * 4));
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

  async syncCharts(force: boolean): Promise<ChartsSyncResult> {
    return this.runTask(EnsoSyncTask.CHARTS, async () => {
      if (!force && await this.chartsAreFresh()) {
        const [plume, maps] = await Promise.all([
          EnsoChartCacheModel.findOne({ key: 'plume' }).lean(),
          EnsoChartCacheModel.findOne({ key: 'brazil_maps' }).lean()
        ]);
        const result: ChartsSyncResult = {
          skipped: true,
          plumeModels: plume?.models?.length ?? 0,
          maps: maps?.maps?.length ?? 0
        };
        return { result, error: null };
      }

      const errors: string[] = [];
      let plumeModels = 0;
      let maps = 0;

      try {
        plumeModels = await this.syncPlume();
      } catch (error: unknown) {
        errors.push(`plume: ${this.toMessage(error)}`);
      }

      try {
        maps = await this.syncBrazilMaps();
      } catch (error: unknown) {
        errors.push(`maps: ${this.toMessage(error)}`);
      }

      if (plumeModels === 0 && maps === 0) {
        throw new Error(errors.join('; ') || 'ENSO chart sources returned no data.');
      }

      console.log(`[${new Date().toISOString()}] ENSO charts sync completed: ${plumeModels} plume models, ${maps} maps.`);

      const result: ChartsSyncResult = { skipped: false, plumeModels, maps };
      return {
        result,
        error: errors.length > 0 ? errors.join('; ') : null
      };
    });
  }

  async getPlume(): Promise<EnsoPlume | null> {
    const cached = await EnsoChartCacheModel.findOne({ key: 'plume' }).lean();
    if (!cached?.models?.length) {
      return null;
    }

    return {
      issuedAt: cached.issuedAt,
      source: { name: cached.source.name, url: cached.source.url },
      models: cached.models.map((model) => ({
        id: model.id,
        name: model.name,
        points: model.points.map((point) => ({ date: point.date, value: point.value }))
      })),
      updatedAt: cached.updatedAt ?? null
    };
  }

  async getBrazilMaps(season?: string, year?: number, variable: BrazilMapVariable = 'precipitation'): Promise<BrazilMapsResponse | null> {
    const cached = await EnsoChartCacheModel.findOne({ key: 'brazil_maps' }).lean();
    if (!cached?.maps?.length || !cached.seasons?.length) {
      return null;
    }

    const seasons = [...cached.seasons].sort((left, right) => left.start.getTime() - right.start.getTime());
    const selected = this.pickBrazilSeason(seasons, season, year);
    const map = selected
      ? cached.maps.find((item) => item.season === selected.season && item.year === selected.year && item.variable === variable) ?? null
      : null;

    return {
      source: {
        name: cached.source.name,
        url: cached.source.url,
        license: cached.license ?? CHART_CONFIG.CPTEC_LICENSE
      },
      updatedAt: cached.updatedAt ?? null,
      seasons: seasons.map((item) => ({ season: item.season, year: item.year, start: item.start })),
      map: map ? {
        season: map.season,
        year: map.year,
        start: map.start,
        variable: map.variable,
        unit: map.unit,
        lonStart: map.lonStart,
        latStart: map.latStart,
        step: map.step,
        columns: map.columns,
        rows: map.rows,
        values: map.values
      } : null
    };
  }

  async getBrazilOutlook(region?: BrazilRegion): Promise<BrazilOutlook | null> {
    const status = await this.getStatus();
    if (!status) {
      return null;
    }

    const season = SEASON_BY_MONTH[new Date().getUTCMonth()];
    const regions = region ? [region] : Object.values(BrazilRegion);
    const [latestRun, alertStats] = await Promise.all([
      EnsoRegionalOutlookModel.findOne().sort({ runDate: -1 }).select('runDate').lean(),
      this.getActiveAlertStats()
    ]);
    const runs = latestRun
      ? await EnsoRegionalOutlookModel.find({ runDate: latestRun.runDate, region: { $in: regions } }).lean()
      : [];

    return {
      phase: status.phase,
      intensity: status.intensity,
      season,
      regions: regions.map((item) => this.buildRegionOutlook(
        item,
        status.phase,
        season,
        runs.find((run) => run.region === item) ?? null,
        alertStats
      )),
      sources: [
        { name: REGIONAL_CONFIG.SOURCE_NAME, url: REGIONAL_CONFIG.SOURCE_URL },
        { name: INMET_CONFIG.SOURCE_NAME, url: INMET_CONFIG.PORTAL_URL },
        { name: 'CPTEC/INPE', url: CPTEC_URL }
      ],
      attribution: { name: 'Open-Meteo', url: REGIONAL_CONFIG.ATTRIBUTION_URL, license: REGIONAL_CONFIG.LICENSE },
      updatedAt: latestRun?.runDate ?? null
    };
  }

  private buildRegionOutlook(
    region: BrazilRegion,
    phase: EnsoPhase,
    season: ClimateSeason,
    run: Pick<IEnsoRegionalOutlook, 'runDate' | 'months'> | null,
    alertStats: AlertStats
  ): RegionOutlook {
    const rule = BRAZIL_IMPACT_RULES.find((item) => item.phase === phase && item.region === region);
    const currentMonth = new Date(`${this.utcDay().slice(0, 7)}-01T00:00:00Z`);
    const months = (run?.months ?? [])
      .filter((month) => month.month >= currentMonth)
      .slice(0, REGIONAL_CONFIG.OUTLOOK_MONTHS)
      .map(({ month, precipitationAnomaly, temperatureAnomaly }) => ({ month, precipitationAnomaly, temperatureAnomaly }));
    const meanPrecipitationAnomaly = this.average(months.map((month) => month.precipitationAnomaly));
    const regionAlerts = alertStats.byRegion.find((item) => item.region === region);

    return {
      region,
      bbox: BRAZIL_REGION_BBOXES[region],
      pattern: rule
        ? {
          rain: rule.rain,
          temperature: rule.temperature,
          risks: rule.risks,
          suggestedLayers: rule.suggestedLayers,
          inSeason: rule.seasons.includes(season)
        }
        : null,
      forecast: run && months.length > 0
        ? {
          runDate: run.runDate,
          months,
          meanPrecipitationAnomaly,
          meanTemperatureAnomaly: this.average(months.map((month) => month.temperatureAnomaly))
        }
        : null,
      agreement: this.compareForecast(rule?.rain, meanPrecipitationAnomaly),
      alerts: {
        active: regionAlerts?.count ?? 0,
        maxSeverity: regionAlerts ? this.severityFromLevel(regionAlerts.maxLevel) : null
      }
    };
  }

  private compareForecast(expected: ImpactLevel | undefined, anomaly: number | null): ForecastAgreement {
    if ((expected !== ImpactLevel.ABOVE && expected !== ImpactLevel.BELOW)
      || anomaly === null
      || Math.abs(anomaly) < REGIONAL_CONFIG.RAIN_TOLERANCE_MM) {
      return ForecastAgreement.NEUTRAL;
    }
    return (anomaly > 0) === (expected === ImpactLevel.ABOVE) ? ForecastAgreement.CONFIRMS : ForecastAgreement.DIVERGES;
  }

  private severityFromLevel(level: number): AlertSeverity | null {
    const match = (Object.entries(ALERT_SEVERITY_LEVEL) as [AlertSeverity, number][]).find(([, value]) => value === level);
    return match ? match[0] : null;
  }

  async getAlerts(filters: AlertFilters = {}): Promise<EnsoAlertsResponse> {
    const [documents, fetchedAt] = await Promise.all([
      EnsoAlertModel.find(this.buildAlertQuery(filters))
        .select('-_id -__v -geometry -expiresAt -createdAt -updatedAt')
        .sort({ severityLevel: -1, start: 1 })
        .lean(),
      this.getAlertsFetchedAt()
    ]);
    const now = Date.now();

    return {
      count: documents.length,
      stale: this.isAlertsStale(fetchedAt),
      fetchedAt,
      source: INMET_CONFIG.SOURCE_NAME,
      sourceUrl: INMET_CONFIG.PORTAL_URL,
      cemadenUrl: CEMADEN_URL,
      alerts: documents.map((document) => ({ ...document, active: document.start.getTime() <= now }))
    };
  }

  async getAlertGeometry(filters: AlertFilters = {}): Promise<EnsoAlertGeometryResponse> {
    const [documents, fetchedAt] = await Promise.all([
      EnsoAlertModel.find({
        ...this.buildAlertQuery(filters),
        geometry: { $ne: null }
      })
        .select('-_id -__v -expiresAt -createdAt -updatedAt')
        .sort({ severityLevel: -1, start: 1 })
        .lean(),
      this.getAlertsFetchedAt()
    ]);
    const now = Date.now();
    const features = documents
      .map((document) => this.toAlertGeometryFeature(document, now))
      .filter((feature): feature is EnsoAlertGeometryFeature => feature !== null);

    return {
      type: 'FeatureCollection',
      count: features.length,
      stale: this.isAlertsStale(fetchedAt),
      fetchedAt,
      source: INMET_CONFIG.SOURCE_NAME,
      sourceUrl: INMET_CONFIG.PORTAL_URL,
      features
    };
  }

  async getSignals(days: number): Promise<EnsoSignals> {
    const [fires, alertStats, fetchedAt, globalTemperature] = await Promise.all([
      this.countFiresByRegion(days),
      this.getActiveAlertStats(),
      this.getAlertsFetchedAt(),
      this.getLatestGlobalTemperature()
    ]);
    const eventCounts = new Map<BrazilRegion, number>();
    this.eonetEvents.forEach((event) => {
      if (event.region) {
        eventCounts.set(event.region, (eventCounts.get(event.region) ?? 0) + 1);
      }
    });

    return {
      days,
      fires,
      events: {
        status: this.eonetFetchedAt ? SignalStatus.OK : SignalStatus.UNAVAILABLE,
        total: this.eonetEvents.length,
        byRegion: this.toRegionCounts(eventCounts),
        items: this.eonetEvents,
        fetchedAt: this.eonetFetchedAt,
        source: EONET_CONFIG.SOURCE_NAME,
        sourceUrl: EONET_CONFIG.SOURCE_URL
      },
      alerts: {
        total: alertStats.total,
        byRegion: this.toRegionCounts(new Map(alertStats.byRegion.map((item) => [item.region, item.count]))),
        bySeverity: alertStats.bySeverity,
        stale: this.isAlertsStale(fetchedAt),
        fetchedAt
      },
      globalTemperature
    };
  }

  private async countFiresByRegion(days: number): Promise<EnsoSignals['fires']> {
    const from = this.utcDay(new Date(Date.now() - (days - 1) * MS_PER_DAY));
    const [west, south, east, north] = BRAZIL_BBOX;
    const rows = await NasaFireModel.aggregate<{ _id: BrazilRegion | null; count: number; latestDate: string }>([
      {
        $match: {
          acq_date: { $gte: from },
          longitude: { $gte: west, $lte: east },
          latitude: { $gte: south, $lte: north }
        }
      },
      {
        $group: {
          _id: {
            $switch: {
              branches: BRAZIL_REGION_PRIORITY.map((region) => {
                const [regionWest, regionSouth, regionEast, regionNorth] = BRAZIL_REGION_BBOXES[region];
                return {
                  case: {
                    $and: [
                      { $gte: ['$longitude', regionWest] },
                      { $lte: ['$longitude', regionEast] },
                      { $gte: ['$latitude', regionSouth] },
                      { $lte: ['$latitude', regionNorth] }
                    ]
                  },
                  then: region
                };
              }),
              default: null
            }
          },
          count: { $sum: 1 },
          latestDate: { $max: '$acq_date' }
        }
      }
    ]);
    const regionRows = rows.filter((row): row is typeof row & { _id: BrazilRegion } => row._id !== null);
    const latestDate = rows.reduce<string | null>((latest, row) => (!latest || row.latestDate > latest ? row.latestDate : latest), null);

    return {
      status: rows.length > 0 ? SignalStatus.OK : SignalStatus.UNAVAILABLE,
      total: regionRows.reduce((sum, row) => sum + row.count, 0),
      byRegion: this.toRegionCounts(new Map(regionRows.map((row) => [row._id, row.count]))),
      latestDate,
      source: 'NASA FIRMS'
    };
  }

  private async getActiveAlertStats(): Promise<AlertStats> {
    const now = new Date();
    const [result] = await EnsoAlertModel.aggregate<{
      total: { count: number }[];
      byRegion: { _id: BrazilRegion; count: number; maxLevel: number }[];
      bySeverity: { _id: AlertSeverity; count: number }[];
    }>([
      { $match: { start: { $lte: now }, end: { $gte: now } } },
      {
        $facet: {
          total: [{ $count: 'count' }],
          byRegion: [
            { $unwind: '$regions' },
            { $group: { _id: '$regions', count: { $sum: 1 }, maxLevel: { $max: '$severityLevel' } } }
          ],
          bySeverity: [{ $group: { _id: '$severity', count: { $sum: 1 } } }]
        }
      }
    ]);

    return {
      total: result?.total[0]?.count ?? 0,
      byRegion: (result?.byRegion ?? []).map(({ _id, count, maxLevel }) => ({ region: _id, count, maxLevel })),
      bySeverity: (result?.bySeverity ?? []).map(({ _id, count }) => ({ severity: _id, count }))
    };
  }

  private buildAlertQuery(filters: AlertFilters): FilterQuery<IEnsoAlert> {
    return {
      end: { $gte: new Date() },
      ...(filters.region ? { regions: filters.region } : {}),
      ...(filters.uf ? { states: filters.uf } : {}),
      ...(filters.severity ? { severity: filters.severity } : {}),
      ...(filters.group ? { group: filters.group } : {})
    };
  }

  private toAlertGeometryFeature(
    document: IEnsoAlert,
    now: number
  ): EnsoAlertGeometryFeature | null {
    if (!document.geometry || typeof document.geometry !== 'object') {
      return null;
    }

    return {
      type: 'Feature',
      geometry: document.geometry,
      properties: {
        alertId: document.alertId,
        event: document.event,
        severity: document.severity,
        severityLevel: document.severityLevel,
        color: document.color,
        start: document.start,
        end: document.end,
        states: document.states,
        regions: document.regions,
        active: document.start.getTime() <= now
      }
    };
  }

  private async getAlertsFetchedAt(): Promise<Date | null> {
    if (this.alertsFetchedAt) {
      return this.alertsFetchedAt;
    }
    const latest = await EnsoAlertModel.findOne().sort({ fetchedAt: -1 }).select('fetchedAt').lean();
    return latest?.fetchedAt ?? null;
  }

  private isAlertsStale(fetchedAt: Date | null): boolean {
    return !fetchedAt || Date.now() - fetchedAt.getTime() > INMET_CONFIG.STALE_MINUTES * MS_PER_MINUTE;
  }

  private async getLatestGlobalTemperature(): Promise<EnsoSignals['globalTemperature']> {
    const documents = await GlobalTemperatureModel.find({ stationType: StationType.LAND_OCEAN })
      .sort({ year: -1 })
      .limit(MONTH_LABELS.length)
      .lean();
    const latest = documents
      .filter((document) => document.year === documents[0]?.year)
      .sort((a, b) => (MONTH_NUMBER[b.month.toUpperCase()] ?? 0) - (MONTH_NUMBER[a.month.toUpperCase()] ?? 0))[0];

    return latest
      ? { year: latest.year, month: latest.month, anomaly: latest.anomaly, source: GISTEMP_SOURCE_NAME }
      : null;
  }

  private toRegionCounts(counts: Map<BrazilRegion, number>): RegionCount[] {
    return Object.values(BrazilRegion).map((region) => ({ region, count: counts.get(region) ?? 0 }));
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

    const key = this.normalizeText(text)
      .replace(/[^a-z]+/g, '_')
      .replace(/^_+|_+$/g, '');

    return (Object.values(EnsoAlertStatus) as string[]).includes(key) ? key as EnsoAlertStatus : null;
  }

  private normalizeText(text: string): string {
    return text
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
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
    this.loadBudgetUsage().catch((error: unknown) => console.error('ENSO budget usage load failed:', this.toMessage(error)));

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
    const today = this.utcDay();
    const budgets = Object.fromEntries(
      Object.values(ApiProvider).map((provider) => {
        const usage = this.budgetUsage[provider];
        const usedToday = usage.day === today ? usage.count : 0;
        const { DAILY_LIMIT, DAILY_BUDGET } = API_BUDGET[provider];
        return [provider, { usedToday, dailyBudget: DAILY_BUDGET, dailyLimit: DAILY_LIMIT, budgetExhausted: usedToday >= DAILY_BUDGET }];
      })
    ) as Record<ApiProvider, ApiBudgetStatus>;

    return {
      isRunning: this.isRunning,
      tasks,
      budgets
    };
  }
}
