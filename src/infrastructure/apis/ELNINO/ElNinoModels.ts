import mongoose, { Schema, Model, Document } from 'mongoose';
import { COLLECTION, EnsoFrequency, EnsoIndex } from './ElNinoTypes';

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
