import { resolveContractFields } from './ReportCatalog';
import type { ReportLocale } from './ReportLocale';
import { ReportPdfLayout, type ReportTableColumn } from './ReportPdfLayout';
import {
  REPORT_ASSETS,
  REPORT_BRAND,
  REPORT_VERSION,
  type ReportCountRow,
  type ReportDocumentInput
} from './ReportTypes';

function formatUtc(iso: string | null): string {
  if (!iso) return '-';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '-';
  return `${date.toISOString().slice(0, 10)} ${date.toISOString().slice(11, 16)}`;
}

function formatGeneratedAt(date: Date): string {
  return `${formatUtc(date.toISOString())} UTC`;
}

export class ReportDocument {
  private readonly layout: ReportPdfLayout;
  private readonly locale: ReportLocale;
  private readonly sectionCounters = [0, 0, 0];

  constructor(private readonly input: ReportDocumentInput) {
    this.locale = input.locale;
    const title = input.catalog.titulo;
    this.layout = new ReportPdfLayout(input.locale, {
      title: `${REPORT_BRAND.name} - ${title}`,
      subject: this.t('meta.subject', { title }),
      keywords: `BioScan, ${input.catalog.fonte}, ${input.layerId}, ${this.t('meta.keyword')}`
    });
  }

  render(): Promise<Buffer> {
    this.renderCover();
    this.layout.addPage();
    this.renderFrontMatter();
    this.layout.addPage();
    const contentsPageIndex = this.layout.pageNumber - 1;
    this.layout.addPage();
    this.renderIntroduction();
    this.renderQuery();
    this.renderStatistics();
    this.renderRecords();
    this.renderLimitations();
    this.renderFaq();
    this.renderReferences();
    this.renderSites();
    this.renderAppendix();
    this.layout.renderContents(contentsPageIndex);
    return this.layout.finalize();
  }

  private t(key: string, values?: Record<string, unknown>): string {
    return this.locale.text(key, values);
  }

  private countRows(rows: ReportCountRow[], total: number): string[][] {
    return rows.map((row) => [row.label, this.locale.formatInteger(row.count), this.locale.formatPercent(row.count, total)]);
  }

  private formatSeverity(value: string | number | null): string {
    if (value === null || value === undefined || String(value).trim() === '') return '-';
    const raw = String(value).trim();
    const labels = this.input.catalog.severidadeRotulos;
    const label = labels?.[raw] ?? labels?.[raw.toLowerCase()] ?? labels?.[raw.toUpperCase()];
    if (label) return label;
    if (typeof value === 'number') return this.locale.formatNumber(value);
    return raw;
  }

  private section(level: number, title: string): void {
    this.sectionCounters[level] += 1;
    for (let i = level + 1; i < this.sectionCounters.length; i++) {
      this.sectionCounters[i] = 0;
    }
    const number = this.sectionCounters.slice(0, level + 1).join('.');
    this.layout.heading(level, number, title);
  }

  private get periodText(): string {
    const { periodStart, periodEnd } = this.input.stats;
    if (!periodStart || !periodEnd) return '';
    return this.t('frontMatter.period', {
      start: formatUtc(periodStart).slice(0, 10),
      end: formatUtc(periodEnd).slice(0, 10)
    });
  }

  private renderCover(): void {
    const { layout } = this;
    const { doc } = layout;
    const { catalog, response, generatedAt } = this.input;

    layout.setFont('bold', 18);
    layout.write(this.t('cover.title', { title: catalog.titulo }), layout.left, 96, layout.contentWidth, {
      align: 'center'
    });
    layout.write(this.t('cover.version', { version: REPORT_VERSION }), layout.left, doc.y, layout.contentWidth, {
      align: 'center'
    });
    doc.moveDown(1.2);

    layout.worldMap(response.pontos, catalog.cor, {
      width: layout.contentWidth,
      overlay: this.input.mapImage,
      polygons: this.input.alertPolygons,
      maxHeight: this.input.alertPolygons?.length ? 250 : undefined
    });
    doc.moveDown(1.2);

    const line = (text: string, font: 'regular' | 'italic' = 'regular'): void => {
      layout.setFont(font, 11);
      layout.write(text, layout.left, doc.y, layout.contentWidth, { align: 'center' });
    };
    line(this.t('cover.platform', { name: REPORT_BRAND.name }));
    line(this.t('brand.tagline'), 'italic');
    doc.moveDown(0.8);
    line(this.t('cover.source', { source: catalog.fonte }));
    line(catalog.instituicao, 'italic');
    doc.moveDown(0.8);
    line(this.locale.formatMonthYear(generatedAt));

    layout.image(REPORT_ASSETS.logo, 190, doc.page.height - doc.page.margins.bottom - 90);
  }

