import type { SheetData } from 'write-excel-file/browser';
import type { LangCode } from '../types/index.ts';
import { stripDemoText } from './api.ts';

export interface ReceiptPayload {
  tokenNumber: string;
  appointmentCode: string;
  citizenName: string;
  serviceName: string;
  departmentName: string;
  officeName: string;
  officeAddress: string;
  appointmentDate: string;
  reportingTime: string;
  counterNumber?: string | null;
  priorityApplied?: boolean;
  feeInr?: number;
}

export async function generateReceiptQrDataUrl(payload: ReceiptPayload): Promise<string> {
  const { default: QRCode } = await import('qrcode');
  const verifyPayload = JSON.stringify({
    token: payload.tokenNumber,
    appointment: payload.appointmentCode,
    date: payload.appointmentDate,
    office: payload.officeName,
  });
  return QRCode.toDataURL(verifyPayload, {
    width: 220,
    margin: 1,
    color: { dark: '#0B2545', light: '#FFFFFF' },
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function wrapCanvasLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = String(text || '').split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : ['—'];
}

/**
 * Renders a crisp high-DPI Kannada PDF document via HTML5 Canvas so Kannada Unicode glyphs
 * shape natively without broken built-in PDF font characters.
 */
async function renderKannadaDocumentPdf(options: {
  fileName: string;
  orgHeader: string;
  title: string;
  subtitle: string;
  highlightLabel: string;
  highlightValue: string;
  highlightSub: string;
  qrDataUrl?: string;
  qrCaption?: string;
  sections: Array<{
    heading?: string;
    columns?: string[];
    rows: string[][];
  }>;
  footerLines: string[];
}): Promise<void> {
  const width = 1240;
  const height = 1754;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const fontBase = '"Noto Sans Kannada", "Nirmala UI", "Tunga", system-ui, sans-serif';

  // White page background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // Tricolour top ribbon
  ctx.fillStyle = '#D97706';
  ctx.fillRect(0, 0, width, 12);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 12, width, 8);
  ctx.fillStyle = '#15803D';
  ctx.fillRect(0, 20, width, 12);

  // Official Navy Header
  ctx.fillStyle = '#082B60';
  ctx.fillRect(0, 32, width, 178);
  ctx.fillStyle = '#FFC928';
  ctx.font = `700 22px ${fontBase}`;
  ctx.fillText(options.orgHeader, 70, 88);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 34px ${fontBase}`;
  ctx.fillText(options.title, 70, 138);
  ctx.fillStyle = '#DBEAFE';
  ctx.font = `500 20px ${fontBase}`;
  ctx.fillText(options.subtitle, 70, 178);

  let y = 246;

  // Highlight Summary + Optional QR
  const boxW = options.qrDataUrl ? 760 : 1100;
  ctx.fillStyle = '#F1F5FB';
  ctx.strokeStyle = '#BFDBFE';
  ctx.lineWidth = 2;
  ctx.fillRect(70, y, boxW, 210);
  ctx.strokeRect(70, y, boxW, 210);

  ctx.fillStyle = '#0645A8';
  ctx.font = `700 20px ${fontBase}`;
  ctx.fillText(options.highlightLabel, 98, y + 48);

  ctx.fillStyle = '#082B60';
  ctx.font = `800 44px ${fontBase}`;
  const valLines = wrapCanvasLines(ctx, options.highlightValue, boxW - 56).slice(0, 2);
  valLines.forEach((ln, idx) => {
    ctx.fillText(ln, 98, y + 108 + idx * 46);
  });

  ctx.fillStyle = '#15803D';
  ctx.font = `600 20px ${fontBase}`;
  ctx.fillText(options.highlightSub, 98, y + 186);

  if (options.qrDataUrl) {
    try {
      const qrImg = await loadImage(options.qrDataUrl);
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#CBD5E1';
      ctx.fillRect(870, y, 300, 260);
      ctx.strokeRect(870, y, 300, 260);
      ctx.drawImage(qrImg, 910, y + 16, 220, 220);
      if (options.qrCaption) {
        ctx.fillStyle = '#475569';
        ctx.font = `600 17px ${fontBase}`;
        ctx.textAlign = 'center';
        ctx.fillText(options.qrCaption, 1020, y + 252);
        ctx.textAlign = 'left';
      }
    } catch {
      // ignore QR draw error
    }
    y += 290;
  } else {
    y += 245;
  }

  // Sections / Tables
  for (const section of options.sections) {
    if (y > height - 220) break;
    if (section.heading) {
      ctx.fillStyle = '#082B60';
      ctx.font = `800 23px ${fontBase}`;
      ctx.fillText(section.heading, 70, y);
      y += 20;
    }

    const colCount = section.columns?.length || (section.rows[0]?.length || 2);
    const tableW = 1100;
    const colWidths =
      colCount === 2
        ? [360, tableW - 360]
        : colCount === 5
          ? [420, 170, 170, 170, 170]
          : Array.from({ length: colCount }, (_, idx) =>
              idx === 0 ? 440 : Math.floor((tableW - 440) / (colCount - 1))
            );

    if (section.columns) {
      ctx.fillStyle = '#082B60';
      ctx.fillRect(70, y, tableW, 46);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 19px ${fontBase}`;
      let cx = 70;
      section.columns.forEach((col, ci) => {
        ctx.fillText(col, cx + 14, y + 30);
        cx += colWidths[ci];
      });
      y += 46;
    }

    for (let ri = 0; ri < section.rows.length; ri++) {
      if (y > height - 150) break;
      const row = section.rows[ri];
      ctx.font = `500 19px ${fontBase}`;
      const wrappedPerCol = row.map((cell, ci) =>
        wrapCanvasLines(ctx, String(cell ?? '—'), colWidths[ci] - 26)
      );
      const maxLines = Math.max(1, ...wrappedPerCol.map((w) => w.length));
      const rowH = Math.max(44, maxLines * 26 + 18);

      ctx.fillStyle = ri % 2 === 0 ? '#FFFFFF' : '#F8FAFC';
      ctx.fillRect(70, y, tableW, rowH);
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1;
      ctx.strokeRect(70, y, tableW, rowH);

      let cx = 70;
      wrappedPerCol.forEach((lines, ci) => {
        ctx.fillStyle = ci === 0 ? '#082B60' : '#1E293B';
        ctx.font = ci === 0 ? `700 19px ${fontBase}` : `500 19px ${fontBase}`;
        lines.forEach((ln, li) => {
          ctx.fillText(ln, cx + 14, y + 29 + li * 26);
        });
        cx += colWidths[ci];
      });
      y += rowH;
    }

    y += 28;
  }

  // Footer Instructions
  const footY = Math.min(height - 96, Math.max(y + 12, height - 130));
  ctx.fillStyle = '#475569';
  ctx.font = `500 17px ${fontBase}`;
  options.footerLines.forEach((line, idx) => {
    ctx.fillText(line, 70, footY + idx * 28);
  });

  const { default: jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const imgData = canvas.toDataURL('image/png');
  doc.addImage(imgData, 'PNG', 0, 0, 595.28, 841.89);
  doc.save(options.fileName);
}

