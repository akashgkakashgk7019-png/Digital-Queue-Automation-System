import { formatIstDateTime } from './api.ts';
import type { LangCode } from '../types/index.ts';

export interface DigitalRewardReceiptData {
  id?: number;
  transactionId: string;
  verificationToken: string;
  citizenName: string;
  citizenCode: string;
  rewardId: number;
  rewardCode: string;
  rewardTitle: string;
  rewardDescription?: string;
  pointsDeducted: number;
  balanceBefore?: number;
  balanceAfter?: number;
  status: string;
  usageStatus: 'valid' | 'used' | 'expired' | 'cancelled';
  validUntil: string | null;
  usedAt?: string | null;
  usedByName?: string | null;
  usedLocation?: string | null;
  participatingLocations?: string | null;
  termsAndConditions?: string | null;
  createdAt: string;
}

/**
 * Builds the privacy-safe QR verification URL containing ONLY the opaque cryptographic verification token.
 * No sensitive Citizen PII (email, mobile, address, user ID) is embedded in the QR code.
 */
export function buildRewardPassVerifyUrl(verificationToken: string): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://ka-municipal-queue.gov.in';
  return `${origin}/verify-reward?token=${encodeURIComponent(verificationToken)}`;
}

export async function generateRewardPassQrDataUrl(verificationToken: string): Promise<string> {
  const { default: QRCode } = await import('qrcode');
  const verifyUrl = buildRewardPassVerifyUrl(verificationToken);
  return QRCode.toDataURL(verifyUrl, {
    width: 260,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: { dark: '#0B2545', light: '#FFFFFF' },
  });
}

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = String(text || '').split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const candidate = line ? `${line} ${w}` : w;
    if (ctx.measureText(candidate).width > maxW && line) {
      lines.push(line);
      line = w;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : ['—'];
}

