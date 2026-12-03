import type { Collection, Document } from 'mongodb';
import { escapeRegex } from '../domain/football.js';

/** Restrict a query to (or away from) a set of entity keys, e.g. the popular ones. */
export interface KeyFilter {
  only?: string[];
  exclude?: string[];
}

/** What the search box filters on. Country filters are country *names*. */
export interface EntityFilter {
  word: string;
  countryNames: string[];
  leagueIds: number[];
  teamIds: number[];
}

export abstract class BaseRepo {
  constructor(protected readonly col: Collection<Document>) {}
}

/** Case-insensitive "contains", with the user's text matched literally. */
export function contains(word: string): RegExp {
  return new RegExp(escapeRegex(word), 'i');
}

/** `{ path: {$in} }` / `{ path: {$nin} }` for a KeyFilter; `toKey` converts the stored string keys. */
export function keyMatch(path: string, keys: KeyFilter, toKey: (k: string) => unknown = (k) => k): Document {
  if (keys.only) return { [path]: { $in: keys.only.map(toKey) } };
  if (keys.exclude?.length) return { [path]: { $nin: keys.exclude.map(toKey) } };
  return {};
}

/** Combine conditions, dropping empty ones. */
export function and(...conditions: Document[]): Document {
  const parts = conditions.filter((c) => Object.keys(c).length > 0);
  return parts.length === 0 ? {} : parts.length === 1 ? parts[0] : { $and: parts };
}

/**
 * Pipeline stages that order matches by relevance, then alphabetically:
 * name starts with the text (2) > a word inside the name starts with it (1) > contains it (0).
 */
export function rankedByName(namePath: string, word: string, idPath: string, limit: number): Document[] {
  const w = escapeRegex(word);
  const name = { $ifNull: [`$${namePath}`, ''] };
  return [
    {
      $addFields: {
        _rank: {
          $cond: [
            { $regexMatch: { input: name, regex: `^${w}`, options: 'i' } }, 2,
            { $cond: [{ $regexMatch: { input: name, regex: `[\\s\\-'.(/]${w}`, options: 'i' } }, 1, 0] },
          ],
        },
      },
    },
    { $sort: { _rank: -1, [namePath]: 1, [idPath]: 1 } },
    { $limit: limit },
    { $project: { _rank: 0 } },
  ];
}
