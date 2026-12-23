import type { ElNinoService } from '../ELNINO/ElNinoService';
import type { AlertFilters, EnsoAlertGeometryFeature } from '../ELNINO/ElNinoTypes';
import type { ExtinctionService } from '../Extinction/ExtinctionService';
import { GlobeService, type GlobeServiceDeps } from '../Globe/GlobeService';
import {
  GLOBE_SCHEMA_VERSION,
  type GlobeQuery,
  type PontoGloboV1,
  type RespostaCamadaGloboV1
} from '../Globe/GlobeTypes';
import { resolveLayerCatalog } from './ReportCatalog';
import { ReportDocument } from './ReportDocument';
import { ReportLocale } from './ReportLocale';
import { getSstAnomalyMap } from './ReportSstImagery';
import {
  REPORT_LIMITS,
  REPORT_SEVERITY_MAX_ROWS,
  REPORT_TEMPORAL,
  ReportUnavailableError,
  type ReportAlertPolygon,
  type ReportCountRow,
  type ReportExtent,
  type ReportLanguage,
  type ReportLayerCatalogEntry,
  type ReportLayerId,
  type ReportRuntimeServices,
  type ReportStatistics
} from './ReportTypes';

const DAY_MS = 86_400_000;

function asciiFileSlug(title: string): string {
  return title
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function displayFileName(title: string, date: string): string {
  return `BioScan - ${title} - ${date}.pdf`.replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim();
}

const LATITUDE_BANDS: { min: number; max: number }[] = [
  { min: 60, max: 90 },
  { min: 30, max: 60 },
  { min: 0, max: 30 },
  { min: -30, max: 0 },
  { min: -60, max: -30 },
  { min: -90, max: -60 }
];

function countBy(values: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const value of values) {
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return counts;
}

function byCountDesc(a: ReportCountRow, b: ReportCountRow): number {
  return b.count - a.count || a.label.localeCompare(b.label);
}

function classifySeverity(
  value: PontoGloboV1['severidade'],
  catalog: ReportLayerCatalogEntry,
  unclassified: string
): string {
  if (value === null || value === undefined || String(value).trim() === '') return unclassified;
  const raw = String(value).trim();
  const label =
    catalog.severidadeRotulos?.[raw] ??
    catalog.severidadeRotulos?.[raw.toLowerCase()] ??
    catalog.severidadeRotulos?.[raw.toUpperCase()];
  if (label) return label;
  const numeric = typeof value === 'number' ? value : Number(raw);
  if (catalog.severidadeFaixas && Number.isFinite(numeric)) {
    const band = catalog.severidadeFaixas.find((b) => numeric < b.upperBound);
    if (band) return band.label;
  }
  return raw;
}

function severityRows(
  pontos: PontoGloboV1[],
  catalog: ReportLayerCatalogEntry,
  locale: ReportLocale
): ReportCountRow[] {
  const unclassifiedLabel = locale.text('statistics.unclassified');
  const counts = countBy(pontos.map((p) => classifySeverity(p.severidade, catalog, unclassifiedLabel)));
  const preferred = [
    ...(catalog.severidadeFaixas ?? []).map((b) => b.label),
    ...Object.values(catalog.severidadeRotulos ?? {})
  ];
  const ordered: ReportCountRow[] = [];
  for (const label of new Set(preferred)) {
    const count = counts.get(label);
    if (count) {
      ordered.push({ label, count });
      counts.delete(label);
    }
  }
  const unclassified = counts.get(unclassifiedLabel);
  counts.delete(unclassifiedLabel);
  const rest = [...counts.entries()].map(([label, count]) => ({ label, count })).sort(byCountDesc);
  const rows = [...ordered, ...rest];
  if (rows.length > REPORT_SEVERITY_MAX_ROWS) {
    const kept = rows.slice(0, REPORT_SEVERITY_MAX_ROWS - 1);
    const others = rows.slice(REPORT_SEVERITY_MAX_ROWS - 1).reduce((sum, r) => sum + r.count, 0);
    rows.splice(0, rows.length, ...kept, { label: locale.text('statistics.others'), count: others });
  }
  if (unclassified) rows.push({ label: unclassifiedLabel, count: unclassified });
  return rows;
}

function latitudeBandRows(pontos: PontoGloboV1[], locale: ReportLocale): ReportCountRow[] {
  const labels = locale.object<string[]>('statistics.bands');
  return LATITUDE_BANDS.map((band, i) => ({
    label: labels[i],
    count: pontos.filter(
      (p) => p.lat >= band.min && (p.lat < band.max || (band.max === 90 && p.lat <= 90))
    ).length
  }));
}

function computeExtent(pontos: PontoGloboV1[]): ReportExtent | null {
  const valid = pontos.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon));
  if (valid.length === 0) return null;
  return valid.reduce<ReportExtent>(
    (acc, p) => ({
      minLat: Math.min(acc.minLat, p.lat),
      maxLat: Math.max(acc.maxLat, p.lat),
      minLon: Math.min(acc.minLon, p.lon),
      maxLon: Math.max(acc.maxLon, p.lon)
    }),
    { minLat: 90, maxLat: -90, minLon: 180, maxLon: -180 }
  );
}