async function downloadKannadaRewardReceiptPdf(
  receipt: DigitalRewardReceiptData,
  qrDataUrl: string
): Promise<void> {
  const width = 1240;
  const height = 1754;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const fontBase = '"Noto Sans Kannada", "Nirmala UI", "Tunga", system-ui, sans-serif';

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
  ctx.fillRect(0, 32, width, 184);
  ctx.fillStyle = '#FFC928';
  ctx.font = `700 21px ${fontBase}`;
  ctx.fillText('ಕರ್ನಾಟಕ ಸರ್ಕಾರ · ಕೆಎ ಮುನ್ಸಿಪಲ್ ಕ್ಯೂ ನಾಗರಿಕ ಬಹುಮಾನಗಳು', 70, 88);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 34px ${fontBase}`;
  ctx.fillText('ಅಧಿಕೃತ ಡಿಜಿಟಲ್ ಬಹುಮಾನ ರಸೀದಿ ಮತ್ತು QR ಪಾಸ್', 70, 140);
  ctx.fillStyle = '#DBEAFE';
  ctx.font = `500 19px ${fontBase}`;
  ctx.fillText(
    `ವಿನಿಮಯ ಐಡಿ: ${receipt.transactionId} · ನೀಡಿದ ಸಮಯ: ${formatIstDateTime(receipt.createdAt)}`,
    70,
    182
  );

  // Summary Box
  ctx.fillStyle = '#ECFDF3';
  ctx.strokeStyle = '#BBF7D0';
  ctx.lineWidth = 2;
  ctx.fillRect(70, 246, 760, 230);
  ctx.strokeRect(70, 246, 760, 230);

  ctx.fillStyle = '#15803D';
  ctx.font = `800 19px ${fontBase}`;
  ctx.fillText('ವಿನಿಮಯ ಸ್ಥಿತಿ: ಯಶಸ್ವಿಯಾಗಿ ರಿಡೀಮ್ ಆಗಿದೆ', 96, 290);

  ctx.fillStyle = '#082B60';
  ctx.font = `800 29px ${fontBase}`;
  const titleLines = wrapText(ctx, receipt.rewardTitle, 710).slice(0, 2);
  titleLines.forEach((ln, idx) => ctx.fillText(ln, 96, 338 + idx * 38));

  ctx.fillStyle = '#334155';
  ctx.font = `600 20px ${fontBase}`;
  ctx.fillText(`ಬಹುಮಾನ ಐಡಿ: ${receipt.rewardCode}`, 96, 418);
  ctx.fillText(`ಕಡಿತಗೊಂಡ ಅಂಕಗಳು: -${receipt.pointsDeducted} ಅಂಕಗಳು`, 96, 452);

  const usageKn =
    receipt.usageStatus === 'used'
      ? 'ಪಾಸ್ ಸ್ಥಿತಿ: ಬಳಸಲಾಗಿದೆ'
      : receipt.usageStatus === 'expired'
        ? 'ಪಾಸ್ ಸ್ಥಿತಿ: ಅವಧಿ ಮುಗಿದಿದೆ'
        : receipt.usageStatus === 'cancelled'
          ? 'ಪಾಸ್ ಸ್ಥಿತಿ: ರದ್ದಾಗಿದೆ'
          : 'ಪಾಸ್ ಸ್ಥಿತಿ: ಒಮ್ಮೆ ಬಳಕೆಗೆ ಮಾನ್ಯ';
  ctx.fillStyle = receipt.usageStatus === 'valid' ? '#15803D' : '#B45309';
  ctx.font = `700 18px ${fontBase}`;
  ctx.fillText(usageKn, 470, 452);

  // QR Box
  try {
    const qrImg = await loadImg(qrDataUrl);
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#CBD5E1';
    ctx.fillRect(865, 246, 305, 265);
    ctx.strokeRect(865, 246, 305, 265);
    ctx.drawImage(qrImg, 908, 260, 220, 220);
    ctx.fillStyle = '#475569';
    ctx.font = `600 16px ${fontBase}`;
    ctx.textAlign = 'center';
    ctx.fillText('ಅಧಿಕೃತ ಕೇಂದ್ರದಲ್ಲಿ ಸ್ಕ್ಯಾನ್ ಮಾಡಿ', 1018, 500);
    ctx.textAlign = 'left';
  } catch {
    // ignore QR draw error
  }

  // Details Table
  let y = 542;
  const rows: Array<[string, string]> = [
    ['ವಿನಿಮಯ ಐಡಿ', receipt.transactionId],
    ['ಬಹುಮಾನದ ಹೆಸರು', receipt.rewardTitle],
    ['ಬಹುಮಾನ ಐಡಿ', receipt.rewardCode],
    ['ನಾಗರಿಕರ ಹೆಸರು', receipt.citizenName],
    ['ನಾಗರಿಕ ಐಡಿ', receipt.citizenCode],
    ['ಕಡಿತಗೊಂಡ ಅಂಕಗಳು', `${receipt.pointsDeducted} ಬಹುಮಾನ ಅಂಕಗಳು`],
    ['ವಿನಿಮಯ ದಿನಾಂಕ ಮತ್ತು ಸಮಯ', formatIstDateTime(receipt.createdAt)],
    ['ಮಾನ್ಯತೆಯ ಅವಧಿ', receipt.validUntil ? formatIstDateTime(receipt.validUntil) : 'ಅವಧಿ ಇಲ್ಲ'],
    ['ವಿನಿಮಯ ಸ್ಥಿತಿ', 'ಯಶಸ್ವಿಯಾಗಿ ರಿಡೀಮ್ ಆಗಿದೆ'],
    [
      'ಪಾಸ್ ಬಳಕೆಯ ಸ್ಥಿತಿ',
      receipt.usageStatus === 'used'
        ? `ಬಳಸಲಾಗಿದೆ${receipt.usedAt ? ` (${formatIstDateTime(receipt.usedAt)})` : ''}${receipt.usedLocation ? ` · ${receipt.usedLocation}` : ''}`
        : usageKn,
    ],
    [
      'ಭಾಗವಹಿಸುವ ಅಧಿಕೃತ ಸ್ಥಳಗಳು',
      receipt.participatingLocations || 'ನಗರ ಪಾಲಿಕೆ ಆಡಳಿತಾಧಿಕಾರಿ ಅನುಮೋದಿಸಿದ ಅಧಿಕೃತ ಸ್ಥಳಗಳು',
    ],
    [
      'ನಿಯಮಗಳು ಮತ್ತು ಷರತ್ತುಗಳು',
      receipt.termsAndConditions ||
        'ಅಧಿಕೃತವಾಗಿ ಅನುಮೋದಿತ ಭಾಗವಹಿಸುವ ಸ್ಥಳಗಳಲ್ಲಿ ಮಾತ್ರ ಮಾನ್ಯ. ಒಮ್ಮೆ ಬಳಕೆಯ QR ಪರಿಶೀಲನೆ ಅಗತ್ಯ.',
    ],
  ];

  const tableW = 1100;
  const c0 = 360;
  const c1 = tableW - c0;

  ctx.fillStyle = '#082B60';
  ctx.fillRect(70, y, tableW, 46);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 19px ${fontBase}`;
  ctx.fillText('ಡಿಜಿಟಲ್ ಬಹುಮಾನ ರಸೀದಿ ವಿವರ', 86, y + 30);
  ctx.fillText('ಅಧಿಕೃತ ಪರಿಶೀಲಿತ ದಾಖಲೆ', 70 + c0 + 16, y + 30);
  y += 46;

  rows.forEach(([label, val], idx) => {
    if (y > height - 150) return;
    ctx.font = `500 18px ${fontBase}`;
    const vLines = wrapText(ctx, val, c1 - 28).slice(0, 3);
    const rH = Math.max(46, vLines.length * 25 + 18);

    ctx.fillStyle = idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC';
    ctx.fillRect(70, y, tableW, rH);
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.strokeRect(70, y, tableW, rH);

    ctx.fillStyle = '#082B60';
    ctx.font = `700 18px ${fontBase}`;
    ctx.fillText(label, 86, y + 29);

    ctx.fillStyle = '#1E293B';
    ctx.font = `500 18px ${fontBase}`;
    vLines.forEach((ln, li) => ctx.fillText(ln, 70 + c0 + 16, y + 29 + li * 25));

    y += rH;
  });

  ctx.fillStyle = '#475569';
  ctx.font = `500 16px ${fontBase}`;
  ctx.fillText(
    'ಗೌಪ್ಯತೆ ಮತ್ತು ಭದ್ರತಾ ಸೂಚನೆ: ಈ QR ಕೋಡ್ ಕೇವಲ ಸುರಕ್ಷಿತ ಪರಿಶೀಲನೆ ಟೋಕನ್ ಅನ್ನು ಮಾತ್ರ ಹೊಂದಿದೆ ಮತ್ತು ಯಾವುದೇ ವೈಯಕ್ತಿಕ ಮಾಹಿತಿಯನ್ನು ಬಹಿರಂಗಪಡಿಸುವುದಿಲ್ಲ.',
    70,
    Math.min(height - 76, y + 34)
  );
  ctx.fillText(
    'ಅಧಿಕೃತ ಸಿಬ್ಬಂದಿಯು QR ಕೋಡ್ ಸ್ಕ್ಯಾನ್ ಮಾಡಿ ಮಾನ್ಯತೆಯನ್ನು ಪರಿಶೀಲಿಸಿ ಈ ಪಾಸ್ ಅನ್ನು ಬಳಸಲಾಗಿದೆ ಎಂದು ಗುರುತಿಸಬೇಕು.',
    70,
    Math.min(height - 46, y + 62)
  );

  const { default: jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  doc.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, 595.28, 841.89);
  doc.save(`KA-Reward-Receipt-${receipt.transactionId}.pdf`);
}

