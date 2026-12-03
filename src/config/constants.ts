import path from 'path';
import { fileURLToPath } from 'url';
import { config } from '../infra/config.js';

export const BASE_PATH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../');
export const PORT = config.PORT;

export const TODAY = new Date();
export const YYYY_MM_DD = TODAY.toISOString().split('T')[0].replace(/-/g, '_');
export const SPORT = config.SPORT;

