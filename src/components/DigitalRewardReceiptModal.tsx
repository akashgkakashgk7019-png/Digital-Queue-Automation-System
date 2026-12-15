import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  MapPin,
  Printer,
  QrCode,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { tr } from '../i18n/translations.ts';
import { formatIstDateTime } from '../lib/api.ts';
import {
  type DigitalRewardReceiptData,
  buildRewardPassVerifyUrl,
  downloadRewardReceiptPdf,
  generateRewardPassQrDataUrl,
} from '../lib/rewardReceiptPdf.ts';
import { PortalBackButton } from './PortalBackButton.tsx';

interface DigitalRewardReceiptModalProps {
  lang: 'en' | 'kn';
  receipt: DigitalRewardReceiptData;
  onClose: () => void;
  onViewHistory?: () => void;
}

export const DigitalRewardReceiptModal: React.FC<DigitalRewardReceiptModalProps> = ({
  lang,
  receipt,
  onClose,
  onViewHistory,
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [enlargeQr, setEnlargeQr] = useState(false);

  useEffect(() => {
    let active = true;
    const token = receipt.verificationToken || receipt.transactionId;
    generateRewardPassQrDataUrl(token)
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl(null);
      });
    return () => {
      active = false;
    };
  }, [receipt.verificationToken, receipt.transactionId]);

  const handleDownloadPdf = async () => {
    setDownloadingPdf(true);
    try {
      await downloadRewardReceiptPdf(receipt, lang);
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const verifyUrl = buildRewardPassVerifyUrl(receipt.verificationToken || receipt.transactionId);

  const usageBadge =
    receipt.usageStatus === 'used'
      ? {
          cls: 'bg-blue-100 text-blue-900 border-blue-300 dark:bg-blue-950/50 dark:text-blue-200 dark:border-blue-800',
          icon: <CheckCircle2 className="w-3.5 h-3.5" />,
          label: tr(lang, 'PASS USED', 'ಪಾಸ್ ಬಳಸಲಾಗಿದೆ'),
        }
      : receipt.usageStatus === 'expired'
        ? {
            cls: 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/50 dark:text-rose-200 dark:border-rose-800',
            icon: <XCircle className="w-3.5 h-3.5" />,
            label: tr(lang, 'EXPIRED', 'ಅವಧಿ ಮುಗಿದಿದೆ'),
          }
        : receipt.usageStatus === 'cancelled'
          ? {
              cls: 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
              icon: <XCircle className="w-3.5 h-3.5" />,
              label: tr(lang, 'CANCELLED', 'ರದ್ದಾಗಿದೆ'),
            }
          : {
              cls: 'bg-emerald-100 text-emerald-900 border-emerald-300 dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-800',
              icon: <ShieldCheck className="w-3.5 h-3.5" />,
              label: tr(lang, 'VALID FOR USE', 'ಬಳಕೆಗೆ ಮಾನ್ಯ'),
            };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="digital-reward-receipt-title"
    >
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl w-full max-w-2xl overflow-hidden my-auto">
        {/* Karnataka Tricolour Strip */}
        <div className="h-1.5 w-full bg-gradient-to-r from-[#FF9933] via-white to-[#138808]" />

        {/* Official Navy Header */}
        <div className="bg-[#0B2545] px-5 py-4 text-white flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
              {tr(
                lang,
                'Government of Karnataka · KA Municipal Queue Digital Pass',
                'ಕರ್ನಾಟಕ ಸರ್ಕಾರ · KA ಮುನಿಸಿಪಲ್ ಕ್ಯೂ ಡಿಜಿಟಲ್ ಪಾಸ್'
              )}
            </p>
            <h3 id="digital-reward-receipt-title" className="text-base sm:text-lg font-extrabold mt-0.5">
              {tr(lang, 'Digital Reward Receipt & QR Pass', 'ಡಿಜಿಟಲ್ ಬಹುಮಾನ ರಸೀದಿ ಮತ್ತು QR ಪಾಸ್')}
            </h3>
            <p className="text-[11px] font-mono text-blue-200 mt-0.5">
              {tr(lang, 'Redemption ID:', 'ವಿನಿಮಯ ಐಡಿ:')} {receipt.transactionId}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer print:hidden"
            aria-label={tr(lang, 'Close digital reward receipt', 'ಡಿಜಿಟಲ್ ಬಹುಮಾನ ರಸೀದಿ ಮುಚ್ಚಿ')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
          {/* Status Strip */}
          <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-emerald-900 dark:text-emerald-200">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <div>
                <p className="text-xs font-extrabold tracking-wide uppercase">
                  {tr(lang, 'SUCCESSFULLY REDEEMED', 'ಯಶಸ್ವಿಯಾಗಿ ರಿಡೀಮ್ ಆಗಿದೆ')}
                </p>
                <p className="text-[11px] text-emerald-800 dark:text-emerald-300">
                  {tr(
                    lang,
                    'Present this Digital Pass QR code to authorized staff at participating locations.',
                    'ಭಾಗವಹಿಸುವ ಸ್ಥಳಗಳಲ್ಲಿ ಅಧಿಕೃತ ಸಿಬ್ಬಂದಿಗೆ ಈ ಡಿಜಿಟಲ್ ಪಾಸ್ QR ಕೋಡ್ ತೋರಿಸಿ.'
                  )}
                </p>
              </div>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-extrabold border ${usageBadge.cls}`}
            >
              {usageBadge.icon}
              <span>{usageBadge.label}</span>
            </span>
          </div>

          {/* Main 2-Column Pass Body: Receipt Details + QR Code */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
            {/* Details */}
            <div className="md:col-span-7 space-y-2.5 text-xs">
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 p-3.5">
                <p className="text-[11px] font-bold uppercase text-slate-500">
                  {tr(lang, 'Reward Offer', 'ಬಹುಮಾನದ ವಿವರ')}
                </p>
                <p className="text-sm font-extrabold text-slate-900 dark:text-white mt-0.5">
                  {receipt.rewardTitle}
                </p>
                <p className="font-mono text-[11px] font-bold text-[#0A3A8A] dark:text-sky-400 mt-0.5">
                  {tr(lang, 'Reward ID:', 'ಬಹುಮಾನ ಐಡಿ:')} {receipt.rewardCode}
                </p>
                {receipt.rewardDescription && (
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                    {receipt.rewardDescription}
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-700 divide-y divide-slate-200 dark:divide-slate-700">
                <div className="px-3.5 py-2 flex items-center justify-between gap-2">
                  <span className="text-slate-500">{tr(lang, 'Redemption ID', 'ವಿನಿಮಯ ಐಡಿ')}</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white">
                    {receipt.transactionId}
                  </span>
                </div>
                <div className="px-3.5 py-2 flex items-center justify-between gap-2">
                  <span className="text-slate-500">{tr(lang, 'Citizen Name', 'ನಾಗರಿಕ ಹೆಸರು')}</span>
                  <span className="font-bold text-slate-900 dark:text-white">{receipt.citizenName}</span>
                </div>
                <div className="px-3.5 py-2 flex items-center justify-between gap-2">
                  <span className="text-slate-500">{tr(lang, 'Citizen ID', 'ನಾಗರಿಕ ಐಡಿ')}</span>
                  <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                    {receipt.citizenCode}
                  </span>
                </div>
                <div className="px-3.5 py-2 flex items-center justify-between gap-2">
                  <span className="text-slate-500">{tr(lang, 'Points Deducted', 'ಕಡಿತಗೊಂಡ ಅಂಕಗಳು')}</span>
                  <span className="font-mono font-extrabold text-amber-700 dark:text-amber-400">
                    -{receipt.pointsDeducted} {tr(lang, 'pts', 'ಅಂಕಗಳು')}
                  </span>
                </div>
                <div className="px-3.5 py-2 flex items-center justify-between gap-2">
                  <span className="text-slate-500">{tr(lang, 'Redemption Date & Time', 'ವಿನಿಮಯ ದಿನಾಂಕ ಮತ್ತು ಸಮಯ')}</span>
                  <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                    {formatIstDateTime(receipt.createdAt)}
                  </span>
                </div>
                <div className="px-3.5 py-2 flex items-center justify-between gap-2">
                  <span className="text-slate-500 flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" />
                    {tr(lang, 'Valid Until', 'ಮಾನ್ಯತೆಯ ಅವಧಿ')}
                  </span>
                  <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                    {receipt.validUntil
                      ? formatIstDateTime(receipt.validUntil)
                      : tr(lang, 'No Expiry', 'ಅವಧಿ ಇಲ್ಲ')}
                  </span>
                </div>
                {receipt.usageStatus === 'used' && (
                  <div className="px-3.5 py-2 bg-blue-50/70 dark:bg-blue-950/30 space-y-0.5">
                    <p className="text-[11px] font-bold text-blue-900 dark:text-blue-200">
                      {tr(lang, 'Verified & Marked as USED', 'ಪರಿಶೀಲಿಸಲಾಗಿದೆ ಮತ್ತು ಬಳಸಲಾಗಿದೆ')}
                    </p>
                    <p className="text-[11px] text-blue-800 dark:text-blue-300">
                      {receipt.usedAt ? formatIstDateTime(receipt.usedAt) : ''}
                      {receipt.usedLocation ? ` · ${receipt.usedLocation}` : ''}
                      {receipt.usedByName
                        ? ` · ${tr(lang, 'Staff:', 'ಸಿಬ್ಬಂದಿ:')} ${receipt.usedByName}`
                        : ''}
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* QR Code Card */}
            <div className="md:col-span-5 rounded-xl border-2 border-[#0B2545]/20 dark:border-slate-700 bg-white dark:bg-slate-950 p-4 flex flex-col items-center text-center space-y-2.5">
              <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-[#0B2545] dark:text-sky-300 uppercase tracking-wide">
                <QrCode className="w-4 h-4" />
                <span>{tr(lang, 'Official Verification QR', 'ಅಧಿಕೃತ ಪರಿಶೀಲನೆ QR')}</span>
              </div>

              {qrDataUrl ? (
                <button
                  type="button"
                  onClick={() => setEnlargeQr((v) => !v)}
                  className="p-2 bg-white rounded-xl border border-slate-200 shadow-xs cursor-pointer hover:ring-2 hover:ring-[#0A3A8A]"
                  title={tr(lang, 'Click to resize QR code', 'QR ಕೋಡ್ ದೊಡ್ಡದಾಗಿಸಲು ಕ್ಲಿಕ್ ಮಾಡಿ')}
                >
                  <img
                    src={qrDataUrl}
                    alt={`QR verification code for ${receipt.transactionId}`}
                    className={enlargeQr ? 'w-56 h-56 mx-auto' : 'w-44 h-44 mx-auto'}
                  />
                </button>
              ) : (
                <div className="w-44 h-44 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-xs text-slate-500">
                  {tr(lang, 'Generating QR...', 'QR ರಚಿಸಲಾಗುತ್ತಿದೆ...')}
                </div>
              )}

              <p className="text-[10.5px] font-mono text-slate-500 break-all">
                {receipt.verificationToken || receipt.transactionId}
              </p>
              <p className="text-[10.5px] text-slate-500 leading-snug">
                {tr(
                  lang,
                  'Secure opaque verification token only — no sensitive Citizen personal data is stored in this QR code.',
                  'ಸುರಕ್ಷಿತ ಪರಿಶೀಲನೆ ಟೋಕನ್ ಮಾತ್ರ — ಯಾವುದೇ ಸೂಕ್ಷ್ಮ ವೈಯಕ್ತಿಕ ಮಾಹಿತಿ ಈ QR ಕೋಡ್‌ನಲ್ಲಿಲ್ಲ.'
                )}
              </p>
              <a
                href={verifyUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0A3A8A] dark:text-sky-400 hover:underline print:hidden"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{tr(lang, 'Open QR Verification Page', 'QR ಪರಿಶೀಲನೆ ಪುಟ ತೆರೆಯಿರಿ')}</span>
              </a>
            </div>
          </div>

          {/* Participating Locations & Terms */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 space-y-2 text-xs">
            <div className="flex items-start gap-2">
              <MapPin className="w-4 h-4 text-[#0A3A8A] dark:text-sky-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-slate-800 dark:text-slate-200">
                  {tr(lang, 'Participating Authorized Locations', 'ಭಾಗವಹಿಸುವ ಅಧಿಕೃತ ಸ್ಥಳಗಳು')}
                </p>
                <p className="text-[11.5px] text-slate-600 dark:text-slate-300 mt-0.5">
                  {receipt.participatingLocations ||
                    tr(
                      lang,
                      'Participating locations configured and authorized by the Municipal Administrator.',
                      'ನಗರ ಪಾಲಿಕೆ ಆಡಳಿತಾಧಿಕಾರಿ ಅನುಮೋದಿಸಿದ ಭಾಗವಹಿಸುವ ಸ್ಥಳಗಳು.'
                    )}
                </p>
              </div>
            </div>
            {receipt.termsAndConditions && (
              <div className="pt-2 border-t border-slate-200 dark:border-slate-700 text-[11px] text-slate-500 dark:text-slate-400">
                <strong className="text-slate-700 dark:text-slate-300">
                  {tr(lang, 'Terms & Conditions:', 'ನಿಯಮಗಳು ಮತ್ತು ಷರತ್ತುಗಳು:')}{' '}
                </strong>
                {receipt.termsAndConditions}
              </div>
            )}
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800 print:hidden">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleDownloadPdf()}
                disabled={downloadingPdf}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0B2545] hover:bg-[#13315C] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                <Download className="w-4 h-4" />
                <span>
                  {downloadingPdf
                    ? tr(lang, 'Generating PDF...', 'PDF ರಚಿಸಲಾಗುತ್ತಿದೆ...')
                    : tr(lang, 'Download Receipt PDF', 'ರಸೀದಿ PDF ಡೌನ್‌ಲೋಡ್')}
                </span>
              </button>
              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>{tr(lang, 'Print Receipt', 'ರಸೀದಿ ಮುದ್ರಿಸಿ')}</span>
              </button>
              {onViewHistory && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onViewHistory();
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-[#0A3A8A] text-xs font-bold cursor-pointer"
                >
                  <span>{tr(lang, 'View in My Redemption History', 'ನನ್ನ ರಿಡೆಂಪ್ಶನ್ ಇತಿಹಾಸದಲ್ಲಿ ನೋಡಿ')}</span>
                </button>
              )}
            </div>
            <PortalBackButton lang={lang} onClick={onClose} />
          </div>
        </div>
      </div>
    </div>
  );
};
