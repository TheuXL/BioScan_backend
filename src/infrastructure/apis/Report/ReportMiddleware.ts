import { Request, Response, NextFunction } from 'express';
import { GLOBE_LAYER_IDS, type GlobeLayerId } from '../Globe/GlobeTypes';
import { isReportLanguage } from './ReportLocale';
import { REPORT_LANGUAGES, REPORT_LIMITS } from './ReportTypes';

export function validateReportLayer(req: Request, res: Response, next: NextFunction): void {
  if (!GLOBE_LAYER_IDS.includes(req.params.layerId as GlobeLayerId)) {
    res.status(400).json({
      message: 'Camada inválida para relatório.',
      allowed: [...GLOBE_LAYER_IDS]
    });
    return;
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
