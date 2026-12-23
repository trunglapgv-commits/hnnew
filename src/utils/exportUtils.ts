import * as XLSX from 'xlsx';
import { SCHOOL_LOGO_URL, SCHOOL_NAME, SCHOOL_SUBTITLE, SYSTEM_NAME } from '../types/school';

export function exportRowsToExcel(
  rows: Record<string, string | number | boolean | undefined>[],
  sheetName: string,
  fileName: string
) {
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName.slice(0, 31));
  XLSX.writeFile(workbook, fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`);
}

/**
 * Generates an official Word (.doc) report compatible with Microsoft Word & LibreOffice Writer.
 */
export function exportOfficialWordReport(params: {
  title: string;
  subtitle?: string;
  organizationHeader?: string;
  schoolYear: string;
  headers: string[];
  rows: (string | number)[][];
  summaryItems?: { label: string; value: string | number }[];
  signerRole?: string;
  footerNote?: string;
  fileName: string;
}) {
  const {
    title,
    subtitle,
    organizationHeader = `ĐẢNG BỘ ${SCHOOL_NAME}`,
    schoolYear,
    headers,
    rows,
    summaryItems = [],
    signerRole = 'BÍ THƯ ĐẢNG BỘ / NGƯỜI LẬP BIỂU',
    footerNote,
    fileName,
  } = params;
  const nowStr = new Date().toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });

  const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office"
xmlns:w="urn:schemas-microsoft-com:office:word"
xmlns="http://www.w3.org/TR/REC-html40" lang="vi">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    @page { size: A4 landscape; margin: 1.5cm; }
    body { font-family: 'Times New Roman', serif; font-size: 13px; color: #0f172a; }
    .hdr { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
    .hdr td { border: none; vertical-align: top; }
    .org { font-weight: bold; font-size: 13px; text-transform: uppercase; }
    .motto { text-align: center; font-weight: bold; font-size: 13px; }
    .motto-sub { text-align: center; font-weight: bold; text-decoration: underline; font-size: 12px; }
    h1 { text-align: center; font-size: 16px; text-transform: uppercase; margin: 12px 0 4px; }
    .subtitle { text-align: center; font-style: italic; font-size: 12px; margin-bottom: 10px; }
    .summary { margin: 8px 0 12px; padding: 6px 10px; background: #f8fafc; border: 1px solid #cbd5e1; }
    table.data { width: 100%; border-collapse: collapse; margin-top: 6px; }
    table.data th, table.data td { border: 1px solid #334155; padding: 5px 7px; text-align: left; font-size: 12px; }
    table.data th { background: #991b1b; color: #ffffff; font-weight: bold; }
    .footer { width: 100%; border-collapse: collapse; margin-top: 20px; }
    .footer td { border: none; vertical-align: top; }
  </style>
</head>
<body>
  <table class="hdr">
    <tr>
      <td style="width:50%;">
        <div class="org">${escapeHtml(organizationHeader)}</div>
        <div>${escapeHtml(SCHOOL_SUBTITLE)}</div>
        <div>Năm học ${escapeHtml(schoolYear)}</div>
      </td>
      <td style="width:50%;">
        <div class="motto">ĐẢNG CỘNG SẢN VIỆT NAM</div>
        <div class="motto-sub">Hoài Nhơn, ngày ${nowStr}</div>
      </td>
    </tr>
  </table>
  <h1>${escapeHtml(title)}</h1>
  ${subtitle ? `<div class="subtitle">${escapeHtml(subtitle)}</div>` : ''}
  ${
    summaryItems.length > 0
      ? `<div class="summary">${summaryItems
          .map((s) => `<span style="margin-right:16px;">${escapeHtml(s.label)}: <strong>${escapeHtml(s.value)}</strong></span>`)
          .join('')}</div>`
      : ''
  }
  <table class="data">
    <thead>
      <tr>${headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr>
    </thead>
    <tbody>
      ${rows.map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`).join('')}
    </tbody>
  </table>
  <table class="footer">
    <tr>
      <td style="width:60%;font-size:11px;color:#475569;">${escapeHtml(
        footerNote || 'Tài liệu nội bộ Đảng bộ – Xuất từ hệ thống EDU – HOÀI NHƠN.'
      )}</td>
      <td style="width:40%;text-align:center;">
        <div>Phường Hoài Nhơn, ngày ${nowStr}</div>
        <div style="font-weight:bold;margin-top:4px;">${escapeHtml(signerRole)}</div>
        <div style="margin-top:46px;font-style:italic;">(Ký, ghi rõ họ tên và đóng dấu)</div>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const blob = new Blob(['\uFEFF', html], { type: 'application/msword;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName.endsWith('.doc') ? fileName : `${fileName}.doc`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function parseExcelFile(file: File): Promise<Record<string, unknown>[]> {
  const isCsv = file.name.toLowerCase().endsWith('.csv') || file.type === 'text/csv';
  const workbook = isCsv
    ? XLSX.read((await file.text()).replace(/^\uFEFF/, ''), { type: 'string' })
    : XLSX.read(await file.arrayBuffer(), { type: 'array' });
  const firstSheet = workbook.SheetNames[0];
  if (!firstSheet) return [];
  return XLSX.utils.sheet_to_json(workbook.Sheets[firstSheet], { defval: '' });
}

function escapeHtml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Generates an official printable Vietnamese PDF report with the exact unmodified circular school logo
 * using browser print-to-PDF via an isolated hidden iframe (avoiding window.open popups in sandboxed iframes).
 */
export function printOfficialSchoolReport(params: {
  title: string;
  subtitle?: string;
  schoolYear: string;
  headers: string[];
  rows: (string | number)[][];
  summaryItems?: { label: string; value: string | number }[];
  footerNote?: string;
}) {
  const { title, subtitle, schoolYear, headers, rows, summaryItems = [], footerNote } = params;
  const nowStr = new Date().toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });

  const html = `<!doctype html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(title)} - ${escapeHtml(SCHOOL_NAME)}</title>
  <style>
    @page { size: A4 landscape; margin: 14mm; }
    body { font-family: 'Be Vietnam Pro', 'Segoe UI', Arial, sans-serif; color: #0f172a; font-size: 12px; margin: 0; }
    .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #1e3a8a; padding-bottom: 10px; margin-bottom: 14px; }
    .brand { display: flex; align-items: center; gap: 12px; }
    .logo { width: 64px; height: 64px; object-fit: contain; border-radius: 9999px; }
    .school-name { font-size: 14px; font-weight: 700; color: #1e3a8a; }
    .school-sub { font-size: 11px; color: #475569; margin-top: 2px; }
    .motto { text-align: center; }
    .motto-top { font-weight: 700; font-size: 12px; }
    .motto-sub { font-size: 11px; text-decoration: underline; margin-top: 2px; }
    h1 { text-align: center; font-size: 16px; color: #0f172a; margin: 12px 0 4px; text-transform: uppercase; }
    .subtitle { text-align: center; font-size: 12px; color: #475569; margin-bottom: 12px; }
    .summary { display: flex; gap: 16px; flex-wrap: wrap; margin-bottom: 12px; padding: 8px 12px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; }
    .summary-item { font-size: 12px; }
    .summary-item strong { color: #1e3a8a; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; }
    th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
    th { background: #1e3a8a; color: #ffffff; font-weight: 600; font-size: 11px; }
    tr:nth-child(even) td { background: #f8fafc; }
    .footer { display: flex; justify-content: space-between; margin-top: 20px; font-size: 11px; color: #334155; }
    .sign { text-align: center; min-width: 200px; }
    .sign-role { font-weight: 700; margin-top: 4px; }
  </style>
</head>
<body>
  <div class="header">
    <div class="brand">
      <img class="logo" src="${SCHOOL_LOGO_URL}" alt="${escapeHtml(SCHOOL_NAME)}" />
      <div>
        <div class="school-name">${escapeHtml(SCHOOL_NAME)}</div>
        <div class="school-sub">${escapeHtml(SCHOOL_SUBTITLE)}</div>
        <div class="school-sub">${escapeHtml(SYSTEM_NAME)} • Năm học ${escapeHtml(schoolYear)}</div>
      </div>
    </div>
    <div class="motto">
      <div class="motto-top">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>
      <div class="motto-sub">Độc lập – Tự do – Hạnh phúc</div>
      <div class="school-sub" style="margin-top:6px;">Hoài Nhơn, ngày ${nowStr}</div>
    </div>
  </div>

  <h1>${escapeHtml(title)}</h1>
  ${subtitle ? `<div class="subtitle">${escapeHtml(subtitle)}</div>` : ''}

  ${
    summaryItems.length > 0
      ? `<div class="summary">${summaryItems
          .map(
            (s) =>
              `<div class="summary-item">${escapeHtml(s.label)}: <strong>${escapeHtml(s.value)}</strong></div>`
          )
          .join('')}</div>`
      : ''
  }

  <table>
    <thead>
      <tr>${headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr>
    </thead>
    <tbody>
      ${rows
        .map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`)
        .join('')}
    </tbody>
  </table>

  <div class="footer">
    <div>${escapeHtml(footerNote || 'Xuất trực tiếp từ hệ thống EDU – HOÀI NHƠN.')}</div>
    <div class="sign">
      <div>Phường Hoài Nhơn, ngày ${nowStr}</div>
      <div class="sign-role">HIỆU TRƯỞNG / NGƯỜI LẬP BIỂU</div>
      <div style="margin-top:46px;font-style:italic;">(Ký, ghi rõ họ tên và đóng dấu)</div>
    </div>
  </div>
