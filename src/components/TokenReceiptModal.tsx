import React, { useEffect, useState } from 'react';
import { Download, Printer, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { t, tr } from '../i18n/translations.ts';
import {
  downloadTokenReceiptPdf,
  generateReceiptQrDataUrl,
  type ReceiptPayload,
} from '../lib/exportReports.ts';
import { KarnatakaEmblem, TricolourAccentBar } from './Emblem.tsx';
import { PortalBackButton } from './PortalBackButton.tsx';

interface TokenReceiptModalProps {
  receipt: ReceiptPayload | null;
  onClose: () => void;
}

export const TokenReceiptModal: React.FC<TokenReceiptModalProps> = ({ receipt, onClose }) => {
  const { lang } = useAuth();
  const [qrUrl, setQrUrl] = useState<string>('');

  useEffect(() => {
    if (!receipt) return;
    generateReceiptQrDataUrl(receipt)
      .then(setQrUrl)
      .catch(() => setQrUrl(''));
  }, [receipt]);

  if (!receipt) return null;

  return (
    <div className="portal-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto">
      <div className="portal-modal-panel w-full max-w-xl bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <TricolourAccentBar />
        <div className="bg-[#0B2545] text-white px-6 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <KarnatakaEmblem className="w-9 h-9 shrink-0" />
            <div>
              <p className="text-[11px] text-slate-300">{t(lang, 'govHeader')}</p>
              <h3 className="text-base font-semibold">
                {tr(lang, 'Official Digital Queue Token Receipt', 'ಅಧಿಕೃತ ಡಿಜಿಟಲ್ ಸರತಿ ಟೋಕನ್ ರಸೀದಿ')}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md hover:bg-white/10 text-slate-200 no-print cursor-pointer"
            aria-label={tr(lang, 'Close receipt', 'ರಸೀದಿ ಮುಚ್ಚಿ')}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-5 p-4 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {tr(lang, 'Queue Token Number', 'ಸರತಿ ಟೋಕನ್ ಸಂಖ್ಯೆ')}
              </p>
              <p className="text-3xl font-mono font-bold text-[#0B2545] dark:text-white tracking-wider tabular-nums mt-1">
                {receipt.tokenNumber}
              </p>
              <p className="text-xs font-mono text-slate-600 dark:text-slate-300 mt-1">
                {tr(lang, 'ID:', 'ಐಡಿ:')} {receipt.appointmentCode}
              </p>
              {receipt.priorityApplied && (
                <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400 mt-1">
                  {tr(lang, 'Civic Reward Priority Eligible', 'ನಾಗರಿಕ ಬಹುಮಾನ ಆದ್ಯತೆ ಅರ್ಹತೆ')}
                </p>
              )}
            </div>
            {qrUrl && (
              <div className="flex flex-col items-center shrink-0">
                <img
                  src={qrUrl}
                  alt={`QR Code for token ${receipt.tokenNumber}`}
                  className="w-28 h-28 rounded border border-slate-200 bg-white p-1"
                />
                <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  {tr(lang, 'Counter Verification QR', 'ಕೌಂಟರ್ ಪರಿಶೀಲನೆ QR')}
                </span>
              </div>
            )}
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-sm">
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">
                {tr(lang, 'Citizen Name', 'ನಾಗರಿಕರ ಹೆಸರು')}
              </dt>
              <dd className="font-medium text-slate-900 dark:text-slate-100">{receipt.citizenName}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">
                {tr(lang, 'Municipal Service', 'ನಗರ ಪಾಲಿಕೆ ಸೇವೆ')}
              </dt>
              <dd className="font-medium text-slate-900 dark:text-slate-100">{receipt.serviceName}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">
                {tr(lang, 'Department', 'ಇಲಾಖೆ')}
              </dt>
              <dd className="font-medium text-slate-900 dark:text-slate-100">{receipt.departmentName}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">
                {tr(lang, 'Municipal Office', 'ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿ')}
              </dt>
              <dd className="font-medium text-slate-900 dark:text-slate-100">{receipt.officeName}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">
                {tr(lang, 'Appointment Date', 'ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ದಿನಾಂಕ')}
              </dt>
              <dd className="font-mono font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                {receipt.appointmentDate}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">
                {tr(lang, 'Reporting Time', 'ಹಾಜರಾತಿ ಸಮಯ')}
              </dt>
              <dd className="font-mono font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                {receipt.reportingTime}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs text-slate-500 dark:text-slate-400">
                {tr(lang, 'Office Location', 'ಕಚೇರಿ ವಿಳಾಸ')}
              </dt>
              <dd className="text-slate-700 dark:text-slate-300 text-xs mt-0.5">{receipt.officeAddress}</dd>
            </div>
          </dl>

          <p className="text-xs text-slate-500 dark:text-slate-400 pt-3 border-t border-slate-200 dark:border-slate-800">
            {tr(
              lang,
              'Carry all confirmed mandatory original documents. An automated reminder is scheduled 1 day prior to your appointment date.',
              'ದೃಢೀಕರಿಸಿದ ಎಲ್ಲಾ ಕಡ್ಡಾಯ ಮೂಲ ದಾಖಲೆಗಳನ್ನು ತೆಗೆದುಕೊಂಡು ಬನ್ನಿ. ನಿಮ್ಮ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ದಿನಾಂಕದ 1 ದಿನ ಮುಂಚಿತವಾಗಿ ಸ್ವಯಂಚಾಲಿತ ಜ್ಞಾಪನೆ ಕಳುಹಿಸಲಾಗುತ್ತದೆ.'
            )}
          </p>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 no-print">
            <PortalBackButton lang={lang} onClick={onClose} />
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => window.print()}
                className="portal-btn inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>{tr(lang, 'Print Receipt', 'ರಸೀದಿ ಮುದ್ರಿಸಿ')}</span>
              </button>
              <button
                type="button"
                onClick={() => downloadTokenReceiptPdf(receipt, lang)}
                className="portal-btn inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md bg-[#0B2545] hover:bg-[#13315C] text-white cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>{tr(lang, 'Download PDF', 'PDF ಡೌನ್‌ಲೋಡ್ ಮಾಡಿ')}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
