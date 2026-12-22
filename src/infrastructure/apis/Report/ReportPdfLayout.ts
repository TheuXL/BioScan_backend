import fs from 'fs';
import PDFDocument from 'pdfkit';
import type { PontoGloboV1 } from '../Globe/GlobeTypes';
import type { ReportLocale } from './ReportLocale';
import {
  REPORT_ASSETS,
  REPORT_BRAND,
  REPORT_PAGE,
  type ReportAlertPolygon,
  type ReportFontSet
} from './ReportTypes';

type FontKind = keyof Omit<ReportFontSet, 'embedded'>;
type Align = 'left' | 'center' | 'right' | 'justify';
type Direction = 'ltr' | 'rtl' | 'neutral';

export interface ReportTableColumn {
  header: string;
  width: number;
  align?: Align;
  font?: FontKind;
  wrap?: boolean;
}

export interface ReportTableOptions {
  caption?: string;
  showHeader?: boolean;
  fontSize?: number;
}

export interface ReportTextOptions {
  align?: Align;
  lineGap?: number;
  link?: string;
}

interface OutlineEntry {
  level: number;
  number: string;
  title: string;
  page: number;
}

interface CaptionEntry {
  number: number;
  title: string;
  page: number;
}

const WIN_ANSI_EXTRA = new Set([...'€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ']);
const CONTROL_CHARS = /[\u0000-\u0009\u000B-\u001F\u007F\u200E\u200F\u061C\u202A-\u202E\u2066-\u2069]/g;
const RTL_CHAR = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
const LTR_CHAR = /[A-Za-z0-9\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF]/;
const MIRRORED: Record<string, string> = { '(': ')', ')': '(', '[': ']', ']': '[', '{': '}', '}': '{', '«': '»', '»': '«' };
const HEADING_SIZES = [15, 12, 11];
const HEADING_SPACE_BEFORE = [20, 12, 8];
const HEADING_INDENT = [28, 34, 44];
const TABLE_PADDING_X = 4;
const TABLE_PADDING_Y = 3;

function polygonBounds(
  polygons: ReportAlertPolygon[]
): { minLon: number; minLat: number; maxLon: number; maxLat: number } | null {
  const positions = polygons.flatMap((polygon) => polygon.shapes.flat(2));
  if (positions.length === 0) return null;
  const lons = positions.map(([lon]) => lon);
  const lats = positions.map(([, lat]) => lat);
  const pad = 3;
  return {
    minLon: Math.max(-180, Math.min(...lons) - pad),
    maxLon: Math.min(180, Math.max(...lons) + pad),
    minLat: Math.max(-90, Math.min(...lats) - pad),
    maxLat: Math.min(90, Math.max(...lats) + pad)
  };
}

let landRingsCache: number[][][] | null = null;

function loadLandRings(): number[][][] {
  if (!landRingsCache) {
    landRingsCache = JSON.parse(fs.readFileSync(REPORT_ASSETS.land, 'utf8')) as number[][][];
  }
  return landRingsCache;
}

function isPrintable(code: number): boolean {
  return (code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff);
}

export function toPdfText(value: string): string {
  let out = '';
  for (const ch of value) {
    const code = ch.codePointAt(0) ?? 0;
    if (isPrintable(code) || WIN_ANSI_EXTRA.has(ch) || ch === '\n') {
      out += ch;
      continue;
    }
    const base = ch.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
    const fallback = [...base].every((c) => isPrintable(c.codePointAt(0) ?? 0));
    out += base && fallback ? base : '?';
  }
  return out;
}

function wordDirection(word: string): Direction {
  for (const ch of word) {
    if (RTL_CHAR.test(ch)) return 'rtl';
    if (LTR_CHAR.test(ch)) return 'ltr';
  }
  return 'neutral';
}

function toVisualOrder(line: string): string[] {
  const words = line.split(' ').filter(Boolean);
  const directions = words.map(wordDirection);
  if (!directions.includes('rtl')) return [line];
  const resolved = directions.map((direction, i) => {
    if (direction !== 'neutral') return direction;
    const previous = directions.slice(0, i).reverse().find((d) => d !== 'neutral');
    const next = directions.slice(i + 1).find((d) => d !== 'neutral');
    return previous === 'ltr' && next === 'ltr' ? 'ltr' : 'rtl';
  });
  const segments: string[][] = [];
  words.forEach((word, i) => {
    const isLtr = resolved[i] === 'ltr';
    const text = isLtr ? word : [...word].map((ch) => MIRRORED[ch] ?? ch).join('');
    if (isLtr && i > 0 && resolved[i - 1] === 'ltr') segments[segments.length - 1].push(text);
    else segments.push([text]);
  });
  return segments.reverse().map((segment) => segment.join(' '));
}

