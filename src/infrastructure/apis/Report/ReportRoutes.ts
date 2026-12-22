import { Router, Request, Response } from 'express';
import type { GlobeServiceDeps } from '../Globe/GlobeService';
import { validateGlobeLimit, validateGlobeOceanQuery, validateGlobeThreatFilters } from '../Globe/GlobeMiddleware';
import { validateDates as validateFireDates } from '../NASA/NasaFire/NasaFireMiddleware';
import { REPORT_LAYER_SOURCES, resolveLayerCatalog } from './ReportCatalog';
import { ReportController } from './ReportController';
import { ReportLocale } from './ReportLocale';
import {
  validateReportLanguage,
  validateReportLayer,
  validateReportLayerQuery,
  validateReportLimit
} from './ReportMiddleware';
import { ReportService } from './ReportService';
import {
  REPORT_DEFAULT_LANGUAGE,
  REPORT_LAYER_IDS,
  REPORT_LANGUAGES,
  REPORT_LIMITS,
  REPORT_VERSION
} from './ReportTypes';

export function createReportRoutes(router: Router, deps: GlobeServiceDeps): Router {
  const controller = new ReportController(new ReportService(deps));
  const defaultLocale = new ReportLocale(REPORT_DEFAULT_LANGUAGE);

  router.get('/', (_req: Request, res: Response) => {
    res.status(200).json({
      versao: REPORT_VERSION,
      descricao: 'Relatórios PDF por camada do globo, com os mesmos parâmetros de consulta da camada.',
      camadas: REPORT_LAYER_IDS.map((id) => ({
        id,
        titulo: resolveLayerCatalog(defaultLocale, id).titulo,
        caminho: `/api/reports/${id}/pdf`,
        origemDados: REPORT_LAYER_SOURCES[id].endpoint
      })),
      idiomas: { padrao: REPORT_DEFAULT_LANGUAGE, disponiveis: [...REPORT_LANGUAGES] },
      limite: { padrao: REPORT_LIMITS.DEFAULT, min: REPORT_LIMITS.MIN, max: REPORT_LIMITS.MAX }
    });
  });

  router.get(
    '/:layerId/pdf',
    validateReportLayer,
    validateReportLanguage,
    validateReportLimit,
    validateReportLayerQuery,
    validateGlobeLimit,
    validateGlobeThreatFilters,
    validateGlobeOceanQuery,
    validateFireDates,
    (req: Request, res: Response) => controller.downloadPdf(req, res)
  );

  return router;
}
