import { Router, Request, Response } from 'express';
import { ElNinoService } from './ElNinoService';
import { ElNinoController } from './ElNinoController';
import {
  validateDateRange,
  validateEpisodesLimit,
  validateIndexName,
  validateIndexNames,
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

  router.get('/sync-status', (req: Request, res: Response) => controller.getSyncStatus(req, res));

  router.post(
    '/sync',
    validateSyncTask,
    (req: Request, res: Response) => controller.triggerSync(req, res)
  );

  return router;
}
