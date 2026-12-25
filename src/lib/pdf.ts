/** Builds the weekly "Urenstaat" PDF: plain A4, black on white. The content comes from timesheet.ts. */
import { jsPDF } from 'jspdf';
import autoTable, { type RowInput } from 'jspdf-autotable';
import type { WeekRecord } from '../types';
import { pdfText } from './pdf-text';
import { buildTimesheet, type Table, type Timesheet, type TimesheetInput } from './timesheet';

export type PdfInput = TimesheetInput;

export function pdfFileName(week: WeekRecord): string {
  return `Urenstaat week ${week.isoWeek} ${week.isoYear}.pdf`;
}

const BLACK = 0;
const MARGIN = 15;

/** The same timesheet with only characters the PDF font has. */
function printable(sheet: Timesheet): Timesheet {
  const rows = (list: string[][]) => list.map((row) => row.map(pdfText));
  const table = (t: Table): Table => ({ ...t, rows: rows(t.rows), foot: t.foot && rows(t.foot) });
  return {
    ...sheet,
    lines: sheet.lines.map(pdfText),
    hours: table(sheet.hours),
    jobs: sheet.jobs && table(sheet.jobs),
    tools: table(sheet.tools),
    note: { ...sheet.note, text: pdfText(sheet.note.text) },
  };
}

export function buildPdf(input: PdfInput): jsPDF {
  const sheet = printable(buildTimesheet(input));
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });

  // Header
  doc.setTextColor(BLACK);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text(sheet.title, MARGIN, 20);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  let y = 28;
  for (const line of sheet.lines) {
    doc.text(line, MARGIN, y);
    y += 5.5;
  }
  y += 4.5;

  const tableStyle = {
    theme: 'grid' as const,
    margin: { left: MARGIN, right: MARGIN },
    styles: {
      font: 'helvetica',
      fontSize: 10,
      textColor: BLACK,
      lineColor: BLACK,
      lineWidth: 0.2,
      cellPadding: 2,
    },
    headStyles: { fillColor: 255, textColor: BLACK, fontStyle: 'bold' as const, lineWidth: 0.2 },
  };

  const body = (table: Table): RowInput[] => [
    ...(table.rows.length > 0 ? table.rows : [[{ content: table.empty, colSpan: table.head.length }]]),
    ...(table.foot ?? []).map((row): RowInput => {
      const last = row[row.length - 1];
      return [
        { content: row[0], colSpan: row.length - 1, styles: { fontStyle: 'bold' } },
        { content: last, styles: { fontStyle: 'bold', halign: 'right' } },
      ];
    }),
  ];
  const endOfTable = () => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;

  /** The heading of the next table, on a new page when there is no room for the start of it. */
  const heading = (title: string): number => {
    let at = endOfTable() + 12;
    if (at > 260) {
      doc.addPage();
      at = 20;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text(title, MARGIN, at);
    return at + 3;
  };

  // Table 1: Uren
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(sheet.hours.title, MARGIN, y);
  autoTable(doc, {
    ...tableStyle,
    startY: y + 3,
    head: [sheet.hours.head],
    body: body(sheet.hours),
    columnStyles: { 0: { cellWidth: 34 }, 1: { cellWidth: 34 }, 3: { cellWidth: 20, halign: 'right' } },
  });

  // Table 2: hours per job, when there is more than one
  if (sheet.jobs) {
    autoTable(doc, {
      ...tableStyle,
      startY: heading(sheet.jobs.title),
      head: [sheet.jobs.head],
      body: body(sheet.jobs),
      columnStyles: { 0: { cellWidth: 34 }, 2: { cellWidth: 20, halign: 'right' } },
    });
  }

  // Table 3: Gebruikte materialen
  autoTable(doc, {
    ...tableStyle,
    startY: heading(sheet.tools.title),
    head: [sheet.tools.head],
    body: body(sheet.tools),
    columnStyles: { 0: { cellWidth: 52 }, 1: { cellWidth: 30 }, 2: { cellWidth: 32 } },
  });

  // Remark, when there is one: plain text under the tables, wrapped to the page width.
  if (sheet.note.text) {
    const LINE = 5;
    const BOTTOM = 297 - MARGIN;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    const lines: string[] = doc.splitTextToSize(sheet.note.text, 210 - 2 * MARGIN);
    let noteY = endOfTable() + 12;
    // Keep the heading together with at least the first two lines.
    if (noteY + 6 + Math.min(lines.length, 2) * LINE > BOTTOM) {
      doc.addPage();
      noteY = 20;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text(sheet.note.title, MARGIN, noteY);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    noteY += 7;
    for (const line of lines) {
      if (noteY > BOTTOM) {
        doc.addPage();
        noteY = 20;
      }
      doc.text(line, MARGIN, noteY);
      noteY += LINE;
    }
  }

  return doc;
}
