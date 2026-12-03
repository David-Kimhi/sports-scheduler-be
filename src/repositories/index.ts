import type { Db } from 'mongodb';
import { COUNTRIES_COLL_NAME, GAMES_COLL_NAME, LEAGUES_COLL_NAME, TEAMS_COLL_NAME } from '../config/index.js';
import { CountryRepo } from './country.repo.js';
import { GameRepo } from './game.repo.js';
import { LeagueRepo } from './league.repo.js';
import { PopularityRepo } from './popularity.repo.js';
import { SearchEventRepo } from './searchEvent.repo.js';
import { TeamRepo } from './team.repo.js';

export type { EntityFilter, KeyFilter } from './base.repo.js';
export { CountryRepo, GameRepo, LeagueRepo, PopularityRepo, SearchEventRepo, TeamRepo };

export interface Repositories {
  countries: CountryRepo;
  leagues: LeagueRepo;
  teams: TeamRepo;
  games: GameRepo;
  popularity: PopularityRepo;
  searchEvents: SearchEventRepo;
}

/** All repositories, built once from the injected football DB. */
export async function createRepositories(db: Db): Promise<Repositories> {
  return {
    countries: new CountryRepo(db.collection(COUNTRIES_COLL_NAME)),
    leagues: new LeagueRepo(db.collection(LEAGUES_COLL_NAME)),
    teams: new TeamRepo(db.collection(TEAMS_COLL_NAME)),
    games: new GameRepo(db.collection(GAMES_COLL_NAME)),
    popularity: new PopularityRepo(db.collection('search_popularity')),
    searchEvents: await SearchEventRepo.create(),
  };
}
