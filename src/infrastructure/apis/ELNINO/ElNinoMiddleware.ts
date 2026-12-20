import { Request, Response, NextFunction } from 'express';
import { EnsoIndex } from './ElNinoTypes';

const VALID_INDICES = Object.values(EnsoIndex) as string[];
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
