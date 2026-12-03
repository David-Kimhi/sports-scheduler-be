import express, { type Request, type Response } from 'express';
import { gamesQuery, leaguesQuery, searchQuery, teamsQuery } from '../contracts/football.js';
import { validate } from '../middleware/validate.js';
import type { FootballService } from '../services/football.service.js';
import { sendOk } from '../utils/response.js';

/** /v1/football/*: validate the query, call the service, send { data }. */
export function createFootballRouter(football: FootballService) {
  const router = express.Router();
  const q = (req: Request) => req.validated as any;

  router.get('/countries', async (_req, res: Response) => sendOk(res, await football.countries()));

  // /logos before any future /:id routes
  router.get('/leagues/logos', async (_req, res) => sendOk(res, await football.leagueLogos()));
  router.get('/leagues', validate(leaguesQuery), async (req, res) => sendOk(res, await football.leagues(q(req))));

  router.get('/teams/logos', async (_req, res) => sendOk(res, await football.teamLogos()));
  router.get('/teams', validate(teamsQuery), async (req, res) => sendOk(res, await football.teams(q(req))));

  router.get('/games', validate(gamesQuery), async (req, res) => sendOk(res, await football.games(q(req))));

  router.get('/search', validate(searchQuery), async (req, res) => sendOk(res, await football.search(q(req))));

  return router;
}