export class ReportPdfLayout {
  readonly doc: PDFKit.PDFDocument;
  private readonly outline: OutlineEntry[] = [];
  private readonly tables: CaptionEntry[] = [];
  private readonly figures: CaptionEntry[] = [];
  private readonly output: Promise<Buffer>;
  private readonly fonts: ReportFontSet;
  private readonly rtl: boolean;
  private fontKind: FontKind = 'regular';

  constructor(
    private readonly locale: ReportLocale,
    info: { title: string; subject: string; keywords: string }
  ) {
    this.fonts = locale.config.fonts;
    this.rtl = locale.config.direction === 'rtl';
    this.doc = new PDFDocument({
      size: REPORT_PAGE.size,
      margin: REPORT_PAGE.margin,
      bufferPages: true,
      lang: locale.config.locale,
      info: {
        Title: info.title,
        Author: REPORT_BRAND.name,
        Subject: info.subject,
        Keywords: info.keywords,
        Creator: REPORT_BRAND.name
      }
    });
    const chunks: Buffer[] = [];
    this.output = new Promise((resolve, reject) => {
      this.doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      this.doc.on('end', () => resolve(Buffer.concat(chunks)));
      this.doc.on('error', reject);
    });
  }

  get left(): number {
    return this.doc.page.margins.left;
  }

  get contentWidth(): number {
    return this.doc.page.width - this.doc.page.margins.left - this.doc.page.margins.right;
  }

  get bottom(): number {
    return this.doc.page.height - this.doc.page.margins.bottom;
  }

  get pageNumber(): number {
    const range = this.doc.bufferedPageRange();
    return range.start + range.count;
  }

  addPage(): void {
    this.doc.addPage();
  }

  ensureSpace(height: number): void {
    if (this.doc.y + height > this.bottom) {
      this.doc.addPage();
    }
  }

  setFont(kind: FontKind, size: number, color: string = REPORT_BRAND.colors.ink): PDFKit.PDFDocument {
    this.fontKind = kind;
    return this.doc.font(this.fonts[kind]).fontSize(size).fillColor(color);
  }

  write(text: string, x: number, y: number, width: number, options: ReportTextOptions = {}): void {
    const value = this.pdfText(text);
    const lineGap = options.lineGap ?? 0;
    if (!this.rtl) {
      const align = options.align === 'justify' && this.locale.config.justify === false ? 'left' : options.align;
      this.doc.text(value, x, y, { width, align, lineGap, link: options.link });
      return;
    }
    const lineHeight = this.doc.currentLineHeight(true) + lineGap;
    let lineY = y;
    for (const line of this.wrapRtl(value, width)) {
      if (lineY + lineHeight > this.bottom) {
        this.doc.addPage();
        lineY = this.doc.page.margins.top;
      }
      this.drawRtlLine(line, x, lineY, width, options.align, options.link);
      lineY += lineHeight;
    }
    this.doc.x = x;
    this.doc.y = lineY;
  }

  heading(level: number, number: string, title: string): void {
    const size = HEADING_SIZES[level];
    this.ensureSpace(HEADING_SPACE_BEFORE[level] + size + 48);
    if (this.doc.y > this.doc.page.margins.top + 1) {
      this.doc.y += HEADING_SPACE_BEFORE[level];
    }
    const y = this.doc.y;
    this.setFont('bold', size, REPORT_BRAND.colors.green);
    const numberText = this.pdfText(number);
    const numberWidth = this.doc.widthOfString(numberText);
    const indent = Math.max(HEADING_INDENT[level], numberWidth + 12);
    this.doc.text(numberText, this.rtl ? this.left + this.contentWidth - numberWidth : this.left, y, {
      lineBreak: false
    });
    this.setFont('bold', size);
    this.write(title, this.rtl ? this.left : this.left + indent, y, this.contentWidth - indent, { align: 'left' });
    this.doc.x = this.left;
    this.doc.y += level === 0 ? 6 : 3;
    this.outline.push({ level, number, title, page: this.pageNumber });
  }

