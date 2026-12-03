import { config } from '../infra/config.js';

export const DEFAULT_DB_NAME = 'football';

// Built and checked in infra/config.ts (MONGO_URI, or the Atlas credentials).
export const URI = config.MONGO_URI;

export const GAMES_COLL_NAME = 'fixtures' as const;
export const LEAGUES_COLL_NAME = 'leagues' as const;
export const COUNTRIES_COLL_NAME = 'countries' as const;
export const TEAMS_COLL_NAME = 'teams' as const;