export async function downloadRewardReceiptPdf(
  receipt: DigitalRewardReceiptData,
  lang: LangCode = 'en'
): Promise<void> {
  const qrDataUrl = await generateRewardPassQrDataUrl(
    receipt.verificationToken || receipt.transactionId
  );

  if (lang === 'kn') {
    await downloadKannadaRewardReceiptPdf(receipt, qrDataUrl);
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

  // Official Navy Header
  doc.setFillColor(11, 37, 69);
  doc.rect(0, 16, 595, 90, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(10.5);
  doc.text('GOVERNMENT OF KARNATAKA · KA MUNICIPAL QUEUE CITIZEN REWARDS', 40, 44);
  doc.setFontSize(18);
  doc.text('OFFICIAL DIGITAL REWARD RECEIPT & PASS', 40, 70);
  doc.setFontSize(9.5);
  doc.text(`Redemption ID: ${receipt.transactionId} · Issued: ${formatIstDateTime(receipt.createdAt)}`, 40, 92);

  // Summary Banner Box
  doc.setDrawColor(187, 247, 208);
  doc.setFillColor(236, 253, 245);
  doc.roundedRect(40, 124, 345, 118, 6, 6, 'FD');

  doc.setFontSize(9);
  doc.setTextColor(21, 128, 61);
  doc.text('REDEMPTION STATUS: SUCCESSFULLY REDEEMED', 54, 146);

  doc.setFontSize(14);
  doc.setTextColor(11, 37, 69);
  const titleLines = doc.splitTextToSize(receipt.rewardTitle, 318);
  doc.text(titleLines.slice(0, 2), 54, 170);

  doc.setFontSize(10);
  doc.setTextColor(51, 65, 85);
  doc.text(`Reward ID: ${receipt.rewardCode}`, 54, 206);
  doc.text(`Points Deducted: -${receipt.pointsDeducted} pts`, 54, 224);

  // Pass Usage Status Pill Text
  const usageLabel =
    receipt.usageStatus === 'used'
      ? 'PASS STATUS: ALREADY USED'
      : receipt.usageStatus === 'expired'
        ? 'PASS STATUS: EXPIRED'
        : receipt.usageStatus === 'cancelled'
          ? 'PASS STATUS: CANCELLED'
          : 'PASS STATUS: VALID FOR ONE-TIME USE';
  doc.setFontSize(8.5);
  doc.setTextColor(receipt.usageStatus === 'valid' ? 21 : 180, receipt.usageStatus === 'valid' ? 128 : 83, receipt.usageStatus === 'valid' ? 61 : 9);
  doc.text(usageLabel, 212, 224);

  // QR Code Box
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(402, 120, 152, 152, 6, 6, 'FD');
  doc.addImage(qrDataUrl, 'PNG', 415, 126, 126, 126);
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text('Scan at Authorized Venue', 428, 264);

  const validUntilText = receipt.validUntil ? formatIstDateTime(receipt.validUntil) : 'No Expiry';
  const rows: Array<[string, string]> = [
    ['Redemption ID', receipt.transactionId],
    ['Reward Name', receipt.rewardTitle],
    ['Reward ID', receipt.rewardCode],
    ['Citizen Name', receipt.citizenName],
    ['Citizen ID', receipt.citizenCode],
    ['Points Deducted', `${receipt.pointsDeducted} Reward Points`],
    ['Redemption Date & Time', formatIstDateTime(receipt.createdAt)],
    ['Valid Until', validUntilText],
    ['Redemption Status', 'SUCCESSFULLY REDEEMED'],
    [
      'Pass Usage Status',
      receipt.usageStatus === 'used'
        ? `USED${receipt.usedAt ? ` on ${formatIstDateTime(receipt.usedAt)}` : ''}${receipt.usedLocation ? ` at ${receipt.usedLocation}` : ''}`
        : receipt.usageStatus.toUpperCase(),
    ],
    [
      'Participating Locations',
      receipt.participatingLocations || 'Admin-Configured Participating Municipal Locations',
    ],
    [
      'Terms & Conditions',
      receipt.termsAndConditions ||
        'Valid only at officially authorized participating locations. Single-use QR verification required.',
    ],
  ];

  autoTable(doc, {
    startY: 288,
    theme: 'grid',
    headStyles: { fillColor: [11, 37, 69], textColor: 255, fontSize: 10 },
    styles: { fontSize: 9.5, cellPadding: 7, overflow: 'linebreak' },
    columnStyles: {
      0: { cellWidth: 165, fontStyle: 'bold', textColor: [11, 37, 69] },
      1: { cellWidth: 350, textColor: [30, 41, 59] },
    },
    head: [['Digital Reward Receipt Field', 'Official Verified Record']],
    body: rows,
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 680;
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Privacy & Security Notice: The embedded QR code contains a unique verification token only and exposes no sensitive personal data.',
    40,
    Math.min(795, finalY + 24)
  );
  doc.text(
    'Authorized venue or municipal staff must scan the QR code to verify validity and mark this pass as USED.',
    40,
    Math.min(810, finalY + 38)
  );

  doc.save(`KA-Reward-Receipt-${receipt.transactionId}.pdf`);
}
