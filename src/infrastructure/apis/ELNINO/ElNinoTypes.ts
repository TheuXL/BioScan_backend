export enum EnsoIndex {
  RONI = 'roni',
  ONI = 'oni',
  NINO12_WEEKLY = 'nino12_weekly',
  NINO3_WEEKLY = 'nino3_weekly',
  NINO34_WEEKLY = 'nino34_weekly',
  NINO4_WEEKLY = 'nino4_weekly',
  MEI = 'mei',
  SOI = 'soi',
  SOI_EQ = 'soi_eq',
  TRADE_CPAC = 'trade_cpac',
  TRADE_EPAC = 'trade_epac',
  TRADE_WPAC = 'trade_wpac',
  OLR = 'olr',
  U200 = 'u200'
}

export enum EnsoFrequency {
  SEASONAL = 'seasonal',
  BIMONTHLY = 'bimonthly',
  MONTHLY = 'monthly',
  WEEKLY = 'weekly'
}

export enum EnsoAlertStatus {
  NOT_ACTIVE = 'not_active',
  EL_NINO_WATCH = 'el_nino_watch',
  EL_NINO_ADVISORY = 'el_nino_advisory',
  FINAL_EL_NINO_ADVISORY = 'final_el_nino_advisory',
  LA_NINA_WATCH = 'la_nina_watch',
  LA_NINA_ADVISORY = 'la_nina_advisory',
  FINAL_LA_NINA_ADVISORY = 'final_la_nina_advisory'
}

export enum EnsoSyncTask {
  INDICES = 'indices',
  OUTLOOK = 'outlook'
}

export enum EnsoPhase {
  EL_NINO = 'el_nino',
  NEUTRAL = 'neutral',
  LA_NINA = 'la_nina'
}

export enum EnsoIntensity {
  WEAK = 'weak',
  MODERATE = 'moderate',
  STRONG = 'strong',
  VERY_STRONG = 'very_strong'
}

export enum EnsoTrend {
  RISING = 'rising',
  FALLING = 'falling',
  STABLE = 'stable'
}

export const API_CONFIG = {
  BASE_URL: 'https://www.cpc.ncep.noaa.gov/data/indices',
  ENDPOINTS: {
    ONI: '/oni.ascii.txt',
    RONI: '/RONI.ascii.txt',
    WEEKLY_SST: '/wksst9120.for',
    SOI: '/soi',
    SOI_EQ: '/reqsoi.for',
    TRADE_CPAC: '/cpac850',
    TRADE_EPAC: '/epac850',
    TRADE_WPAC: '/wpac850',
    OLR: '/olr',
    U200: '/zwnd200'
  },
  MEI_URL: 'https://psl.noaa.gov/enso/mei/data/meiv2.data',
  DISCUSSION_URL: 'https://www.cpc.ncep.noaa.gov/products/analysis_monitoring/enso_advisory/ensodisc.shtml',
  PROBABILITIES_URL: 'https://www.cpc.ncep.noaa.gov/products/analysis_monitoring/enso/roni/probabilities/',
  IRI_PLUME_URL: 'https://iri.columbia.edu/our-expertise/climate/forecasts/enso/current/'
} as const;

export const SOURCE_NAME = 'NOAA CPC';
export const PSL_SOURCE_NAME = 'NOAA PSL';

export const COLLECTION = {
  INDEX_SERIES: 'enso_index_series',
  OUTLOOK: 'enso_outlook'
} as const;

export const SYNC_CONFIG: Record<EnsoSyncTask, { INTERVAL: string; TIMEZONE: string }> = {
  [EnsoSyncTask.INDICES]: {
    INTERVAL: '30 15 * * *',
    TIMEZONE: 'UTC'
  },
  [EnsoSyncTask.OUTLOOK]: {
    INTERVAL: '0 16 * * 4',
    TIMEZONE: 'UTC'
  }
};

export const PRIMARY_INDEX = EnsoIndex.RONI;

export const DEFAULT_INDICES: EnsoIndex[] = [EnsoIndex.RONI, EnsoIndex.ONI, EnsoIndex.NINO34_WEEKLY];

export const THRESHOLDS = {
  PHASE: 0.5,
  MODERATE: 1.0,
  STRONG: 1.5,
  VERY_STRONG: 2.0,
  ESTABLISHED_SEASONS: 5,
  TREND_TOLERANCE: 0.2,
  TREND_WEEKS: 4,
  MISSING_VALUE: 99,
  PROBABILITY_TOTAL: 100,
  PROBABILITY_TOLERANCE: 2
} as const;

export const STATUS_LOOKBACK = {
  SEASONS: 120,
  WEEKS: 5
} as const;

export const EPISODES_LIMIT = {
  DEFAULT: 30,
  MAX: 100
} as const;

export const ATMOSPHERIC_FILES: { index: EnsoIndex; endpoint: string }[] = [
  { index: EnsoIndex.SOI, endpoint: API_CONFIG.ENDPOINTS.SOI },
  { index: EnsoIndex.SOI_EQ, endpoint: API_CONFIG.ENDPOINTS.SOI_EQ },
  { index: EnsoIndex.TRADE_CPAC, endpoint: API_CONFIG.ENDPOINTS.TRADE_CPAC },
  { index: EnsoIndex.TRADE_EPAC, endpoint: API_CONFIG.ENDPOINTS.TRADE_EPAC },
  { index: EnsoIndex.TRADE_WPAC, endpoint: API_CONFIG.ENDPOINTS.TRADE_WPAC },
  { index: EnsoIndex.OLR, endpoint: API_CONFIG.ENDPOINTS.OLR },
  { index: EnsoIndex.U200, endpoint: API_CONFIG.ENDPOINTS.U200 }
];

