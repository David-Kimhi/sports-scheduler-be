import { Schema, type Model } from 'mongoose';
import { getMongooseDb } from '../infra/mongo.js';
import { ANALYTICS_DB } from '../config/index.js';

const SearchEventSchema = new Schema({
  ts: { type: Date, default: Date.now, expires: 60 * 60 * 24 * 30 }, // auto-delete after 30 days
  query: { type: String, trim: true },
  filters: [{ type: { type: String }, id: String, label: String }],
  // geo enrichment (from the client)
  city: String,
  country: String,
  countryCode: String,
  region: String,
  postcode: Schema.Types.Mixed,
  loc: {
    type: { type: String, enum: ['Point'], default: 'Point' },
    coordinates: { type: [Number], index: '2dsphere' }, // [lng, lat]
  },
  numOfRecords: { type: Number },
  elapsedMs: { type: Number },
  // server-enriched
  ip: String,
  ua: String,
  sessionId: String,
  userId: Schema.Types.ObjectId,
  stage: { type: String, enum: ['submit', 'typeahead'], required: true },
});

export type SearchEventInput = Record<string, unknown>;

/** Search events (analytics DB), via mongoose on the shared client. */
export class SearchEventRepo {
  constructor(private readonly model: Model<any>) {}

  static async create(): Promise<SearchEventRepo> {
    const conn = await getMongooseDb(ANALYTICS_DB);
    return new SearchEventRepo(conn.models.SearchEvent ?? conn.model('SearchEvent', SearchEventSchema));
  }

  async record(event: SearchEventInput): Promise<void> {
    await this.model.create(event);
  }
}
