export interface ExportColumn {
  key: string;
  label: string;
}

function escapeHtml(str: unknown): string {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportReportCsv(
  title: string,
  columns: ExportColumn[],
  rows: Record<string, unknown>[]
) {
  const header = columns.map((c) => `"${c.label.replace(/"/g, '""')}"`).join(";");
  const lines = rows.map((row) =>
    columns
      .map((c) => `"${String(row[c.key] ?? "").replace(/"/g, '""')}"`)
      .join(";")
  );
  const csvContent = "\uFEFF" + [header, ...lines].join("\r\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  triggerDownload(blob, `nexapdv-${slug}.csv`);
}

export function exportReportExcel(
  title: string,
  subtitle: string,
  columns: ExportColumn[],
  rows: Record<string, unknown>[]
) {
  const thead = columns
    .map(
      (c) =>
        `<th style="background:#0d1e3d;color:#ffffff;font-weight:bold;padding:8px;border:1px solid #cbd5e1;text-align:left;">${escapeHtml(c.label)}</th>`
    )
    .join("");

  const tbody = rows
    .map(
      (row, idx) =>
        `<tr style="background:${idx % 2 === 0 ? "#ffffff" : "#f8fafc"};">${columns
          .map(
            (c) =>
              `<td style="padding:6px 8px;border:1px solid #cbd5e1;">${escapeHtml(row[c.key])}</td>`
          )
          .join("")}</tr>`
    )
    .join("");

  const html = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://w3.org">
      <head><meta charset="UTF-8" /></head>
      <body>
        <h2>${escapeHtml(title)}</h2>
        <p>${escapeHtml(subtitle)}</p>
        <table><thead><tr>${thead}</tr></thead><tbody>${tbody}</tbody></table>
      </body>
    </html>
  `;

  const blob = new Blob(["\uFEFF" + html], {
    type: "application/vnd.ms-excel;charset=utf-8;",
  });
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  triggerDownload(blob, `nexapdv-${slug}.xls`);
}

export function exportReportPdf(
  title: string,
  subtitle: string,
  summaryItems: { label: string; value: string }[],
  columns: ExportColumn[],
  rows: Record<string, unknown>[]
) {
  const win = window.open("", "_blank", "width=1024,height=768");
  if (!win) return;

  const summaryHtml = summaryItems
    .map(
      (s) =>
        `<div class="kpi"><span class="kpi-label">${escapeHtml(s.label)}</span><strong class="kpi-val">${escapeHtml(s.value)}</strong></div>`
    )
    .join("");

  const thead = columns.map((c) => `<th>${escapeHtml(c.label)}</th>`).join("");
  const tbody = rows
    .map(
      (r) =>
        `<tr>${columns.map((c) => `<td>${escapeHtml(r[c.key])}</td>`).join("")}</tr>`
    )
    .join("");

  win.document.write(`
    <!doctype html>
    <html lang="pt-BR">
      <head>
        <meta charset="UTF-8" />
        <title>${escapeHtml(title)} — NexaPDV</title>
        <style>
          body { font-family: Arial, sans-serif; color: #0f172a; padding: 24px; }
          h1 { margin: 0 0 4px 0; font-size: 20px; }
          .sub { color: #475569; font-size: 12px; margin-bottom: 16px; }
          .kpis { display: flex; gap: 12px; flex-wrap: wrap; margin-bottom: 18px; }
          .kpi { border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px 12px; min-width: 140px; }
          .kpi-label { display: block; font-size: 11px; color: #64748b; }
          .kpi-val { font-size: 15px; }
          table { width: 100%; border-collapse: collapse; font-size: 11px; }
          th { background: #0f172a; color: #fff; text-align: left; padding: 7px 8px; }
          td { border-bottom: 1px solid #e2e8f0; padding: 6px 8px; }
          tr:nth-child(even) td { background: #f8fafc; }
          @media print { @page { margin: 12mm; } }
        </style>
      </head>
      <body>
        <h1>${escapeHtml(title)}</h1>
        <div class="sub">${escapeHtml(subtitle)} · Emitido em ${new Date().toLocaleString("pt-BR")}</div>
        <div class="kpis">${summaryHtml}</div>
        <table><thead><tr>${thead}</tr></thead><tbody>${tbody}</tbody></table>
        <script>window.onload = function() { window.print(); };</script>
      </body>
    </html>
  `);
  win.document.close();
}