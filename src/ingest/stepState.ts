import type { Collection, Db } from 'mongodb';
import { QuotaExceededError } from '../infra/sportsApi.js';
import { createLogger } from '../services/logger.service.js';
import { SCRAPER_MODULE, SPORT } from '../config/index.js';

const logger = createLogger(SCRAPER_MODULE, SPORT);

interface StepDoc {
  _id: string;      // step name, e.g. "fixtures_39_2026"
  done: boolean;
  updatedAt: Date;
  error?: string;
}

/**
 * Which scraper steps are done, stored in Mongo (`scraper_steps`) instead of a
 * flags.json file on the server's disk. A failed step stays "not done" and is
 * retried on the next run; finished steps are skipped until the next reset.
 */
export class StepState {
  /** Steps that failed in this process. */
  failures = 0;
  private done = new Map<string, boolean>();
  private pending: Array<{ name: string; done: boolean; error?: string }> = [];

  private constructor(private readonly col: Collection<StepDoc>) {}

  /**
   * Loads the state once. `resetAlways` (pro plan: everything is re-fetched every
   * night) or "all steps done" starts a fresh round.
   */
  static async load(db: Db, resetAlways: boolean): Promise<StepState> {
    const state = new StepState(db.collection<StepDoc>('scraper_steps'));
    const docs = await state.col.find({}).toArray();
    if (resetAlways || (docs.length > 0 && docs.every((d) => d.done))) {
      await state.col.updateMany({}, { $set: { done: false } });
    } else {
      for (const d of docs) state.done.set(d._id, d.done);
    }
    return state;
  }

  /** Runs `fn` unless the step is done. Returns false if it failed (error logged, retried next run). */
  async runOnce(name: string, fn: () => Promise<void>): Promise<boolean> {
    if (this.done.get(name)) return true;
    try {
      await fn();
    } catch (err: any) {
      // Out of API quota: every following step would fail too, so stop the run.
      if (err instanceof QuotaExceededError) {
        await this.flush();
        throw err;
      }
      this.failures++;
      logger.error(`[steps] "${name}" failed, will retry next run: ${err?.message ?? err}`);
      this.record(name, false, String(err?.message ?? err).slice(0, 500));
      return false;
    }
    this.done.set(name, true);
    this.record(name, true);
    return true;
  }

  /** Writes buffered step results (batched: ~2,500 steps a night). */
  async flush(): Promise<void> {
    if (this.pending.length === 0) return;
    const batch = this.pending.splice(0);
    await this.col.bulkWrite(
      batch.map((s) => ({
        updateOne: {
          filter: { _id: s.name },
          update: s.error
            ? { $set: { done: s.done, updatedAt: new Date(), error: s.error } }
            : { $set: { done: s.done, updatedAt: new Date() }, $unset: { error: '' } },
          upsert: true,
        },
      })),
      { ordered: false },
    );
  }

  private record(name: string, done: boolean, error?: string) {
    this.pending.push({ name, done, error });
    if (this.pending.length >= 100) void this.flush().catch((e) => logger.error(`[steps] save failed: ${e?.message ?? e}`));
  }
}
