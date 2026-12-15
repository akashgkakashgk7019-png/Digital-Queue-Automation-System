import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  FileCheck2,
  FileText,
  Loader2,
  MapPin,
  Receipt,
  ShieldCheck,
  User,
} from 'lucide-react';
import { tr, translateStatus } from '../i18n/translations.ts';
import { formatIstDateTime } from '../lib/api.ts';
import type { LangCode } from '../types/index.ts';
import { PortalBackButton } from './PortalBackButton.tsx';

export interface ApplicationReviewDocumentItem {
  id: number;
  requirementName: string;
  fileName: string;
  isMandatory: boolean;
  verificationStatus?: string;
}

export interface ApplicationReviewPayload {
  applicantName: string;
  applicantEmail: string;
  applicantMobile: string | null;
  applicantAddress: string | null;
  applicantWard: string | null;
  serviceName: string;
  departmentName: string;
  officeName: string;
  officeAddress: string | null;
  districtName: string;
  talukName: string;
  appointmentDate: string;
  reportingTime: string;
  feeInr: number;
  estimatedMinutes: number;
  priorityRequested: boolean;
  applicationDetails: string;
  uploadedDocuments: ApplicationReviewDocumentItem[];
  previewSubmissionIso: string;
}

export interface ApplicationSuccessPayload {
  applicationId: number;
  applicationNumber: string;
  appointmentId: number;
  appointmentCode: string;
  tokenNumber: string;
  applicantName: string;
  serviceName: string;
  departmentName: string;
  officeName: string;
  officeAddress: string | null;
  districtName: string;
  talukName: string;
  appointmentDate: string;
  reportingTime: string;
  submittedAt: string;
  status: string;
  priorityApplied: boolean;
  feeInr: number;
  uploadedDocumentNames: string[];
  confirmationMessage: string;
}

interface ApplicationConfirmationModalProps {
  lang: LangCode;
  stage: 'review' | 'success';
  reviewData: ApplicationReviewPayload | null;
  successData: ApplicationSuccessPayload | null;
  submitting: boolean;
  submitError: string | null;
  onBackToEdit: () => void;
  onConfirmSubmit: () => void;
  onTrackApplication: (applicationId: number) => void;
  onBackToDashboard: () => void;
  onViewTokenReceipt?: () => void;
}

