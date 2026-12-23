import { Request, Response } from 'express';
import { ElNinoService } from './ElNinoService';
import { parseIndexNames } from './ElNinoMiddleware';
import {
  AlertFilters,
  BrazilMapVariable,
  BrazilRegion,
  DEFAULT_INDICES,
  EPISODES_LIMIT,
  EnsoIndex,
  EnsoSyncTask,
  GetSeriesOptions,
  NEWS_CONFIG,
  SIGNALS_DAYS
} from './ElNinoTypes';

export class ElNinoController {
  constructor(private service: ElNinoService) {}

  private parseRange(req: Request): GetSeriesOptions {
    const { from, to } = req.query;
    return {
      from: typeof from === 'string' ? new Date(from) : undefined,
      to: typeof to === 'string' ? new Date(to) : undefined
    };
  }

  async getStatus(_req: Request, res: Response): Promise<void> {
    try {
      const status = await this.service.getStatus();
      if (!status) {
        res.status(503).json({ message: 'ENSO data not synchronized yet.' });
        return;
      }
      res.json(status);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      console.error('ElNino getStatus:', message);
      res.status(500).json({ message: 'Could not fetch ENSO status.', error: message });
    }
  }

  async getIndices(req: Request, res: Response): Promise<void> {
    try {
      const names = parseIndexNames(req.query.names) as EnsoIndex[];
      const series = await this.service.getSeriesList(
        names.length > 0 ? names : DEFAULT_INDICES,
        this.parseRange(req)
      );
      res.json({ count: series.length, series });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      console.error('ElNino getIndices:', message);
      res.status(500).json({ message: 'Could not fetch ENSO indices.', error: message });
    }
  }

  async getIndexByName(req: Request, res: Response): Promise<void> {
    try {
      const series = await this.service.getSeries(String(req.params.name) as EnsoIndex, this.parseRange(req));
      res.json(series);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      console.error('ElNino getIndexByName:', message);
      res.status(500).json({ message: 'Could not fetch ENSO index.', error: message });
    }
  }

  async getEpisodes(req: Request, res: Response): Promise<void> {
    try {
      const limit = req.query.limit === undefined ? EPISODES_LIMIT.DEFAULT : Number(req.query.limit);
      const episodes = await this.service.getEpisodes(limit);
      res.json({ count: episodes.length, episodes });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      console.error('ElNino getEpisodes:', message);
      res.status(500).json({ message: 'Could not fetch ENSO episodes.', error: message });
    }
  }

  async getForecast(_req: Request, res: Response): Promise<void> {
    try {
      const forecast = await this.service.getForecast();
      if (!forecast) {
        res.status(503).json({ message: 'ENSO outlook not synchronized yet.' });
        return;
      }
      res.json(forecast);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      console.error('ElNino getForecast:', message);
      res.status(500).json({ message: 'Could not fetch ENSO forecast.', error: message });
    }
  }

  async getPlume(_req: Request, res: Response): Promise<void> {
    try {
      const plume = await this.service.getPlume();
      if (!plume) {
        res.status(503).json({ message: 'ENSO plume not synchronized yet.' });
        return;
      }
      res.json(plume);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      console.error('ElNino getPlume:', message);
      res.status(500).json({ message: 'Could not fetch ENSO plume.', error: message });
    }
  }

  async getBrazilMaps(req: Request, res: Response): Promise<void> {
    try {
      const season = typeof req.query.season === 'string' ? req.query.season : undefined;
      const year = typeof req.query.year === 'string' ? Number(req.query.year) : undefined;
      const variable = (typeof req.query.variable === 'string' ? req.query.variable : 'precipitation') as BrazilMapVariable;
      const maps = await this.service.getBrazilMaps(season, year, variable);
      if (!maps) {
        res.status(503).json({ message: 'ENSO Brazil maps not synchronized yet.' });
        return;
      }
      if ((season || year) && !maps.map) {
        res.status(404).json({ message: 'Brazil map not found for the requested season.' });
        return;
      }
      res.json(maps);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      console.error('ElNino getBrazilMaps:', message);
      res.status(500).json({ message: 'Could not fetch ENSO Brazil maps.', error: message });
    }
  }

  async getBrazilOutlook(req: Request, res: Response): Promise<void> {
    try {
      const region = req.query.region as BrazilRegion | undefined;
      const outlook = await this.service.getBrazilOutlook(region);
      if (!outlook) {
        res.status(503).json({ message: 'ENSO data not synchronized yet.' });
        return;
      }
      res.json(outlook);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      console.error('ElNino getBrazilOutlook:', message);
      res.status(500).json({ message: 'Could not fetch ENSO Brazil outlook.', error: message });
    }
  }

  async getAlerts(req: Request, res: Response): Promise<void> {
    try {
      const { region, uf, severity, group } = req.query;
      const alerts = await this.service.getAlerts({ region, uf, severity, group } as AlertFilters);
      res.json(alerts);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      console.error('ElNino getAlerts:', message);
      res.status(500).json({ message: 'Could not fetch ENSO alerts.', error: message });
    }
  }

  async getAlertGeometry(req: Request, res: Response): Promise<void> {
    try {
      const { region, uf, severity, group } = req.query;
      const geometry = await this.service.getAlertGeometry({ region, uf, severity, group } as AlertFilters);
      res.json(geometry);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      console.error('ElNino getAlertGeometry:', message);
      res.status(500).json({ message: 'Could not fetch ENSO alert geometry.', error: message });
    }
  }

  async getSignals(req: Request, res: Response): Promise<void> {
    try {
      const days = req.query.days === undefined ? SIGNALS_DAYS.DEFAULT : Number(req.query.days);
      const signals = await this.service.getSignals(days);
      res.json(signals);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      console.error('ElNino getSignals:', message);
      res.status(500).json({ message: 'Could not fetch ENSO signals.', error: message });
    }
  }

  async getNews(req: Request, res: Response): Promise<void> {
    try {
      const limit = req.query.limit === undefined ? NEWS_CONFIG.LIMIT.DEFAULT : Number(req.query.limit);
      const news = await this.service.getNews(limit);
      res.json(news);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      console.error('ElNino getNews:', message);
      res.status(500).json({ message: 'Could not fetch ENSO news.', error: message });
    }
  }

  getSyncStatus(_req: Request, res: Response): void {
    res.json(this.service.getSyncStatus());
  }

  async triggerSync(req: Request, res: Response): Promise<void> {
    const task = (req.query.task ?? EnsoSyncTask.INDICES) as EnsoSyncTask;

    if (this.service.getSyncStatus().tasks[task].isSyncing) {
      res.status(409).json({ message: `ENSO ${task} sync already in progress.` });
      return;
    }

    try {
      const result = await this.service.syncTask(task, { force: true });
      res.json({ message: `ENSO ${task} sync completed.`, task, ...result });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      console.error('ElNino triggerSync:', message);
      res.status(500).json({ message: `Could not sync ENSO ${task}.`, error: message });
    }
  }
}
