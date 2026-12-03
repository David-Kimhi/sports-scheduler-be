import runPhase2 from './src/scrapers/football/phase2.scraper.js';
import runPhase1 from './src/scrapers/football/phase1.scraper.js';
import runPhase3 from './src/scrapers/football/phase3.scraper.js';
import { ANALYTICS_DB, SCRAPER_LEAGUES, SPORT } from './src/config/index.js';
import { config } from './src/infra/config.js';
import { getDb, closeMongo } from './src/infra/mongo.js';
import { QuotaExceededError } from './src/infra/sportsApi.js';
import { FlagsManager } from './src/services/flags.service.js';

// Local runs must be limited, so a dev run can't burn the daily API quota.
if (config.REQUIRE_LOCAL_DB && !SCRAPER_LEAGUES) {
  throw new Error('Local scraper run without SCRAPER_LEAGUES; set e.g. SCRAPER_LEAGUES=39,140');
}
console.log(SCRAPER_LEAGUES
  ? `[scraper] limited to leagues: ${SCRAPER_LEAGUES.join(', ')}`
  : '[scraper] all leagues');

try {
  const db = await getDb(SPORT);
  const analyticsDb = await getDb(ANALYTICS_DB);

  await runPhase1(db);
  await runPhase2(db);
  await runPhase3(db, analyticsDb);

  if (FlagsManager.failures > 0) {
    console.error(`[scraper] finished with ${FlagsManager.failures} failed step(s); they will be retried next run`);
    process.exitCode = 1;
  }
} catch (err: any) {
  if (err instanceof QuotaExceededError) {
    console.error('[scraper] stopped: API request limit reached; unfinished steps will run next time');
  } else {
    console.error(`[scraper] stopped by an error: ${err?.stack ?? err}`);
  }
  process.exitCode = 1;
} finally {
  await closeMongo();
}
