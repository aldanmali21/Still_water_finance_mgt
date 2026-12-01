// Report exports: CSV, Excel and PDF. Excel and PDF libraries are loaded only when someone exports.
export type ReportData = {
  period: string; // e.g. "November 2026"
  from: string;
  to: string;
  income: number;
  expense: number;
  net: number;
  count: number;
  balances: { bank: number; petty: number; system: number };
  byCategory: { name: string; in: number; out: number }[];
  rows: { date: string; category: string; type: string; amount: number; channel: string; name: string; note: string }[];
};

const TITLE = 'SDA Still Water Church';
const n = (v: number) => v.toLocaleString('en-US');
const stamp = (d: ReportData) => `${d.from}_to_${d.to}`;

export function downloadBlob(blob: Blob, filename: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

export function exportCsv(d: ReportData) {
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const head = ['Date', 'Category', 'Type', 'Amount (UGX)', 'Cash', 'Name', 'Note'];
  const lines = d.rows.map((r) => [r.date, r.category, r.type, r.amount, r.channel, r.name, r.note].map(esc).join(','));
  const csv = '﻿' + [head.map(esc).join(','), ...lines].join('\r\n');
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `still-water-transactions_${stamp(d)}.csv`);
}

export async function exportXlsx(d: ReportData) {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = TITLE;
  wb.created = new Date();
  const teal = 'FF0A6F5E';
  const head = (row: import('exceljs').Row) => {
    row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: teal } };
    row.alignment = { vertical: 'middle' };
  };

  const s = wb.addWorksheet('Summary', { views: [{ showGridLines: false }] });
  s.columns = [{ width: 34 }, { width: 22 }];
  s.addRow([`${TITLE}: finance report`]).font = { bold: true, size: 16, color: { argb: teal } };
  s.addRow([d.period]).font = { color: { argb: 'FF5D6F6B' } };
  s.addRow([`Prepared ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`]).font = { color: { argb: 'FF5D6F6B' } };
  s.addRow([]);
  head(s.addRow(['Summary (UGX)', '']));
  [['Money in', d.income], ['Money out', d.expense], ['Net', d.net], ['Transactions', d.count]].forEach(([k, v]) => {
    const r = s.addRow([k, v]);
    r.getCell(2).numFmt = '#,##0';
  });
  s.addRow([]);
  head(s.addRow(['Money held today (UGX)', '']));
  [['In the bank', d.balances.bank], ['Petty cash', d.balances.petty], ['All categories', d.balances.system]].forEach(([k, v]) => {
    s.addRow([k, v]).getCell(2).numFmt = '#,##0';
  });

  const c = wb.addWorksheet('By category', { views: [{ state: 'frozen', ySplit: 1 }] });
  c.columns = [{ header: 'Category', width: 34 }, { header: 'Money in (UGX)', width: 18 }, { header: 'Money out (UGX)', width: 18 }, { header: 'Net (UGX)', width: 18 }];
  head(c.getRow(1));
  [...d.byCategory].sort((a, b) => b.in + b.out - (a.in + a.out)).forEach((r) => c.addRow([r.name, r.in, r.out, r.in - r.out]));
  ['B', 'C', 'D'].forEach((k) => { c.getColumn(k).numFmt = '#,##0'; });
  const t = c.addRow(['Total', d.byCategory.reduce((a, r) => a + r.in, 0), d.byCategory.reduce((a, r) => a + r.out, 0), d.byCategory.reduce((a, r) => a + r.in - r.out, 0)]);
  t.font = { bold: true };

  const x = wb.addWorksheet('Transactions', { views: [{ state: 'frozen', ySplit: 1 }] });
  x.columns = [{ header: 'Date', width: 12 }, { header: 'Category', width: 30 }, { header: 'Type', width: 10 }, { header: 'Amount (UGX)', width: 16 }, { header: 'Cash', width: 12 }, { header: 'Name', width: 26 }, { header: 'Note', width: 40 }];
  head(x.getRow(1));
  d.rows.forEach((r) => x.addRow([r.date, r.category, r.type, r.amount, r.channel, r.name, r.note]));
  x.getColumn('D').numFmt = '#,##0';
  x.autoFilter = { from: 'A1', to: 'G1' };

  const buf = await wb.xlsx.writeBuffer();
  downloadBlob(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `still-water-report_${stamp(d)}.xlsx`);
}

export async function exportPdf(d: ReportData) {
  const { jsPDF } = await import('jspdf');
  const autoTable = (await import('jspdf-autotable')).default;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  const teal: [number, number, number] = [10, 111, 94];
  doc.setFillColor(...teal);
  doc.rect(0, 0, W, 86, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text(TITLE, 40, 44);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.text(`Finance report: ${d.period}`, 40, 66);
  doc.setTextColor(40, 50, 48);

  autoTable(doc, {
    startY: 108,
    head: [['Money in', 'Money out', 'Net', 'Transactions']],
    body: [[`UGX ${n(d.income)}`, `UGX ${n(d.expense)}`, `UGX ${n(d.net)}`, String(d.count)]],
    theme: 'grid', headStyles: { fillColor: teal }, styles: { fontSize: 11, halign: 'center' },
  });
  let y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  autoTable(doc, {
    startY: y,
    head: [['Money held today', 'In the bank', 'Petty cash', 'All categories']],
    body: [['', `UGX ${n(d.balances.bank)}`, `UGX ${n(d.balances.petty)}`, `UGX ${n(d.balances.system)}`]],
    theme: 'grid', headStyles: { fillColor: [90, 111, 107] }, styles: { fontSize: 10, halign: 'center' },
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 22;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('By category', 40, y);
  autoTable(doc, {
    startY: y + 8,
    head: [['Category', 'Money in (UGX)', 'Money out (UGX)']],
    body: [...d.byCategory].sort((a, b) => b.in + b.out - (a.in + a.out)).map((r) => [r.name, r.in ? n(r.in) : '-', r.out ? n(r.out) : '-']),
    foot: [['Total', n(d.byCategory.reduce((a, r) => a + r.in, 0)), n(d.byCategory.reduce((a, r) => a + r.out, 0))]],
    theme: 'striped', headStyles: { fillColor: teal }, footStyles: { fillColor: [225, 244, 240], textColor: [20, 33, 31] },
    columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' } }, styles: { fontSize: 9.5 },
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 26;
  if (y > 700) { doc.addPage(); y = 50; }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('Transactions', 40, y);
  autoTable(doc, {
    startY: y + 8,
    head: [['Date', 'Category', 'Type', 'Amount (UGX)', 'Cash', 'Name / note']],
    body: d.rows.map((r) => [r.date, r.category, r.type, n(r.amount), r.channel, [r.name, r.note].filter(Boolean).join(': ')]),
    theme: 'striped', headStyles: { fillColor: teal }, styles: { fontSize: 8.5, cellPadding: 4 },
    columnStyles: { 3: { halign: 'right' } },
  });
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(120, 130, 128);
    doc.text(`${TITLE} · ${d.period} · page ${i} of ${pages}`, 40, doc.internal.pageSize.getHeight() - 24);
  }
  doc.save(`still-water-report_${stamp(d)}.pdf`);
}
