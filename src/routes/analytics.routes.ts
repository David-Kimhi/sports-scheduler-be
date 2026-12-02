import express from 'express';
import searchEventRouter from './searchEvent.routes.js';

const router = express.Router();

router.use('/events', searchEventRouter);
// Legacy path used by web builds before the fix; keep until cached bundles age out.
router.use('/searchEvent', searchEventRouter);

export default router;