  private renderFrontMatter(): void {
    const { layout } = this;
    const { catalog, stats, generatedAt } = this.input;

    layout.centeredTitle(this.t('frontMatter.technicalInfo'));
    layout.table(
      [
        { header: this.t('frontMatter.topic'), width: 130 },
        { header: this.t('frontMatter.reference'), width: 290, wrap: true }
      ],
      [
        [this.t('frontMatter.primarySource'), `${catalog.fonte} - ${catalog.instituicao}`],
        [this.t('frontMatter.sourcePortal'), catalog.portal]
      ]
    );

    layout.doc.moveDown(1.5);
    layout.centeredTitle(this.t('frontMatter.acronyms'));
    layout.table(
      [
        { header: this.t('frontMatter.acronym'), width: 80 },
        { header: this.t('frontMatter.meaning'), width: 300, wrap: true }
      ],
      [...catalog.siglas].sort((a, b) => this.locale.compare(a[0], b[0])),
      { showHeader: false }
    );

    layout.doc.moveDown(1.5);
    layout.centeredTitle(this.t('frontMatter.history'));
    const [year, month] = generatedAt.toISOString().slice(0, 7).split('-');
    layout.table(
      [
        { header: this.t('frontMatter.revision'), width: 55, align: 'center' },
        { header: this.t('frontMatter.date'), width: 60, align: 'center' },
        { header: this.t('frontMatter.description'), width: 300, wrap: true }
      ],
      [
        [
          REPORT_VERSION,
          `${month}/${year}`,
          this.t('frontMatter.historyEntry', { date: formatGeneratedAt(generatedAt) })
        ]
      ]
    );

    layout.doc.moveDown(3);
    const coverDate = this.input.filters.find(([label]) => label === this.t('query.labels.date'))?.[1];
    layout.paragraph(
      this.input.mapImage && coverDate
        ? this.t('frontMatter.coverNoteImagery', { date: coverDate, title: catalog.titulo })
        : this.input.alertPolygons?.length
          ? this.t('frontMatter.coverNotePolygons', {
              count: this.locale.formatInteger(stats.total),
              title: catalog.titulo,
              period: this.periodText
            })
          : this.t('frontMatter.coverNote', {
              count: this.locale.formatInteger(stats.total),
              title: catalog.titulo,
              period: this.periodText
            }),
      { font: 'italic', size: 10, align: 'left' }
    );
  }

  private renderIntroduction(): void {
    const { layout } = this;
    const { catalog } = this.input;

    this.section(0, this.t('introduction.title'));
    layout.paragraph(this.t('introduction.text', { title: catalog.titulo }));

    this.section(1, this.t('introduction.aboutTitle'));
    layout.paragraph(this.t('introduction.aboutText'));

    this.section(1, this.t('introduction.sourceTitle'));
    catalog.descricao.forEach((text) => layout.paragraph(text));

    this.section(1, this.t('introduction.terminologyTitle'));
    this.section(2, this.t('introduction.recordTitle'));
    layout.paragraph(this.t('introduction.recordText'));
    this.section(2, this.t('introduction.severityTitle'));
    layout.paragraph(catalog.severidade);
    this.section(2, this.t('introduction.timeTitle'));
    layout.paragraph(this.t('introduction.timeText'));
    this.section(2, this.t('introduction.coordinatesTitle'));
    layout.paragraph(this.t('introduction.coordinatesText'));
  }

