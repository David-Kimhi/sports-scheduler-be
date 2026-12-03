import type {
  CountryDto, GameDto, GamesQuery, LeagueDto, LeaguesQuery, LogoDto,
  SearchQuery, SearchResultDto, TeamDto, TeamsQuery,
} from '../contracts/football.js';
import type { EntityType } from '../domain/football.js';
import type { EntityFilter, KeyFilter, Repositories } from '../repositories/index.js';

/** How many popular entities per type are considered when ranking search results. */
const POPULAR_POOL = 500;

export function createFootballService(repos: Repositories) {
  const { countries, leagues, teams, games, popularity } = repos;

  /**
   * Popular entities first (most picked on top), then the most relevant of the
   * rest. Popularity is applied *before* the limit, so a popular match is never
   * cut off just because less popular matches happened to come first.
   */
  async function popularFirst<T>(
    type: EntityType,
    limit: number,
    keyOf: (item: T) => string,
    find: (keys: KeyFilter, limit: number) => Promise<T[]>,
  ): Promise<T[]> {
    const top = await popularity.top(type, POPULAR_POOL);
    if (top.length === 0) return find({}, limit);

    const keys = top.map((p) => p.key);
    const count = new Map(top.map((p) => [p.key, p.count]));
    const popular = (await find({ only: keys }, keys.length))
      // stable sort: equally popular items keep their relevance order
      .sort((a, b) => (count.get(keyOf(b)) ?? 0) - (count.get(keyOf(a)) ?? 0))
      .slice(0, limit);
    if (popular.length === limit) return popular;

    return [...popular, ...(await find({ exclude: keys }, limit - popular.length))];
  }

  return {
    countries: (): Promise<CountryDto[]> => countries.all(),

    leagues: (q: LeaguesQuery): Promise<LeagueDto[]> =>
      q.word ? leagues.byWord(q.word, q.field, q.limit) : leagues.all(),

    leagueLogos: (): Promise<LogoDto[]> => leagues.logos(),

    teams: async (q: TeamsQuery): Promise<TeamDto[]> => teams.bySeason(q.season ?? (await teams.latestSeason())),

    teamLogos: (): Promise<LogoDto[]> => teams.logos(),

    games: (q: GamesQuery): Promise<GameDto[]> => games.list(q),

    async search(q: SearchQuery): Promise<SearchResultDto> {
      // Picking filters and asking for their games counts as "interest".
      if (q.games) {
        await Promise.all([
          ...q.team.map((id) => popularity.increment('teams', id)),
          ...q.league.map((id) => popularity.increment('leagues', id)),
          ...q.country.map((code) => popularity.increment('countries', code)),
        ]).catch(() => {}); // never fail a search because of a counter
      }

      const filter: EntityFilter = {
        word: q.word,
        countryNames: await countries.namesForCodes(q.country),
        leagueIds: q.league,
        teamIds: q.team,
      };

      // Countries also include those of the selected leagues/teams, as before.
      const countryScope = (q.country.length || q.league.length || q.team.length)
        ? [...new Set([
            ...filter.countryNames,
            ...(await leagues.countriesOf(q.league)),
            ...(await teams.countriesOf(q.team)),
          ])]
        : null;

      const [countryHits, leagueHits, teamHits, fixtures] = await Promise.all([
        popularFirst<CountryDto>('countries', q.limit, (c) => c.code,
          (keys, n) => countries.search(q.word, countryScope, keys, n)),
        popularFirst<LeagueDto>('leagues', q.limit, (l) => String(l.id),
          (keys, n) => leagues.search(filter, keys, n)),
        popularFirst<TeamDto>('teams', q.limit, (t) => String(t.id),
          (keys, n) => teams.search(filter, keys, n)),
        q.games ? games.upcoming(filter, q.limit) : Promise.resolve([]),
      ]);

      return { countries: countryHits, leagues: leagueHits, teams: teamHits, fixtures };
    },
  };
}

export type FootballService = ReturnType<typeof createFootballService>;
