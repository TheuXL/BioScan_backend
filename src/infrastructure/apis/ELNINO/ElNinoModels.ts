import mongoose, { Schema, Model, Document } from 'mongoose';
import { COLLECTION, EnsoFrequency, EnsoIndex, EnsoProbability, EnsoSourceLink } from './ElNinoTypes';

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