  centeredTitle(title: string, size = 12): void {
    this.setFont('bold', size);
    this.write(title, this.left, this.doc.y, this.contentWidth, { align: 'center' });
    this.doc.moveDown(0.5);
  }

  paragraph(
    text: string,
    options: { font?: FontKind; size?: number; align?: Align; color?: string; spacing?: number } = {}
  ): void {
    this.setFont(options.font ?? 'regular', options.size ?? 11, options.color);
    this.write(text, this.left, this.doc.y, this.contentWidth, { align: options.align ?? 'justify', lineGap: 2 });
    this.doc.moveDown(options.spacing ?? 0.6);
  }

  link(label: string, description: string, url: string): void {
    this.ensureSpace(40);
    if (this.rtl) {
      this.setFont('bold', 11);
      this.write(`\u2022 ${label}`, this.left, this.doc.y, this.contentWidth, { lineGap: 2 });
      this.setFont('regular', 11);
      this.write(description, this.left, this.doc.y, this.contentWidth, { lineGap: 2 });
    } else {
      this.setFont('bold', 11);
      this.doc.text(`\u2022  ${this.pdfText(label)}: `, this.left, this.doc.y, {
        width: this.contentWidth,
        lineGap: 2,
        continued: true
      });
      this.setFont('regular', 11);
      this.doc.text(this.pdfText(description), { lineGap: 2 });
    }
    this.setFont('mono', 9.5, REPORT_BRAND.colors.blue);
    this.write(url, this.rtl ? this.left : this.left + 14, this.doc.y, this.contentWidth - 14, { link: url });
    this.doc.moveDown(0.6);
  }

  table(columns: ReportTableColumn[], rows: string[][], options: ReportTableOptions = {}): void {
    const doc = this.doc;
    const fontSize = options.fontSize ?? 9.5;
    const showHeader = options.showHeader ?? true;
    const ordered = this.rtl ? [...columns].reverse() : columns;
    const orderCells = (cells: string[]): string[] => (this.rtl ? [...cells].reverse() : cells);
    const totalWidth = columns.reduce((sum, c) => sum + c.width, 0);
    const x0 = this.left + (this.contentWidth - totalWidth) / 2;
    this.setFont('regular', fontSize);
    const lineHeight = Math.max(fontSize * 1.2, doc.currentLineHeight(true));
    const headerHeight = lineHeight + TABLE_PADDING_Y * 2;
    const captionNumber = options.caption ? this.tables.length + 1 : 0;

    const rule = (y: number, width: number, color: string): void => {
      doc.moveTo(x0, y).lineTo(x0 + totalWidth, y).lineWidth(width).strokeColor(color).stroke();
    };

    const fitText = (text: string, width: number): string => {
      if (doc.widthOfString(text) <= width) return text;
      let cut = text;
      while (cut.length > 1 && doc.widthOfString(`${cut}...`) > width) {
        cut = cut.slice(0, -1);
      }
      return `${cut}...`;
    };

    const rowHeight = (cells: string[]): number => {
      let height = lineHeight;
      ordered.forEach((column, i) => {
        if (!column.wrap) return;
        this.setFont(column.font ?? 'regular', fontSize);
        height = Math.max(height, this.heightOf(cells[i] ?? '', column.width - TABLE_PADDING_X * 2));
      });
      return height + TABLE_PADDING_Y * 2;
    };

    const drawRow = (cells: string[], y: number, header: boolean): void => {
      let x = x0;
      ordered.forEach((column, i) => {
        const width = column.width - TABLE_PADDING_X * 2;
        this.setFont(header ? 'regular' : column.font ?? 'regular', fontSize);
        const align = column.align ?? 'left';
        if (column.wrap && !header) {
          this.write(cells[i] ?? '', x + TABLE_PADDING_X, y + TABLE_PADDING_Y, width, { align });
        } else {
          this.line(fitText(this.pdfText(cells[i] ?? ''), width), x + TABLE_PADDING_X, y + TABLE_PADDING_Y, width, align);
        }
        x += column.width;
      });
    };

    const drawCaption = (continued: boolean): void => {
      if (!options.caption) return;
      this.setFont('regular', 10.5);
      const caption = this.locale.text('layout.table', { number: captionNumber, caption: options.caption });
      const suffix = continued ? ` ${this.locale.text('layout.continued')}` : '';
      this.write(`${caption}${suffix}`, this.left, doc.y, this.contentWidth, { align: 'center' });
      doc.y += 5;
    };

    const startBlock = (continued: boolean): number => {
      drawCaption(continued);
      let y = doc.y;
      rule(y, 1, REPORT_BRAND.colors.green);
      if (showHeader) {
        drawRow(
          orderCells(columns.map((c) => c.header)),
          y,
          true
        );
        y += headerHeight;
        rule(y, 0.5, REPORT_BRAND.colors.ink);
      }
      return y;
    };

    const firstRowHeight = rows.length > 0 ? rowHeight(orderCells(rows[0])) : lineHeight;
    this.ensureSpace((options.caption ? 22 : 0) + headerHeight + firstRowHeight * 2 + 8);
    if (options.caption) {
      this.tables.push({ number: captionNumber, title: options.caption, page: this.pageNumber });
    }

    let y = startBlock(false);
    for (const row of rows) {
      const cells = orderCells(row);
      const h = rowHeight(cells);
      if (y + h > this.bottom - 4) {
        rule(y, 1, REPORT_BRAND.colors.green);
        doc.addPage();
        y = startBlock(true);
      }
      drawRow(cells, y, false);
      y += h;
    }
    rule(y, 1, REPORT_BRAND.colors.green);
    doc.x = this.left;
    doc.y = y + 16;
  }

