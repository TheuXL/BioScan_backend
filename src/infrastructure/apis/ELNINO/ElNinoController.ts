import { Request, Response } from 'express';
import { ElNinoService } from './ElNinoService';
import { parseIndexNames } from './ElNinoMiddleware';
import { DEFAULT_INDICES, EnsoIndex, GetSeriesOptions } from './ElNinoTypes';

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

  getSyncStatus(_req: Request, res: Response): void {
    res.json(this.service.getSyncStatus());
  }

  async triggerSync(_req: Request, res: Response): Promise<void> {
    if (this.service.getSyncStatus().isSyncing) {
      res.status(409).json({ message: 'ENSO sync already in progress.' });
      return;
    }

    try {
      const result = await this.service.syncIndices();
      res.json({ message: 'ENSO indices sync completed.', ...result });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      console.error('ElNino triggerSync:', message);
      res.status(500).json({ message: 'Could not sync ENSO indices.', error: message });
    }
  }
}
