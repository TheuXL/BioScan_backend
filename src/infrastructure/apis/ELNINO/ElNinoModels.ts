import mongoose, { Schema, Model, Document } from 'mongoose';
import {
  AlertGroup,
  AlertSeverity,
  API_USAGE_RETENTION_DAYS,
  ApiProvider,
  BrazilRegion,
  BrazilMapGrid,
  BrazilMapSeason,
  COLLECTION,
  EnsoAlert,
  EnsoFrequency,
  EnsoIndex,
  EnsoPlumeModel,
  EnsoProbability,
  EnsoSourceLink,
  NEWS_CONFIG,
  REGIONAL_CONFIG,
  RegionalMonth,
  RegionalPointForecast
} from './ElNinoTypes';

const SECONDS_PER_DAY = 86400;

export interface IEnsoIndexSeries extends Document {
  index: EnsoIndex;
  frequency: EnsoFrequency;
  date: Date;
  label: string;
  value: number;
  total?: number;
  source: string;
  sourceUrl: string;
  createdAt?: Date;
  updatedAt?: Date;
}

const ensoIndexSeriesSchema = new Schema<IEnsoIndexSeries>({
  index: {
    type: String,
    required: true,
    enum: Object.values(EnsoIndex)
  },
  frequency: {
    type: String,
    required: true,
    enum: Object.values(EnsoFrequency)
  },
  date: {
    type: Date,
    required: true
  },
  label: {
    type: String,
    required: true
  },
  value: {
    type: Number,
    required: true
  },
  total: {
    type: Number,
    required: false
  },
  source: {
    type: String,
    required: true
  },
  sourceUrl: {
    type: String,
    required: true
  }
}, {
  timestamps: true,
  collection: COLLECTION.INDEX_SERIES
});

ensoIndexSeriesSchema.index({ index: 1, date: 1 }, { unique: true });

export const EnsoIndexSeriesModel: Model<IEnsoIndexSeries> = mongoose.model<IEnsoIndexSeries>(
  'EnsoIndexSeries',
  ensoIndexSeriesSchema,
  COLLECTION.INDEX_SERIES
);

export interface IEnsoOutlook extends Document {
  issuedAt: Date;
  alertStatus: string;
  synopsis: string;
  discussionText: string;
  nextIssue: Date | null;
  probabilitiesIssuedAt: Date;
  probabilities: EnsoProbability[];
  sources: EnsoSourceLink[];
  createdAt?: Date;
  updatedAt?: Date;
}

const ensoProbabilitySchema = new Schema<EnsoProbability>({
  season: { type: String, required: true },
  date: { type: Date, required: true },
  laNina: { type: Number, required: true },
  neutral: { type: Number, required: true },
  elNino: { type: Number, required: true }
}, { _id: false });

const ensoSourceLinkSchema = new Schema<EnsoSourceLink>({
  name: { type: String, required: true },
  url: { type: String, required: true }
}, { _id: false });

const ensoOutlookSchema = new Schema<IEnsoOutlook>({
  issuedAt: {
    type: Date,
    required: true,
    unique: true
  },
  alertStatus: {
    type: String,
    required: true
  },
  synopsis: {
    type: String,
    required: true
  },
  discussionText: {
    type: String,
    required: true
  },
  nextIssue: {
    type: Date,
    default: null
  },
  probabilitiesIssuedAt: {
    type: Date,
    required: true
  },
  probabilities: {
    type: [ensoProbabilitySchema],
    required: true
  },
  sources: {
    type: [ensoSourceLinkSchema],
    required: true
  }
}, {
  timestamps: true,
  collection: COLLECTION.OUTLOOK
});

export const EnsoOutlookModel: Model<IEnsoOutlook> = mongoose.model<IEnsoOutlook>(
  'EnsoOutlook',
  ensoOutlookSchema,
  COLLECTION.OUTLOOK
);