  worldMap(
    points: PontoGloboV1[],
    color: string,
    options: {
      width: number;
      caption?: string;
      labels?: boolean;
      overlay?: Buffer;
      polygons?: ReportAlertPolygon[];
      maxHeight?: number;
    }
  ): void {
    const doc = this.doc;
    const polygons = options.polygons ?? [];
    const bounds = polygonBounds(polygons);
    let width = options.width;
    let height = width / 2;
    if (bounds) {
      const lonSpan = bounds.maxLon - bounds.minLon;
      const latSpan = bounds.maxLat - bounds.minLat;
      height = width * (latSpan / lonSpan);
      const maxHeight = options.maxHeight ?? height;
      if (height > maxHeight) {
        height = maxHeight;
        width = height * (lonSpan / latSpan);
      }
    }
    const labelSpace = options.labels ? 14 : 0;
    this.ensureSpace(height + labelSpace + (options.caption ? 40 : 8));
    const x = this.left + (this.contentWidth - width) / 2;
    const y = doc.y;
    const minLon = bounds?.minLon ?? -180;
    const maxLon = bounds?.maxLon ?? 180;
    const minLat = bounds?.minLat ?? -90;
    const maxLat = bounds?.maxLat ?? 90;
    const px = (lon: number): number => x + ((lon - minLon) / (maxLon - minLon)) * width;
    const py = (lat: number): number => y + ((maxLat - lat) / (maxLat - minLat)) * height;
    const gridStep = bounds ? 10 : 30;

    doc.save();
    doc.rect(x, y, width, height).fill(REPORT_BRAND.colors.ocean);
    doc.rect(x, y, width, height).clip();

    doc.lineWidth(0.3);
    for (const ring of loadLandRings()) {
      ring.forEach(([lon, lat], i) => {
        if (i === 0) doc.moveTo(px(lon), py(lat));
        else doc.lineTo(px(lon), py(lat));
      });
      doc.closePath();
    }
    doc.fillAndStroke(REPORT_BRAND.colors.land, REPORT_BRAND.colors.landStroke);

    if (options.overlay) {
      doc.image(options.overlay, x, y, { width, height });
    } else {
      doc.lineWidth(0.25).strokeColor(REPORT_BRAND.colors.graticule);
      if (bounds) {
        const lonStart = Math.ceil(minLon / gridStep) * gridStep;
        const latStart = Math.ceil(minLat / gridStep) * gridStep;
        for (let lon = lonStart; lon <= maxLon; lon += gridStep) {
          doc.moveTo(px(lon), y).lineTo(px(lon), y + height);
        }
        for (let lat = latStart; lat <= maxLat; lat += gridStep) {
          doc.moveTo(x, py(lat)).lineTo(x + width, py(lat));
        }
      } else {
        for (let lon = -150; lon <= 150; lon += 30) {
          doc.moveTo(px(lon), y).lineTo(px(lon), y + height);
        }
        for (let lat = -60; lat <= 60; lat += 30) {
          doc.moveTo(x, py(lat)).lineTo(x + width, py(lat));
        }
      }
      doc.stroke();

      if (polygons.length > 0) {
        const ordered = [...polygons].sort((a, b) => a.severityLevel - b.severityLevel);
        for (const polygon of ordered) {
          for (const shape of polygon.shapes) {
            const trace = (): void => {
              shape.forEach((ring) => {
                ring.forEach(([lon, lat], i) => {
                  if (i === 0) doc.moveTo(px(lon), py(lat));
                  else doc.lineTo(px(lon), py(lat));
                });
                doc.closePath();
              });
            };
            trace();
            doc.fillOpacity(0.35).fill(polygon.color);
            trace();
            doc.lineWidth(0.7).strokeColor(polygon.color).stroke();
          }
        }
        doc.fillOpacity(1);
      } else {
        const radius = Math.max(1, width / 320);
        for (const p of points) {
          if (Number.isFinite(p.lat) && Number.isFinite(p.lon)) {
            doc.circle(px(p.lon), py(p.lat), radius);
          }
        }
        doc.fillOpacity(0.8).fill(color);
      }
    }
    doc.restore();

    doc.rect(x, y, width, height).lineWidth(0.6).strokeColor(REPORT_BRAND.colors.muted).stroke();

    if (options.labels) {
      this.setFont('regular', 7, REPORT_BRAND.colors.muted);
      if (bounds) {
        const lonLabelStart = Math.ceil(minLon / 10) * 10;
        const latLabelStart = Math.ceil(minLat / 10) * 10;
        for (let lon = lonLabelStart; lon <= maxLon; lon += 10) {
          doc.text(String(lon), px(lon) - 15, y + height + 3, { width: 30, align: 'center', lineBreak: false });
        }
        for (let lat = latLabelStart; lat <= maxLat; lat += 10) {
          doc.text(String(lat), x - 24, py(lat) - 3, { width: 20, align: 'right', lineBreak: false });
        }
      } else {
        for (let lon = -180; lon <= 180; lon += 60) {
          doc.text(String(lon), px(lon) - 15, y + height + 3, { width: 30, align: 'center', lineBreak: false });
        }
        for (let lat = -60; lat <= 60; lat += 30) {
          doc.text(String(lat), x - 24, py(lat) - 3, { width: 20, align: 'right', lineBreak: false });
        }
      }
    }

    doc.x = this.left;
    doc.y = y + height + labelSpace + 8;

    if (options.caption) {
      const number = this.figures.length + 1;
      this.figures.push({ number, title: options.caption, page: this.pageNumber });
      this.setFont('regular', 10.5);
      this.write(this.locale.text('layout.figure', { number, caption: options.caption }), this.left, doc.y, this.contentWidth, {
        align: 'center'
      });
      doc.moveDown(1);
    }
  }