export const STANDARDIZED_SECTION = 'STANDARDIZED';

export const AGREEMENT_INDICES: EnsoIndex[] = [EnsoIndex.ONI, EnsoIndex.MEI, EnsoIndex.NINO34_WEEKLY, EnsoIndex.SOI];

export const INVERTED_INDICES: EnsoIndex[] = [EnsoIndex.SOI];

export const MEI_BIMONTHLY_LABELS = ['DJ', 'JF', 'FM', 'MA', 'AM', 'MJ', 'JJ', 'JA', 'AS', 'SO', 'ON', 'ND'];

export const SEASON_CENTER_MONTH: Record<string, number> = {
  DJF: 1,
  JFM: 2,
  FMA: 3,
  MAM: 4,
  AMJ: 5,
  MJJ: 6,
  JJA: 7,
  JAS: 8,
  ASO: 9,
  SON: 10,
  OND: 11,
  NDJ: 12
};

export const MONTH_NUMBER: Record<string, number> = {
  JAN: 1,
  FEB: 2,
  MAR: 3,
  APR: 4,
  MAY: 5,
  JUN: 6,
  JUL: 7,
  AUG: 8,
  SEP: 9,
  OCT: 10,
  NOV: 11,
  DEC: 12
};

export const MONTH_LABELS = Object.keys(MONTH_NUMBER);

export const HTML_ENTITIES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  quot: '"',
  apos: '\'',
  lt: '<',
  gt: '>',
  deg: '°',
  ntilde: 'ñ',
  Ntilde: 'Ñ',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”'
};

export const WEEKLY_INDEX_ORDER: EnsoIndex[] = [
  EnsoIndex.NINO12_WEEKLY,
  EnsoIndex.NINO3_WEEKLY,
  EnsoIndex.NINO34_WEEKLY,
  EnsoIndex.NINO4_WEEKLY
];

export interface EnsoIndexPoint {
  index: EnsoIndex;
  frequency: EnsoFrequency;
  date: Date;
  label: string;
  value: number;
  total?: number;
  source: string;
  sourceUrl: string;
}

export interface EnsoValue {
  date: Date;
  label: string;
  value: number;
  total?: number;
}

export interface EnsoSeries {
  index: EnsoIndex;
  frequency: EnsoFrequency | null;
  source: string;
  sourceUrl: string | null;
  count: number;
  points: EnsoValue[];
}

export interface EnsoEpisode {
  phase: EnsoPhase;
  start: EnsoValue;
  end: EnsoValue;
  seasons: number;
  peak: EnsoValue;
  intensity: EnsoIntensity;
  established: boolean;
  ongoing: boolean;
}

export interface EnsoVote {
  index: EnsoIndex;
  value: number;
  phase: EnsoPhase;
  agrees: boolean;
}

export interface EnsoAgreement {
  agreeing: number;
  total: number;
  votes: EnsoVote[];
}

export interface EnsoStatus {
  phase: EnsoPhase;
  intensity: EnsoIntensity | null;
  established: boolean;
  trend: EnsoTrend | null;
  agreement: EnsoAgreement;
  officialStatus: EnsoAlertStatus | null;
  nextOutlookAt: Date | null;
  primaryIndex: EnsoIndex;
  episode: EnsoEpisode | null;
  latest: {
    roni: EnsoValue | null;
    oni: EnsoValue | null;
    nino34Weekly: EnsoValue | null;
    mei: EnsoValue | null;
    soi: EnsoValue | null;
  };
  source: string;
  sourceUrl: string;
  updatedAt: Date | null;
}

export interface EnsoProbability {
  season: string;
  date: Date;
  laNina: number;
  neutral: number;
  elNino: number;
}

export interface EnsoSourceLink {
  name: string;
  url: string;
}

export interface EnsoOutlookSnapshot {
  issuedAt: Date;
  alertStatus: string;
  synopsis: string;
  discussionText: string;
  nextIssue: Date | null;
  probabilitiesIssuedAt: Date;
  probabilities: EnsoProbability[];
  sources: EnsoSourceLink[];
}

export interface EnsoForecast extends EnsoOutlookSnapshot {
  officialStatus: EnsoAlertStatus | null;
  iriUrl: string;
  updatedAt: Date | null;
}

export interface OutlookSyncResult {
  issuedAt: Date;
  probabilities: number;
}

export interface GetSeriesOptions {
  from?: Date;
  to?: Date;
}

export type SourceSyncState = 'updated' | 'unchanged' | 'failed';

export interface SourceSyncResult {
  file: string;
  state: SourceSyncState;
  records: number;
  error?: string;
}

export interface SyncResult {
  upserted: number;
  modified: number;
  sources: SourceSyncResult[];
}

export interface TaskState {
  isSyncing: boolean;
  lastSyncTime: Date | null;
  lastError: string | null;
}

export interface TaskSyncStatus extends TaskState {
  interval: string;
}

export interface SyncStatus {
  isRunning: boolean;
  tasks: Record<EnsoSyncTask, TaskSyncStatus>;
}
