import { z } from 'zod';

/**
 * The only place that reads process.env. Everything is checked once at startup,
 * so a missing or malformed setting fails immediately with a clear message
 * (never printing the values themselves).
 */
const LOCAL_DB_URI = /^mongodb:\/\/(localhost|127\.0\.0\.1|mongo)(:\d+)?(\/|\?|$)/;

const leagueIds = z
  .string()
  .trim()
  .regex(/^\d+(\s*,\s*\d+)*$/, 'expected comma-separated league ids, e.g. "39,140"')
  .transform((raw) => raw.split(',').map((s) => Number(s.trim())));

const schema = z
  .object({
    // Database: either a full MONGO_URI (local dev) or Atlas credentials (production).
    MONGO_URI: z.string().trim().min(1).optional(),
    DB_USERNAME: z.string().min(1).optional(),
    DB_PASSWORD: z.string().min(1).optional(),
    REQUIRE_LOCAL_DB: z.enum(['0', '1']).default('0'),

    SPORT: z.string().default('football'),
    PORT: z.coerce.number().int().positive().default(3000),
    LOG_LEVEL: z.string().default('info'),

    // Sports API (only the scraper needs the key).
    APIFOOTBALL_API_KEY: z.string().min(1).optional(),
    API_PLAN: z.enum(['FREE', 'PRO']).optional(),
    SCRAPER_LEAGUES: z.preprocess((v) => (v === '' ? undefined : v), leagueIds.optional()),
  })
  .superRefine((env, ctx) => {
    if (!env.MONGO_URI && !(env.DB_USERNAME && env.DB_PASSWORD)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'set MONGO_URI, or DB_USERNAME and DB_PASSWORD' });
    }
    // Safety switch for local development: never let a dev process reach Atlas.
    if (env.REQUIRE_LOCAL_DB === '1' && !(env.MONGO_URI && LOCAL_DB_URI.test(env.MONGO_URI))) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['MONGO_URI'],
        message: 'REQUIRE_LOCAL_DB=1 but MONGO_URI is not a local Mongo; refusing to start',
      });
    }
  });

const ATLAS_CLUSTER = 'cluster1.jjaidiu.mongodb.net';
const ATLAS_OPTIONS = '?retryWrites=true&w=majority&appName=Cluster1';

function load() {
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const problems = parsed.error.issues
      .map((i) => `  - ${i.path.join('.') || 'env'}: ${i.message}`)
      .join('\n');
    throw new Error(`Invalid configuration:\n${problems}`);
  }
  // Credentials are folded into MONGO_URI and not kept as separate fields.
  const { DB_USERNAME, DB_PASSWORD, ...env } = parsed.data;
  const e = encodeURIComponent;
  return {
    ...env,
    MONGO_URI:
      env.MONGO_URI ??
      `mongodb+srv://${e(DB_USERNAME!)}:${e(DB_PASSWORD!)}@${ATLAS_CLUSTER}/football${ATLAS_OPTIONS}`,
    REQUIRE_LOCAL_DB: env.REQUIRE_LOCAL_DB === '1',
    SCRAPER_LEAGUES: env.SCRAPER_LEAGUES ?? null,
  };
}

export const config = load();
export type Config = typeof config;