  image(path: string, width: number, y: number): void {
    this.doc.image(path, this.left + (this.contentWidth - width) / 2, y, { width });
  }

  renderContents(pageIndex: number): void {
    const doc = this.doc;
    doc.switchToPage(pageIndex);
    doc.x = this.left;
    doc.y = doc.page.margins.top;
    const right = this.left + this.contentWidth;
    const listCount = this.tables.length + this.figures.length;
    const lines = this.outline.length + listCount + 8;
    const lineHeight = Math.max(11, Math.min(16, (this.bottom - doc.y - 60) / lines));
    const at = (x: number, width: number): number => (this.rtl ? 2 * this.left + this.contentWidth - x - width : x);

    const entry = (
      numberText: string,
      numberX: number,
      title: string,
      titleX: number,
      page: number,
      bold: boolean,
      leaders: boolean
    ): void => {
      const y = doc.y;
      this.setFont(bold ? 'bold' : 'regular', 11);
      const pageText = String(page);
      const pageX = right - doc.widthOfString(pageText);
      const maxTitle = pageX - titleX - 24;
      let titleText = this.pdfText(title);
      while (titleText.length > 1 && doc.widthOfString(titleText) > maxTitle) {
        titleText = titleText.slice(0, -1);
      }
      const numberLine = this.pdfText(numberText);
      const numberWidth = doc.widthOfString(numberLine);
      const titleWidth = doc.widthOfString(titleText);
      this.line(numberLine, at(numberX, numberWidth), y, numberWidth);
      this.line(titleText, at(titleX, titleWidth), y, titleWidth);
      if (leaders) {
        this.setFont('regular', 11);
        const start = titleX + titleWidth + 8;
        const dotWidth = doc.widthOfString(' .');
        const count = Math.max(0, Math.floor((pageX - 8 - start) / dotWidth));
        const dots = ' .'.repeat(count);
        doc.text(dots, at(start, doc.widthOfString(dots)), y, { lineBreak: false });
        this.setFont(bold ? 'bold' : 'regular', 11);
      }
      doc.text(pageText, at(pageX, doc.widthOfString(pageText)), y, { lineBreak: false });
      doc.y = y + lineHeight;
    };

    this.setFont('bold', 18);
    this.write(this.locale.text('layout.contents'), this.left, doc.y, this.contentWidth, { align: 'left' });
    doc.y += 10;
    for (const item of this.outline) {
      if (item.level === 0) doc.y += 5;
      this.setFont(item.level === 0 ? 'bold' : 'regular', 11);
      const numberX = this.left + [0, 22, 50][item.level];
      const titleX =
        numberX + Math.max([22, 28, 38][item.level], doc.widthOfString(this.pdfText(item.number)) + 10);
      entry(item.number, numberX, item.title, titleX, item.page, item.level === 0, item.level > 0);
    }

    const captions = (title: string, items: CaptionEntry[]): void => {
      if (items.length === 0) return;
      doc.y += 14;
      this.setFont('bold', 14);
      this.write(title, this.left, doc.y, this.contentWidth, { align: 'left' });
      doc.y += 6;
      for (const item of items) {
        entry(String(item.number), this.left, item.title, this.left + 22, item.page, false, true);
      }
    };
    captions(this.locale.text('layout.tables'), this.tables);
    captions(this.locale.text('layout.figures'), this.figures);
  }

