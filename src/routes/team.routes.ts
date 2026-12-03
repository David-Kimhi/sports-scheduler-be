import express from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';
import { getTeams, getTeamLogos } from '../controllers/teams.controller.js';

const teamsQuerySchema = z.object({
  // Omitted = the latest season in the database (was hard-coded to 2023).
  season: z.coerce.number().int().optional(),
});

const router = express.Router();

router.get('/logos', getTeamLogos);
router.get('/', validate(teamsQuerySchema), getTeams);

export default router;