  private renderQuery(): void {
    const { layout, locale } = this;
    const { catalog, stats, filters, generatedAt } = this.input;

    this.section(0, this.t('query.title'));
    layout.paragraph(this.t('query.text', { date: formatGeneratedAt(generatedAt) }));
    const rows: string[][] = [
      [this.t('query.layer'), catalog.titulo],
      ...filters,
      [this.t('query.included'), locale.formatInteger(stats.total)]
    ];
    if (stats.totalMatching !== null) {
      rows.push([this.t('query.totalMatching'), locale.formatInteger(stats.totalMatching)]);
    }
    rows.push([this.t('query.generatedAt'), formatGeneratedAt(generatedAt)]);
    layout.table(
      [
        { header: this.t('query.parameter'), width: 170 },
        { header: this.t('query.value'), width: 250, wrap: true }
      ],
      rows,
      { caption: this.t('query.caption') }
    );
  }

  private renderStatistics(): void {
    const { layout, locale } = this;
    const { catalog, response, stats } = this.input;
    const countColumns: ReportTableColumn[] = [
      { header: this.t('statistics.class'), width: 210 },
      { header: this.t('statistics.records'), width: 80, align: 'right' },
      { header: '%', width: 70, align: 'right' }
    ];

    this.section(0, this.t('statistics.title'));
    this.section(1, this.t('statistics.overviewTitle'));
    const extent = stats.extent;
    const range = (min: number, max: number): string =>
      `${locale.formatDecimal(min, 4)} / ${locale.formatDecimal(max, 4)}`;
    layout.table(
      [
        { header: this.t('statistics.indicator'), width: 190 },
        { header: this.t('statistics.value'), width: 230, wrap: true }
      ],
      [
        [this.t('statistics.inReport'), locale.formatInteger(stats.total)],
        [
          this.t('statistics.totalMatching'),
          stats.totalMatching !== null ? locale.formatInteger(stats.totalMatching) : '-'
        ],
        [this.t('statistics.first'), formatUtc(stats.periodStart)],
        [this.t('statistics.last'), formatUtc(stats.periodEnd)],
        [this.t('statistics.latitude'), extent ? range(extent.minLat, extent.maxLat) : '-'],
        [this.t('statistics.longitude'), extent ? range(extent.minLon, extent.maxLon) : '-'],
        [
          this.t('statistics.origins'),
          stats.origins.map((o) => `${o.label} (${locale.formatInteger(o.count)})`).join('; ') || '-'
        ]
      ],
      { caption: this.t('statistics.overviewCaption') }
    );

    this.section(1, this.t('statistics.severityTitle'));
    layout.paragraph(catalog.severidade);
    layout.table(countColumns, this.countRows(stats.severity, stats.total), {
      caption: this.t('statistics.severityCaption')
    });

    this.section(1, this.t('statistics.spatialTitle'));
    if (this.input.mapImage) {
      const mapDate = this.input.filters.find(([label]) => label === this.t('query.labels.date'))?.[1] ?? '';
      layout.paragraph(this.t('statistics.spatialTextImagery', { date: mapDate }));
      layout.worldMap(response.pontos, catalog.cor, {
        width: layout.contentWidth - 24,
        labels: true,
        overlay: this.input.mapImage,
        caption: this.t('statistics.spatialCaptionImagery', { title: catalog.titulo, date: mapDate })
      });
    } else if (this.input.alertPolygons?.length) {
      layout.paragraph(this.t('statistics.spatialTextPolygons'));
      layout.worldMap(response.pontos, catalog.cor, {
        width: layout.contentWidth - 24,
        labels: true,
        polygons: this.input.alertPolygons,
        maxHeight: 320,
        caption: this.t('statistics.spatialCaptionPolygons')
      });
      layout.table(
        [{ ...countColumns[0], header: this.t('statistics.latitudeBand') }, countColumns[1], countColumns[2]],
        this.countRows(stats.latitudeBands, stats.total),
        { caption: this.t('statistics.latitudeCaption') }
      );
    } else {
      layout.paragraph(this.t('statistics.spatialText'));
      layout.worldMap(response.pontos, catalog.cor, {
        width: layout.contentWidth - 24,
        labels: true,
        caption: this.t('statistics.spatialCaption', { title: catalog.titulo })
      });
      layout.table(
        [{ ...countColumns[0], header: this.t('statistics.latitudeBand') }, countColumns[1], countColumns[2]],
        this.countRows(stats.latitudeBands, stats.total),
        { caption: this.t('statistics.latitudeCaption') }
      );
    }

    this.section(1, this.t('statistics.temporalTitle'));
    if (stats.temporal.rows.length === 0) {
      layout.paragraph(this.t('statistics.temporalEmpty'));
      return;
    }
    const daily = stats.temporal.granularity === 'day';
    const omittedNote =
      stats.temporal.omitted > 0
        ? ` ${this.t('statistics.temporalOmitted', { count: locale.formatInteger(stats.temporal.omitted) })}`
        : '';
    layout.paragraph(`${this.t(daily ? 'statistics.temporalTextDay' : 'statistics.temporalTextMonth')}${omittedNote}`);
    const rows = this.countRows(stats.temporal.rows, stats.total);
    if (stats.temporal.omitted > 0) {
      rows.push([
        this.t('statistics.previousPeriods'),
        locale.formatInteger(stats.temporal.omitted),
        locale.formatPercent(stats.temporal.omitted, stats.total)
      ]);
    }
    layout.table([{ ...countColumns[0], header: this.t('statistics.period') }, countColumns[1], countColumns[2]], rows, {
      caption: this.t(daily ? 'statistics.temporalCaptionDay' : 'statistics.temporalCaptionMonth')
    });
  }