export interface IEnsoRegionalOutlook extends Document {
  region: BrazilRegion;
  runDate: Date;
  months: RegionalMonth[];
  points: RegionalPointForecast[];
  source: string;
  sourceUrl: string;
  createdAt?: Date;
  updatedAt?: Date;
}

const regionalMonthSchema = new Schema<RegionalMonth>({
  month: { type: Date, required: true },
  precipitationAnomaly: { type: Number, default: null },
  temperatureAnomaly: { type: Number, default: null }
}, { _id: false });

const regionalPointSchema = new Schema<RegionalPointForecast>({
  name: { type: String, required: true },
  lat: { type: Number, required: true },
  lon: { type: Number, required: true },
  months: { type: [regionalMonthSchema], required: true }
}, { _id: false });

const ensoRegionalOutlookSchema = new Schema<IEnsoRegionalOutlook>({
  region: {
    type: String,
    required: true,
    enum: Object.values(BrazilRegion)
  },
  runDate: {
    type: Date,
    required: true
  },
  months: {
    type: [regionalMonthSchema],
    required: true
  },
  points: {
    type: [regionalPointSchema],
    required: true
  },
  source: {
    type: String,
    required: true
  },
  sourceUrl: {
    type: String,
    required: true
  }
}, {
  timestamps: true,
  collection: COLLECTION.REGIONAL_OUTLOOK
});

ensoRegionalOutlookSchema.index({ region: 1, runDate: 1 }, { unique: true });
ensoRegionalOutlookSchema.index(
  { runDate: 1 },
  { expireAfterSeconds: REGIONAL_CONFIG.RETENTION_DAYS * SECONDS_PER_DAY }
);

export const EnsoRegionalOutlookModel: Model<IEnsoRegionalOutlook> = mongoose.model<IEnsoRegionalOutlook>(
  'EnsoRegionalOutlook',
  ensoRegionalOutlookSchema,
  COLLECTION.REGIONAL_OUTLOOK
);

export interface IEnsoAlert extends Document, EnsoAlert {
  createdAt?: Date;
  updatedAt?: Date;
}

const ensoAlertSchema = new Schema<IEnsoAlert>({
  alertId: {
    type: Number,
    required: true,
    unique: true
  },
  event: {
    type: String,
    required: true
  },
  group: {
    type: String,
    required: true,
    enum: Object.values(AlertGroup)
  },
  severity: {
    type: String,
    required: true,
    enum: Object.values(AlertSeverity)
  },
  severityLevel: {
    type: Number,
    required: true
  },
  color: {
    type: String,
    required: true
  },
  start: {
    type: Date,
    required: true
  },
  end: {
    type: Date,
    required: true
  },
  states: {
    type: [String],
    required: true
  },
  regions: {
    type: [String],
    enum: Object.values(BrazilRegion),
    required: true
  },
  risks: {
    type: [String],
    required: true
  },
  instructions: {
    type: [String],
    required: true
  },
  geometry: {
    type: Schema.Types.Mixed,
    default: null
  },
  source: {
    type: String,
    required: true
  },
  fetchedAt: {
    type: Date,
    required: true
  },
  expiresAt: {
    type: Date,
    required: true
  }
}, {
  timestamps: true,
  collection: COLLECTION.ALERTS
});

ensoAlertSchema.index({ regions: 1, severityLevel: -1 });
ensoAlertSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const EnsoAlertModel: Model<IEnsoAlert> = mongoose.model<IEnsoAlert>(
  'EnsoAlert',
  ensoAlertSchema,
  COLLECTION.ALERTS
);

export interface IEnsoNews extends Document {
  link: string;
  title: string;
  sourceName: string;
  publishedAt: Date;
  fetchedAt: Date;
  description: string | null;
  imageUrl: string | null;
}

const ensoNewsSchema = new Schema<IEnsoNews>({
  link: {
    type: String,
    required: true
  },
  title: {
    type: String,
    required: true
  },
  sourceName: {
    type: String,
    required: true
  },
  publishedAt: {
    type: Date,
    required: true
  },
  fetchedAt: {
    type: Date,
    required: true
  },
  description: {
    type: String,
    default: null
  },
  imageUrl: {
    type: String,
    default: null
  }
}, {
  collection: COLLECTION.NEWS
});

