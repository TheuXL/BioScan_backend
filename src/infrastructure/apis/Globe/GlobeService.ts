import { NasaFireModel } from '../NASA/NasaFire/NasaFireModels';
import { UsgsEarthquakeService } from '../UsgsEarthquake/UsgsEarthquakeService';
import { DEFAULT_QUERY_PARAMS } from '../UsgsEarthquake/UsgsEarthquakeTypes';
import { GlimsService } from '../GLIMS/GlimsService';
import { OceanPollutionService } from '../OceanPollution/OceanPollutionService';
import { EPA_R9_MARINE_DEBRIS_DATASETS, HTTP_CONFIG as OceanHttpCfg } from '../OceanPollution/OceanPollutionTypes';
import type { ExtinctionService } from '../Extinction/ExtinctionService';
import { GLOBE_SCHEMA_VERSION, LIMITS, type GlobeQuery, type RespostaCamadaGloboV1 } from './GlobeTypes';
import {
  geoJsonParaLixoMarinho,
  geoJsonParaSismos,
  geoJsonParaGeleiras,
  normalizarAmeacadaGbif,
  normalizarIncendio
} from './GlobeNormalization';

export interface GlobeServiceDeps {
  usgs: UsgsEarthquakeService;
  ocean: OceanPollutionService;
  glims: GlimsService;
}

function envelope(
  camadaId: string,
  pontos: RespostaCamadaGloboV1['pontos'],
  opts?: { totalMatching?: number; offset?: number; limit?: number; hasMore?: boolean }
): RespostaCamadaGloboV1 {
  const offset = opts?.offset ?? 0;
  const limit = opts?.limit;
  const totalMatching = opts?.totalMatching;
  const out: RespostaCamadaGloboV1 = {
    schemaVersion: GLOBE_SCHEMA_VERSION,
    camada: camadaId,
    count: pontos.length,
    pontos
  };
  if (totalMatching !== undefined) {
    out.totalMatching = totalMatching;
  }
  if (opts?.offset !== undefined) {
    out.offset = offset;
  }
  if (limit !== undefined) {
    out.limit = limit;
  }
  if (opts?.hasMore !== undefined) {
    out.hasMore = opts.hasMore;
  } else if (totalMatching !== undefined && limit !== undefined) {
    out.hasMore = offset + pontos.length < totalMatching;
  }
  return out;
}

function parseLimit(query: GlobeQuery): number {
  return Number.parseInt(String(query.limit ?? LIMITS.DEFAULT), 10);
}

function parseOffset(query: GlobeQuery): number {
  const raw = query.offset;
  if (raw === undefined || raw === null || String(raw) === '') return 0;
  const n = Number.parseInt(String(raw), 10);
  return Number.isInteger(n) && n >= 0 ? n : 0;
}

export class GlobeService {
  constructor(private readonly deps: GlobeServiceDeps) {}

  async listIncendios(query: GlobeQuery): Promise<RespostaCamadaGloboV1> {
    const limit = parseLimit(query);
    const offset = parseOffset(query);
    const { source, startDate, endDate } = query;

    const filter: Record<string, unknown> = {};
    if (source) filter.source = source;
    if (startDate || endDate) {
      filter.acq_date = {};
      if (startDate) (filter.acq_date as Record<string, string>).$gte = String(startDate);
      if (endDate) (filter.acq_date as Record<string, string>).$lte = String(endDate);
    }

    const totalMatching = await NasaFireModel.countDocuments(filter);
    const docs = await NasaFireModel.find(filter)
      .sort({ acq_date: -1, acq_time: -1 })
      .skip(offset)
      .limit(limit)
      .lean();

    const pontos = docs.map((d) => normalizarIncendio(d as Parameters<typeof normalizarIncendio>[0]));
    return envelope('incendio', pontos, { totalMatching, offset, limit });
  }

