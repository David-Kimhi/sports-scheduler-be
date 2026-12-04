import type { Db } from 'mongodb';
import {
  API_SOURCE_NAME, COUNTRIES_COLL_NAME, GAMES_COLL_NAME, LEAGUES_COLL_NAME, SCRAPER_MODULE, SPORT, TEAMS_COLL_NAME,
} from '../config/index.js';
import { fetchSportData } from '../services/apiSports.service.js';
import { createLogger } from '../services/logger.service.js';
import { writeUpsert } from '../services/mongodb_writers.service.js';
import type { PerLeagueStep } from './perLeague.js';

const logger = createLogger(SCRAPER_MODULE, SPORT);

/** Countries: one API call, upserted by name. */
export async function fetchCountries(db: Db): Promise<void> {
  const rows = await fetchSportData(SPORT, 'countries');
  await writeUpsert(db.collection(COUNTRIES_COLL_NAME), rows, 'name', API_SOURCE_NAME);
}

/** Leagues (with their seasons): one API call, upserted by league id. */
export async function fetchLeagues(db: Db): Promise<void> {
  const rows = await fetchSportData(SPORT, 'leagues');
  await writeUpsert(db.collection(LEAGUES_COLL_NAME), rows, 'league.id', API_SOURCE_NAME);
}

/**
 * Games per league/season. `fixture.date` is stored as a real Date when written,
 * so the nightly pass that rewrote every game's date (175k writes) is gone.
 */
export const fixturesStep: PerLeagueStep = {
  name: 'fixtures',
  endpoint: 'fixtures',
  collection: GAMES_COLL_NAME,
  // fixture.id alone: it is the collection's unique index, and api-sports sometimes
  // moves a game to another league/season (e.g. Friendlies -> a cup). Matching on
  // league+season too tried to insert a second copy and failed with E11000.
  upsertKey: 'fixture.id',
  toDocs: (rows) => rows.map((r) => ({ ...r, fixture: { ...r.fixture, date: new Date(r.fixture.date) } })),
};

/** Teams per league/season, tagged with that season and league. */
export const teamsStep: PerLeagueStep = {
  name: 'teams',
  endpoint: 'teams',
  collection: TEAMS_COLL_NAME,
  upsertKey: 'team.id,team.season,team.league',
  toDocs: (rows, league, season) =>
    rows.map((item) => ({ team: { ...item.team, season, league: league.id }, venue: { ...item.venue } })),
};

/**
 * Safety net for games still holding a text date (e.g. written by an old
 * version). Normally matches nothing, so it costs a read, not 175k writes.
 */
export async function fixTextDates(db: Db): Promise<void> {
  const result = await db.collection(GAMES_COLL_NAME).updateMany(
    { 'fixture.date': { $type: 'string' } },
    [{ $set: { 'fixture.date': { $toDate: '$fixture.date' } } }],
  );
  if (result.modifiedCount > 0) logger.warn(`fixTextDates: converted ${result.modifiedCount} text dates`);
}

/**
 * Embeds each league season's team list (`seasons[].teams`), used by search
 * filters. One grouped query over all teams + batched writes of only the
 * leagues that changed (was: one query per league per season, ~10 minutes).
 */
export async function populateLeagueTeams(db: Db): Promise<void> {
  const groups = await db
    .collection(TEAMS_COLL_NAME)
    .aggregate<{ _id: { league: number; season: number }; teams: unknown[] }>([
      // project first: sorting whole team documents can hit Atlas's 32MB sort limit
      { $project: { league: '$team.league', season: '$team.season', id: '$team.id', name: '$team.name', country: '$team.country' } },
      { $sort: { id: 1, _id: 1 } },
      { $group: {
          _id: { league: '$league', season: '$season' },
          teams: { $push: { _id: '$_id', id: '$id', name: '$name', country: '$country' } },
      } },
    ])
    .toArray();
  const teamsBySeason = new Map(groups.map((g) => [`${g._id.league}:${g._id.season}`, g.teams]));

  const leagues = db.collection(LEAGUES_COLL_NAME);
  const cursor = leagues.find({}, { projection: { 'league.id': 1, seasons: 1 } });
  let ops: any[] = [];
  let changed = 0;
  for await (const league of cursor) {
    if (!Array.isArray(league.seasons)) continue;
    const seasons = league.seasons.map((s: any) => ({ ...s, teams: teamsBySeason.get(`${league.league.id}:${s.year}`) ?? [] }));
    if (JSON.stringify(seasons) === JSON.stringify(league.seasons)) continue;
    ops.push({ updateOne: { filter: { _id: league._id }, update: { $set: { seasons } } } });
    changed++;
    if (ops.length >= 200) { await leagues.bulkWrite(ops, { ordered: false }); ops = []; }
  }
  if (ops.length) await leagues.bulkWrite(ops, { ordered: false });
  logger.info(`populateLeagueTeams: ${changed} league(s) updated`);
}

/** Keeps only the latest season of each team per league. */
export async function cleanTeams(db: Db): Promise<void> {
  const teams = db.collection(TEAMS_COLL_NAME);
  const keep = await teams
    .aggregate<{ keepId: unknown }>([
      { $project: { id: '$team.id', league: '$team.league', season: '$team.season' } },
      { $sort: { season: -1, _id: -1 } },
      { $group: { _id: { id: '$id', league: '$league' }, keepId: { $first: '$_id' } } },
    ])
    .toArray();
  const result = await teams.deleteMany({ _id: { $nin: keep.map((k) => k.keepId) as any[] } });
  if (result.deletedCount) logger.info(`cleanTeams: removed ${result.deletedCount} old team season(s)`);
}
