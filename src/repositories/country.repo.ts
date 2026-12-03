import type { CountryDto } from '../contracts/football.js';
import { FIELDS, toCountry } from '../domain/football.js';
import { and, BaseRepo, contains, keyMatch, rankedByName, type KeyFilter } from './base.repo.js';

const F = FIELDS.country;

export class CountryRepo extends BaseRepo {
  async all(): Promise<CountryDto[]> {
    const docs = await this.col.find({}).sort({ [F.name]: 1, _id: 1 }).toArray();
    return docs.map(toCountry);
  }

  /** Exact country codes ("GB-ENG") → country names. */
  async namesForCodes(codes: string[]): Promise<string[]> {
    if (codes.length === 0) return [];
    return this.col.distinct(F.name, { [F.code]: { $in: codes } });
  }

  /** Countries whose name contains `word`, limited to `names` when given. Popularity key = country code. */
  async search(word: string, names: string[] | null, keys: KeyFilter, limit: number): Promise<CountryDto[]> {
    const match = and(
      { [F.name]: contains(word) },
      names ? { [F.name]: { $in: names } } : {},
      keyMatch(F.code, keys),
    );
    const docs = await this.col.aggregate([{ $match: match }, ...rankedByName(F.name, word, '_id', limit)]).toArray();
    return docs.map(toCountry);
  }
}