  private renderRecords(): void {
    const { layout, locale } = this;
    const { response, stats } = this.input;

    this.section(0, this.t('records.title'));
    const remaining =
      stats.totalMatching !== null && stats.totalMatching > stats.total
        ? ` ${this.t('records.remaining', { total: locale.formatInteger(stats.totalMatching) })}`
        : '';
    layout.paragraph(`${this.t('records.text', { count: locale.formatInteger(stats.total) })}${remaining}`);
    layout.table(
      [
        { header: this.t('records.number'), width: 34, align: 'right' },
        { header: this.t('records.dateTime'), width: 90 },
        { header: this.t('records.latitude'), width: 58, align: 'right' },
        { header: this.t('records.longitude'), width: 62, align: 'right' },
        { header: this.t('records.severity'), width: 78, wrap: true },
        { header: this.t('records.identification'), width: 129 }
      ],
      response.pontos.map((p, i) => [
        String(i + 1),
        formatUtc(p.momento),
        locale.formatDecimal(p.lat, 4),
        locale.formatDecimal(p.lon, 4),
        this.formatSeverity(p.severidade),
        p.titulo ?? p.idFonte
      ]),
      { caption: this.t('records.caption'), fontSize: 8.5 }
    );
  }

  private renderLimitations(): void {
    this.section(0, this.t('limitations.title'));
    for (const item of this.input.catalog.limitacoes) {
      this.section(1, item.titulo);
      this.layout.paragraph(item.texto);
    }
  }

  private renderFaq(): void {
    const { layout } = this;
    const { catalog } = this.input;

    this.section(0, this.t('faq.title'));
    const faq = this.locale.object<{ question: string; answer: string }[]>('faq.items', {
      source: catalog.fonte,
      portal: catalog.portal
    });
    for (const { question, answer } of faq) {
      layout.paragraph(question, { font: 'bold', spacing: 0.2 });
      layout.paragraph(answer);
    }
  }

  private renderReferences(): void {
    this.section(0, this.t('references.title'));
    this.input.catalog.referencias.forEach((text) => this.layout.paragraph(text, { align: 'left' }));
  }

  private renderSites(): void {
    this.section(0, this.t('sites.title'));
    for (const site of this.input.catalog.sites) {
      this.layout.link(site.titulo, site.descricao, site.url);
    }
  }

  private renderAppendix(): void {
    const { layout } = this;
    const fieldColumns: ReportTableColumn[] = [
      { header: this.t('appendix.field'), width: 120, font: 'mono' },
      { header: this.t('appendix.description'), width: 310, wrap: true }
    ];

    layout.addPage();
    layout.heading(0, this.t('appendix.label'), this.t('appendix.title'));
    layout.paragraph(this.t('appendix.text'));
    layout.table(fieldColumns, resolveContractFields(this.locale), { caption: this.t('appendix.contractCaption') });
    layout.table(fieldColumns, this.input.catalog.detalhes, {
      caption: this.t('appendix.sourceCaption', { source: this.input.catalog.fonte })
    });
  }
}
