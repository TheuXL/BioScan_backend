import { Request, Response, NextFunction } from 'express';
import { validateAlertFilters } from '../ELNINO/ElNinoMiddleware';
import { isReportLanguage } from './ReportLocale';
import { REPORT_LAYER_IDS, REPORT_LANGUAGES, REPORT_LIMITS, type ReportLayerId } from './ReportTypes';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function validateReportLayer(req: Request, res: Response, next: NextFunction): void {
  if (!REPORT_LAYER_IDS.includes(req.params.layerId as ReportLayerId)) {
    res.status(400).json({
      message: 'Camada inválida para relatório.',
      allowed: [...REPORT_LAYER_IDS]
    });
    return;
  }
  next();
}

export function validateReportLayerQuery(req: Request, res: Response, next: NextFunction): void {
  if (req.params.layerId === 'aviso_inmet') {
    validateAlertFilters(req, res, next);
    return;
  }

  if (req.params.layerId === 'anomalia_sst' && req.query.date !== undefined) {
    const date = String(req.query.date);
    const parsed = new Date(`${date}T00:00:00.000Z`);
    const today = new Date().toISOString().slice(0, 10);
    if (!DATE_PATTERN.test(date) || Number.isNaN(parsed.getTime()) || date > today) {
      res.status(400).json({
        message: 'date deve estar no formato YYYY-MM-DD e não pode ser posterior a hoje (UTC).'
      });
      return;
    }
  }

  next();
}

export function validateReportLanguage(req: Request, res: Response, next: NextFunction): void {
  const lang = req.query.lang;
  if (lang !== undefined && !isReportLanguage(lang)) {
    res.status(400).json({
      message: 'Idioma inválido para relatório.',
      allowed: [...REPORT_LANGUAGES]
    });
    return;
  }
  next();
}

export function validateReportLimit(req: Request, res: Response, next: NextFunction): void {
  const raw = req.query.limit;
  if (raw === undefined || String(raw) === '') {
    next();
    return;
  }
  const limit = Number.parseInt(String(raw), 10);
  if (!Number.isInteger(limit) || limit < REPORT_LIMITS.MIN || limit > REPORT_LIMITS.MAX) {
    res.status(400).json({
      message: `limit do relatório deve estar entre ${REPORT_LIMITS.MIN} e ${REPORT_LIMITS.MAX}.`
    });
    return;
  }
  next();
}
