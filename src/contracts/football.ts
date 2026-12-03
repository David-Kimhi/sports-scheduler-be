import { z } from 'zod';

/**
 * Contracts: the shape of every football API request (zod, validated by the
 * routes) and response (types). Kept free of server code so the website can
 * share this file once both live in one repo.
 */

export const DEFAULT_LIMIT = 20;
export const MAX_LIMIT = 100;

const limit = z.coerce.number().int().min(1).max(MAX_LIMIT).default(DEFAULT_LIMIT);
const date = z.coerce.date();

/** "true"/"1" → true, "false"/"0"/missing → false (z.coerce.boolean turned "false" into true). */
const flag = z.preprocess((v) => {
  if (v === undefined || v === 'false' || v === '0' || v === false) return false;
  if (v === 'true' || v === '1' || v === true) return true;
  return v;
}, z.boolean());

/** `?x=1` or `?x=1&x=2` → array; missing → []. */
const oneOrMany = <T extends z.ZodTypeAny>(item: T) =>
  z.preprocess((v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]), z.array(item));

/** Search text: trimmed and capped; matched literally (never as a regex). */
const searchText = z.string().trim().max(100).default('');

// ── Requests ────────────────────────────────────────────────────────────────

export const gamesQuery = z.object({
  sort: z.enum(['date', 'name']).default('date'),
  direction: z.enum(['asc', 'desc']).default('desc'),
  limit,
  word: searchText,
  field: z.enum(['name', 'league', 'country', 'home', 'away']).default('name'),
  /** Defaults to now: only upcoming games unless a range is given. */
  from: date.optional(),
  to: date.optional(),
  /** Paging cursor (sort=date only): the `date` of the last game of the previous page… */
  after: date.optional(),
  /** …and its `id`, so games sharing that kick-off time are not skipped. */
  afterId: z.coerce.number().int().optional(),
});
export type GamesQuery = z.infer<typeof gamesQuery>;

export const leaguesQuery = z.object({
  word: z.string().trim().max(100).optional(),
  field: z.enum(['name', 'country']).default('name'),
  limit,
});
export type LeaguesQuery = z.infer<typeof leaguesQuery>;

export const teamsQuery = z.object({
  /** Omitted = the latest season in the database. */
  season: z.coerce.number().int().optional(),
});
export type TeamsQuery = z.infer<typeof teamsQuery>;

export const searchQuery = z.object({
  word: searchText,
  limit,
  /** Country codes, e.g. "GB-ENG". */
  country: oneOrMany(z.string().trim().min(1)),
  league: oneOrMany(z.coerce.number().int()),
  team: oneOrMany(z.coerce.number().int()),
  /** Also return upcoming games for the filters (and count the filters as "popular"). */
  games: flag,
});
export type SearchQuery = z.infer<typeof searchQuery>;

// ── Responses (all wrapped as { data: ... }) ────────────────────────────────

export interface CountryDto {
  _id: string;
  name: string;
  code: string;
  flag: string;
}

export interface LeagueDto {
  _id: string;
  id: number;
  name: string;
  country: string;
  type: string;
  logo: string;
}

export interface TeamDto {
  _id: string;
  id: number;
  name: string;
  country: string;
  code: string;
  logo: string;
  season: number;
  league: number;
}

export interface GameDto {
  _id: string;
  id: number;
  name: string;
  date: string;
  league: string;
  league_id: number;
  country: string;
  home: string;
  home_id: number;
  away: string;
  away_id: number;
  round: string;
  venueName: string | null;
  venueCity: string | null;
}

export interface LogoDto {
  id: number;
  logo: string;
}

export interface SearchResultDto {
  countries: CountryDto[];
  leagues: LeagueDto[];
  teams: TeamDto[];
  /** Empty unless `games=true`. */
  fixtures: GameDto[];
}
