import { Router, Request, Response } from 'express';
import { ElNinoService } from './ElNinoService';
import { ElNinoController } from './ElNinoController';
import {
  validateAlertFilters,
  validateBrazilMapQuery,
  validateDateRange,
  validateEpisodesLimit,
  validateIndexName,
  validateIndexNames,
  validateNewsLimit,
  validateRegion,
  validateSignalsDays,
  validateSyncTask
} from './ElNinoMiddleware';

export function createElNinoRoutes(router: Router, service: ElNinoService): Router {
  const controller = new ElNinoController(service);

  router.get('/', (req: Request, res: Response) => controller.getStatus(req, res));

  router.get(
    '/indices',
    validateIndexNames,
    validateDateRange,
    (req: Request, res: Response) => controller.getIndices(req, res)
  );

  router.get(
    '/indices/:name',
    validateIndexName,
    validateDateRange,
    (req: Request, res: Response) => controller.getIndexByName(req, res)
  );

  router.get(
    '/episodes',
    validateEpisodesLimit,
    (req: Request, res: Response) => controller.getEpisodes(req, res)
  );

  router.get('/forecast', (req: Request, res: Response) => controller.getForecast(req, res));

  router.get('/plume', (req: Request, res: Response) => controller.getPlume(req, res));

  router.get(
    '/brazil-maps',
    validateBrazilMapQuery,
    (req: Request, res: Response) => controller.getBrazilMaps(req, res)
  );

  router.get(
    '/brazil-outlook',
    validateRegion,
    (req: Request, res: Response) => controller.getBrazilOutlook(req, res)
  );

  router.get(
    '/alerts/geometry',
    validateAlertFilters,
    (req: Request, res: Response) => controller.getAlertGeometry(req, res)
  );

  router.get(
    '/alerts',
    validateAlertFilters,
    (req: Request, res: Response) => controller.getAlerts(req, res)
  );

  router.get(
    '/signals',
    validateSignalsDays,
    (req: Request, res: Response) => controller.getSignals(req, res)
  );

  router.get(
    '/news',
    validateNewsLimit,
    (req: Request, res: Response) => controller.getNews(req, res)
  );

  router.get('/sync-status', (req: Request, res: Response) => controller.getSyncStatus(req, res));

  router.post(
    '/sync',
    validateSyncTask,
    (req: Request, res: Response) => controller.triggerSync(req, res)
  );

  return router;
}
