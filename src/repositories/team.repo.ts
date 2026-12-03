import type { LogoDto, TeamDto } from '../contracts/football.js';
import { FIELDS, toTeam } from '../domain/football.js';
import { and, BaseRepo, contains, keyMatch, rankedByName, type EntityFilter, type KeyFilter } from './base.repo.js';

const F = FIELDS.team;

export class TeamRepo extends BaseRepo {
  /** Most recent season stored, or the current year when there are no teams. */
  async latestSeason(): Promise<number> {
    const [doc] = await this.col.find({}, { projection: { [F.season]: 1 } }).sort({ [F.season]: -1 }).limit(1).toArray();
    return doc?.team?.season ?? new Date().getFullYear();
  }

  async bySeason(season: number): Promise<TeamDto[]> {
    const docs = await this.col.find({ [F.season]: season }).sort({ [F.name]: 1, [F.id]: 1, [F.league]: 1 }).toArray();
    return docs.map(toTeam);
  }

  async logos(): Promise<LogoDto[]> {
    return this.col
      .aggregate<LogoDto>([
        { $match: { [F.logo]: { $type: 'string', $ne: '' } } },
        // Project only what's needed before sorting: whole documents exceeded
        // Atlas's 32MB in-memory sort limit.
        { $project: {
            id: `$${F.id}`,
            season: `$${F.season}`,
            logo: `$${F.logo}`,
            fetchedAt: { $ifNull: ['$ingestion_info.fetched_at', '$injestion_info.fetched_at'] },
        } },
        // Latest season wins; within a season, the latest fetch wins.
        { $sort: { id: 1, season: -1, fetchedAt: -1, _id: -1 } },
        { $group: { _id: '$id', logo: { $first: '$logo' } } },
        { $project: { _id: 0, id: '$_id', logo: 1 } },
        { $sort: { id: 1 } },
      ])
      .toArray();
  }

  async countriesOf(teamIds: number[]): Promise<string[]> {
    if (teamIds.length === 0) return [];
    return this.col.distinct(F.country, { [F.id]: { $in: teamIds } });
  }

  /**
   * Search box: one entry per team (its latest season), matching the text and
   * filters, so `limit` really means `limit` different teams. Popularity key = team id.
   */
  async search(f: EntityFilter, keys: KeyFilter, limit: number): Promise<TeamDto[]> {
    const match = and(
      { [F.name]: contains(f.word) },
      f.teamIds.length ? { [F.id]: { $in: f.teamIds } } : {},
      f.leagueIds.length ? { [F.league]: { $in: f.leagueIds } } : {},
      f.countryNames.length ? { [F.country]: { $in: f.countryNames } } : {},
      keyMatch(F.id, keys, Number),
    );
    const docs = await this.col
      .aggregate([
        { $match: match },
        { $sort: { [F.season]: -1, _id: -1 } },
        { $group: { _id: `$${F.id}`, doc: { $first: '$$ROOT' } } },
        { $replaceRoot: { newRoot: '$doc' } },
        ...rankedByName(F.name, f.word, F.id, limit),
      ])
      .toArray();
    return docs.map(toTeam);
  }
}
