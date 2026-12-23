import { Request, Response, NextFunction } from 'express';
import {
  AlertGroup,
  AlertSeverity,
  BrazilRegion,
  CHART_CONFIG,
  EPISODES_LIMIT,
  EnsoIndex,
  EnsoSyncTask,
  NEWS_CONFIG,
  SIGNALS_DAYS,
  VALID_UFS
} from './ElNinoTypes';

const VALID_INDICES = Object.values(EnsoIndex) as string[];
const VALID_TASKS = Object.values(EnsoSyncTask) as string[];
const VALID_REGIONS = Object.values(BrazilRegion) as string[];
const ALERT_FILTERS: [string, string[]][] = [
  ['region', VALID_REGIONS],
  ['uf', VALID_UFS],
  ['severity', Object.values(AlertSeverity)],
  ['group', Object.values(AlertGroup)]
];
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function parseIndexNames(names: unknown): string[] {
  return typeof names === 'string'
    ? names.split(',').map((name) => name.trim()).filter(Boolean)
    : [];
}

export function validateIndexNames(req: Request, res: Response, next: NextFunction): void {
  const { names } = req.query;

  if (names === undefined) {
    next();
    return;
  }

  const parsed = parseIndexNames(names);
  if (parsed.length === 0 || parsed.some((name) => !VALID_INDICES.includes(name))) {
    res.status(400).json({
      message: `Invalid names. Valid indices: ${VALID_INDICES.join(', ')}`
    });
    return;
  }

  next();
}

export function validateIndexName(req: Request, res: Response, next: NextFunction): void {
  if (!VALID_INDICES.includes(String(req.params.name))) {
    res.status(404).json({
      message: `Index not found. Valid indices: ${VALID_INDICES.join(', ')}`
    });
    return;
  }

  next();
}

function isValidDate(value: unknown): boolean {
  return typeof value === 'string' && DATE_PATTERN.test(value) && !isNaN(Date.parse(value));
}

export function validateDateRange(req: Request, res: Response, next: NextFunction): void {
  const { from, to } = req.query;

  if ((from !== undefined && !isValidDate(from)) || (to !== undefined && !isValidDate(to))) {
    res.status(400).json({
      message: 'Invalid date. Use the format YYYY-MM-DD for from and to.'
    });
    return;
  }

  if (typeof from === 'string' && typeof to === 'string' && Date.parse(from) > Date.parse(to)) {
    res.status(400).json({
      message: 'from must be less than or equal to to.'
    });
    return;
  }

  next();
}

export function validateEpisodesLimit(req: Request, res: Response, next: NextFunction): void {
  const { limit } = req.query;

  if (limit === undefined) {
    next();
    return;
  }

  const parsed = Number(limit);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > EPISODES_LIMIT.MAX) {
    res.status(400).json({
      message: `Invalid limit. Use an integer between 1 and ${EPISODES_LIMIT.MAX}.`
    });
    return;
  }

  next();
}

export function validateSyncTask(req: Request, res: Response, next: NextFunction): void {
  const { task } = req.query;

  if (task !== undefined && !VALID_TASKS.includes(String(task))) {
    res.status(400).json({
      message: `Invalid task. Valid tasks: ${VALID_TASKS.join(', ')}`
    });
    return;
  }

  next();
}

function isInvalidOption(value: unknown, options: string[]): boolean {
  return value !== undefined && !options.includes(String(value));
}

export function validateRegion(req: Request, res: Response, next: NextFunction): void {
  if (isInvalidOption(req.query.region, VALID_REGIONS)) {
    res.status(400).json({
      message: `Invalid region. Valid regions: ${VALID_REGIONS.join(', ')}`
    });
    return;
  }

  next();
}

export function validateAlertFilters(req: Request, res: Response, next: NextFunction): void {
  const invalid = ALERT_FILTERS.find(([name, options]) => isInvalidOption(req.query[name], options));

  if (invalid) {
    res.status(400).json({
      message: `Invalid ${invalid[0]}. Valid values: ${invalid[1].join(', ')}`
    });
    return;
  }

  next();
}

export function validateNewsLimit(req: Request, res: Response, next: NextFunction): void {
  const { limit } = req.query;

  if (limit === undefined) {
    next();
    return;
  }

  const parsed = Number(limit);
  if (!Number.isInteger(parsed) || parsed < NEWS_CONFIG.LIMIT.MIN || parsed > NEWS_CONFIG.LIMIT.MAX) {
    res.status(400).json({
      message: `Invalid limit. Use an integer between ${NEWS_CONFIG.LIMIT.MIN} and ${NEWS_CONFIG.LIMIT.MAX}.`
    });
    return;
  }

  next();
}

export function validateBrazilMapQuery(req: Request, res: Response, next: NextFunction): void {
  const { season, year, variable } = req.query;

  if (season !== undefined && !(CHART_CONFIG.SEASONS as readonly string[]).includes(String(season))) {
    res.status(400).json({
      message: `Invalid season. Valid seasons: ${CHART_CONFIG.SEASONS.join(', ')}`
    });
    return;
  }

  if (year !== undefined && !/^\d{4}$/.test(String(year))) {
    res.status(400).json({ message: 'Invalid year. Use a four-digit year.' });
    return;
  }

  if ((season === undefined) !== (year === undefined)) {
    res.status(400).json({ message: 'season and year must be sent together.' });
    return;
  }

  if (variable !== undefined && !(CHART_CONFIG.VARIABLES as readonly string[]).includes(String(variable))) {
    res.status(400).json({
      message: `Invalid variable. Valid variables: ${CHART_CONFIG.VARIABLES.join(', ')}`
    });
    return;
  }

  next();
}

export function validateSignalsDays(req: Request, res: Response, next: NextFunction): void {
  const { days } = req.query;

  if (days === undefined) {
    next();
    return;
  }

  const parsed = Number(days);
  if (!Number.isInteger(parsed) || parsed < SIGNALS_DAYS.MIN || parsed > SIGNALS_DAYS.MAX) {
    res.status(400).json({
      message: `Invalid days. Use an integer between ${SIGNALS_DAYS.MIN} and ${SIGNALS_DAYS.MAX}.`
    });
    return;
  }

  next();
}
