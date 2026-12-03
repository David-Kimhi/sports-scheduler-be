import type { Db } from 'mongodb';
import { DAILY_FILTERS_COL, DAILY_PERF_COL, SEARCH_EVENTS_COL } from '../config/index.js';

const ratio = (total: string) => ({
  $cond: [{ $gt: ['$searches', 0] }, { $divide: [total, '$searches'] }, 0],
});

const keyPart = (expr: string) => ({ $ifNull: [expr, '<NULL>'] });

/**
 * Daily search analytics: per location (search_daily_perf) and per
 * location + filter (search_daily_filters), each with distinct visitor IPs.
 * Distinct IPs are counted by grouping twice (first by IP, then without it)
 * instead of a $lookup back into the events for every group.
 */
export async function rollupDay(analyticsDb: Db, dayStart: Date, dayEnd: Date): Promise<void> {
  const events = analyticsDb.collection(SEARCH_EVENTS_COL);
  const day = [
    { $match: { ts: { $gte: dayStart, $lt: dayEnd } } },
    { $addFields: { country: { $ifNull: ['$country', null] }, city: { $ifNull: ['$city', null] } } },
  ];

  await events.aggregate([
    ...day,
    { $group: {
        _id: { country: '$country', city: '$city', ip: '$ip' },
        searches: { $sum: 1 },
        totalMs: { $sum: { $ifNull: ['$elapsedMs', 0] } },
        totalRecs: { $sum: { $ifNull: ['$numOfRecords', 0] } },
    } },
    { $group: {
        _id: { country: '$_id.country', city: '$_id.city' },
        searches: { $sum: '$searches' },
        totalMs: { $sum: '$totalMs' },
        totalRecs: { $sum: '$totalRecs' },
        distinctIps: { $sum: 1 },
    } },
    { $project: {
        _id: { $concat: [{ $toString: dayStart }, '::', keyPart('$_id.country'), '::', keyPart('$_id.city')] },
        date: dayStart,
        country: '$_id.country',
        city: '$_id.city',
        searches: 1,
        distinctIps: 1,
        avgFetchTimeMs: ratio('$totalMs'),
        avgRecordsReturned: ratio('$totalRecs'),
    } },
    { $merge: { into: DAILY_PERF_COL, on: '_id', whenMatched: 'replace', whenNotMatched: 'insert' } },
  ]).toArray();

  await events.aggregate([
    ...day,
    { $unwind: '$filters' },
    { $group: {
        _id: {
          country: '$country', city: '$city',
          filterType: '$filters.type', filterId: { $toString: '$filters.id' }, filterLabel: '$filters.label',
          ip: '$ip',
        },
        searches: { $sum: 1 },
        totalMs: { $sum: { $ifNull: ['$elapsedMs', 0] } },
        totalRecs: { $sum: { $ifNull: ['$numOfRecords', 0] } },
    } },
    { $group: {
        _id: {
          country: '$_id.country', city: '$_id.city',
          filterType: '$_id.filterType', filterId: '$_id.filterId', filterLabel: '$_id.filterLabel',
        },
        searches: { $sum: '$searches' },
        totalMs: { $sum: '$totalMs' },
        totalRecs: { $sum: '$totalRecs' },
        distinctIps: { $sum: 1 },
    } },
    { $project: {
        _id: { $concat: [
          { $toString: dayStart }, '::', keyPart('$_id.country'), '::', keyPart('$_id.city'), '::',
          '$_id.filterType', '::', '$_id.filterId',
        ] },
        date: dayStart,
        country: '$_id.country',
        city: '$_id.city',
        filterType: '$_id.filterType',
        filterId: '$_id.filterId',
        filterLabel: '$_id.filterLabel',
        searches: 1,
        distinctIps: 1,
        avgFetchTimeMs: ratio('$totalMs'),
        avgRecordsReturned: ratio('$totalRecs'),
    } },
    { $merge: { into: DAILY_FILTERS_COL, on: '_id', whenMatched: 'replace', whenNotMatched: 'insert' } },
  ]).toArray();
}
