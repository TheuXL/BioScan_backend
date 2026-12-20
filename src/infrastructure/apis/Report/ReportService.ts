import type { ExtinctionService } from '../Extinction/ExtinctionService';
import { GlobeService, type GlobeServiceDeps } from '../Globe/GlobeService';
import type { GlobeLayerId, GlobeQuery, PontoGloboV1, RespostaCamadaGloboV1 } from '../Globe/GlobeTypes';
import { resolveLayerCatalog } from './ReportCatalog';
import { ReportDocument } from './ReportDocument';
import { ReportLocale } from './ReportLocale';
import {
  REPORT_LIMITS,
  REPORT_SEVERITY_MAX_ROWS,
  REPORT_TEMPORAL,
  ReportUnavailableError,
  type ReportCountRow,
  type ReportExtent,
  type ReportLanguage,
  type ReportLayerCatalogEntry,
  type ReportRuntimeServices,
  type ReportStatistics
} from './ReportTypes';

const DAY_MS = 86_400_000;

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
    layerId: GlobeLayerId,
    query: GlobeQuery,
    runtime: ReportRuntimeServices,
    language: ReportLanguage
  ): Promise<{ buffer: Buffer; fileName: string }> {
    const reportQuery: GlobeQuery = { ...query, limit: String(query.limit ?? REPORT_LIMITS.DEFAULT) };
    const response = await this.fetchLayer(layerId, reportQuery, runtime);
    const locale = new ReportLocale(language);
    const catalog = resolveLayerCatalog(locale, layerId);
    const generatedAt = new Date();
    const buffer = await new ReportDocument({
      layerId,
      locale,
      catalog,
      response,
      stats: this.buildStatistics(response, catalog, locale),
      filters: this.describeFilters(reportQuery, locale),
      generatedAt
    }).render();
    return {
      buffer,
      fileName: `bioscan-${layerId}-${language}-${generatedAt.toISOString().slice(0, 10)}.pdf`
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
    layerId: GlobeLayerId,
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
    }
  }
}