ensoNewsSchema.index({ link: 1 }, { unique: true });
ensoNewsSchema.index({ publishedAt: -1 });
ensoNewsSchema.index(
  { publishedAt: 1 },
  { expireAfterSeconds: NEWS_CONFIG.RETENTION_DAYS * SECONDS_PER_DAY }
);

export const EnsoNewsModel: Model<IEnsoNews> = mongoose.model<IEnsoNews>(
  'EnsoNews',
  ensoNewsSchema,
  COLLECTION.NEWS
);

export interface IEnsoApiUsage extends Document {
  provider: ApiProvider;
  day: string;
  count: number;
  lastCallAt: Date;
}

const ensoApiUsageSchema = new Schema<IEnsoApiUsage>({
  provider: {
    type: String,
    required: true,
    enum: Object.values(ApiProvider)
  },
  day: {
    type: String,
    required: true
  },
  count: {
    type: Number,
    required: true,
    default: 0
  },
  lastCallAt: {
    type: Date,
    required: true
  }
}, {
  collection: COLLECTION.API_USAGE
});

ensoApiUsageSchema.index({ provider: 1, day: 1 }, { unique: true });
ensoApiUsageSchema.index(
  { lastCallAt: 1 },
  { expireAfterSeconds: API_USAGE_RETENTION_DAYS * SECONDS_PER_DAY }
);

export const EnsoApiUsageModel: Model<IEnsoApiUsage> = mongoose.model<IEnsoApiUsage>(
  'EnsoApiUsage',
  ensoApiUsageSchema,
  COLLECTION.API_USAGE
);

export interface IEnsoChartCache extends Document {
  key: 'plume' | 'brazil_maps';
  issuedAt: Date;
  source: EnsoSourceLink;
  license?: string;
  models?: EnsoPlumeModel[];
  seasons?: BrazilMapSeason[];
  maps?: BrazilMapGrid[];
  createdAt?: Date;
  updatedAt?: Date;
}

const ensoPlumePointSchema = new Schema({
  date: { type: Date, required: true },
  value: { type: Number, required: true }
}, { _id: false });

const ensoPlumeModelSchema = new Schema<EnsoPlumeModel>({
  id: { type: String, required: true },
  name: { type: String, required: true },
  points: { type: [ensoPlumePointSchema], required: true }
}, { _id: false });

const brazilMapSeasonSchema = new Schema<BrazilMapSeason>({
  season: { type: String, required: true },
  year: { type: Number, required: true },
  start: { type: Date, required: true }
}, { _id: false });

const brazilMapGridSchema = new Schema<BrazilMapGrid>({
  season: { type: String, required: true },
  year: { type: Number, required: true },
  start: { type: Date, required: true },
  variable: { type: String, required: true },
  unit: { type: String, required: true },
  lonStart: { type: Number, required: true },
  latStart: { type: Number, required: true },
  step: { type: Number, required: true },
  columns: { type: Number, required: true },
  rows: { type: Number, required: true },
  values: { type: [Schema.Types.Mixed], required: true }
}, { _id: false });

const ensoChartCacheSchema = new Schema<IEnsoChartCache>({
  key: { type: String, required: true, unique: true, enum: ['plume', 'brazil_maps'] },
  issuedAt: { type: Date, required: true },
  source: { type: ensoSourceLinkSchema, required: true },
  license: { type: String },
  models: { type: [ensoPlumeModelSchema] },
  seasons: { type: [brazilMapSeasonSchema] },
  maps: { type: [brazilMapGridSchema] }
}, {
  timestamps: true,
  collection: COLLECTION.CHARTS
});

export const EnsoChartCacheModel: Model<IEnsoChartCache> = mongoose.model<IEnsoChartCache>(
  'EnsoChartCache',
  ensoChartCacheSchema,
  COLLECTION.CHARTS
);
