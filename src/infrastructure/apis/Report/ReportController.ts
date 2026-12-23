import axios from 'axios';
import { Request, Response } from 'express';
import { ReportService } from './ReportService';
import {
  REPORT_DEFAULT_LANGUAGE,
  ReportUnavailableError,
  type ReportLanguage,
  type ReportLayerId
} from './ReportTypes';

export class ReportController {
  constructor(private readonly service: ReportService) {}

  async downloadPdf(req: Request, res: Response): Promise<void> {
    try {
      const { lang, ...query } = req.query;
      const { buffer, fileName, downloadName } = await this.service.generatePdf(
        req.params.layerId as ReportLayerId,
        query,
        req.app.locals,
        (lang as ReportLanguage | undefined) ?? REPORT_DEFAULT_LANGUAGE
      );
      res
        .status(200)
        .set({
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="${fileName}"; filename*=UTF-8''${encodeURIComponent(downloadName)}`,
          'Content-Length': String(buffer.length),
          'Access-Control-Expose-Headers': 'Content-Disposition'
        })
        .send(buffer);
    } catch (error: unknown) {
      if (error instanceof ReportUnavailableError) {
        res.status(503).json({ message: error.message });
        return;
      }
      const message = error instanceof Error ? error.message : String(error);
      console.error('Report downloadPdf:', message);
      if (axios.isAxiosError(error)) {
        res.status(502).json({ message: 'Fonte externa indisponível para gerar o relatório.', error: message });
        return;
      }
      res.status(500).json({ message: 'Erro ao gerar o relatório PDF.', error: message });
    }
  }
}
