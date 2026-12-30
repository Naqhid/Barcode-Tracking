export type ExportKind = 'view' | 'pdf' | 'xlsx';
export interface TableData {
  head: string[];
  rows: (string | number)[][];
}

const stamp = () => new Date().toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

/** View / download a table as PDF, or download it as an Excel file. Libraries load on first use. */
export async function exportTable(kind: ExportKind, title: string, fileName: string, { head, rows }: TableData) {
  if (kind === 'xlsx') {
    const XLSX = await import('xlsx');
    const ws = XLSX.utils.aoa_to_sheet([head, ...rows]);
    ws['!cols'] = head.map((h, i) => ({
      wch: Math.min(40, Math.max(h.length, ...rows.map((r) => String(r[i] ?? '').length)) + 2),
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, title.slice(0, 31).replace(/[\\/?*[\]:]/g, ' '));
    XLSX.writeFile(wb, `${fileName}.xlsx`);
    return;
  }

  // open the tab right away so the browser doesn't block the popup
  const tab = kind === 'view' ? window.open('', '_blank') : null;
  const { jsPDF } = await import('jspdf');
  const { default: autoTable } = await import('jspdf-autotable');

  const doc = new jsPDF({ orientation: head.length > 6 ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' });
  doc.setFontSize(14);
  doc.text(`Barcode Tracking - ${title}`, 40, 36);
  doc.setFontSize(9);
  doc.setTextColor(100);
  doc.text(`Generated ${stamp()}`, 40, 52);
  autoTable(doc, {
    head: [head],
    body: rows.map((r) => r.map(String)),
    startY: 62,
    styles: { fontSize: head.length > 10 ? 6.5 : 8, cellPadding: 3 },
    headStyles: { fillColor: [11, 58, 130] }, // brand navy #0B3A82
    alternateRowStyles: { fillColor: [243, 247, 253] },
    margin: { left: 40, right: 40 },
  });

  if (kind === 'pdf') {
    doc.save(`${fileName}.pdf`);
  } else {
    const url = URL.createObjectURL(doc.output('blob'));
    if (tab) tab.location.href = url;
    else window.open(url, '_blank');
  }
}
