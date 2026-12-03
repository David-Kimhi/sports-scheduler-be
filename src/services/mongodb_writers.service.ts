import os from 'os';
import type { BulkWriteResult, Collection, Document } from 'mongodb';
import { buildFilter } from '../utils/index.js';

/**
 * Upserts documents (replace if one with the same key exists, else insert),
 * stamping each with `ingestion_info`. `matchFields` is a comma-separated list
 * of field paths identifying a document, e.g. "fixture.id,league.season,league.id".
 */
export async function writeUpsert<T extends Document>(
  collection: Collection<T>,
  data: T[],
  matchFields: string,
  source?: string,
): Promise<BulkWriteResult> {
  const ops = data.map((doc) => {
    const replacement = {
      ...doc,
      ingestion_info: { fetched_at: new Date(), source: source ?? 'unknown', inserted_by: os.hostname() },
    };
    return { replaceOne: { filter: buildFilter(matchFields, doc), replacement, upsert: true } };
  });
  return collection.bulkWrite(ops as any);
}
