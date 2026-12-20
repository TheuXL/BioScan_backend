export enum EnsoIndex {
  RONI = 'roni',
  ONI = 'oni',
  NINO12_WEEKLY = 'nino12_weekly',
  NINO3_WEEKLY = 'nino3_weekly',
  NINO34_WEEKLY = 'nino34_weekly',
  NINO4_WEEKLY = 'nino4_weekly'
}

export enum EnsoFrequency {
  SEASONAL = 'seasonal',
  WEEKLY = 'weekly'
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
    WEEKLY_SST: '/wksst9120.for'
  }
} as const;

export const SOURCE_NAME = 'NOAA CPC';

export const COLLECTION = {
  INDEX_SERIES: 'enso_index_series'
} as const;

export const SYNC_CONFIG = {
  INTERVAL: '30 15 * * *',
  TIMEZONE: 'UTC'
} as const;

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
  MISSING_VALUE: 99
} as const;

export const STATUS_LOOKBACK = {
  SEASONS: 120,
  WEEKS: 5
} as const;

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
  start: EnsoValue;
  seasons: number;
  peak: EnsoValue;
}

export interface EnsoStatus {
  phase: EnsoPhase;
  intensity: EnsoIntensity | null;
  established: boolean;
  trend: EnsoTrend | null;
  primaryIndex: EnsoIndex;
  episode: EnsoEpisode | null;
  latest: {
    roni: EnsoValue | null;
    oni: EnsoValue | null;
    nino34Weekly: EnsoValue | null;
  };
  source: string;
  sourceUrl: string;
  updatedAt: Date | null;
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

export interface SyncStatus {
  isRunning: boolean;
  isSyncing: boolean;
  lastSyncTime: Date | null;
  lastError: string | null;
  interval: string;
}
