import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Clock,
  FileCheck2,
  Mail,
  MapPin,
  Megaphone,
  Phone,
  ShieldCheck,
  X,
} from 'lucide-react';
import { localizedName, tr } from '../i18n/translations.ts';
import type { ReferenceData } from '../types/index.ts';
import type { PublicModalKind } from './PortalPublicHeader.tsx';
import { PortalBackButton } from './PortalBackButton.tsx';

interface PortalInfoModalProps {
  kind: Exclude<PublicModalKind, null>;
  initialDeptId?: number | null;
  lang: 'en' | 'kn';
  referenceData: ReferenceData | null;
  helplineNumber: string;
  supportEmail: string;
  onClose: () => void;
  onProceedCitizenSignIn: () => void;
  onOpenLiveDisplay: () => void;
  onOpenKiosk?: () => void;
}

export const PortalInfoModal: React.FC<PortalInfoModalProps> = ({
  kind,
  initialDeptId,
  lang,
  referenceData,
  helplineNumber,
  supportEmail,
  onClose,
  onProceedCitizenSignIn,
  onOpenLiveDisplay,
  onOpenKiosk,
}) => {
  const [selectedDeptId, setSelectedDeptId] = useState<number | 'all'>(
    initialDeptId ?? 'all'
  );

  const departments = referenceData?.departments || [];
  const services = referenceData?.services || [];
  const offices = referenceData?.offices || [];

  const filteredServices = useMemo(() => {
    if (selectedDeptId === 'all') return services;
    return services.filter((s) => s.departmentId === selectedDeptId);
  }, [services, selectedDeptId]);

  const deptById = useMemo(
    () => new Map(departments.map((d) => [d.id, d])),
    [departments]
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-[#06265B]/60 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-2xl shadow-[0_24px_60px_rgba(6,38,91,0.34)] border border-slate-200 w-full max-w-3xl max-h-[86vh] flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="bg-gradient-to-r from-[#06265B] to-[#0756C8] text-white px-6 py-4 flex items-center justify-between gap-4 border-b-[3px] border-[#FFC928]">
          <div>
            <p className="text-xs font-bold text-[#FFC928]">
              {tr(lang, 'Government of Karnataka · Directorate of Municipal Administration', 'ಕರ್ನಾಟಕ ಸರ್ಕಾರ · ಪೌರಾಡಳಿತ ನಿರ್ದೇಶನಾಲಯ')}
            </p>
            <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight mt-0.5">
              {kind === 'services' && tr(lang, 'Municipal Services Directory', 'ನಗರ ಪಾಲಿಕೆ ಸೇವೆಗಳ ಪಟ್ಟಿ')}
              {kind === 'complaints' && tr(lang, 'Civic Redressal & Complaints', 'ನಾಗರಿಕ ದೂರು ಪರಿಹಾರ ವ್ಯವಸ್ಥೆ')}
              {kind === 'about' && tr(lang, 'About Digital Queue Automation System', 'ಡಿಜಿಟಲ್ ಸರತಿ ಸ್ವಯಂಚಾಲಿತ ವ್ಯವಸ್ಥೆಯ ಬಗ್ಗೆ')}
              {kind === 'contact' && tr(lang, 'Official Municipal Contact & Helpline', 'ಅಧಿಕೃತ ನಗರ ಪಾಲಿಕೆ ಸಂಪರ್ಕ ಮತ್ತು ಸಹಾಯವಾಣಿ')}
            </h2>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <PortalBackButton
              lang={lang}
              onClick={onClose}
              variant="dark"
              className="!py-1.5 !px-3 text-xs"
            />
            <button
              type="button"
              onClick={onClose}
              aria-label={tr(lang, 'Close dialog', 'ಮುಚ್ಚಿ')}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-5 text-slate-800">
          {kind === 'services' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-slate-600">
                  {tr(
                    lang,
                    'Browse live municipal services across Karnataka departments. Sign in as a Citizen to verify required documents and book your online queue token.',
                    'ಕರ್ನಾಟಕದ ನಗರ ಪಾಲಿಕೆ ಇಲಾಖೆಗಳ ನೇರ ಸೇವೆಗಳನ್ನು ವೀಕ್ಷಿಸಿ. ದಾಖಲೆಗಳನ್ನು ಪರಿಶೀಲಿಸಿ ಆನ್‌ಲೈನ್ ಟೋಕನ್ ಪಡೆಯಲು ನಾಗರಿಕರಾಗಿ ಲಾಗಿನ್ ಆಗಿ.'
                  )}
                </p>
                <select
                  value={selectedDeptId}
                  onChange={(e) =>
                    setSelectedDeptId(e.target.value === 'all' ? 'all' : Number(e.target.value))
                  }
                  aria-label={tr(lang, 'Filter by Department', 'ಇಲಾಖೆಯ ಪ್ರಕಾರ ಶೋಧಿಸಿ')}
                  className="px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 bg-[#EAF3FF]/60 text-[#06265B] focus:outline-none focus:ring-2 focus:ring-[#0756C8]"
                >
                  <option value="all">{tr(lang, 'All Departments', 'ಎಲ್ಲಾ ಇಲಾಖೆಗಳು')}</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {localizedName(lang, d)}
                    </option>
                  ))}
                </select>
              </div>

              {filteredServices.length === 0 ? (
                <p className="text-sm text-slate-500 py-8 text-center">
                  {tr(lang, 'No active services found for this department.', 'ಈ ಇಲಾಖೆಗೆ ಯಾವುದೇ ಸೇವೆಗಳು ಲಭ್ಯವಿಲ್ಲ.')}
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {filteredServices.map((svc) => {
                    const dept = deptById.get(svc.departmentId);
                    return (
                      <div
                        key={svc.id}
                        className="rounded-xl border border-slate-200 bg-[#F8FBFF] p-4 flex flex-col justify-between gap-3 hover:border-[#0756C8]/50 transition-colors"
                      >
                        <div>
                          <p className="text-[11px] font-semibold text-[#0756C8]">
                            {dept ? localizedName(lang, dept) : tr(lang, 'Municipal Department', 'ನಗರ ಪಾಲಿಕೆ ಇಲಾಖೆ')}
                          </p>
                          <h3 className="text-sm font-bold text-[#06265B] mt-0.5">
                            {localizedName(lang, svc)}
                          </h3>
                          {(lang === 'kn' ? svc.descriptionKn : svc.descriptionEn) && (
                            <p className="text-xs text-slate-600 mt-1 line-clamp-2">
                              {lang === 'kn' ? svc.descriptionKn : svc.descriptionEn}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center justify-between text-[11px] font-medium text-slate-600 pt-2 border-t border-slate-200/80">
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Clock className="w-3.5 h-3.5 text-[#0756C8]" />
                            ~{svc.estimatedMinutes} {tr(lang, 'min', 'ನಿಮಿಷ')}
                          </span>
                          <span className="font-mono font-semibold text-[#168B50] tabular-nums">
                            {svc.feeInr > 0 ? `₹${svc.feeInr}` : tr(lang, 'Free Service', 'ಉಚಿತ ಸೇವೆ')}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {kind === 'complaints' && (
            <div className="space-y-4">
              <div className="rounded-xl bg-[#EAF3FF] border border-[#C9E0FA] p-4 flex items-start gap-3">
                <Megaphone className="w-5 h-5 text-[#0756C8] mt-0.5 shrink-0" />
                <div>
                  <h3 className="text-sm font-bold text-[#06265B]">
                    {tr(lang, 'Transparent Civic Issue Reporting', 'ಪಾರದರ್ಶಕ ನಾಗರಿಕ ಸಮಸ್ಯೆ ವರದಿ')}
                  </h3>
                  <p className="text-xs text-slate-700 mt-1 leading-relaxed">
                    {tr(
                      lang,
                      'Report sanitation, water supply, drainage, street lights, or road issues directly to your Municipal Corporation with photographic evidence and track resolution milestones online.',
                      'ಸ್ವಚ್ಛತೆ, ನೀರು ಸರಬರಾಜು, ಒಳಚರಂಡಿ, ಬೀದಿ ದೀಪ ಅಥವಾ ರಸ್ತೆ ಸಮಸ್ಯೆಗಳನ್ನು ಫೋಟೋ ಸಹಿತ ನಿಮ್ಮ ನಗರ ಪಾಲಿಕೆಗೆ ನೇರವಾಗಿ ವರದಿ ಮಾಡಿ ಮತ್ತು ಪರಿಹಾರದ ಹಂತಗಳನ್ನು ಆನ್‌ಲೈನ್‌ನಲ್ಲಿ ಗಮನಿಸಿ.'
                    )}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-1">
                  <div className="flex items-center gap-2 font-bold text-[#06265B]">
                    <FileCheck2 className="w-4 h-4 text-[#168B50]" />
                    <span>{tr(lang, 'Officer Verification & SLA Tracking', 'ಅಧಿಕಾರಿ ಪರಿಶೀಲನೆ ಮತ್ತು SLA ಟ್ರ್ಯಾಕಿಂಗ್')}</span>
                  </div>
                  <p className="text-slate-600 leading-relaxed">
                    {tr(
                      lang,
                      'Every civic complaint receives a unique tracking number and is assigned to an authorized Municipal Officer with SLA escalation.',
                      'ಪ್ರತಿ ನಾಗರಿಕ ದೂರಿಗೆ ವಿಶಿಷ್ಟ ಟ್ರ್ಯಾಕಿಂಗ್ ಸಂಖ್ಯೆ ನೀಡಲಾಗುತ್ತದೆ ಮತ್ತು ಅಧಿಕೃತ ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿಗೆ ನಿಯೋಜಿಸಲಾಗುತ್ತದೆ.'
                    )}
                  </p>
                </div>
                <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-1">
                  <div className="flex items-center gap-2 font-bold text-[#06265B]">
                    <ShieldCheck className="w-4 h-4 text-[#0756C8]" />
                    <span>{tr(lang, 'Verified Civic Reward Points', 'ಪರಿಶೀಲಿತ ನಾಗರಿಕ ಬಹುಮಾನ ಅಂಕಗಳು')}</span>
                  </div>
                  <p className="text-slate-600 leading-relaxed">
                    {tr(
                      lang,
                      'Citizens earn verified reward points upon officer verification of genuine civic reports.',
                      'ನೈಜ ನಾಗರಿಕ ದೂರುಗಳ ಅಧಿಕಾರಿ ಪರಿಶೀಲನೆಯ ನಂತರ ನಾಗರಿಕರು ಬಹುಮಾನ ಅಂಕಗಳನ್ನು ಗಳಿಸುತ್ತಾರೆ.'
                    )}
                  </p>
                </div>
              </div>
            </div>
          )}

          {kind === 'about' && (
            <div className="space-y-4 text-xs sm:text-sm leading-relaxed text-slate-700">
              <p>
                {tr(
                  lang,
                  'The KA Municipal Queue – Digital Queue Automation System is an official bilingual citizen service and civic redressal portal designed for municipal corporations and urban local bodies under the Directorate of Municipal Administration, Government of Karnataka.',
                  'ಕೆಎ ನಗರ ಪಾಲಿಕೆ ಸರತಿ – ಡಿಜಿಟಲ್ ಸರತಿ ಸ್ವಯಂಚಾಲಿತ ವ್ಯವಸ್ಥೆಯು ಕರ್ನಾಟಕ ಸರ್ಕಾರದ ಪೌರಾಡಳಿತ ನಿರ್ದೇಶನಾಲಯದ ಅಡಿಯಲ್ಲಿರುವ ನಗರ ಪಾಲಿಕೆಗಳು ಮತ್ತು ನಗರ ಸ್ಥಳೀಯ ಸಂಸ್ಥೆಗಳ ಅಧಿಕೃತ ದ್ವಿಭಾಷಾ ನಾಗರಿಕ ಸೇವಾ ಪೋರ್ಟಲ್ ಆಗಿದೆ.'
                )}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-[#F8FBFF] border border-slate-200">
                  <p className="font-bold text-[#06265B]">{tr(lang, 'Citizen Services', 'ನಾಗರಿಕ ಸೇವೆಗಳು')}</p>
                  <p className="text-slate-600 mt-1">
                    {tr(lang, 'Online token booking, mandatory checklist verification, real-time queue status, and civic reporting.', 'ಆನ್‌ಲೈನ್ ಟೋಕನ್ ಬುಕಿಂಗ್, ದಾಖಲೆ ಪರಿಶೀಲನೆ, ನೇರ ಸರತಿ ಸ್ಥಿತಿ ಮತ್ತು ನಾಗರಿಕ ದೂರುಗಳು.')}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-[#F8FBFF] border border-slate-200">
                  <p className="font-bold text-[#06265B]">{tr(lang, 'Municipal Officers', 'ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿಗಳು')}</p>
                  <p className="text-slate-600 mt-1">
                    {tr(lang, 'Department counter queue desk, document verification, QR check-in, and ESP32 OLED & speaker announcements.', 'ಇಲಾಖಾ ಕೌಂಟರ್ ಸರತಿ ನಿರ್ವಹಣೆ, ದಾಖಲೆ ಪರಿಶೀಲನೆ ಮತ್ತು ESP32 OLED ಧ್ವನಿ ಘೋಷಣೆ.')}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-[#F8FBFF] border border-slate-200">
                  <p className="font-bold text-[#06265B]">{tr(lang, 'Administrators', 'ಆಡಳಿತಾಧಿಕಾರಿಗಳು')}</p>
                  <p className="text-slate-600 mt-1">
                    {tr(lang, 'State municipal command overview, officer and office governance, SLA monitoring, and audit logs.', 'ರಾಜ್ಯ ನಗರ ಪಾಲಿಕೆ ಆಡಳಿತ ಅವಲೋಕನ, ಅಧಿಕಾರಿ ಮತ್ತು ಕಚೇರಿ ನಿರ್ವಹಣೆ ಮತ್ತು ಆಡಿಟ್ ಲಾಗ್.')}
                  </p>
                </div>
              </div>
            </div>
          )}

          {kind === 'contact' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-4 rounded-xl bg-[#EAF3FF] border border-[#C9E0FA] space-y-1">
                  <div className="flex items-center gap-2 font-bold text-[#06265B]">
                    <Phone className="w-4 h-4 text-[#0756C8]" />
                    <span>{tr(lang, 'Citizen Helpline', 'ನಾಗರಿಕ ಸಹಾಯವಾಣಿ')}</span>
                  </div>
                  <p className="font-mono text-base font-bold text-[#06265B] tabular-nums">
                    {helplineNumber}
                  </p>
                  <p className="text-slate-600">
                    {tr(lang, 'Mon–Sat · 10:00 AM – 5:30 PM IST', 'ಸೋಮ–ಶನಿ · ಬೆಳಿಗ್ಗೆ 10:00 – ಸಂಜೆ 5:30')}
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-[#F8FBFF] border border-slate-200 space-y-1">
                  <div className="flex items-center gap-2 font-bold text-[#06265B]">
                    <Mail className="w-4 h-4 text-[#0756C8]" />
                    <span>{tr(lang, 'Official Support Desk', 'ಅಧಿಕೃತ ಸಹಾಯ ಇಮೇಲ್')}</span>
                  </div>
                  <p className="font-semibold text-[#0756C8] break-all">{supportEmail}</p>
                  <p className="text-slate-600">
                    {tr(lang, 'Directorate of Municipal Administration', 'ಪೌರಾಡಳಿತ ನಿರ್ದೇಶನಾಲಯ')}
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-[#F8FBFF] border border-slate-200 space-y-1">
                  <div className="flex items-center gap-2 font-bold text-[#06265B]">
                    <MapPin className="w-4 h-4 text-[#168B50]" />
                    <span>{tr(lang, 'Jurisdiction', 'ವ್ಯಾಪ್ತಿ')}</span>
                  </div>
                  <p className="font-semibold text-[#06265B]">
                    {tr(lang, 'Karnataka State, India', 'ಕರ್ನಾಟಕ ರಾಜ್ಯ, ಭಾರತ')}
                  </p>
                  <p className="text-slate-600">
                    {tr(lang, 'Municipal Corporations & ULBs', 'ನಗರ ಪಾಲಿಕೆಗಳು ಮತ್ತು ಸ್ಥಳೀಯ ಸಂಸ್ಥೆಗಳು')}
                  </p>
                </div>
              </div>

              {offices.length > 0 && (
                <div className="rounded-xl border border-slate-200 overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-[#06265B] flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-[#0756C8]" />
                    <span>{tr(lang, 'Municipal Corporation Helpdesks', 'ನಗರ ಪಾಲಿಕೆ ಸಹಾಯ ಕೇಂದ್ರಗಳು')}</span>
                  </div>
                  <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 text-xs">
                    {offices.slice(0, 10).map((off) => (
                      <div
                        key={off.id}
                        className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div>
                          <p className="font-semibold text-[#06265B]">{localizedName(lang, off)}</p>
                          <p className="text-[11px] text-slate-500">{off.address}</p>
                        </div>
                        <div className="text-right font-mono text-[11px] text-slate-600">
                          {off.contactPhone && <p>{off.contactPhone}</p>}
                          {off.contactEmail && <p className="text-[#0756C8]">{off.contactEmail}</p>}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Modal Footer Actions */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenLiveDisplay();
              }}
              className="text-sm font-bold text-[#0756C8] hover:underline cursor-pointer"
            >
              {tr(lang, 'Open Live Queue Screen', 'ಲೈವ್ ಸರತಿ ಪರದೆ ತೆರೆಯಿರಿ')}
            </button>
            {onOpenKiosk && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenKiosk();
                }}
                className="text-sm font-bold text-[#06265B] hover:text-[#0756C8] hover:underline cursor-pointer"
              >
                {tr(lang, 'Get Token at Office', 'ಕಚೇರಿಯಲ್ಲಿ ಟೋಕನ್ ಪಡೆಯಿರಿ')}
              </button>
            )}
          </div>
          <div className="flex items-center gap-2.5">
            <PortalBackButton
              lang={lang}
              onClick={onClose}
              className="py-2 px-4"
            />
            <button
              type="button"
              onClick={() => {
                onClose();
                onProceedCitizenSignIn();
              }}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#06265B] hover:bg-[#0756C8] text-white text-sm font-bold transition-colors cursor-pointer"
            >
              <span>{tr(lang, 'Sign In to Portal', 'ಪೋರ್ಟಲ್‌ಗೆ ಲಾಗಿನ್ ಆಗಿ')}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