</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    document.body.removeChild(iframe);
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();

  setTimeout(() => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    }, 1000);
  }, 300);
}

/**
 * Prints the official Weekly Work Schedule table matching the school's exact template:
 * "LỊCH CÔNG TÁC TUẦN: N" / "Thời gian thực hiện từ ngày ... đến ngày ..."
 * with merged Thứ/ngày & Buổi (Sáng / Chiều) cells.
 */
export function printWeeklyScheduleSheet(params: {
  weekNumber: number;
  startFormatted: string;
  endFormatted: string;
  schoolYear: string;
  days: {
    shortDay: string;
    formattedDate: string;
    sang: { title: string; assignee: string; status: string; timeRange?: string; location?: string }[];
    chieu: { title: string; assignee: string; status: string; timeRange?: string; location?: string }[];
  }[];
}) {
  const { weekNumber, startFormatted, endFormatted, schoolYear, days } = params;
  const nowStr = new Date().toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });

  const bodyRowsHtml = days
    .map((day) => {
      const sangRows = day.sang.length > 0 ? day.sang : [null];
      const chieuRows = day.chieu.length > 0 ? day.chieu : [null];
      const totalDaySpan = sangRows.length + chieuRows.length;
      const out: string[] = [];

      sangRows.forEach((item, idx) => {
        out.push('<tr>');
        if (idx === 0) {
          out.push(
            `<td rowspan="${totalDaySpan}" style="text-align:center;font-weight:700;vertical-align:middle;">${escapeHtml(day.shortDay)}<br/>${escapeHtml(day.formattedDate)}</td>`
          );
          out.push(
            `<td rowspan="${sangRows.length}" style="text-align:center;font-weight:600;vertical-align:middle;">Sáng</td>`
          );
        }
        if (item) {
          out.push(
            `<td><strong>${escapeHtml(item.title)}</strong>${item.location ? `<div style="font-size:10px;color:#475569;">Địa điểm: ${escapeHtml(item.location)}</div>` : ''}</td>`
          );
          out.push(`<td>${escapeHtml(item.assignee)}</td>`);
          out.push(`<td style="text-align:center;">${escapeHtml(item.status)}</td>`);
        } else {
          out.push('<td>&nbsp;</td><td>&nbsp;</td><td>&nbsp;</td>');
        }
        out.push('</tr>');
      });

      chieuRows.forEach((item, idx) => {
        out.push('<tr>');
        if (idx === 0) {
          out.push(
            `<td rowspan="${chieuRows.length}" style="text-align:center;font-weight:600;vertical-align:middle;">Chiều</td>`
          );
        }
        if (item) {
          out.push(
            `<td><strong>${escapeHtml(item.title)}</strong>${item.location ? `<div style="font-size:10px;color:#475569;">Địa điểm: ${escapeHtml(item.location)}</div>` : ''}</td>`
          );
          out.push(`<td>${escapeHtml(item.assignee)}</td>`);
          out.push(`<td style="text-align:center;">${escapeHtml(item.status)}</td>`);
        } else {
          out.push('<td>&nbsp;</td><td>&nbsp;</td><td>&nbsp;</td>');
        }
        out.push('</tr>');
      });

      return out.join('');
    })
    .join('');

  const html = `<!doctype html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <title>Lịch công tác tuần ${weekNumber} - ${escapeHtml(SCHOOL_NAME)}</title>
  <style>
    @page { size: A4 landscape; margin: 12mm; }
    body { font-family: 'Times New Roman', 'Be Vietnam Pro', serif; color: #0f172a; font-size: 13px; margin: 0; }
    .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 1.5px solid #1e3a8a; padding-bottom: 8px; margin-bottom: 12px; }
    .brand { display: flex; align-items: center; gap: 10px; }
    .logo { width: 58px; height: 58px; object-fit: contain; border-radius: 9999px; }
    .school-name { font-size: 13px; font-weight: 700; color: #1e3a8a; }
    .school-sub { font-size: 11px; color: #334155; }
    .motto { text-align: center; }
    .motto-top { font-weight: 700; font-size: 12px; }
    .motto-sub { font-size: 11px; text-decoration: underline; }
    h1 { text-align: center; font-size: 16px; margin: 8px 0 4px; text-transform: uppercase; letter-spacing: 0.3px; }
    .sub-range { text-align: center; font-size: 13px; font-style: italic; margin-bottom: 12px; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #0f172a; padding: 6px 8px; }
    th { background: #f1f5f9; font-weight: 700; text-align: center; }
    .footer { display: flex; justify-content: flex-end; margin-top: 18px; }
    .sign { text-align: center; min-width: 220px; }
    .sign-role { font-weight: 700; margin-top: 4px; }
  </style>
</head>
<body>
  <div class="header">
    <div class="brand">
      <img class="logo" src="${SCHOOL_LOGO_URL}" alt="${escapeHtml(SCHOOL_NAME)}" />
      <div>
        <div class="school-name">${escapeHtml(SCHOOL_NAME)}</div>
        <div class="school-sub">${escapeHtml(SCHOOL_SUBTITLE)}</div>
        <div class="school-sub">${escapeHtml(SYSTEM_NAME)} • Năm học ${escapeHtml(schoolYear)}</div>
      </div>
    </div>
    <div class="motto">
      <div class="motto-top">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>
      <div class="motto-sub">Độc lập – Tự do – Hạnh phúc</div>
    </div>
  </div>

  <h1>LỊCH CÔNG TÁC TUẦN: ${weekNumber}</h1>
  <div class="sub-range">Thời gian thực hiện từ ngày ${escapeHtml(startFormatted)} đến ngày ${escapeHtml(endFormatted)}</div>

  <table>
    <thead>
      <tr>
        <th style="width:13%;">Thứ/ngày</th>
        <th style="width:8%;">Buổi</th>
        <th style="width:45%;">Nội dung công việc</th>
        <th style="width:20%;">Người thực hiện</th>
        <th style="width:14%;">Trạng thái</th>
      </tr>
    </thead>
    <tbody>
      ${bodyRowsHtml}
    </tbody>
  </table>

  <div class="footer">
    <div class="sign">
      <div>Phường Hoài Nhơn, ngày ${nowStr}</div>
      <div class="sign-role">HIỆU TRƯỞNG</div>
      <div style="margin-top:46px;font-style:italic;">(Ký, ghi rõ họ tên và đóng dấu)</div>
    </div>
  </div>
</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    document.body.removeChild(iframe);
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();

  setTimeout(() => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    }, 1000);
  }, 300);
}

