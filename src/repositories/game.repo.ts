import type { Document } from 'mongodb';
import type { GameDto, GamesQuery } from '../contracts/football.js';
import { FIELDS, toGame } from '../domain/football.js';
import { and, BaseRepo, contains, type EntityFilter } from './base.repo.js';

const F = FIELDS.game;

const WORD_FIELDS = { league: F.league, country: F.country, home: F.home, away: F.away } as const;

export class GameRepo extends BaseRepo {
  /** `/games`: filter, sort and page. `from` defaults to now (upcoming games only). */
  async list(q: GamesQuery): Promise<GameDto[]> {
    const dir = q.direction === 'asc' ? 1 : -1;
    const op = dir === 1 ? '$gt' : '$lt';

    let wordMatch: Document = {};
    if (q.word) {
      const re = contains(q.word);
      wordMatch = q.field === 'name' ? { $or: [{ [F.home]: re }, { [F.away]: re }] } : { [WORD_FIELDS[q.field]]: re };
    }

    // Cursor paging on (date, id): games sharing the cursor's kick-off time are not skipped.
    let cursor: Document = {};
    if (q.sort === 'date' && q.after) {
      cursor = q.afterId === undefined
        ? { [F.date]: { [op]: q.after } }
        : { $or: [{ [F.date]: { [op]: q.after } }, { [F.date]: q.after, [F.id]: { [op]: q.afterId } }] };
    }

    const sort: Record<string, 1 | -1> = q.sort === 'date'
      ? { [F.date]: dir, [F.id]: dir }
      : { [F.home]: dir, [F.away]: dir, [F.date]: 1, [F.id]: 1 };

    const docs = await this.col
      .find(and(wordMatch, this.dateRange(q.from ?? new Date(), q.to), cursor))
      .sort(sort)
      .limit(q.limit)
      .toArray();
    return docs.map(toGame);
  }

  /** Search box with games=true: upcoming games for the selected filters, soonest first. */
  async upcoming(f: EntityFilter, limit: number): Promise<GameDto[]> {
    const re = f.word ? contains(f.word) : null;
    const docs = await this.col
      .find(and(
        re ? { $or: [{ [F.home]: re }, { [F.away]: re }] } : {},
        this.dateRange(new Date()),
        f.countryNames.length ? { [F.country]: { $in: f.countryNames } } : {},
        f.leagueIds.length ? { [F.leagueId]: { $in: f.leagueIds } } : {},
        f.teamIds.length ? { $or: [{ [F.homeId]: { $in: f.teamIds } }, { [F.awayId]: { $in: f.teamIds } }] } : {},
      ))
      .sort({ [F.date]: 1, [F.id]: 1 })
      .limit(limit)
      .toArray();
    return docs.map(toGame);
  }

  private dateRange(from: Date, to?: Date): Document {
    return { [F.date]: to ? { $gte: from, $lte: to } : { $gte: from } };
  }
}
