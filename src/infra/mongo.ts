import {
  MongoClient,
  MongoNetworkError,
  MongoNotConnectedError,
  MongoServerSelectionError,
  MongoTopologyClosedError,
  type Db,
} from 'mongodb';
import mongoose, { type Connection } from 'mongoose';
import { config } from './config.js';

/**
 * One MongoClient per process, shared by the API, the scraper and the
 * mongoose-based analytics model. The driver keeps its own connection pool and
 * reconnects by itself, so nothing else should create a client.
 */
let client: MongoClient | null = null;
let connecting: Promise<MongoClient> | null = null;
let mongooseConn: Connection | null = null;

export function getClient(): Promise<MongoClient> {
  if (client) return Promise.resolve(client);
  if (!connecting) {
    const c = new MongoClient(config.MONGO_URI, {
      // Fail a request after 5s when the DB is unreachable (driver default: 30s).
      serverSelectionTimeoutMS: 5_000,
    });
    connecting = c.connect().then(
      () => {
        client = c;
        console.log('[mongo] connected');
        return c;
      },
      (err) => {
        connecting = null; // let the next call try again
        throw err;
      },
    );
  }
  return connecting;
}

export async function getDb(name: string): Promise<Db> {
  return (await getClient()).db(name);
}

/** A mongoose connection that reuses the shared client (no second pool). */
export async function getMongooseDb(name: string): Promise<Connection> {
  if (!mongooseConn) {
    mongooseConn = mongoose.createConnection().setClient(await getClient());
  }
  return mongooseConn.useDb(name, { useCache: true });
}

export async function closeMongo(): Promise<void> {
  const c = client ?? (connecting ? await connecting.catch(() => null) : null);
  client = null;
  connecting = null;
  mongooseConn = null;
  if (c) {
    await c.close();
    console.log('[mongo] disconnected');
  }
}

/** True for errors that mean "the database can't be reached right now". */
export function isMongoUnavailable(err: unknown): boolean {
  return (
    err instanceof MongoServerSelectionError ||
    err instanceof MongoNetworkError ||
    err instanceof MongoNotConnectedError ||
    err instanceof MongoTopologyClosedError
  );
}
