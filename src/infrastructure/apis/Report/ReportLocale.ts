import fs from 'fs';
import path from 'path';
import i18next, { type TFunction } from 'i18next';
import {
  REPORT_ASSETS,
  REPORT_DEFAULT_LANGUAGE,
  REPORT_LANGUAGE_CONFIG,
  REPORT_LANGUAGES,
  type ReportLanguage,
  type ReportLanguageConfig
} from './ReportTypes';

const i18n = i18next.createInstance();

void i18n.init({
  resources: Object.fromEntries(
    REPORT_LANGUAGES.map((language) => [
      language,
      { translation: JSON.parse(fs.readFileSync(path.join(REPORT_ASSETS.locales, `${language}.json`), 'utf8')) }
    ])
  ),
  lng: REPORT_DEFAULT_LANGUAGE,
  fallbackLng: REPORT_DEFAULT_LANGUAGE,
  supportedLngs: [...REPORT_LANGUAGES],
  initAsync: false,
  interpolation: { escapeValue: false }
});

export function isReportLanguage(value: unknown): value is ReportLanguage {
  return REPORT_LANGUAGES.includes(value as ReportLanguage);
}

export class ReportLocale {
  readonly config: ReportLanguageConfig;
  private readonly t: TFunction;
  private readonly intlLocale: string;

  constructor(readonly language: ReportLanguage) {
    this.config = REPORT_LANGUAGE_CONFIG[language];
    this.t = i18n.getFixedT(language);
    this.intlLocale = `${this.config.locale}-u-nu-latn`;
  }

  text(key: string, values: Record<string, unknown> = {}): string {
    return String(this.t(key, values));
  }

  object<T>(key: string, values: Record<string, unknown> = {}): T {
    return this.t(key, { ...values, returnObjects: true }) as unknown as T;
  }

  formatInteger(value: number): string {
    return value.toLocaleString(this.intlLocale);
  }

  formatDecimal(value: number, digits: number): string {
    return value.toLocaleString(this.intlLocale, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  }

  formatNumber(value: number): string {
    return value.toLocaleString(this.intlLocale, { maximumFractionDigits: 2 });
  }

  formatPercent(part: number, total: number): string {
    return `${this.formatDecimal(total > 0 ? (part / total) * 100 : 0, 1)}%`;
  }

  formatMonthYear(date: Date): string {
    const text = date.toLocaleDateString(this.intlLocale, { month: 'long', year: 'numeric', timeZone: 'UTC' });
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  compare(a: string, b: string): number {
    return a.localeCompare(b, this.intlLocale);
  }
}