  async listEspeciesAmeacadas(
    extinction: ExtinctionService,
    query: GlobeQuery
  ): Promise<RespostaCamadaGloboV1> {
    const limit = parseLimit(query);
    const offset = parseOffset(query);
    const category =
      query.category !== undefined && String(query.category) !== ''
        ? String(query.category).trim().toUpperCase()
        : undefined;

    let minLatitude: number | undefined;
    let maxLatitude: number | undefined;
    let minLongitude: number | undefined;
    let maxLongitude: number | undefined;
    if (
      query.minLatitude !== undefined &&
      query.maxLatitude !== undefined &&
      query.minLongitude !== undefined &&
      query.maxLongitude !== undefined
    ) {
      minLatitude = Number.parseFloat(String(query.minLatitude));
      maxLatitude = Number.parseFloat(String(query.maxLatitude));
      minLongitude = Number.parseFloat(String(query.minLongitude));
      maxLongitude = Number.parseFloat(String(query.maxLongitude));
    }

    const totalMatching = await extinction.countOccurrences({
      category,
      minLatitude,
      maxLatitude,
      minLongitude,
      maxLongitude
    });

    const rows = await extinction.listOccurrences({
      limit,
      offset,
      category,
      minLatitude,
      maxLatitude,
      minLongitude,
      maxLongitude
    });

    const pontos = rows.map((d) =>
      normalizarAmeacadaGbif(d as Parameters<typeof normalizarAmeacadaGbif>[0])
    );
    return envelope('ameacada_gbif', pontos, { totalMatching, offset, limit });
  }

  async listSismos(query: GlobeQuery): Promise<RespostaCamadaGloboV1> {
    const limit = parseLimit(query);
    const offset = parseOffset(query);

    const base = this.deps.usgs.parseExpressQuery(query);
    const { offset: _o, limit: _l, ...usgsRest } = base;
    const params: Record<string, string> = {
      ...DEFAULT_QUERY_PARAMS,
      ...usgsRest,
      format: 'geojson',
      limit: String(Math.min(limit, 20_000))
    };
    if (offset > 0) {
      params.offset = String(offset);
    }

    const raw = await this.deps.usgs.queryEvents(params);
    let pontos = geoJsonParaSismos(raw);
    if (pontos.length > limit) {
      pontos = pontos.slice(0, limit);
    }

    const meta =
      raw && typeof raw === 'object' && 'metadata' in raw
        ? (raw as { metadata?: { count?: number } }).metadata
        : undefined;
    const totalMatching =
      typeof meta?.count === 'number' ? meta.count : offset + pontos.length;

    return envelope('sismo', pontos, { totalMatching, offset, limit });
  }

  async listGeleiras(query: GlobeQuery): Promise<RespostaCamadaGloboV1> {
    const limit = parseLimit(query);
    const offset = parseOffset(query);
    const layer = String(query.layer ?? 'outlines');
    const bbox = String(query.bbox ?? '-180,-90,180,90');
    const featureCountRaw = query.feature_count;
    const featureCount = featureCountRaw
      ? Number.parseInt(String(featureCountRaw), 10)
      : limit + offset;
    const fetchCount = Number.isFinite(featureCount)
      ? Math.max(featureCount, limit + offset)
      : limit + offset;

    const raw = await this.deps.glims.getLayerGeoJson(layer, {
      bbox,
      srs: 'EPSG:4326',
      feature_count: fetchCount
    });

    let pontos = geoJsonParaGeleiras(raw);
    const totalMatching = pontos.length;
    if (offset > 0) {
      pontos = pontos.slice(offset);
    }
    if (pontos.length > limit) {
      pontos = pontos.slice(0, limit);
    }

    return envelope('geleira', pontos, { totalMatching, offset, limit });
  }

  async listLixoMarinho(query: GlobeQuery): Promise<RespostaCamadaGloboV1> {
    const limit = parseLimit(query);
    const offset = parseOffset(query);
    const dataset = query.dataset
      ? String(query.dataset)
      : EPA_R9_MARINE_DEBRIS_DATASETS[0];
    const layerId = Number.parseInt(String(query.layerId ?? '1'), 10);
    const resultRecordCount = Number.parseInt(
      String(query.resultRecordCount ?? Math.min(limit, OceanHttpCfg.MAX_RESULT_RECORD_COUNT)),
      10
    );

    const pageSize = Math.min(
      Math.max(resultRecordCount, 1),
      OceanHttpCfg.MAX_RESULT_RECORD_COUNT,
      limit
    );

    const raw = await this.deps.ocean.queryLayerGeoJson(dataset, layerId, {
      resultRecordCount: pageSize,
      resultOffset: offset,
      where: query.where ? String(query.where) : undefined
    });

    let pontos = geoJsonParaLixoMarinho(raw, dataset);
    if (pontos.length > limit) {
      pontos = pontos.slice(0, limit);
    }

    return envelope('lixo_marinho', pontos, {
      offset,
      limit,
      hasMore: pontos.length >= pageSize
    });
  }
}
