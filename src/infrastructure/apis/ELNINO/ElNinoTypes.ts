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
  OUTLOOK = 'outlook',
  REGIONAL = 'regional',
  ALERTS = 'alerts',
  NEWS = 'news',
  CHARTS = 'charts'
}

export enum BrazilRegion {
  NORTH = 'north',
  NORTHEAST = 'northeast',
  MIDWEST = 'midwest',
  SOUTHEAST = 'southeast',
  SOUTH = 'south'
}

export enum ClimateSeason {
  DJF = 'DJF',
  MAM = 'MAM',
  JJA = 'JJA',
  SON = 'SON'
}

export enum ImpactLevel {
  ABOVE = 'above',
  BELOW = 'below',
  NORMAL = 'normal',
  IRREGULAR = 'irregular'
}

export enum ImpactRisk {
  DROUGHT = 'drought',
  LOW_RIVERS = 'low_rivers',
  FIRE = 'fire',
  SMOKE = 'smoke',
  HEAT = 'heat',
  HEAVY_RAIN = 'heavy_rain',
  FLOOD = 'flood'
}

export enum ForecastAgreement {
  CONFIRMS = 'confirms',
  DIVERGES = 'diverges',
  NEUTRAL = 'neutral'
}

export enum AlertGroup {
  RAIN = 'rain',
  DRY = 'dry',
  OTHER = 'other'
}

export enum AlertSeverity {
  POTENTIAL_DANGER = 'potential_danger',
  DANGER = 'danger',
  GREAT_DANGER = 'great_danger'
}

export enum ApiProvider {
  OPEN_METEO = 'open_meteo',
  GNEWS = 'gnews'
}

export enum SignalStatus {
  OK = 'ok',
  UNAVAILABLE = 'unavailable'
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
  OUTLOOK: 'enso_outlook',
  REGIONAL_OUTLOOK: 'enso_regional_outlook',
  ALERTS: 'enso_alert_cache',
  NEWS: 'enso_news_cache',
  API_USAGE: 'enso_api_usage',
  CHARTS: 'enso_chart_cache'
} as const;

export const SYNC_CONFIG: Record<EnsoSyncTask, { INTERVAL: string; TIMEZONE: string }> = {
  [EnsoSyncTask.INDICES]: {
    INTERVAL: '30 15 * * *',
    TIMEZONE: 'UTC'
  },
  [EnsoSyncTask.OUTLOOK]: {
    INTERVAL: '0 16 * * 4',
    TIMEZONE: 'UTC'
  },
  [EnsoSyncTask.REGIONAL]: {
    INTERVAL: '0 7 * * *',
    TIMEZONE: 'UTC'
  },
  [EnsoSyncTask.ALERTS]: {
    INTERVAL: '*/30 * * * *',
    TIMEZONE: 'UTC'
  },
  [EnsoSyncTask.NEWS]: {
    INTERVAL: '*/30 * * * *',
    TIMEZONE: 'UTC'
  },
  [EnsoSyncTask.CHARTS]: {
    INTERVAL: '20 8 * * *',
    TIMEZONE: 'UTC'
  }
};

export const API_BUDGET: Record<ApiProvider, { DAILY_LIMIT: number; DAILY_BUDGET: number }> = {
  [ApiProvider.OPEN_METEO]: {
    DAILY_LIMIT: 10000,
    DAILY_BUDGET: 8000
  },
  [ApiProvider.GNEWS]: {
    DAILY_LIMIT: 100,
    DAILY_BUDGET: 80
  }
};

export const API_USAGE_RETENTION_DAYS = 7;

export const REGIONAL_CONFIG = {
  VARIABLES: 'precipitation_anomaly,temperature_2m_anomaly',
  FORECAST_DAYS: 183,
  DAYS_PER_CALL: 14,
  OUTLOOK_MONTHS: 3,
  RAIN_TOLERANCE_MM: 10,
  RETENTION_DAYS: 90,
  SOURCE_NAME: 'Open-Meteo (ECMWF SEAS5)',
  SOURCE_URL: 'https://open-meteo.com/en/docs/seasonal-forecast-api',
  ATTRIBUTION_URL: 'https://open-meteo.com/',
  LICENSE: 'CC BY 4.0'
} as const;