export const ApplicationConfirmationModal: React.FC<ApplicationConfirmationModalProps> = ({
  lang,
  stage,
  reviewData,
  successData,
  submitting,
  submitError,
  onBackToEdit,
  onConfirmSubmit,
  onTrackApplication,
  onBackToDashboard,
  onViewTokenReceipt,
}) => {
  const [copiedRef, setCopiedRef] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    dialogRef.current?.focus();
  }, [stage]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && stage === 'review' && !submitting) {
        onBackToEdit();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [stage, submitting, onBackToEdit]);

  const handleCopyReference = async (refNumber: string) => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(refNumber);
      } else {
        const ta = document.createElement('textarea');
        ta.value = refNumber;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedRef(true);
      setTimeout(() => setCopiedRef(false), 2500);
    } catch {
      setCopiedRef(false);
    }
  };

  if (stage === 'review' && !reviewData) return null;
  if (stage === 'success' && !successData) return null;

  return (
    <div
      className="portal-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-[2px] p-3 sm:p-5 overflow-y-auto"
      role="presentation"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="application-confirmation-dialog-title"
        className="portal-modal-panel my-auto w-full max-w-3xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden outline-none flex flex-col max-h-[92vh]"
      >
        {stage === 'review' && reviewData && (
          <>
            {/* REVIEW HEADER */}
            <div className="bg-[#0B2545] text-white px-5 sm:px-6 py-4 border-b-4 border-[#F5C438]">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0 mt-0.5">
                    <ClipboardCheck className="w-5 h-5 text-[#F5C438]" />
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-200">
                      {tr(lang, 'Government of Karnataka · Final Review Before Submission', 'ಕರ್ನಾಟಕ ಸರ್ಕಾರ · ಸಲ್ಲಿಕೆಯ ಮೊದಲು ಅಂತಿಮ ಪರಿಶೀಲನೆ')}
                    </p>
                    <h2
                      id="application-confirmation-dialog-title"
                      className="text-lg sm:text-xl font-bold tracking-tight mt-0.5"
                    >
                      {tr(lang, 'Application Review', 'ಅರ್ಜಿ ಪರಿಶೀಲನೆ')}
                    </h2>
                    <p className="text-xs text-blue-100/90 mt-0.5">
                      {tr(
                        lang,
                        'Please verify every detail carefully. Your application will only be registered after you click "Confirm & Submit".',
                        'ದಯವಿಟ್ಟು ಪ್ರತಿ ವಿವರವನ್ನು ಎಚ್ಚರಿಕೆಯಿಂದ ಪರಿಶೀಲಿಸಿ. "ದೃಢೀಕರಿಸಿ ಮತ್ತು ಸಲ್ಲಿಸಿ" ಕ್ಲಿಕ್ ಮಾಡಿದ ನಂತರವೇ ನಿಮ್ಮ ಅರ್ಜಿಯನ್ನು ನೋಂದಾಯಿಸಲಾಗುತ್ತದೆ.'
                      )}
                    </p>
                  </div>
                </div>
                <PortalBackButton
                  lang={lang}
                  variant="dark"
                  disabled={submitting}
                  onClick={onBackToEdit}
                  className="!py-1.5 !px-3 text-xs shrink-0"
                />
              </div>
            </div>

            {/* REVIEW BODY */}
            <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-5 bg-slate-50/70 dark:bg-slate-950/60">
              {submitError && (
                <div
                  role="alert"
                  className="portal-alert p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 text-rose-900 dark:text-rose-200 flex items-start gap-3"
                >
                  <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                  <div className="space-y-1 text-xs">
                    <p className="font-bold">
                      {tr(lang, 'Submission Could Not Be Completed', 'ಅರ್ಜಿ ಸಲ್ಲಿಕೆ ಪೂರ್ಣಗೊಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ')}
                    </p>
                    <p className="leading-relaxed">{submitError}</p>
                    <p className="text-[11px] text-rose-700 dark:text-rose-300">
                      {tr(
                        lang,
                        'All your entered details and uploaded documents are safely preserved. You may retry below or click "Back to Edit".',
                        'ನೀವು ನಮೂದಿಸಿದ ಎಲ್ಲಾ ವಿವರಗಳು ಮತ್ತು ಅಪ್‌ಲೋಡ್ ಮಾಡಿದ ದಾಖಲೆಗಳು ಸುರಕ್ಷಿತವಾಗಿವೆ. ನೀವು ಕೆಳಗೆ ಮರುಪ್ರಯತ್ನಿಸಬಹುದು ಅಥವಾ "ತಿದ್ದುಪಡಿಗೆ ಹಿಂತಿರುಗಿ" ಕ್ಲಿಕ್ ಮಾಡಬಹುದು.'
                      )}
                    </p>
                  </div>
                </div>
              )}

              {/* Applicant & Reference Strip */}
              <section className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#0B2545] dark:text-sky-300 flex items-center gap-2">
                  <User className="w-4 h-4" />
                  <span>{tr(lang, 'Applicant & Contact Information', 'ಅರ್ಜಿದಾರರ ಮತ್ತು ಸಂಪರ್ಕ ಮಾಹಿತಿ')}</span>
                </h3>
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-xs">
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400 font-medium">
                      {tr(lang, 'Applicant Name', 'ಅರ್ಜಿದಾರರ ಹೆಸರು')}
                    </dt>
                    <dd className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                      {reviewData.applicantName}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400 font-medium">
                      {tr(lang, 'Application Reference', 'ಅರ್ಜಿ ಉಲ್ಲೇಖ ಸಂಖ್ಯೆ')}
                    </dt>
                    <dd className="text-xs font-semibold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-md px-2.5 py-1 inline-block mt-0.5">
                      {tr(lang, 'Generated after successful submission', 'ಯಶಸ್ವಿ ಸಲ್ಲಿಕೆಯ ನಂತರ ರಚಿಸಲಾಗುತ್ತದೆ')}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400 font-medium">
                      {tr(lang, 'Email Address', 'ಇಮೇಲ್ ವಿಳಾಸ')}
                    </dt>
                    <dd className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5 break-all">
                      {reviewData.applicantEmail}
                    </dd>
                  </div>
                  {reviewData.applicantMobile && (
                    <div>
                      <dt className="text-slate-500 dark:text-slate-400 font-medium">
                        {tr(lang, 'Mobile Number', 'ಮೊಬೈಲ್ ಸಂಖ್ಯೆ')}
                      </dt>
                      <dd className="font-semibold font-mono text-slate-800 dark:text-slate-200 mt-0.5">
                        {reviewData.applicantMobile}
                      </dd>
                    </div>
                  )}
                  {(reviewData.applicantWard || reviewData.applicantAddress) && (
                    <div className="sm:col-span-2">
                      <dt className="text-slate-500 dark:text-slate-400 font-medium">
                        {tr(lang, 'Residential Address', 'ವಾಸಸ್ಥಳ ವಿಳಾಸ')}
                      </dt>
                      <dd className="font-medium text-slate-800 dark:text-slate-200 mt-0.5">
                        {[
                          reviewData.applicantWard
                            ? `${tr(lang, 'Ward', 'ವಾರ್ಡ್')} ${reviewData.applicantWard}`
                            : null,
                          reviewData.applicantAddress,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </dd>
                    </div>
                  )}
                </dl>
              </section>

              {/* Service, Department & Municipal Office */}
              <section className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#0B2545] dark:text-sky-300 flex items-center gap-2">
                  <Building2 className="w-4 h-4" />
                  <span>{tr(lang, 'Service & Municipal Office Details', 'ಸೇವೆ ಮತ್ತು ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿ ವಿವರಗಳು')}</span>
                </h3>
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-xs">
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400 font-medium">
                      {tr(lang, 'Selected Service Name', 'ಆಯ್ಕೆ ಮಾಡಿದ ಸೇವೆ')}
                    </dt>
                    <dd className="text-sm font-bold text-[#0B2545] dark:text-white mt-0.5">
                      {reviewData.serviceName}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400 font-medium">
                      {tr(lang, 'Department Name', 'ಇಲಾಖೆಯ ಹೆಸರು')}
                    </dt>
                    <dd className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                      {reviewData.departmentName}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-slate-500 dark:text-slate-400 font-medium">
                      {tr(lang, 'Assigned Municipal Office', 'ನಿಯೋಜಿತ ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿ')}
                    </dt>
                    <dd className="font-bold text-slate-900 dark:text-white mt-0.5">
                      {reviewData.officeName}
                    </dd>
                    {reviewData.officeAddress && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex items-start gap-1">
                        <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-slate-400" />
                        <span>{reviewData.officeAddress}</span>
                      </p>
                    )}
                  </div>
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400 font-medium">
                      {tr(lang, 'District & Taluk', 'ಜಿಲ್ಲೆ ಮತ್ತು ತಾಲೂಕು')}
                    </dt>
                    <dd className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                      {[reviewData.districtName, reviewData.talukName].filter(Boolean).join(' · ')}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400 font-medium">
                      {tr(lang, 'Submission Date', 'ಸಲ್ಲಿಕೆ ದಿನಾಂಕ')}
                    </dt>
                    <dd className="font-semibold font-mono tabular-nums text-slate-800 dark:text-slate-200 mt-0.5">
                      {formatIstDateTime(reviewData.previewSubmissionIso)}
                    </dd>
                  </div>
                </dl>
              </section>

              {/* Application & Appointment Schedule Details */}
              <section className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#0B2545] dark:text-sky-300 flex items-center gap-2">
                  <Calendar className="w-4 h-4" />
                  <span>{tr(lang, 'Application Details', 'ಅರ್ಜಿ ವಿವರಗಳು')}</span>
                </h3>
                <dl className="grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-3 text-xs">
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400 font-medium">
                      {tr(lang, 'Appointment Date', 'ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ದಿನಾಂಕ')}
                    </dt>
                    <dd className="font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                      {reviewData.appointmentDate}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400 font-medium">
                      {tr(lang, 'Reporting Time Slot', 'ವರದಿ ಮಾಡುವ ಸಮಯ')}
                    </dt>
                    <dd className="font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                      {reviewData.reportingTime}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400 font-medium">
                      {tr(lang, 'Indicative Fee', 'ಅಂದಾಜು ಶುಲ್ಕ')}
                    </dt>
                    <dd className="font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                      INR {reviewData.feeInr} · ~{reviewData.estimatedMinutes} {tr(lang, 'min', 'ನಿಮಿಷ')}
                    </dd>
                  </div>
                  {reviewData.priorityRequested && (
                    <div className="sm:col-span-3">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs font-semibold">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        {tr(lang, 'Verified Civic Reward Priority Requested', 'ಪರಿಶೀಲಿತ ನಾಗರಿಕ ಬಹುಮಾನ ಆದ್ಯತೆ ಕೋರಲಾಗಿದೆ')}
                      </span>
                    </div>
                  )}
                  {reviewData.applicationDetails && (
                    <div className="sm:col-span-3">
                      <dt className="text-slate-500 dark:text-slate-400 font-medium">
                        {tr(lang, 'Citizen Application Notes', 'ನಾಗರಿಕ ಅರ್ಜಿ ಟಿಪ್ಪಣಿಗಳು')}
                      </dt>
                      <dd className="mt-1 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                        {reviewData.applicationDetails}
                      </dd>
                    </div>
                  )}
                </dl>
              </section>

              {/* Uploaded Document Names */}
              <section className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#0B2545] dark:text-sky-300 flex items-center gap-2">
                    <FileText className="w-4 h-4" />
                    <span>{tr(lang, 'Uploaded Document Names', 'ಅಪ್‌ಲೋಡ್ ಮಾಡಿದ ದಾಖಲೆಗಳ ಹೆಸರುಗಳು')}</span>
                  </h3>
                  <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                    {reviewData.uploadedDocuments.length}{' '}
                    {tr(lang, 'file(s) ready', 'ಫೈಲ್‌ಗಳು ಸಿದ್ಧವಾಗಿವೆ')}
                  </span>
                </div>

                {reviewData.uploadedDocuments.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {tr(lang, 'No supporting documents uploaded.', 'ಯಾವುದೇ ಪೂರಕ ದಾಖಲೆಗಳನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಲಾಗಿಲ್ಲ.')}
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                    {reviewData.uploadedDocuments.map((doc) => (
                      <li
                        key={doc.id}
                        className="px-3.5 py-2.5 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <FileCheck2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {doc.fileName}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {doc.requirementName}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {doc.verificationStatus && (
                            <span
                              className={`text-[10.5px] font-bold px-2 py-0.5 rounded uppercase tracking-wide ${
                                doc.verificationStatus === 'verified'
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                  : doc.verificationStatus === 'pending'
                                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                    : 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300'
                              }`}
                            >
                              {translateStatus(lang, doc.verificationStatus)}
                            </span>
                          )}
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                              doc.isMandatory
                                ? 'bg-blue-50 dark:bg-blue-950/40 text-[#0B2545] dark:text-sky-300'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {doc.isMandatory ? tr(lang, 'Mandatory', 'ಕಡ್ಡಾಯ') : tr(lang, 'Optional', 'ಐಚ್ಛಿಕ')}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>

            {/* REVIEW FOOTER ACTIONS */}
            <div className="px-5 sm:px-6 py-4 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3">
              <button
                type="button"
                disabled={submitting}
                onClick={onBackToEdit}
                className="portal-btn inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2545] focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>{tr(lang, 'Back to Edit', 'ತಿದ್ದುಪಡಿಗೆ ಹಿಂತಿರುಗಿ')}</span>
              </button>

              <button
                type="button"
                disabled={submitting}
                onClick={onConfirmSubmit}
                className="portal-btn inline-flex items-center justify-center gap-2 px-6 py-2.5 text-sm font-bold rounded-lg bg-[#0B2545] hover:bg-[#13315C] text-white shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2545] focus-visible:ring-offset-2 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{tr(lang, 'Submitting Application...', 'ಅರ್ಜಿ ಸಲ್ಲಿಸಲಾಗುತ್ತಿದೆ...')}</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-[#F5C438]" />
                    <span>{tr(lang, 'Confirm & Submit', 'ದೃಢೀಕರಿಸಿ ಮತ್ತು ಸಲ್ಲಿಸಿ')}</span>
                  </>
                )}
              </button>
            </div>
          </>
        )}

        {stage === 'success' && successData && (
          <>
            {/* SUCCESS HEADER */}
            <div className="bg-[#0B2545] text-white px-5 sm:px-6 py-6 border-b-4 border-emerald-500 text-center">
              <div className="w-14 h-14 mx-auto rounded-full bg-emerald-500/20 border-2 border-emerald-400 flex items-center justify-center mb-3">
                <CheckCircle2 className="w-8 h-8 text-emerald-300" />
              </div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                {tr(lang, 'Karnataka Municipal Services Portal', 'ಕರ್ನಾಟಕ ನಗರ ಸೇವಾ ಪೋರ್ಟಲ್')}
              </p>
              <h2
                id="application-confirmation-dialog-title"
                className="text-xl sm:text-2xl font-bold tracking-tight mt-1"
              >
                {tr(lang, 'Application Submitted Successfully!', 'ಅರ್ಜಿ ಯಶಸ್ವಿಯಾಗಿ ಸಲ್ಲಿಸಲಾಗಿದೆ!')}
              </h2>
              <p className="text-xs sm:text-sm text-blue-100 mt-1.5 max-w-xl mx-auto">
                {tr(
                  lang,
                  'Your application has been successfully registered with the Karnataka Municipal Services Portal.',
                  'ನಿಮ್ಮ ಅರ್ಜಿಯನ್ನು ಕರ್ನಾಟಕ ನಗರ ಸೇವಾ ಪೋರ್ಟಲ್‌ನಲ್ಲಿ ಯಶಸ್ವಿಯಾಗಿ ನೋಂದಾಯಿಸಲಾಗಿದೆ.'
                )}
              </p>
            </div>

            {/* SUCCESS BODY */}
            <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-5 bg-slate-50/70 dark:bg-slate-950/60">
              {/* Prominent Reference Number Card with Copy */}
              <div className="bg-white dark:bg-slate-900 rounded-xl border-2 border-emerald-200 dark:border-emerald-800 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {tr(lang, 'Application Reference Number', 'ಅರ್ಜಿ ಉಲ್ಲೇಖ ಸಂಖ್ಯೆ')}
                  </p>
                  <p className="text-xl sm:text-2xl font-mono font-extrabold text-[#0B2545] dark:text-white tracking-tight mt-1 select-all">
                    {successData.applicationNumber}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
                    {tr(lang, 'Queue Token:', 'ಸರತಿ ಟೋಕನ್:')} <strong className="text-slate-800 dark:text-slate-200">{successData.tokenNumber}</strong> ·{' '}
                    {tr(lang, 'Appointment:', 'ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್:')} {successData.appointmentCode}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => handleCopyReference(successData.applicationNumber)}
                  className="portal-btn inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-bold rounded-lg border border-[#0B2545] dark:border-sky-400 text-[#0B2545] dark:text-sky-200 hover:bg-blue-50 dark:hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2545] shrink-0 cursor-pointer"
                >
                  {copiedRef ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-600" />
                      <span className="text-emerald-700 dark:text-emerald-400">
                        {tr(lang, 'Reference Copied', 'ಸಂಖ್ಯೆ ಕಾಪಿ ಮಾಡಲಾಗಿದೆ')}
                      </span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      <span>{tr(lang, 'Copy Reference Number', 'ಉಲ್ಲೇಖ ಸಂಖ್ಯೆ ಕಾಪಿ ಮಾಡಿ')}</span>
                    </>
                  )}
                </button>
              </div>

              {/* Registered Application Summary */}
              <section className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5">
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3.5 text-xs">
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400 font-medium">
                      {tr(lang, 'Applicant Name', 'ಅರ್ಜಿದಾರರ ಹೆಸರು')}
                    </dt>
                    <dd className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                      {successData.applicantName}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400 font-medium">
                      {tr(lang, 'Current Application Status', 'ಪ್ರಸ್ತುತ ಅರ್ಜಿ ಸ್ಥಿತಿ')}
                    </dt>
                    <dd className="mt-0.5">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 font-bold text-xs">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{translateStatus(lang, successData.status)}</span>
                      </span>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400 font-medium">
                      {tr(lang, 'Service Name', 'ಸೇವೆಯ ಹೆಸರು')}
                    </dt>
                    <dd className="font-bold text-slate-900 dark:text-white mt-0.5">
                      {successData.serviceName}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400 font-medium">
                      {tr(lang, 'Department', 'ಇಲಾಖೆ')}
                    </dt>
                    <dd className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                      {successData.departmentName}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-slate-500 dark:text-slate-400 font-medium">
                      {tr(lang, 'Municipal Office', 'ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿ')}
                    </dt>
                    <dd className="font-bold text-slate-900 dark:text-white mt-0.5">
                      {successData.officeName}
                    </dd>
                    {successData.officeAddress && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {successData.officeAddress}
                      </p>
                    )}
                  </div>
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400 font-medium">
                      {tr(lang, 'Submission Date', 'ಸಲ್ಲಿಕೆ ದಿನಾಂಕ')}
                    </dt>
                    <dd className="font-semibold font-mono tabular-nums text-slate-800 dark:text-slate-200 mt-0.5">
                      {formatIstDateTime(successData.submittedAt)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400 font-medium">
                      {tr(lang, 'Scheduled Visit & Slot', 'ನಿಗದಿತ ಭೇಟಿ ಮತ್ತು ಸಮಯ')}
                    </dt>
                    <dd className="font-semibold font-mono tabular-nums text-slate-800 dark:text-slate-200 mt-0.5">
                      {successData.appointmentDate} · {successData.reportingTime}
                    </dd>
                  </div>
                </dl>

                {/* Confirmation Message */}
                <div className="mt-4 pt-3.5 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 leading-relaxed flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <p>{successData.confirmationMessage}</p>
                </div>
              </section>
            </div>

            {/* SUCCESS FOOTER ACTIONS */}
            <div className="px-5 sm:px-6 py-4 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={onBackToDashboard}
                  className="portal-btn inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2545] focus-visible:ring-offset-2 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>{tr(lang, 'Back to Dashboard', 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್‌ಗೆ ಹಿಂತಿರುಗಿ')}</span>
                </button>
                {onViewTokenReceipt && (
                  <button
                    type="button"
                    onClick={onViewTokenReceipt}
                    className="portal-btn inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-[#0B2545] dark:text-sky-300 hover:bg-slate-50 dark:hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2545] cursor-pointer"
                  >
                    <Receipt className="w-4 h-4" />
                    <span>{tr(lang, 'Token Receipt', 'ಟೋಕನ್ ರಶೀದಿ')}</span>
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => onTrackApplication(successData.applicationId)}
                className="portal-btn inline-flex items-center justify-center gap-2 px-6 py-2.5 text-sm font-bold rounded-lg bg-[#0B2545] hover:bg-[#13315C] text-white shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2545] focus-visible:ring-offset-2 cursor-pointer"
              >
                <FileCheck2 className="w-4 h-4 text-[#F5C438]" />
                <span>{tr(lang, 'Track Application', 'ಅರ್ಜಿ ಟ್ರ್ಯಾಕ್ ಮಾಡಿ')}</span>
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