  finalize(): Promise<Buffer> {
    const doc = this.doc;
    const range = doc.bufferedPageRange();
    const markSize = 300;
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      const { width, height } = doc.page;
      doc.save();
      doc.opacity(REPORT_BRAND.watermarkOpacity);
      doc.image(REPORT_ASSETS.mark, (width - markSize) / 2, (height - markSize) / 2, {
        fit: [markSize, markSize],
        align: 'center',
        valign: 'center'
      });
      doc.restore();
      if (i > range.start) {
        const bottomMargin = doc.page.margins.bottom;
        doc.page.margins.bottom = 0;
        this.setFont('regular', 10);
        doc.text(String(i + 1), 0, height - 48, { width, align: 'center', lineBreak: false });
        doc.page.margins.bottom = bottomMargin;
      }
    }
    doc.end();
    return this.output;
  }

  private pdfText(text: string): string {
    if (!this.fonts.embedded || this.fontKind === 'mono') return toPdfText(text);
    return text.replace(CONTROL_CHARS, '');
  }

  private line(text: string, x: number, y: number, width: number, align: Align = 'left'): void {
    if (this.rtl) {
      this.drawRtlLine(text, x, y, width, align);
      return;
    }
    this.doc.text(text, x, y, { width, align, lineBreak: false });
  }

  private drawRtlLine(line: string, x: number, y: number, width: number, align?: Align, link?: string): void {
    const doc = this.doc;
    const tokens = toVisualOrder(line);
    const space = doc.widthOfString(' ');
    const widths = tokens.map((token) => doc.widthOfString(token));
    const total = widths.reduce((sum, w) => sum + w, 0) + space * (tokens.length - 1);
    const visualAlign = this.alignFor(align);
    const offset = visualAlign === 'right' ? width - total : visualAlign === 'center' ? (width - total) / 2 : 0;
    let cursor = x + Math.max(0, offset);
    tokens.forEach((token, i) => {
      doc.text(token, cursor, y, { width: widths[i], lineBreak: false, link });
      cursor += widths[i] + space;
    });
  }

  private alignFor(align: Align = 'left'): Align {
    if (!this.rtl) return align;
    if (align === 'right') return 'left';
    if (align === 'center') return 'center';
    return 'right';
  }

  private wrapRtl(text: string, width: number): string[] {
    const lines: string[] = [];
    for (const paragraph of text.split('\n')) {
      let current = '';
      for (const word of paragraph.split(/\s+/).filter(Boolean)) {
        const candidate = current ? `${current} ${word}` : word;
        if (current && this.doc.widthOfString(candidate) > width) {
          lines.push(current);
          current = word;
        } else {
          current = candidate;
        }
      }
      lines.push(current);
    }
    return lines;
  }

  private heightOf(text: string, width: number): number {
    const value = this.pdfText(text);
    if (!this.rtl) return this.doc.heightOfString(value, { width });
    return this.wrapRtl(value, width).length * this.doc.currentLineHeight(true);
  }
}