export const INMET_CONFIG = {
  ALERTS_URL: 'https://apiprevmet3.inmet.gov.br/avisos/ativos',
  PORTAL_URL: 'https://alertas2.inmet.gov.br/',
  SOURCE_NAME: 'INMET',
  TIMEOUT_MS: 10000,
  RETRY_DELAYS_MS: [1000, 3000, 9000],
  STALE_MINUTES: 90,
  EXPIRY_GRACE_DAYS: 1,
  UTC_OFFSET: '-03:00'
} as const;

export const EONET_CONFIG = {
  DAYS: 30,
  CATEGORY_IDS: [6, 7, 8, 9, 10, 14, 18],
  SOURCE_NAME: 'NASA EONET',
  SOURCE_URL: 'https://eonet.gsfc.nasa.gov/'
} as const;

export const GISTEMP_SOURCE_NAME = 'NASA GISTEMP';

export const CEMADEN_URL = 'http://mapainterativo.cemaden.gov.br/';

export const CPTEC_URL = 'https://clima.cptec.inpe.br/';

export const CHART_CONFIG = {
  NMME_BASE: 'https://ftp.cpc.ncep.noaa.gov/NMME/realtime_anom/ENSMEAN/',
  CPTEC_BASE: 'https://sftp.cptec.inpe.br/clima/MultiModelo/binctl/',
  NMME_SOURCE: 'NOAA CPC NMME',
  CPTEC_SOURCE: 'CPTEC/INPE multimodelo',
  CPTEC_LICENSE: 'CC BY-ND 3.0',
  NINO34_BOX: { latMin: -5, latMax: 5, lonMin: 190, lonMax: 240 },
  SEASONS: ['DJF', 'JFM', 'FMA', 'MAM', 'AMJ', 'MJJ', 'JJA', 'JAS', 'ASO', 'SON', 'OND', 'NDJ'],
  MONTHS: ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'],
  LOOKBACK_MONTHS: 2,
  LOOKAHEAD_MONTHS: 8,
  VARIABLES: ['precipitation', 'temperature']
} as const;

export type BrazilMapVariable = typeof CHART_CONFIG.VARIABLES[number];

export const NEWS_CONFIG = {
  GNEWS_URL: 'https://gnews.io/api/v4/search',
  GNEWS_QUERY: '"El Niño" OR "La Niña"',
  GNEWS_LANG: 'pt',
  GNEWS_COUNTRY: 'br',
  GNEWS_MAX: 10,
  GNEWS_SOURCE_NAME: 'GNews',
  GNEWS_SOURCE_URL: 'https://gnews.io/',
  RSS_FEEDS: [
    {
      name: 'Agência Brasil',
      url: 'https://agenciabrasil.ebc.com.br/rss/meio-ambiente/feed.xml',
      sourceUrl: 'https://agenciabrasil.ebc.com.br/'
    },
    {
      name: 'Agência Brasil',
      url: 'https://agenciabrasil.ebc.com.br/rss/ultimasnoticias/feed.xml',
      sourceUrl: 'https://agenciabrasil.ebc.com.br/'
    }
  ],
  KEYWORDS: ['el nino', 'la nina', 'enso'],
  LIMIT: { DEFAULT: 20, MIN: 1, MAX: 30 },
  EXCERPT_MAX: 220,
  CACHE_LIMIT: 30,
  RETENTION_DAYS: 30,
  STALE_MINUTES: 90,
  STARTUP_FRESH_MINUTES: 30,
  TIMEOUT_MS: 15000
} as const;

export const SIGNALS_DAYS = {
  DEFAULT: 7,
  MIN: 1,
  MAX: 10
} as const;

export type Bbox = [number, number, number, number];

export interface RegionPoint {
  name: string;
  lat: number;
  lon: number;
}

