export const USERNAME = encodeURIComponent(process.env.DB_USERNAME!);
export const PASSWORD = encodeURIComponent(process.env.DB_PASSWORD!);
export const CLUSTER = 'cluster1.jjaidiu.mongodb.net';
export const OPTIONS = '?retryWrites=true&w=majority&appName=Cluster1';

export const DEFAULT_DB_NAME = 'football';

// MONGO_URI overrides the Atlas URI (e.g. a local Mongo container for development).
export const URI = process.env.MONGO_URI
  || `mongodb+srv://${USERNAME}:${PASSWORD}@${CLUSTER}/${DEFAULT_DB_NAME}${OPTIONS}`;

// Safety switch for local development: with REQUIRE_LOCAL_DB=1 the process
// refuses to start unless MONGO_URI points at a local Mongo (never Atlas).
const LOCAL_DB_URI = /^mongodb:\/\/(localhost|127\.0\.0\.1|mongo)(:\d+)?(\/|\?|$)/;
if (process.env.REQUIRE_LOCAL_DB === '1' && !(process.env.MONGO_URI && LOCAL_DB_URI.test(process.env.MONGO_URI))) {
  throw new Error('REQUIRE_LOCAL_DB=1 but MONGO_URI is not a local Mongo; refusing to start.');
}

export const GAMES_COLL_NAME = 'fixtures' as const;
export const LEAGUES_COLL_NAME = 'leagues' as const;
export const COUNTRIES_COLL_NAME = 'countries' as const;
export const TEAMS_COLL_NAME = 'teams' as const;
