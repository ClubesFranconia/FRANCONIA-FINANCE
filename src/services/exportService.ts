import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { formatDateTimeSantoDomingo, formatDOP } from '../lib/accounting';
import type { Organization } from '../types/finance';

export interface ReportExportPayload {
  title: string;
  subtitle: string;
  organization: Organization;
  clubFilterLabel: string;
  periodLabel: string;
  generatedBy: string;
  columns: string[];
  rows: (string | number)[][];
  totals: { label: string; value: number }[];
  fileNameBase: string;
}

export function exportReportToPDF(payload: ReportExportPayload): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'letter' });
  const nowLabel = formatDateTimeSantoDomingo(new Date().toISOString());

  // Encabezado Institucional
  doc.setFillColor(67, 16, 25); // Borgoña Franconia #431019
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 82, 'F');

  doc.setFillColor(229, 159, 37); // Dorado Franconia #E59F25
  doc.rect(0, 82, doc.internal.pageSize.getWidth(), 3, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('FRANCONIA FINANCE', 40, 30);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(
    `${payload.organization.churchName} · ${payload.organization.association}`,
    40,
    48
  );
  doc.text(`${payload.organization.name} · Moneda: Peso Dominicano (DOP / RD$)`, 40, 64);

  // Meta derecha
  const rightX = doc.internal.pageSize.getWidth() - 40;
  doc.setFontSize(8.5);
  doc.text(`Generado: ${nowLabel}`, rightX, 30, { align: 'right' });
  doc.text(`Responsable: ${payload.generatedBy}`, rightX, 46, { align: 'right' });
  doc.text(`Alcance: ${payload.clubFilterLabel}`, rightX, 62, { align: 'right' });

  // Título del informe
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(payload.title, 40, 112);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`${payload.subtitle} · Período: ${payload.periodLabel}`, 40, 128);

  autoTable(doc, {
    startY: 142,
    head: [payload.columns],
    body: payload.rows.map((r) => r.map((c) => String(c))),
    styles: {
      fontSize: 8.5,
      cellPadding: 6,
      textColor: [15, 23, 42],
      lineColor: [226, 232, 240],
      lineWidth: 0.5,
    },
    headStyles: {
      fillColor: [91, 24, 35],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    margin: { left: 40, right: 40 },
  });

  const finalY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 180) + 22;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);

  let yOffset = finalY;
  for (const total of payload.totals) {
    if (yOffset > doc.internal.pageSize.getHeight() - 40) {
      doc.addPage();
      yOffset = 50;
    }
    doc.text(`${total.label}: ${formatDOP(total.value)}`, 40, yOffset);
    yOffset += 16;
  }

  doc.save(`${payload.fileNameBase}.pdf`);
}

export function exportReportToExcel(payload: ReportExportPayload): void {
  const wb = XLSX.utils.book_new();
  const nowLabel = formatDateTimeSantoDomingo(new Date().toISOString());

  const headerBlock = [
    ['FRANCONIA FINANCE — REPORTE FINANCIERO OFICIAL'],
    [payload.organization.churchName, payload.organization.association],
    ['Entidad', payload.organization.name],
    ['Informe', payload.title],
    ['Período', payload.periodLabel],
    ['Club / Alcance', payload.clubFilterLabel],
    ['Fecha de generación', nowLabel],
    ['Usuario responsable', payload.generatedBy],
    [],
    payload.columns,
    ...payload.rows,
    [],
    ['RESUMEN FINANCIERO (DOP)'],
    ...payload.totals.map((t) => [t.label, t.value]),
  ];

  const ws = XLSX.utils.aoa_to_sheet(headerBlock);
  ws['!cols'] = payload.columns.map(() => ({ wch: 22 }));
  XLSX.utils.book_append_sheet(wb, ws, 'Informe');
  XLSX.writeFile(wb, `${payload.fileNameBase}.xlsx`);
}