export const BRAZIL_BBOX: Bbox = [-74, -33.8, -34.8, 5.3];

export const BRAZIL_REGION_BBOXES: Record<BrazilRegion, Bbox> = {
  [BrazilRegion.NORTH]: [-74, -13.7, -46, 5.3],
  [BrazilRegion.NORTHEAST]: [-48.8, -18.4, -34.8, -1],
  [BrazilRegion.MIDWEST]: [-61.7, -24.1, -45.9, -7.3],
  [BrazilRegion.SOUTHEAST]: [-53.2, -25.4, -39.6, -14.2],
  [BrazilRegion.SOUTH]: [-57.7, -33.8, -48, -22.5]
};

export const BRAZIL_REGION_PRIORITY: BrazilRegion[] = [
  BrazilRegion.SOUTH,
  BrazilRegion.SOUTHEAST,
  BrazilRegion.NORTHEAST,
  BrazilRegion.MIDWEST,
  BrazilRegion.NORTH
];

export const BRAZIL_REGION_POINTS: Record<BrazilRegion, RegionPoint[]> = {
  [BrazilRegion.NORTH]: [
    { name: 'Manaus', lat: -3.1, lon: -60.02 },
    { name: 'Belém', lat: -1.46, lon: -48.5 },
    { name: 'Porto Velho', lat: -8.76, lon: -63.9 }
  ],
  [BrazilRegion.NORTHEAST]: [
    { name: 'Fortaleza', lat: -3.73, lon: -38.52 },
    { name: 'Petrolina', lat: -9.39, lon: -40.5 },
    { name: 'Salvador', lat: -12.97, lon: -38.5 }
  ],
  [BrazilRegion.MIDWEST]: [
    { name: 'Brasília', lat: -15.79, lon: -47.88 },
    { name: 'Cuiabá', lat: -15.6, lon: -56.1 }
  ],
  [BrazilRegion.SOUTHEAST]: [
    { name: 'São Paulo', lat: -23.55, lon: -46.63 },
    { name: 'Belo Horizonte', lat: -19.92, lon: -43.94 },
    { name: 'Rio de Janeiro', lat: -22.91, lon: -43.17 }
  ],
  [BrazilRegion.SOUTH]: [
    { name: 'Porto Alegre', lat: -30.03, lon: -51.23 },
    { name: 'Curitiba', lat: -25.43, lon: -49.27 },
    { name: 'Florianópolis', lat: -27.6, lon: -48.55 }
  ]
};

export const REGION_BY_NAME: Record<string, BrazilRegion> = {
  norte: BrazilRegion.NORTH,
  nordeste: BrazilRegion.NORTHEAST,
  'centro-oeste': BrazilRegion.MIDWEST,
  sudeste: BrazilRegion.SOUTHEAST,
  sul: BrazilRegion.SOUTH
};

export const UF_BY_STATE_NAME: Record<string, string> = {
  acre: 'AC',
  alagoas: 'AL',
  amapa: 'AP',
  amazonas: 'AM',
  bahia: 'BA',
  ceara: 'CE',
  'distrito federal': 'DF',
  'espirito santo': 'ES',
  goias: 'GO',
  maranhao: 'MA',
  'mato grosso': 'MT',
  'mato grosso do sul': 'MS',
  'minas gerais': 'MG',
  para: 'PA',
  paraiba: 'PB',
  parana: 'PR',
  pernambuco: 'PE',
  piaui: 'PI',
  'rio de janeiro': 'RJ',
  'rio grande do norte': 'RN',
  'rio grande do sul': 'RS',
  rondonia: 'RO',
  roraima: 'RR',
  'santa catarina': 'SC',
  'sao paulo': 'SP',
  sergipe: 'SE',
  tocantins: 'TO'
};

export const VALID_UFS: string[] = Object.values(UF_BY_STATE_NAME);

export const ALERT_SEVERITY_BY_NAME: Record<string, AlertSeverity> = {
  'perigo potencial': AlertSeverity.POTENTIAL_DANGER,
  perigo: AlertSeverity.DANGER,
  'grande perigo': AlertSeverity.GREAT_DANGER
};

