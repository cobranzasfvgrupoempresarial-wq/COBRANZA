import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';

// Exact decimal rounding helper
export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatCurrencyUSD(value: number): string {
  const rounded = round2(value);
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(rounded);
}

export function formatCurrencyBs(value: number): string {
  const rounded = round2(value);
  return 'Bs. ' + new Intl.NumberFormat('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(rounded);
}

export function formatPercent(value: number): string {
  const rounded = round2(value);
  return `${rounded.toFixed(1)}%`;
}

// Saturday to Friday Week Helper
// Given a date (YYYY-MM-DD), find the Saturday start and Friday end
export function getWeekCycleForDate(dateStr: string) {
  const date = new Date(dateStr + 'T00:00:00');
  const day = date.getDay(); // 0 = Sunday, 1 = Monday, ..., 6 = Saturday

  // Calculate days back to previous Saturday
  // If Saturday (6) -> 0 days back
  // If Sunday (0) -> 1 day back
  // If Monday (1) -> 2 days back
  // ...
  // If Friday (5) -> 6 days back
  const daysToSaturday = (day + 1) % 7;
  const saturday = new Date(date);
  saturday.setDate(date.getDate() - daysToSaturday);

  const friday = new Date(saturday);
  friday.setDate(saturday.getDate() + 6);

  const format = (d: Date) => d.toISOString().split('T')[0];
  const startStr = format(saturday);
  const endStr = format(friday);

  // Generate week ID like "2026-W31"
  const startYear = saturday.getFullYear();
  const startMonth = String(saturday.getMonth() + 1).padStart(2, '0');
  const startDay = String(saturday.getDate()).padStart(2, '0');

  // Simple deterministic week key
  const weekKey = `${startStr}_to_${endStr}`;

  return {
    startStr,
    endStr,
    weekKey,
    saturday,
    friday,
    label: `Semana Sáb ${startDay}/${startMonth} al Vie ${String(friday.getDate()).padStart(2, '0')}/${String(friday.getMonth() + 1).padStart(2, '0')}`,
  };
}

// Get array of 7 date strings (Saturday -> Friday) for a given week cycle
export function getDaysForWeekCycle(startSaturdayStr: string): string[] {
  const days: string[] = [];
  const start = new Date(startSaturdayStr + 'T00:00:00');
  for (let i = 0; i < 7; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    days.push(d.toISOString().split('T')[0]);
  }
  return days;
}

// Index inside Saturday-Friday week:
// Saturday = 0, Sunday = 1, Monday = 2, Tuesday = 3, Wednesday = 4, Thursday = 5, Friday = 6
export function getDayIndexInSaturdayCycle(dateStr: string): number {
  const day = new Date(dateStr + 'T00:00:00').getDay();
  // day: 6 -> 0, 0 -> 1, 1 -> 2, 2 -> 3, 3 -> 4, 4 -> 5, 5 -> 6
  return (day + 1) % 7;
}

// Export to Excel using XLSX
export function exportToExcel(
  filename: string,
  sheets: { sheetName: string; data: Record<string, any>[] }[]
) {
  const workbook = XLSX.utils.book_new();

  sheets.forEach(({ sheetName, data }) => {
    const worksheet = XLSX.utils.json_to_sheet(data);
    XLSX.utils.book_append_sheet(workbook, worksheet, sheetName.substring(0, 31));
  });

  XLSX.writeFile(workbook, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

// Export formatted PDF using jsPDF + autoTable
export function exportToPDF(
  title: string,
  subtitle: string,
  headers: string[],
  rows: (string | number)[][],
  filename: string
) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  // Branding Header
  doc.setFillColor(15, 23, 42); // slate-900
  doc.rect(0, 0, 297, 24, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.text('FV GRUPO EMPRESARIAL - CONTROL DE COBRANZAS', 14, 12);

  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text(`Fecha Emisión: ${new Date().toLocaleDateString('es-VE')}`, 230, 12);

  // Report Title & Subtitle
  doc.setTextColor(30, 41, 59);
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text(title, 14, 33);

  if (subtitle) {
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(subtitle, 14, 39);
  }

  // Generate Table
  autoTable(doc, {
    startY: subtitle ? 44 : 38,
    head: [headers],
    body: rows,
    theme: 'grid',
    headStyles: {
      fillColor: [30, 41, 59], // Slate 800
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 9,
    },
    bodyStyles: {
      fontSize: 8,
      textColor: [15, 23, 42],
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    margin: { left: 14, right: 14 },
  });

  doc.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}
