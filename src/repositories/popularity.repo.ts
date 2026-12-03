import type { Collection } from 'mongodb';
import type { EntityType } from '../domain/football.js';

interface PopularityDoc {
  _id: string; // `${type}:${entityId}`
  type: EntityType;
  entityId: string;
  count: number;
  updatedAt: Date;
  createdAt?: Date;
}

/** How often each country/league/team was picked as a filter (search_popularity). */
export class PopularityRepo {
  constructor(private readonly col: Collection<PopularityDoc>) {}

  /** The most-picked entities of a type, most popular first. */
  async top(type: EntityType, n = 500): Promise<Array<{ key: string; count: number }>> {
    const docs = await this.col.find({ type }).sort({ count: -1, _id: 1 }).limit(n).toArray();
    return docs.map((d) => ({ key: d.entityId, count: d.count }));
  }

  async increment(type: EntityType, entityId: string | number): Promise<void> {
    await this.col.updateOne(
      { _id: `${type}:${String(entityId)}` },
      {
        $inc: { count: 1 },
        $set: { updatedAt: new Date(), type, entityId: String(entityId) },
        $setOnInsert: { createdAt: new Date() },
      },
      { upsert: true },
    );
  }
}
