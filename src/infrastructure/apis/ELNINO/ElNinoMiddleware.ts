import { Request, Response, NextFunction } from 'express';
import { EPISODES_LIMIT, EnsoIndex, EnsoSyncTask } from './ElNinoTypes';

const VALID_INDICES = Object.values(EnsoIndex) as string[];
const VALID_TASKS = Object.values(EnsoSyncTask) as string[];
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
