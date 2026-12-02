import { MongoClient, type Document, type WithId} from 'mongodb';
import { URI, SPORT } from '../config/index.js';
import { createLogger } from './logger.service.js';

const logger = createLogger('MongoDB', SPORT)

const client = new MongoClient(URI);

/**
 * Fetches every document of a collection.
 * Throws on failure so callers (and FlagsManager.runOnce) see the error
 * instead of treating an empty result as success.
 */
export async function fetchCollection(db_name: string, collection_name: string): Promise<WithId<Document>[]> {
    try {
        await client.connect();
        const db = client.db(db_name);
        const collection = db.collection(collection_name);
        const data = await collection.find({}).toArray();
        logger.info(`Fetched ${data.length} documents from ${db_name}.${collection_name}`)
        return data
    } catch (err: any) {
        // Never log credentials or the connection string here.
        logger.error(`Failed to fetch ${db_name}.${collection_name}: ${err?.message ?? err}`);
        throw err;
    } finally {
        await client.close();
    }
}
