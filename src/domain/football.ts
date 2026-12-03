import type { CountryDto, GameDto, LeagueDto, TeamDto } from '../contracts/football.js';

/**
 * Where each API field lives in the stored documents (the raw api-sports
 * shape), and the mappers from those documents to the API's response types.
 */
export const FIELDS = {
  country: { name: 'name', code: 'code' },
  league: { id: 'league.id', name: 'league.name', country: 'country.name', teamIds: 'seasons.teams.id' },
  team: { id: 'team.id', name: 'team.name', country: 'team.country', season: 'team.season', league: 'team.league', logo: 'team.logo' },
  game: {
    id: 'fixture.id',
    date: 'fixture.date',
    leagueId: 'league.id',
    league: 'league.name',
    country: 'league.country',
    home: 'teams.home.name',
    homeId: 'teams.home.id',
    away: 'teams.away.name',
    awayId: 'teams.away.id',
  },
} as const;

/** Entity kinds tracked in search_popularity (the collection names, as before). */
export type EntityType = 'countries' | 'leagues' | 'teams';

export function toCountry(d: any): CountryDto {
  return { _id: d._id, name: d.name, code: d.code, flag: d.flag };
}

export function toLeague(d: any): LeagueDto {
  return {
    _id: d._id,
    id: d.league?.id,
    name: d.league?.name,
    country: d.country?.name,
    type: d.league?.type,
    logo: d.league?.logo,
  };
}

export function toTeam(d: any): TeamDto {
  const t = d.team ?? {};
  return { _id: d._id, id: t.id, name: t.name, country: t.country, code: t.code, logo: t.logo, season: t.season, league: t.league };
}

export function toGame(d: any): GameDto {
  return {
    _id: d._id,
    id: d.fixture?.id,
    name: `${d.teams?.home?.name} vs ${d.teams?.away?.name}`,
    date: d.fixture?.date,
    league: d.league?.name,
    league_id: d.league?.id,
    country: d.league?.country,
    home: d.teams?.home?.name,
    home_id: d.teams?.home?.id,
    away: d.teams?.away?.name,
    away_id: d.teams?.away?.id,
    round: d.league?.round,
    venueName: d.fixture?.venue?.name,
    venueCity: d.fixture?.venue?.city,
  };
}

/** Escapes text so it is matched literally inside a RegExp (no ReDoS, no 500s). */
export function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