export async function downloadTokenReceiptPdf(
  payload: ReceiptPayload,
  lang: LangCode = 'en'
): Promise<void> {
  const qrDataUrl = await generateReceiptQrDataUrl(payload);

  if (lang === 'kn') {
    await renderKannadaDocumentPdf({
      fileName: `Token-Receipt-${payload.tokenNumber}.pdf`,
      orgHeader: 'ಕರ್ನಾಟಕ ಸರ್ಕಾರ · ಪೌರಾಡಳಿತ ನಿರ್ದೇಶನಾಲಯ',
      title: 'ಡಿಜಿಟಲ್ ಸರತಿ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ರಸೀದಿ',
      subtitle: `ರಚಿಸಿದ ಸಮಯ: ${new Date().toLocaleString('kn-IN')}`,
      highlightLabel: 'ಅಧಿಕೃತ ಸರತಿ ಟೋಕನ್ ಸಂಖ್ಯೆ',
      highlightValue: payload.tokenNumber,
      highlightSub: payload.priorityApplied
        ? 'ನಾಗರಿಕ ಬಹುಮಾನ ಆದ್ಯತೆ ಅರ್ಹ · ಕೌಂಟರ್‌ನಲ್ಲಿ ಪರಿಶೀಲಿಸಿ'
        : 'ಸಾಮಾನ್ಯ ನಿಗದಿತ ಸರತಿ ಟೋಕನ್',
      qrDataUrl,
      qrCaption: 'ನಗರ ಪಾಲಿಕೆ ಕೌಂಟರ್‌ನಲ್ಲಿ ಸ್ಕ್ಯಾನ್ ಮಾಡಿ',
      sections: [
        {
          columns: ['ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ವಿವರ', 'ಪರಿಶೀಲಿತ ಬುಕಿಂಗ್ ಮಾಹಿತಿ'],
          rows: [
            ['ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಐಡಿ', payload.appointmentCode],
            ['ನಾಗರಿಕರ ಹೆಸರು', stripDemoText(payload.citizenName)],
            ['ನಗರ ಪಾಲಿಕೆ ಸೇವೆ', stripDemoText(payload.serviceName)],
            ['ಇಲಾಖೆ', stripDemoText(payload.departmentName)],
            ['ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿ', stripDemoText(payload.officeName)],
            ['ಕಚೇರಿ ವಿಳಾಸ', stripDemoText(payload.officeAddress)],
            ['ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ದಿನಾಂಕ', payload.appointmentDate],
            ['ಹಾಜರಾತಿ ಸಮಯ', payload.reportingTime],
            ['ನಿಯೋಜಿತ ಕೌಂಟರ್', payload.counterNumber || 'OLED ಪರದೆ ಮತ್ತು ಸ್ಪೀಕರ್‌ನಲ್ಲಿ ಪ್ರಕಟಿಸಲಾಗುತ್ತದೆ'],
            [
              'ಸೂಚಿತ ಶುಲ್ಕ',
              payload.feeInr ? `₹${payload.feeInr} (ಕಚೇರಿ ದರ ಪರಿಶೀಲಿಸಿ)` : 'ಉಚಿತ / ಕಚೇರಿಯಲ್ಲಿ ಪರಿಶೀಲಿಸಿ',
            ],
          ],
        },
      ],
      footerLines: [
        'ಮುಖ್ಯ ಸೂಚನೆ: ದಯವಿಟ್ಟು ನಿಮ್ಮ ಹಾಜರಾತಿ ಸಮಯಕ್ಕಿಂತ 15 ನಿಮಿಷ ಮುಂಚಿತವಾಗಿ ಎಲ್ಲಾ ಕಡ್ಡಾಯ ಮೂಲ ದಾಖಲೆಗಳೊಂದಿಗೆ ಬನ್ನಿ.',
        'ಆನ್‌ಲೈನ್‌ನಲ್ಲಿ ನೇರ ಸರತಿ ಸ್ಥಿತಿಯನ್ನು ಗಮನಿಸಿ ಅಥವಾ ಕಚೇರಿಯ ನಿರೀಕ್ಷಣಾ ಸಭಾಂಗಣದ ESP32 OLED ಪರದೆಯನ್ನು ವೀಕ್ಷಿಸಿ.',
      ],
    });
    return;
  }

  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });

  // Tricolour top ribbon
  doc.setFillColor(217, 119, 6);
  doc.rect(0, 0, 595, 6, 'F');
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 6, 595, 4, 'F');
  doc.setFillColor(21, 128, 61);
  doc.rect(0, 10, 595, 6, 'F');

  // Navy Header
  doc.setFillColor(11, 37, 69);
  doc.rect(0, 16, 595, 86, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(11);
  doc.text('GOVERNMENT OF KARNATAKA · MUNICIPAL CORPORATION SERVICES', 40, 44);
  doc.setFontSize(18);
  doc.text('DIGITAL QUEUE APPOINTMENT RECEIPT', 40, 70);
  doc.setFontSize(10);
  doc.text(`Generated: ${new Date().toLocaleString('en-IN')}`, 40, 90);

  // Token Box
  doc.setTextColor(11, 37, 69);
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(40, 122, 340, 104, 6, 6, 'FD');

  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text('OFFICIAL QUEUE TOKEN NUMBER', 56, 146);
  doc.setFontSize(28);
  doc.setTextColor(11, 37, 69);
  doc.text(payload.tokenNumber, 56, 184);
  doc.setFontSize(10);
  doc.setTextColor(21, 128, 61);
  doc.text(
    payload.priorityApplied
      ? 'Civic Reward Priority Eligible · Verify at Counter'
      : 'Standard Scheduled Queue Token',
    56,
    208
  );

  // QR Code
  doc.addImage(qrDataUrl, 'PNG', 415, 118, 130, 130);
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text('Scan at Municipal Counter', 432, 260);

  autoTable(doc, {
    startY: 280,
    theme: 'grid',
    headStyles: { fillColor: [11, 37, 69], textColor: 255 },
    styles: { fontSize: 10, cellPadding: 8 },
    head: [['Appointment Field', 'Verified Booking Details']],
    body: [
      ['Appointment ID', payload.appointmentCode],
      ['Citizen Name', stripDemoText(payload.citizenName)],
      ['Municipal Service', stripDemoText(payload.serviceName)],
      ['Department', stripDemoText(payload.departmentName)],
      ['Municipal Office', stripDemoText(payload.officeName)],
      ['Office Address', stripDemoText(payload.officeAddress)],
      ['Appointment Date', payload.appointmentDate],
      ['Reporting Time Slot', payload.reportingTime],
      ['Assigned Counter', payload.counterNumber || 'Will be announced on OLED & Speaker'],
      ['Indicative Fee', payload.feeInr ? `INR ${payload.feeInr} (Verify official tariff)` : 'Nil / Verify at office'],
    ],
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 620;
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(
    'Important Instructions: Please arrive 15 minutes before your reporting slot with all mandatory original documents.',
    40,
    finalY + 28
  );
  doc.text(
    'Track live queue status online or watch the ESP32 OLED display screen at the municipal office waiting hall.',
    40,
    finalY + 44
  );

  doc.save(`Token-Receipt-${payload.tokenNumber}.pdf`);
}

export interface AdminReportExportData {
  period: string;
  startDate: string;
  generatedAt: string;
  totalTokensInPeriod: number;
  serviceWise: Array<{ service: string; total: number; completed: number; missed: number; avgWaitMins: number }>;
  departmentWise: Array<{ department: string; total: number; completed: number; active: number }>;
  employeePerformance: Array<{ employee: string; processed: number; completed: number; avgServiceMins: number }>;
  complaintSummary: {
    total: number;
    submitted: number;
    assigned: number;
    approvedOrResolved: number;
    rejected: number;
    totalPointsAwarded: number;
  };
}

export async function exportAdminReportPdf(
  report: AdminReportExportData,
  lang: LangCode = 'en'
): Promise<void> {
  if (lang === 'kn') {
    const periodKn =
      report.period === 'daily'
        ? 'ದೈನಂದಿನ'
        : report.period === 'weekly'
          ? 'ಸಾಪ್ತಾಹಿಕ'
          : report.period === 'monthly'
            ? 'ಮಾಸಿಕ'
            : report.period;
    await renderKannadaDocumentPdf({
      fileName: `Karnataka-Municipal-Report-${report.period}-${report.startDate}.pdf`,
      orgHeader: 'ಕರ್ನಾಟಕ ನಗರ ಪಾಲಿಕೆ · ಡಿಜಿಟಲ್ ಕ್ಯೂ ಆಟೋಮೇಷನ್ ವ್ಯವಸ್ಥೆ',
      title: `ಅಧಿಕೃತ ಕಾರ್ಯಾಚರಣಾ ವಿಶ್ಲೇಷಣಾ ವರದಿ (${periodKn})`,
      subtitle: `ಪ್ರಾರಂಭ ದಿನಾಂಕ: ${report.startDate} · ರಚಿಸಿದ ಸಮಯ: ${new Date(report.generatedAt).toLocaleString('kn-IN')}`,
      highlightLabel: 'ಅವಧಿಯಲ್ಲಿ ಒಟ್ಟು ಟೋಕನ್‌ಗಳು',
      highlightValue: `${report.totalTokensInPeriod}`,
      highlightSub: `ಒಟ್ಟು ದೂರುಗಳು: ${report.complaintSummary.total} · ಪರಿಹರಿಸಿದವು: ${report.complaintSummary.approvedOrResolved} · ನೀಡಿದ ಅಂಕಗಳು: ${report.complaintSummary.totalPointsAwarded}`,
      sections: [
        {
          heading: 'ಸೇವಾವಾರು ಟೋಕನ್ ಸಾರಾಂಶ',
          columns: ['ಸೇವೆಯ ಹೆಸರು', 'ಒಟ್ಟು', 'ಪೂರ್ಣ', 'ತಪ್ಪಿದವು', 'ಸರಾಸರಿ (ನಿಮಿಷ)'],
          rows: report.serviceWise.length
            ? report.serviceWise.slice(0, 6).map((s) => [
                s.service,
                String(s.total),
                String(s.completed),
                String(s.missed),
                String(s.avgWaitMins),
              ])
            : [['ಆಯ್ಕೆಮಾಡಿದ ಅವಧಿಯಲ್ಲಿ ಯಾವುದೇ ಟೋಕನ್ ದಾಖಲಾಗಿಲ್ಲ', '0', '0', '0', '0']],
        },
        {
          heading: 'ಇಲಾಖಾವಾರು ಸಾರಾಂಶ',
          columns: ['ಇಲಾಖೆ', 'ಒಟ್ಟು ಟೋಕನ್', 'ಪೂರ್ಣಗೊಂಡವು', 'ಸಕ್ರಿಯ'],
          rows: report.departmentWise.length
            ? report.departmentWise.slice(0, 5).map((d) => [
                d.department,
                String(d.total),
                String(d.completed),
                String(d.active),
              ])
            : [['ಇಲಾಖೆ ಡೇಟಾ ಲಭ್ಯವಿಲ್ಲ', '0', '0', '0']],
        },
        {
          heading: 'ಅಧಿಕಾರಿಗಳ ಕಾರ್ಯಕ್ಷಮತೆ',
          columns: ['ಅಧಿಕಾರಿಯ ಹೆಸರು', 'ಸಂಸ್ಕರಿಸಿದವು', 'ಪೂರ್ಣಗೊಂಡವು', 'ಸರಾಸರಿ ಸೇವೆ (ನಿ.)'],
          rows: report.employeePerformance.length
            ? report.employeePerformance.slice(0, 5).map((e) => [
                e.employee,
                String(e.processed),
                String(e.completed),
                String(e.avgServiceMins),
              ])
            : [['ಈ ಅವಧಿಯಲ್ಲಿ ಕೌಂಟರ್ ಚಟುವಟಿಕೆ ದಾಖಲಾಗಿಲ್ಲ', '0', '0', '0']],
        },
      ],
      footerLines: [
        'ಕರ್ನಾಟಕ ಸರ್ಕಾರ · ಪೌರಾಡಳಿತ ನಿರ್ದೇಶನಾಲಯ — ಸ್ವಯಂಚಾಲಿತವಾಗಿ ರಚಿಸಲಾದ ಅಧಿಕೃತ ವರದಿ.',
      ],
    });
    return;
  }

  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });

  doc.setFillColor(11, 37, 69);
  doc.rect(0, 0, 595, 76, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(10);
  doc.text('KARNATAKA MUNICIPAL CORPORATION · DIGITAL QUEUE AUTOMATION SYSTEM', 40, 28);
  doc.setFontSize(16);
  doc.text(`Official Operational Analytics Report (${report.period.toUpperCase()})`, 40, 52);
  doc.setFontSize(9);
  doc.text(`From ${report.startDate} · Generated ${new Date(report.generatedAt).toLocaleString('en-IN')}`, 40, 68);

  autoTable(doc, {
    startY: 96,
    headStyles: { fillColor: [11, 37, 69] },
    head: [['Service Name', 'Total Tokens', 'Completed', 'Missed', 'Avg Wait (mins)']],
    body: report.serviceWise.length
      ? report.serviceWise.map((s) => [s.service, s.total, s.completed, s.missed, s.avgWaitMins])
      : [['No tokens recorded in selected period', 0, 0, 0, 0]],
  });

  const y1 = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 260;

  autoTable(doc, {
    startY: y1 + 20,
    headStyles: { fillColor: [21, 128, 61] },
    head: [['Department', 'Total Tokens', 'Completed', 'Active']],
    body: report.departmentWise.length
      ? report.departmentWise.map((d) => [d.department, d.total, d.completed, d.active])
      : [['No department data', 0, 0, 0]],
  });

  const y2 = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 440;

  autoTable(doc, {
    startY: y2 + 20,
    headStyles: { fillColor: [180, 83, 9] },
    head: [['Officer Name', 'Tokens Processed', 'Completed', 'Avg Service Time (mins)']],
    body: report.employeePerformance.length
      ? report.employeePerformance.map((e) => [e.employee, e.processed, e.completed, e.avgServiceMins])
      : [['No counter activity recorded in period', 0, 0, 0]],
  });

  doc.save(`Karnataka-Municipal-Report-${report.period}-${report.startDate}.pdf`);
}

export async function exportAdminReportExcel(
  report: AdminReportExportData,
  lang: LangCode = 'en'
): Promise<void> {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  const isKn = lang === 'kn';
  const serviceSheet: SheetData = [
    [
      { value: isKn ? 'ಸೇವೆಯ ಹೆಸರು' : 'Service Name', fontWeight: 'bold' },
      { value: isKn ? 'ಒಟ್ಟು ಟೋಕನ್‌ಗಳು' : 'Total Tokens', fontWeight: 'bold' },
      { value: isKn ? 'ಪೂರ್ಣಗೊಂಡವು' : 'Completed', fontWeight: 'bold' },
      { value: isKn ? 'ತಪ್ಪಿದವು' : 'Missed', fontWeight: 'bold' },
      { value: isKn ? 'ಸರಾಸರಿ ಕಾಯುವಿಕೆ (ನಿಮಿಷ)' : 'Avg Wait (Mins)', fontWeight: 'bold' },
    ],
    ...report.serviceWise.map((s) => [
      { type: String, value: s.service },
      { type: Number, value: s.total },
      { type: Number, value: s.completed },
      { type: Number, value: s.missed },
      { type: Number, value: s.avgWaitMins },
    ]),
  ];

  const deptSheet: SheetData = [
    [
      { value: isKn ? 'ಇಲಾಖೆ' : 'Department', fontWeight: 'bold' },
      { value: isKn ? 'ಒಟ್ಟು ಟೋಕನ್‌ಗಳು' : 'Total Tokens', fontWeight: 'bold' },
      { value: isKn ? 'ಪೂರ್ಣಗೊಂಡವು' : 'Completed', fontWeight: 'bold' },
      { value: isKn ? 'ಸಕ್ರಿಯ' : 'Active', fontWeight: 'bold' },
    ],
    ...report.departmentWise.map((d) => [
      { type: String, value: d.department },
      { type: Number, value: d.total },
      { type: Number, value: d.completed },
      { type: Number, value: d.active },
    ]),
  ];

  const empSheet: SheetData = [
    [
      { value: isKn ? 'ಅಧಿಕಾರಿಯ ಹೆಸರು' : 'Officer Name', fontWeight: 'bold' },
      { value: isKn ? 'ಸಂಸ್ಕರಿಸಿದವು' : 'Processed', fontWeight: 'bold' },
      { value: isKn ? 'ಪೂರ್ಣಗೊಂಡವು' : 'Completed', fontWeight: 'bold' },
      { value: isKn ? 'ಸರಾಸರಿ ಸೇವೆ (ನಿಮಿಷ)' : 'Avg Service (Mins)', fontWeight: 'bold' },
    ],
    ...report.employeePerformance.map((e) => [
      { type: String, value: e.employee },
      { type: Number, value: e.processed },
      { type: Number, value: e.completed },
      { type: Number, value: e.avgServiceMins },
    ]),
  ];

  await writeXlsxFile([
    { sheet: isKn ? 'ಸೇವಾವಾರು' : 'Service-Wise', data: serviceSheet },
    { sheet: isKn ? 'ಇಲಾಖಾವಾರು' : 'Department-Wise', data: deptSheet },
    { sheet: isKn ? 'ಅಧಿಕಾರಿ ಕಾರ್ಯಕ್ಷಮತೆ' : 'Officer Performance', data: empSheet },
  ]).toFile(`Karnataka-Municipal-Report-${report.period}-${report.startDate}.xlsx`);
}
