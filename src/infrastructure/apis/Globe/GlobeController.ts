import { Request, Response } from 'express';
import type { ExtinctionService } from '../Extinction/ExtinctionService';
import { GLOBE_LAYER_IDS, GLOBE_SCHEMA_VERSION, LIMITS } from './GlobeTypes';
import { GlobeService, type GlobeServiceDeps } from './GlobeService';

export class GlobeController {
  private readonly service: GlobeService;

  constructor(deps: GlobeServiceDeps) {
    this.service = new GlobeService(deps);
  }

  getDiscovery(_req: Request, res: Response): void {
    res.status(200).json({
      schemaVersion: GLOBE_SCHEMA_VERSION,
      descricao:
        'Camadas normalizadas (`PontoGloboV1`). Por domínio: incêndios em `/api/fire`, oceano em `/api/ocean`; aqui ficam índice completo + sismos e espécies ameaçadas.',
      camadas: [
        {
          id: 'incendio',
          metodoHttp: 'GET',
          caminho: '/api/fire/nasa',
          indiceFornecedores: '/api/fire',
          origemUpstream: '/api/fires',
          parametrosQuery: ['limit', 'offset', 'source', 'startDate', 'endDate']
        },
        {
          id: 'ameacada_gbif',
          metodoHttp: 'GET',
          caminho: '/api/globe/especies-ameacadas',
          origemUpstream: '/api/extinction',
          requisitosMongo: true,
          parametrosQuery: [
            'limit',
            'offset',
            'category',
            'minLatitude',
            'maxLatitude',
            'minLongitude',
            'maxLongitude'
          ]
        },
        {
          id: 'sismo',
          metodoHttp: 'GET',
          caminho: '/api/globe/sismos',
          origemUpstream: '/api/earthquakes',
          parametrosQuery: ['limit', 'offset', '+ parâmetros USGS (starttime, endtime, minmagnitude, ...)']
        },
        {
          id: 'lixo_marinho',
          metodoHttp: 'GET',
          caminho: '/api/ocean/epa',
          indiceFornecedores: '/api/ocean',
          origemUpstream: '/api/ocean-pollution',
          parametrosQuery: ['limit', 'offset', 'dataset', 'layerId', 'where', 'resultRecordCount']
        },
        {
          id: 'geleira',
          metodoHttp: 'GET',
          caminho: '/api/globe/geleiras',
          indiceFornecedores: '/api/glaciers',
          origemUpstream: '/api/glaciers',
          parametrosQuery: ['limit', 'offset', 'layer', 'bbox', 'feature_count']
        }
      ],
      tipoValoresGlobe: [...GLOBE_LAYER_IDS],
      limiteGlobo: {
        padrao: LIMITS.DEFAULT,
        min: LIMITS.MIN,
        max: LIMITS.MAX,
        offset: true,
        nota: 'Use limit+offset para percorrer todo o totalMatching; um pedido pode ir até MAX.'
      }
    });
  }

  async getIncendios(req: Request, res: Response): Promise<void> {
    try {
      if (!req.app.locals.nasaFireService) {
        res.status(503).json({
          message: 'Incêndios não disponíveis: configure MAP_KEY e aguarde o serviço NASA FIRMS.'
        });
        return;
      }

      res.status(200).json(await this.service.listIncendios(req.query));
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      console.error('Globe incendios:', message);
      res.status(500).json({ message: 'Erro ao montar camada incêndios.', error: message });
    }
  }

  async getEspeciesAmeacadas(req: Request, res: Response): Promise<void> {
    try {
      const ext = req.app.locals.extinctionService as ExtinctionService | undefined;
      if (!ext) {
        res.status(503).json({
          message:
            'Camada GBIF indisponível: aguarde a ligação ao MongoDB (serviço de extinção ainda não iniciado).'
        });
        return;
      }

      res.status(200).json(await this.service.listEspeciesAmeacadas(ext, req.query));
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      console.error('Globe especies-ameacadas:', message);
      res.status(500).json({ message: 'Erro ao montar camada espécies ameaçadas.', error: message });
    }
  }

  async getSismos(req: Request, res: Response): Promise<void> {
    try {
      res.status(200).json(await this.service.listSismos(req.query));
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      console.error('Globe sismos:', message);
      res.status(500).json({ message: 'Erro ao montar camada sismos.', error: message });
    }
  }
  async getGeleiras(req: Request, res: Response): Promise<void> {
    try {
      res.status(200).json(await this.service.listGeleiras(req.query));
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      console.error('Globe geleiras:', message);
      res.status(500).json({
        message: 'Erro ao montar camada de geleiras.',
        error: message
      });
    }
  }

  async getLixoMarinho(req: Request, res: Response): Promise<void> {
    try {
      res.status(200).json(await this.service.listLixoMarinho(req.query));
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      console.error('Globe lixo-marinho:', message);
      res.status(500).json({ message: 'Erro ao montar camada lixo marinho.', error: message });
    }
  }
}