export const ALERT_SEVERITY_LEVEL: Record<AlertSeverity, number> = {
  [AlertSeverity.POTENTIAL_DANGER]: 1,
  [AlertSeverity.DANGER]: 2,
  [AlertSeverity.GREAT_DANGER]: 3
};

export const ALERT_GROUP_KEYWORDS: Record<AlertGroup.RAIN | AlertGroup.DRY, string[]> = {
  [AlertGroup.RAIN]: ['chuva', 'tempestade', 'acumulado', 'granizo'],
  [AlertGroup.DRY]: ['umidade', 'calor', 'seca', 'estiagem']
};

export const SEASON_BY_MONTH: ClimateSeason[] = [
  ClimateSeason.DJF,
  ClimateSeason.DJF,
  ClimateSeason.MAM,
  ClimateSeason.MAM,
  ClimateSeason.MAM,
  ClimateSeason.JJA,
  ClimateSeason.JJA,
  ClimateSeason.JJA,
  ClimateSeason.SON,
  ClimateSeason.SON,
  ClimateSeason.SON,
  ClimateSeason.DJF
];

export interface BrazilImpactRule {
  phase: EnsoPhase;
  region: BrazilRegion;
  seasons: ClimateSeason[];
  rain: ImpactLevel;
  temperature: ImpactLevel;
  risks: ImpactRisk[];
  suggestedLayers: string[];
}

export const FIRE_LAYER_ID = 'incendio-nasa';
export const EVENTS_LAYER_ID = 'eventos-naturais';

export const BRAZIL_IMPACT_RULES: BrazilImpactRule[] = [
  {
    phase: EnsoPhase.EL_NINO,
    region: BrazilRegion.NORTH,
    seasons: [ClimateSeason.SON, ClimateSeason.DJF, ClimateSeason.MAM],
    rain: ImpactLevel.BELOW,
    temperature: ImpactLevel.ABOVE,
    risks: [ImpactRisk.DROUGHT, ImpactRisk.LOW_RIVERS, ImpactRisk.FIRE, ImpactRisk.SMOKE],
    suggestedLayers: [FIRE_LAYER_ID, EVENTS_LAYER_ID]
  },
  {
    phase: EnsoPhase.EL_NINO,
    region: BrazilRegion.NORTHEAST,
    seasons: [ClimateSeason.DJF, ClimateSeason.MAM],
    rain: ImpactLevel.BELOW,
    temperature: ImpactLevel.ABOVE,
    risks: [ImpactRisk.DROUGHT, ImpactRisk.HEAT],
    suggestedLayers: [FIRE_LAYER_ID]
  },
  {
    phase: EnsoPhase.EL_NINO,
    region: BrazilRegion.MIDWEST,
    seasons: [ClimateSeason.SON, ClimateSeason.DJF],
    rain: ImpactLevel.IRREGULAR,
    temperature: ImpactLevel.ABOVE,
    risks: [ImpactRisk.HEAT, ImpactRisk.FIRE],
    suggestedLayers: [FIRE_LAYER_ID]
  },
  {
    phase: EnsoPhase.EL_NINO,
    region: BrazilRegion.SOUTHEAST,
    seasons: [ClimateSeason.SON, ClimateSeason.DJF],
    rain: ImpactLevel.IRREGULAR,
    temperature: ImpactLevel.ABOVE,
    risks: [ImpactRisk.HEAT],
    suggestedLayers: [FIRE_LAYER_ID]
  },
  {
    phase: EnsoPhase.EL_NINO,
    region: BrazilRegion.SOUTH,
    seasons: [ClimateSeason.MAM, ClimateSeason.JJA, ClimateSeason.SON],
    rain: ImpactLevel.ABOVE,
    temperature: ImpactLevel.ABOVE,
    risks: [ImpactRisk.HEAVY_RAIN, ImpactRisk.FLOOD],
    suggestedLayers: [EVENTS_LAYER_ID]
  },
  {
    phase: EnsoPhase.LA_NINA,
    region: BrazilRegion.NORTH,
    seasons: [ClimateSeason.DJF, ClimateSeason.MAM],
    rain: ImpactLevel.ABOVE,
    temperature: ImpactLevel.NORMAL,
    risks: [ImpactRisk.HEAVY_RAIN, ImpactRisk.FLOOD],
    suggestedLayers: [EVENTS_LAYER_ID]
  },
  {
    phase: EnsoPhase.LA_NINA,
    region: BrazilRegion.NORTHEAST,
    seasons: [ClimateSeason.MAM],
    rain: ImpactLevel.ABOVE,
    temperature: ImpactLevel.NORMAL,
    risks: [ImpactRisk.HEAVY_RAIN, ImpactRisk.FLOOD],
    suggestedLayers: [EVENTS_LAYER_ID]
  },
  {
    phase: EnsoPhase.LA_NINA,
    region: BrazilRegion.MIDWEST,
    seasons: [ClimateSeason.SON, ClimateSeason.DJF],
    rain: ImpactLevel.IRREGULAR,
    temperature: ImpactLevel.NORMAL,
    risks: [ImpactRisk.FIRE],
    suggestedLayers: [FIRE_LAYER_ID]
  },
  {
    phase: EnsoPhase.LA_NINA,
    region: BrazilRegion.SOUTHEAST,
    seasons: [ClimateSeason.JJA],
    rain: ImpactLevel.IRREGULAR,
    temperature: ImpactLevel.BELOW,
    risks: [ImpactRisk.DROUGHT],
    suggestedLayers: [FIRE_LAYER_ID]
  },
  {
    phase: EnsoPhase.LA_NINA,
    region: BrazilRegion.SOUTH,
    seasons: [ClimateSeason.SON, ClimateSeason.DJF, ClimateSeason.MAM],
    rain: ImpactLevel.BELOW,
    temperature: ImpactLevel.NORMAL,
    risks: [ImpactRisk.DROUGHT, ImpactRisk.FIRE],
    suggestedLayers: [FIRE_LAYER_ID, EVENTS_LAYER_ID]
  }
];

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