function previousUtcDate(now = new Date()): string {
  const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function asPosition(value: unknown): [number, number] | null {
  if (!Array.isArray(value) || value.length < 2) return null;
  const lon = Number(value[0]);
  const lat = Number(value[1]);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return [lon, lat];
}

function ringCentroid(ring: unknown): { lat: number; lon: number } | null {
  if (!Array.isArray(ring) || ring.length === 0) return null;
  const positions = ring.map(asPosition).filter((position): position is [number, number] => position !== null);
  if (positions.length === 0) return null;
  return {
    lon: positions.reduce((sum, position) => sum + position[0], 0) / positions.length,
    lat: positions.reduce((sum, position) => sum + position[1], 0) / positions.length
  };
}

function geometryCentroid(geometry: Record<string, unknown>): { lat: number; lon: number } | null {
  const coordinates = geometry.coordinates;
  if (geometry.type === 'Polygon' && Array.isArray(coordinates)) {
    return ringCentroid(coordinates[0]);
  }
  if (geometry.type === 'MultiPolygon' && Array.isArray(coordinates)) {
    const centroids = coordinates
      .map((polygon) => (Array.isArray(polygon) ? ringCentroid(polygon[0]) : null))
      .filter((centroid): centroid is { lat: number; lon: number } => centroid !== null);
    if (centroids.length === 0) return null;
    return {
      lat: centroids.reduce((sum, centroid) => sum + centroid.lat, 0) / centroids.length,
      lon: centroids.reduce((sum, centroid) => sum + centroid.lon, 0) / centroids.length
    };
  }
  return null;
}

function readAlertFilters(query: GlobeQuery): AlertFilters {
  const filters: AlertFilters = {};
  if (typeof query.region === 'string' && query.region) filters.region = query.region as AlertFilters['region'];
  if (typeof query.uf === 'string' && query.uf) filters.uf = query.uf;
  if (typeof query.severity === 'string' && query.severity) {
    filters.severity = query.severity as AlertFilters['severity'];
  }
  if (typeof query.group === 'string' && query.group) filters.group = query.group as AlertFilters['group'];
  return filters;
}

function asRing(value: unknown): number[][] | null {
  if (!Array.isArray(value) || value.length < 3) return null;
  const ring = value
    .map(asPosition)
    .filter((position): position is [number, number] => position !== null)
    .map(([lon, lat]) => [lon, lat]);
  return ring.length >= 3 ? ring : null;
}

function polygonShapes(geometry: Record<string, unknown>): number[][][][] {
  const coordinates = geometry.coordinates;
  if (geometry.type === 'Polygon' && Array.isArray(coordinates)) {
    const rings = coordinates.map(asRing).filter((ring): ring is number[][] => ring !== null);
    return rings.length > 0 ? [rings] : [];
  }
  if (geometry.type === 'MultiPolygon' && Array.isArray(coordinates)) {
    return coordinates
      .map((polygon) =>
        Array.isArray(polygon) ? polygon.map(asRing).filter((ring): ring is number[][] => ring !== null) : []
      )
      .filter((rings) => rings.length > 0);
  }
  return [];
}

function toAlertPolygon(feature: EnsoAlertGeometryFeature): ReportAlertPolygon | null {
  const shapes = polygonShapes(feature.geometry);
  if (shapes.length === 0) return null;
  return {
    color: feature.properties.color || '#F59E0B',
    severityLevel: feature.properties.severityLevel,
    shapes
  };
}

function toAlertPoint(feature: EnsoAlertGeometryFeature): PontoGloboV1 | null {
  const centroid = geometryCentroid(feature.geometry);
  if (!centroid) return null;
  const { properties } = feature;
  return {
    lat: centroid.lat,
    lon: centroid.lon,
    tipo: 'aviso_inmet',
    momento: toIso(properties.start),
    origem: 'INMET',
    idFonte: String(properties.alertId),
    severidade: properties.severity,
    titulo: properties.event,
    detalhes: {
      event: properties.event,
      severity: properties.severity,
      states: properties.states,
      regions: properties.regions,
      end: toIso(properties.end),
      color: properties.color,
      active: properties.active
    }
  };
}

function layerEnvelope(
  camada: string,
  pontos: PontoGloboV1[],
  totalMatching: number,
  limit: number
): RespostaCamadaGloboV1 {
  return {
    schemaVersion: GLOBE_SCHEMA_VERSION,
    camada,
    count: pontos.length,
    totalMatching,
    limit,
    pontos
  };
}

function temporalStatistics(pontos: PontoGloboV1[]): Pick<ReportStatistics, 'periodStart' | 'periodEnd' | 'temporal'> {
  const times = pontos
    .map((p) => (p.momento ? Date.parse(p.momento) : Number.NaN))
    .filter((t) => Number.isFinite(t));
  if (times.length === 0) {
    return { periodStart: null, periodEnd: null, temporal: { granularity: 'day', rows: [], omitted: 0 } };
  }
  const min = Math.min(...times);
  const max = Math.max(...times);
  const daily = (max - min) / DAY_MS <= REPORT_TEMPORAL.DAILY_MAX_SPAN_DAYS;
  const keyLength = daily ? 10 : 7;
  const counts = countBy(times.map((t) => new Date(t).toISOString().slice(0, keyLength)));
  const all = [...counts.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.label.localeCompare(a.label));
  const rows = all.slice(0, REPORT_TEMPORAL.MAX_ROWS);
  const omitted = all.slice(REPORT_TEMPORAL.MAX_ROWS).reduce((sum, r) => sum + r.count, 0);
  return {
    periodStart: new Date(min).toISOString(),
    periodEnd: new Date(max).toISOString(),
    temporal: { granularity: daily ? 'day' : 'month', rows, omitted }
  };
}

export class ReportService {
  private readonly globe: GlobeService;

  constructor(deps: GlobeServiceDeps) {
    this.globe = new GlobeService(deps);
  }

  async generatePdf(
    layerId: ReportLayerId,
    query: GlobeQuery,
    runtime: ReportRuntimeServices,
    language: ReportLanguage
  ): Promise<{ buffer: Buffer; fileName: string; downloadName: string }> {
    const reportQuery: GlobeQuery = { ...query, limit: String(query.limit ?? REPORT_LIMITS.DEFAULT) };
    if (layerId === 'anomalia_sst' && (reportQuery.date === undefined || reportQuery.date === '')) {
      reportQuery.date = previousUtcDate();
    }
    const alertLayer = layerId === 'aviso_inmet' ? await this.loadAvisosInmet(reportQuery, runtime) : null;
    const response = alertLayer?.response ?? (await this.fetchLayer(layerId, reportQuery, runtime));
    const locale = new ReportLocale(language);
    const catalog = resolveLayerCatalog(locale, layerId);
    const generatedAt = new Date();
    const mapImage = layerId === 'anomalia_sst' ? await this.readSstMap(String(reportQuery.date)) : undefined;
    const buffer = await new ReportDocument({
      layerId,
      locale,
      catalog,
      response,
      stats: this.buildStatistics(response, catalog, locale),
      filters: this.describeFilters(reportQuery, locale),
      generatedAt,
      mapImage,
      alertPolygons: alertLayer?.polygons
    }).render();
    const date = generatedAt.toISOString().slice(0, 10);
    const slug = asciiFileSlug(catalog.titulo);
    return {
      buffer,
      fileName: slug.length >= 8
        ? `bioscan-${slug}-${language}-${date}.pdf`
        : `bioscan-${layerId}-${language}-${date}.pdf`,
      downloadName: displayFileName(catalog.titulo, date)
    };
  }

  buildStatistics(
    response: RespostaCamadaGloboV1,
    catalog: ReportLayerCatalogEntry,
    locale: ReportLocale
  ): ReportStatistics {
    const { pontos } = response;
    const origins = [...countBy(pontos.map((p) => p.origem)).entries()]
      .map(([label, count]) => ({ label, count }))
      .sort(byCountDesc);
    return {
      total: pontos.length,
      totalMatching: response.totalMatching ?? null,
      extent: computeExtent(pontos),
      origins,
      severity: severityRows(pontos, catalog, locale),
      latitudeBands: latitudeBandRows(pontos, locale),
      ...temporalStatistics(pontos)
    };
  }

  private describeFilters(query: GlobeQuery, locale: ReportLocale): [string, string][] {
    const labels = locale.object<Record<string, string>>('query.labels');
    return Object.entries(query)
      .filter(([, value]) => value !== undefined && value !== null && String(value) !== '')
      .map(([key, value]) => [labels[key] ?? key, String(value)]);
  }

  private fetchLayer(
    layerId: ReportLayerId,
    query: GlobeQuery,
    runtime: ReportRuntimeServices
  ): Promise<RespostaCamadaGloboV1> {
    switch (layerId) {
      case 'incendio':
        if (!runtime.nasaFireService) {
          throw new ReportUnavailableError(
            'Relatório de incêndios indisponível: o serviço NASA FIRMS não está ativo.'
          );
        }
        return this.globe.listIncendios(query);
      case 'ameacada_gbif':
        if (!runtime.extinctionService) {
          throw new ReportUnavailableError(
            'Relatório de espécies ameaçadas indisponível: aguarde a ligação ao MongoDB.'
          );
        }
        return this.globe.listEspeciesAmeacadas(runtime.extinctionService as ExtinctionService, query);
      case 'sismo':
        return this.globe.listSismos(query);
      case 'geleira':
        return this.globe.listGeleiras(query);
      case 'lixo_marinho':
        return this.globe.listLixoMarinho(query);
      case 'aviso_inmet':
        return this.loadAvisosInmet(query, runtime).then((layer) => layer.response);
      case 'anomalia_sst':
        return Promise.resolve(this.listAnomaliaSst(query));
    }
  }

  private async loadAvisosInmet(
    query: GlobeQuery,
    runtime: ReportRuntimeServices
  ): Promise<{ response: RespostaCamadaGloboV1; polygons: ReportAlertPolygon[] }> {
    if (!runtime.elNinoService) {
      throw new ReportUnavailableError(
        'Relatório de avisos do INMET indisponível: aguarde a ligação ao MongoDB.'
      );
    }
    const geometry = await (runtime.elNinoService as ElNinoService).getAlertGeometry(readAlertFilters(query));
    const limit = Number(query.limit ?? REPORT_LIMITS.DEFAULT);
    const features = geometry.features.slice(0, limit);
    const pontos = features.map(toAlertPoint).filter((ponto): ponto is PontoGloboV1 => ponto !== null);
    const polygons = features
      .map(toAlertPolygon)
      .filter((polygon): polygon is ReportAlertPolygon => polygon !== null);
    return {
      response: layerEnvelope('aviso_inmet', pontos, geometry.features.length, limit),
      polygons
    };
  }

  private async readSstMap(date: string): Promise<Buffer | undefined> {
    try {
      return await getSstAnomalyMap(date);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      console.error('Report SST imagery:', message);
      return undefined;
    }
  }

  private listAnomaliaSst(query: GlobeQuery): RespostaCamadaGloboV1 {
    const limit = Number(query.limit ?? REPORT_LIMITS.DEFAULT);
    return layerEnvelope('anomalia_sst', [], 0, limit);
  }
}
