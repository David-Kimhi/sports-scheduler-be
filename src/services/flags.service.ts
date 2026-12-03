import { readFileSync, writeFileSync, existsSync } from 'fs';
import path from 'path';
import { BASE_PATH } from '../config/index.js';
import { QuotaExceededError } from '../infra/sportsApi.js';

export class FlagsManager {
  private flagFile: string;
  
  constructor() {
    this.flagFile = path.join(BASE_PATH, 'data', 'flags.json');
  }

  private load(): Record<string, boolean> {
    if (!existsSync(this.flagFile)) return {};
    const raw = readFileSync(this.flagFile, 'utf-8');
    return JSON.parse(raw);
  }

  private save(flags: Record<string, boolean>) {
    writeFileSync(this.flagFile, JSON.stringify(flags, null, 2));
  }

  get(flagName: string): boolean | undefined {
    return this.load()[flagName];
  }

  set(flagName: string, value: boolean) {
    const flags = this.load();
    flags[flagName] = value;
    this.save(flags);
  }

  resetIfAllTrue(resetAlways: boolean = false) {
    const flags = this.load();
    if (Object.values(flags).every(v => v === true) || resetAlways) {
      Object.keys(flags).forEach(k => flags[k] = false);
      this.save(flags);
    }
  }

  /** Number of steps that failed in this process (all FlagsManager instances). */
  static failures = 0;

  /**
   * Runs `fn` unless its flag is already true. The flag is set to true only
   * when `fn` resolves; on failure the error is logged, the flag stays false
   * (so the next run retries it) and `false` is returned.
   */
  async runOnce<T extends any[]>(
    flagName: string,
    fn: (...args: T) => Promise<void>,
    ...args: T
  ): Promise<boolean> {
    let flag = this.get(flagName);
    if (flag === undefined) {
      this.set(flagName, false);
      flag = false;
    }

    if (flag) return true;

    try {
      await fn(...args);
    } catch (err: any) {
      // Out of API quota: every following step would fail too, so stop the run.
      if (err instanceof QuotaExceededError) throw err;
      FlagsManager.failures++;
      console.error(`[flags] step "${flagName}" failed, will retry next run: ${err?.message ?? err}`);
      return false;
    }

    this.set(flagName, true);
    return true;
  }
}