export interface EnsoPlumePoint {
  date: Date;
  value: number;
}

export interface EnsoPlumeModel {
  id: string;
  name: string;
  points: EnsoPlumePoint[];
}

export interface EnsoPlume {
  issuedAt: Date;
  source: EnsoSourceLink;
  models: EnsoPlumeModel[];
  updatedAt: Date | null;
}

export interface BrazilMapSeason {
  season: string;
  year: number;
  start: Date;
}

export interface BrazilMapGrid {
  season: string;
  year: number;
  start: Date;
  variable: BrazilMapVariable;
  unit: 'mm' | 'C';
  lonStart: number;
  latStart: number;
  step: number;
  columns: number;
  rows: number;
  values: Array<number | null>;
}

export interface BrazilMapsResponse {
  source: EnsoSourceLink & { license: string };
  updatedAt: Date | null;
  seasons: BrazilMapSeason[];
  map: BrazilMapGrid | null;
}

export interface ChartsSyncResult {
  skipped: boolean;
  plumeModels: number;
  maps: number;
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

export interface ApiBudgetStatus {
  usedToday: number;
  dailyBudget: number;
  dailyLimit: number;
  budgetExhausted: boolean;
}

export interface SyncStatus {
  isRunning: boolean;
  tasks: Record<EnsoSyncTask, TaskSyncStatus>;
  budgets: Record<ApiProvider, ApiBudgetStatus>;
}

export interface SyncTaskOptions {
  force: boolean;
}

export interface EnsoNewsItem {
  title: string;
  sourceName: string;
  publishedAt: Date;
  link: string;
  description: string | null;
  imageUrl: string | null;
}

export interface EnsoNewsResponse {
  count: number;
  limit: number;
  stale: boolean;
  fetchedAt: Date | null;
  source: string;
  sourceUrl: string;
  items: EnsoNewsItem[];
}

export interface NewsSyncResult {
  skipped: boolean;
  upserted: number;
  sources: SourceSyncResult[];
}

export interface RegionalMonth {
  month: Date;
  precipitationAnomaly: number | null;
  temperatureAnomaly: number | null;
}

export interface RegionalPointForecast extends RegionPoint {
  months: RegionalMonth[];
}

export interface RegionalSyncResult {
  runDate: Date;
  skipped: boolean;
  regions: number;
  points: number;
  apiCalls: number;
}

export interface EnsoAlert {
  alertId: number;
  event: string;
  group: AlertGroup;
  severity: AlertSeverity;
  severityLevel: number;
  color: string;
  start: Date;
  end: Date;
  states: string[];
  regions: BrazilRegion[];
  risks: string[];
  instructions: string[];
  geometry: Record<string, unknown> | null;
  source: string;
  fetchedAt: Date;
  expiresAt: Date;
}

export type EnsoAlertSummary = Omit<EnsoAlert, 'geometry' | 'expiresAt'> & { active: boolean };

export interface AlertFilters {
  region?: BrazilRegion;
  uf?: string;
  severity?: AlertSeverity;
  group?: AlertGroup;
}

export interface EnsoAlertsResponse {
  count: number;
  stale: boolean;
  fetchedAt: Date | null;
  source: string;
  sourceUrl: string;
  cemadenUrl: string;
  alerts: EnsoAlertSummary[];
}

export interface EnsoAlertGeometryFeature {
  type: 'Feature';
  geometry: Record<string, unknown>;
  properties: {
    alertId: number;
    event: string;
    severity: AlertSeverity;
    severityLevel: number;
    color: string;
    start: Date;
    end: Date;
    states: string[];
    regions: BrazilRegion[];
    active: boolean;
  };
}

export interface EnsoAlertGeometryResponse {
  type: 'FeatureCollection';
  count: number;
  stale: boolean;
  fetchedAt: Date | null;
  source: string;
  sourceUrl: string;
  features: EnsoAlertGeometryFeature[];
}

export interface EonetSignalEvent {
  id: string;
  title: string;
  categories: string[];
  date: Date;
  lat: number;
  lon: number;
  region: BrazilRegion | null;
  link: string;
}

export interface AlertsSyncResult {
  alerts: number;
  removed: number;
  events: number;
}

export interface RegionForecast {
  runDate: Date;
  months: RegionalMonth[];
  meanPrecipitationAnomaly: number | null;
  meanTemperatureAnomaly: number | null;
}

export interface RegionPattern {
  rain: ImpactLevel;
  temperature: ImpactLevel;
  risks: ImpactRisk[];
  suggestedLayers: string[];
  inSeason: boolean;
}

export interface RegionOutlook {
  region: BrazilRegion;
  bbox: Bbox;
  pattern: RegionPattern | null;
  forecast: RegionForecast | null;
  agreement: ForecastAgreement;
  alerts: {
    active: number;
    maxSeverity: AlertSeverity | null;
  };
}

export interface BrazilOutlook {
  phase: EnsoPhase;
  intensity: EnsoIntensity | null;
  season: ClimateSeason;
  regions: RegionOutlook[];
  sources: EnsoSourceLink[];
  attribution: { name: string; url: string; license: string };
  updatedAt: Date | null;
}

export interface RegionCount {
  region: BrazilRegion;
  count: number;
}

export interface EnsoSignals {
  days: number;
  fires: {
    status: SignalStatus;
    total: number;
    byRegion: RegionCount[];
    latestDate: string | null;
    source: string;
  };
  events: {
    status: SignalStatus;
    total: number;
    byRegion: RegionCount[];
    items: EonetSignalEvent[];
    fetchedAt: Date | null;
    source: string;
    sourceUrl: string;
  };
  alerts: {
    total: number;
    byRegion: RegionCount[];
    bySeverity: { severity: AlertSeverity; count: number }[];
    stale: boolean;
    fetchedAt: Date | null;
  };
  globalTemperature: {
    year: number;
    month: string;
    anomaly: number;
    source: string;
  } | null;
}
