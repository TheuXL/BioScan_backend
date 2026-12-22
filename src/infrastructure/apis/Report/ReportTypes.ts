import path from 'path';
import { GLOBE_LAYER_IDS, type RespostaCamadaGloboV1 } from '../Globe/GlobeTypes';
import type { ReportLocale } from './ReportLocale';

export const REPORT_VERSION = '1.0';

export const REPORT_LAYER_IDS = [...GLOBE_LAYER_IDS, 'aviso_inmet', 'anomalia_sst'] as const;

export type ReportLayerId = (typeof REPORT_LAYER_IDS)[number];

export const REPORT_LIMITS = {
  DEFAULT: 2000,
  MIN: 1,
  MAX: 5000
} as const;

export const REPORT_LANGUAGES = ['en', 'zh', 'hi', 'es', 'fr', 'ar', 'bn', 'pt', 'ru', 'ur', 'id', 'de', 'ja'] as const;

export type ReportLanguage = (typeof REPORT_LANGUAGES)[number];

export const REPORT_DEFAULT_LANGUAGE: ReportLanguage = 'pt';

export interface ReportFontSet {
  regular: string;
  bold: string;
  italic: string;
  mono: string;
  embedded: boolean;
}

export interface ReportLanguageConfig {
  locale: string;
  direction: 'ltr' | 'rtl';
  fonts: ReportFontSet;
  justify?: boolean;
}

const FONTS_DIR = path.join(__dirname, 'assets', 'fonts');

function embeddedFonts(family: string): ReportFontSet {
  const regular = path.join(FONTS_DIR, `${family}-Regular.ttf`);
  return {
    regular,
    bold: path.join(FONTS_DIR, `${family}-Bold.ttf`),
    italic: regular,
    mono: 'Courier',
    embedded: true
  };
}

const LATIN_FONTS: ReportFontSet = {
  regular: 'Times-Roman',
  bold: 'Times-Bold',
  italic: 'Times-Italic',
  mono: 'Courier',
  embedded: false
};

export const REPORT_LANGUAGE_CONFIG: Record<ReportLanguage, ReportLanguageConfig> = {
  en: { locale: 'en-US', direction: 'ltr', fonts: LATIN_FONTS },
  zh: { locale: 'zh-CN', direction: 'ltr', fonts: embeddedFonts('NotoSerifSC'), justify: false },
  hi: { locale: 'hi-IN', direction: 'ltr', fonts: embeddedFonts('NotoSerifDevanagari') },
  es: { locale: 'es-ES', direction: 'ltr', fonts: LATIN_FONTS },
  fr: { locale: 'fr-FR', direction: 'ltr', fonts: LATIN_FONTS },
  ar: { locale: 'ar', direction: 'rtl', fonts: embeddedFonts('NotoNaskhArabic') },
  bn: { locale: 'bn-BD', direction: 'ltr', fonts: embeddedFonts('NotoSerifBengali') },
  pt: { locale: 'pt-BR', direction: 'ltr', fonts: LATIN_FONTS },
  ru: { locale: 'ru-RU', direction: 'ltr', fonts: embeddedFonts('NotoSerif') },
  ur: { locale: 'ur-PK', direction: 'rtl', fonts: embeddedFonts('NotoNaskhArabic') },
  id: { locale: 'id-ID', direction: 'ltr', fonts: LATIN_FONTS },
  de: { locale: 'de-DE', direction: 'ltr', fonts: LATIN_FONTS },
  ja: { locale: 'ja-JP', direction: 'ltr', fonts: embeddedFonts('NotoSerifJP'), justify: false }
};

export const REPORT_BRAND = {
  name: 'BioScan',
  colors: {
    green: '#4E983D',
    blue: '#376C84',
    ink: '#1B1F23',
    muted: '#5B6670',
    ocean: '#EEF4F7',
    land: '#DCE7D8',
    landStroke: '#9DB79A',
    graticule: '#C5D3DC'
  },
  watermarkOpacity: 0.06
} as const;

export const REPORT_PAGE = {
  size: 'A4',
  margin: 72
} as const;

export const REPORT_ASSETS = {
  logo: path.join(__dirname, 'assets', 'bioscan-logo.png'),
  mark: path.join(__dirname, 'assets', 'bioscan-mark.png'),
  land: path.join(__dirname, 'assets', 'world-land.json'),
  locales: path.join(__dirname, 'locales')
} as const;

export const REPORT_TEMPORAL = {
  DAILY_MAX_SPAN_DAYS: 62,
  MAX_ROWS: 31
} as const;

export const REPORT_SEVERITY_MAX_ROWS = 12;

export interface ReportSeverityBand {
  upperBound: number;
  label: string;
}

export interface ReportLayerSource {
  cor: string;
  fonte: string;
  instituicao: string;
  portal: string;
  endpoint: string;
  severidadeLimites?: number[];
  referencias: string[];
  sites: { titulo: string; url: string }[];
}

export interface ReportLayerText {
  title: string;
  description: string[];
  severity: string;
  severityLabels?: Record<string, string>;
  severityBands?: string[];
  acronyms: Record<string, string>;
  limitations: { title: string; text: string }[];
  sites: string[];
  details: Record<string, string>;
}

export interface ReportLayerCatalogEntry {
  titulo: string;
  cor: string;
  fonte: string;
  instituicao: string;
  portal: string;
  endpoint: string;
  descricao: string[];
  severidade: string;
  severidadeRotulos?: Record<string, string>;
  severidadeFaixas?: ReportSeverityBand[];
  siglas: [string, string][];
  limitacoes: { titulo: string; texto: string }[];
  referencias: string[];
  sites: { titulo: string; descricao: string; url: string }[];
  detalhes: [string, string][];
}

export interface ReportCountRow {
  label: string;
  count: number;
}

export interface ReportExtent {
  minLat: number;
  maxLat: number;
  minLon: number;
  maxLon: number;
}

export interface ReportStatistics {
  total: number;
  totalMatching: number | null;
  periodStart: string | null;
  periodEnd: string | null;
  extent: ReportExtent | null;
  origins: ReportCountRow[];
  severity: ReportCountRow[];
  latitudeBands: ReportCountRow[];
  temporal: { granularity: 'day' | 'month'; rows: ReportCountRow[]; omitted: number };
}

export interface ReportAlertPolygon {
  color: string;
  severityLevel: number;
  shapes: number[][][][];
}

export interface ReportDocumentInput {
  layerId: ReportLayerId;
  locale: ReportLocale;
  catalog: ReportLayerCatalogEntry;
  response: RespostaCamadaGloboV1;
  stats: ReportStatistics;
  filters: [string, string][];
  generatedAt: Date;
  mapImage?: Buffer;
  alertPolygons?: ReportAlertPolygon[];
}

export interface ReportRuntimeServices {
  nasaFireService?: unknown;
  extinctionService?: unknown;
  elNinoService?: unknown;
}

export class ReportUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ReportUnavailableError';
  }
}
