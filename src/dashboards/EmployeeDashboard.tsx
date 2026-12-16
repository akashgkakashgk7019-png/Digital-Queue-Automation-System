import React, { useCallback, useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { localizedName, tr, translateError, translateStatus } from '../i18n/translations.ts';
import {
  apiFetch,
  downloadAuthorizedDocument,
  fetchAuthorizedDocumentBlobUrl,
} from '../lib/api.ts';
import { announceTokenVoice } from '../lib/speech.ts';
import { useNavigationHistory } from '../lib/useNavigationHistory.ts';
import {
  OfficerPortalShell,
  type OfficerNavTabId,
  type OfficerQueueFocusMode,
} from '../components/OfficerPortalShell.tsx';
import { PortalBackButton } from '../components/PortalBackButton.tsx';
import type { EmployeeOverviewData, OfficerQrResult } from '../components/officerTypes.ts';

const Esp32Simulator = React.lazy(() =>
  import('../components/Esp32Simulator.tsx').then((module) => ({
    default: module.Esp32Simulator,
  }))
);
const OfficerQueueDeskView = React.lazy(() =>
  import('../components/OfficerQueueDeskView.tsx').then((module) => ({
    default: module.OfficerQueueDeskView,
  }))
);
const OfficerApplicationsTab = React.lazy(() =>
  import('../components/OfficerSecondaryTabs.tsx').then((module) => ({
    default: module.OfficerApplicationsTab,
  }))
);
const OfficerComplaintsTab = React.lazy(() =>
  import('../components/OfficerSecondaryTabs.tsx').then((module) => ({
    default: module.OfficerComplaintsTab,
  }))
);
const OfficerDailyReportsTab = React.lazy(() =>
  import('../components/OfficerSecondaryTabs.tsx').then((module) => ({
    default: module.OfficerDailyReportsTab,
  }))
);
const OfficerQrVerifyModal = React.lazy(() =>
  import('../components/OfficerSecondaryTabs.tsx').then((module) => ({
    default: module.OfficerQrVerifyModal,
  }))
);
const SmartEmployeeTools = React.lazy(() =>
  import('../components/SmartEmployeeTools.tsx').then((module) => ({
    default: module.SmartEmployeeTools,
  }))
);
const OfficerRewardsDashboard = React.lazy(() =>
  import('../components/OfficerRewardsDashboard.tsx').then((module) => ({
    default: module.OfficerRewardsDashboard,
  }))
);
const PublicHolidaysView = React.lazy(() =>
  import('../components/PublicHolidaysView.tsx').then((module) => ({
    default: module.PublicHolidaysView,
  }))
);

interface OfficerNavEntry {
  tab: OfficerNavTabId;
  focusMode: OfficerQueueFocusMode;
}

const isSameOfficerEntry = (a: OfficerNavEntry, b: OfficerNavEntry) =>
  a.tab === b.tab && a.focusMode === b.focusMode;

export const EmployeeDashboard: React.FC<{ onOpenLiveDisplay: () => void }> = ({
  onOpenLiveDisplay,
}) => {
  const { user, token, lang, referenceData, socket, lastTokenCall } = useAuth();
  const navHistory = useNavigationHistory<OfficerNavEntry>(
    { tab: 'queue', focusMode: 'dashboard' },
    isSameOfficerEntry
  );
  const activeTab = navHistory.current.tab;
  const activeFocusMode = navHistory.current.focusMode;
  const setActiveTab = useCallback(
    (tab: OfficerNavTabId, focusMode: OfficerQueueFocusMode = 'dashboard') => {
      navHistory.navigate({ tab, focusMode });
    },
    [navHistory.navigate]
  );
  const [data, setData] = useState<EmployeeOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [socketConnected, setSocketConnected] = useState<boolean>(Boolean(socket?.connected));
  const [lastUpdatedAt, setLastUpdatedAt] = useState<Date | null>(null);
  const [selectedQueueTokenId, setSelectedQueueTokenId] = useState<number | null>(null);
  const [lastCompletedTokenNumber, setLastCompletedTokenNumber] = useState<string | null>(null);

  // QR Verification Modal state
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [qrInput, setQrInput] = useState('');
  const [qrResult, setQrResult] = useState<OfficerQrResult | null>(null);

  // Transfer state
  const [transferCounter, setTransferCounter] = useState('Counter 2');
  const [transferDeptId, setTransferDeptId] = useState('');

  // Remarks & points maps for applications and complaints
  const [remarksMap, setRemarksMap] = useState<Record<string, string>>({});
  const [pointsMap, setPointsMap] = useState<Record<number, number>>({});

  // ESP32 push state
  const [pushingOled, setPushingOled] = useState(false);

  // Municipal Officer SMS Alert state
  const [smsTokenNumber, setSmsTokenNumber] = useState('');
  const [smsMessage, setSmsMessage] = useState(
    'Your turn is next. Please wait near the counter with original documents.'
  );
  const [sendingSms, setSendingSms] = useState(false);
  const [smsFeedback, setSmsFeedback] = useState<{
    smsStatus: string;
    smsDetail: string;
    composedMessage: string;
    smsProvider?: string | null;
    smsRequestId?: string | null;
    mobileMasked?: string | null;
  } | null>(null);

  // Authorized Document Preview modal state
  const [previewDoc, setPreviewDoc] = useState<{
    id: number;
    name: string;
    url: string;
    contentType: string;
  } | null>(null);

  const closePreviewDoc = () => {
    if (previewDoc?.url) {
      URL.revokeObjectURL(previewDoc.url);
    }
    setPreviewDoc(null);
  };

  useEffect(() => {
    return () => {
      if (previewDoc?.url) {
        URL.revokeObjectURL(previewDoc.url);
      }
    };
  }, [previewDoc]);

  const loadData = useCallback(async () => {
    if (!token) return;
    try {
      const res = await apiFetch<EmployeeOverviewData>('/api/employee/overview', { token });
      setData(res);
      setLastUpdatedAt(new Date());
      setError(null);
      const serving = res.queue.find((q) => q.status === 'serving');
      if (serving) {
        setSmsTokenNumber((prev) => prev || serving.tokenNumber);
      }
    } catch (err: unknown) {
      setError(translateError(lang, err, 'Unable to load Municipal Officer portal.', 'ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ ಪೋರ್ಟಲ್ ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'));
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Periodic background auto-refresh every 30s alongside Socket.IO live push
  useEffect(() => {
    const timer = window.setInterval(() => {
      loadData();
    }, 30000);
    return () => window.clearInterval(timer);
  }, [loadData]);

  useEffect(() => {
    if (!socket) {
      setSocketConnected(false);
      return;
    }
    setSocketConnected(socket.connected);
    const onConnect = () => setSocketConnected(true);
    const onDisconnect = () => setSocketConnected(false);
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
    };
  }, [socket]);

  useEffect(() => {
    if (!socket || !data?.office?.id) return;
    const officeId = data.office.id;
    socket.emit('join:office', officeId);
    const onUpdate = () => loadData();
    socket.on('queue:updated', onUpdate);
    socket.on('token:called', onUpdate);
    return () => {
      socket.emit('leave:office', officeId);
      socket.off('queue:updated', onUpdate);
      socket.off('token:called', onUpdate);
    };
  }, [socket, data?.office?.id, loadData]);

  const activeServingToken =
    data?.queue.find(
      (q) =>
        q.status === 'serving' &&
        (q.assignedEmployeeId === data.employee.id || q.counterNumber === data.employee.counterNumber)
    ) ||
    (user?.role === 'admin' ? data?.queue.find((q) => q.status === 'serving') || null : null);
  const waitingQueue = (data?.queue || []).filter((q) =>
    ['waiting', 'confirmed', 'booked'].includes(q.status)
  );
  const openComplaintsCount = (data?.complaints || []).filter((c) =>
    ['submitted', 'assigned', 'in_progress'].includes(c.status)
  ).length;

  const describeSmsOutcome = (
    sms?: {
      smsStatus: string;
      smsDetail: string;
      smsProvider?: string | null;
      smsRequestId?: string | null;
      mobileMasked?: string | null;
      composedMessage?: string;
    } | null
  ): string => {
    if (!sms) return '';
    if (sms.smsStatus === 'delivered') {
      return tr(lang, 'SMS delivered to citizen.', 'ನಾಗರಿಕರಿಗೆ SMS ತಲುಪಿಸಲಾಗಿದೆ.');
    }
    if (sms.smsStatus === 'submitted') {
      return tr(
        lang,
        `SMS submitted to gateway${sms.smsProvider ? ` (${sms.smsProvider})` : ''}.`,
        `SMS ಅನ್ನು ಗೇಟ್‌ವೇಗೆ ಕಳುಹಿಸಲಾಗಿದೆ${sms.smsProvider ? ` (${sms.smsProvider})` : ''}.`
      );
    }
    if (sms.smsStatus === 'opted_out') {
      return tr(lang, 'Citizen opted out of SMS (in-app alert sent).', 'ನಾಗರಿಕರು SMS ಆಯ್ಕೆ ರದ್ದುಗೊಳಿಸಿದ್ದಾರೆ (ಆ್ಯಪ್ ಎಚ್ಚರಿಕೆ ಕಳುಹಿಸಲಾಗಿದೆ).');
    }
    if (sms.smsStatus === 'not_configured') {
      return tr(lang, 'External SMS gateway not configured (in-app alert sent).', 'ಬಾಹ್ಯ SMS ಗೇಟ್‌ವೇ ಸಂರಚಿಸಲಾಗಿಲ್ಲ (ಆ್ಯಪ್ ಎಚ್ಚರಿಕೆ ಕಳುಹಿಸಲಾಗಿದೆ).');
    }
    return tr(lang, `SMS status: ${sms.smsStatus}.`, `SMS ಸ್ಥಿತಿ: ${sms.smsStatus}.`);
  };

  const handleCallNext = async () => {
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{
        token: { tokenNumber: string; counterNumber: string };
        announcementEn: string;
        smsNotification?: {
          smsStatus: string;
          smsDetail: string;
          smsProvider?: string | null;
          smsRequestId?: string | null;
          mobileMasked?: string | null;
          composedMessage: string;
        } | null;
      }>('/api/employee/queue/call-next', {
        method: 'POST',
        token,
        body: {
          officeId: data?.office?.id,
          departmentId: data?.department?.id,
          counterNumber: data?.employee.counterNumber,
        },
      });
      announceTokenVoice(res.token.tokenNumber, res.token.counterNumber || 'Counter 1', 'both');
      setSmsTokenNumber(res.token.tokenNumber);
      setSelectedQueueTokenId(null);
      setLastCompletedTokenNumber(null);
      if (res.smsNotification) {
        setSmsFeedback(res.smsNotification);
      }
      const smsNote = describeSmsOutcome(res.smsNotification);
      setBanner(
        tr(
          lang,
          `Called Token ${res.token.tokenNumber} to ${res.token.counterNumber}. ESP32 OLED & Citizen Portal updated.${smsNote ? ` ${smsNote}` : ''}`,
          `ಟೋಕನ್ ${res.token.tokenNumber} ಅನ್ನು ${res.token.counterNumber} ಗೆ ಕರೆಯಲಾಗಿದೆ. ESP32 OLED ಮತ್ತು ನಾಗರಿಕ ಪೋರ್ಟಲ್ ನವೀಕರಿಸಲಾಗಿದೆ.${smsNote ? ` ${smsNote}` : ''}`
        )
      );
      await loadData();
    } catch (err: unknown) {
      setError(translateError(lang, err, 'Unable to call next token.', 'ಮುಂದಿನ ಟೋಕನ್ ಕರೆಯಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'));
    } finally {
      setBusy(false);
    }
  };

  const handleTokenAction = async (
    tokenId: number,
    action: 'recall' | 'start_service' | 'complete' | 'skip' | 'transfer'
  ) => {
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{
        token: { tokenNumber: string; counterNumber?: string };
        nextToken?: { tokenNumber: string; counterNumber?: string } | null;
        smsNotification?: {
          smsStatus: string;
          smsDetail: string;
          smsProvider?: string | null;
          smsRequestId?: string | null;
          mobileMasked?: string | null;
          composedMessage: string;
        } | null;
        esp32?: {
          active: boolean;
          displayToken: string;
          counterNumber: string;
          shouldAnnounce: boolean;
        };
      }>(
        `/api/employee/queue/${tokenId}/action`,
        {
          method: 'POST',
          token,
          body: {
            action,
            ...(action === 'transfer'
              ? {
                  targetCounter: transferCounter,
                  targetDepartmentId: transferDeptId ? Number(transferDeptId) : undefined,
                }
              : {}),
          },
        }
      );
      if (res.smsNotification) {
        setSmsFeedback(res.smsNotification);
      }
      const smsNote = describeSmsOutcome(res.smsNotification);
      if (action === 'recall') {
        announceTokenVoice(
          res.token.tokenNumber,
          res.token.counterNumber || data?.employee.counterNumber || 'Counter 1',
          'both'
        );
        setSelectedQueueTokenId(null);
        setLastCompletedTokenNumber(null);
        setBanner(
          tr(
            lang,
            `Skipped Token ${res.token.tokenNumber} recalled to ${res.token.counterNumber || data?.employee.counterNumber || 'Counter 1'}.${smsNote ? ` ${smsNote}` : ''}`,
            `ಬಿಟ್ಟುಬಿಟ್ಟ ಟೋಕನ್ ${res.token.tokenNumber} ಅನ್ನು ಕೌಂಟರ್‌ಗೆ ಮರು ಕರೆ ಮಾಡಲಾಗಿದೆ.${smsNote ? ` ${smsNote}` : ''}`
          )
        );
      } else if (action === 'complete') {
        setSelectedQueueTokenId(null);
        if (res.nextToken && res.esp32?.shouldAnnounce !== false) {
          const nextCounter = res.nextToken.counterNumber || data?.employee.counterNumber || 'Counter 1';
          // Announce ONLY the next waiting token — never announce the completed token
          announceTokenVoice(res.nextToken.tokenNumber, nextCounter, 'both');
          setSmsTokenNumber(res.nextToken.tokenNumber);
          setLastCompletedTokenNumber(null);
          setBanner(
            tr(
              lang,
              `Token ${res.token.tokenNumber} completed. Automatically serving Next Token ${res.nextToken.tokenNumber} at ${nextCounter} (ESP32 OLED & Speaker updated).${smsNote ? ` ${smsNote}` : ''}`,
              `ಟೋಕನ್ ${res.token.tokenNumber} ಪೂರ್ಣಗೊಂಡಿದೆ. ಮುಂದಿನ ಟೋಕನ್ ${res.nextToken.tokenNumber} ಅನ್ನು ${nextCounter} ಗೆ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಕರೆಯಲಾಗಿದೆ.${smsNote ? ` ${smsNote}` : ''}`
            )
          );
        } else {
          // No waiting token exists — keep speaker silent and display "No Active Token" on OLED
          setLastCompletedTokenNumber(res.token.tokenNumber);
        setBanner(
          tr(
            lang,
            `Token ${res.token.tokenNumber} marked completed. No waiting tokens remaining — ESP32 OLED displays "No Active Token".`,
            `ಟೋಕನ್ ${res.token.tokenNumber} ಪೂರ್ಣಗೊಂಡಿದೆ. ಕಾಯುತ್ತಿರುವ ಟೋಕನ್‌ಗಳಿಲ್ಲ — ESP32 OLED ನಲ್ಲಿ "ಸಕ್ರಿಯ ಟೋಕನ್ ಇಲ್ಲ" ಪ್ರದರ್ಶಿಸಲಾಗಿದೆ.`
          )
        );
        }
      } else if (action === 'skip') {
        setSelectedQueueTokenId(null);
        setLastCompletedTokenNumber(null);
        setBanner(
          tr(
            lang,
            `Token ${res.token.tokenNumber} marked as skipped and preserved in queue history. Select it to recall when eligible.`,
            `ಟೋಕನ್ ${res.token.tokenNumber} ಅನ್ನು ಬಿಟ್ಟುಬಿಡಲಾಗಿದೆ ಎಂದು ಗುರುತಿಸಲಾಗಿದೆ.`
          )
        );
      } else {
        const actionLabel =
          action === 'start_service'
            ? tr(lang, 'start service', 'ಸೇವೆ ಪ್ರಾರಂಭ')
            : tr(lang, 'transfer', 'ವರ್ಗಾವಣೆ');
        setBanner(
          tr(
            lang,
            `Action "${actionLabel}" applied to token ${res.token.tokenNumber}.`,
            `ಟೋಕನ್ ${res.token.tokenNumber} ಗೆ "${actionLabel}" ಕ್ರಮವನ್ನು ಅನ್ವಯಿಸಲಾಗಿದೆ.`
          )
        );
      }
      await loadData();
    } catch (err: unknown) {
      setError(translateError(lang, err, 'Queue action failed.', 'ಸರತಿ ಕ್ರಮ ವಿಫಲವಾಗಿದೆ.'));
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyQr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !qrInput.trim()) return;
    setError(null);
    try {
      let lookupCode = qrInput.trim();
      try {
        const parsed = JSON.parse(lookupCode);
        if (parsed?.token) lookupCode = parsed.token;
      } catch {
        // plain token or appointment code
      }
      const res = await apiFetch<OfficerQrResult>(
        `/api/employee/verify-token/${encodeURIComponent(lookupCode)}`,
        { token }
      );
      setQrResult(res);
    } catch (err: unknown) {
      setQrResult(null);
      setError(translateError(lang, err, 'Token verification failed.', 'ಟೋಕನ್ ಪರಿಶೀಲನೆ ವಿಫಲವಾಗಿದೆ.'));
    }
  };

  const handleApplicationDecision = async (
    appId: number,
    status: 'approved' | 'rejected' | 'missing_documents' | 'under_review',
    overrideRemarks?: string
  ) => {
    if (!token) return;
    const note = overrideRemarks !== undefined ? overrideRemarks : remarksMap[`app-${appId}`] || '';
    if (status === 'rejected' && !note.trim()) {
      setError(
        tr(
          lang,
          'Enter a clear rejection reason in the remarks field first.',
          'ಮೊದಲು ಟಿಪ್ಪಣಿ ಕ್ಷೇತ್ರದಲ್ಲಿ ಸ್ಪಷ್ಟ ತಿರಸ್ಕಾರ ಕಾರಣವನ್ನು ನಮೂದಿಸಿ.'
        )
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/employee/applications/${appId}`, {
        method: 'PATCH',
        token,
        body: {
          status,
          remarks: note,
          missingDocumentsNote:
            status === 'missing_documents' ? note || 'Upload missing mandatory documents' : undefined,
        },
      });
      setBanner(
        tr(
          lang,
          `Application #${appId} updated to ${translateStatus('en', status)}.`,
          `ಅರ್ಜಿ #${appId} ಅನ್ನು ${translateStatus('kn', status)} ಸ್ಥಿತಿಗೆ ನವೀಕರಿಸಲಾಗಿದೆ.`
        )
      );
      await loadData();
    } catch (err: unknown) {
      setError(translateError(lang, err, 'Failed to update application.', 'ಅರ್ಜಿಯನ್ನು ನವೀಕರಿಸಲು ವಿಫಲವಾಗಿದೆ.'));
    } finally {
      setBusy(false);
    }
  };

  const handleDocVerify = async (
    docId: number,
    verificationStatus: 'verified' | 'rejected',
    remarks?: string
  ) => {
    if (!token) return;
    if (verificationStatus === 'rejected' && !remarks?.trim()) {
      setError(
        tr(
          lang,
          'Please provide a rejection reason before rejecting a document.',
          'ದಾಖಲೆಯನ್ನು ತಿರಸ್ಕರಿಸುವ ಮೊದಲು ಕಾರಣವನ್ನು ನಮೂದಿಸಿ.'
        )
      );
      return;
    }
    setError(null);
    try {
      await apiFetch(`/api/employee/documents/${docId}`, {
        method: 'PATCH',
        token,
        body: { verificationStatus, remarks: remarks?.trim() || undefined },
      });
      setBanner(
        verificationStatus === 'verified'
          ? tr(lang, 'Document verified and logged in verification history.', 'ದಾಖಲೆಯನ್ನು ಪರಿಶೀಲಿಸಲಾಗಿದೆ ಮತ್ತು ಪರಿಶೀಲನಾ ಇತಿಹಾಸದಲ್ಲಿ ದಾಖಲಿಸಲಾಗಿದೆ.')
          : tr(lang, 'Document rejected with reason recorded and citizen notified.', 'ದಾಖಲೆಯನ್ನು ತಿರಸ್ಕರಿಸಲಾಗಿದೆ, ಕಾರಣ ದಾಖಲಿಸಲಾಗಿದೆ ಮತ್ತು ನಾಗರಿಕರಿಗೆ ತಿಳಿಸಲಾಗಿದೆ.')
      );
      await loadData();
    } catch (err: unknown) {
      setError(translateError(lang, err, 'Failed to update document.', 'ದಾಖಲೆಯನ್ನು ನವೀಕರಿಸಲು ವಿಫಲವಾಗಿದೆ.'));
    }
  };

  const handleComplaintDecision = async (
    complaintId: number,
    decision: 'verified_approved' | 'rejected' | 'resolved',
    overrideRemarks?: string
  ) => {
    if (!token) return;
    const remarks =
      overrideRemarks !== undefined ? overrideRemarks : remarksMap[`cmp-${complaintId}`] || '';
    if (decision === 'rejected' && !remarks.trim()) {
      setError(
        tr(
          lang,
          'Provide a rejection reason before rejecting a complaint.',
          'ದೂರನ್ನು ತಿರಸ್ಕರಿಸುವ ಮೊದಲು ತಿರಸ್ಕಾರ ಕಾರಣವನ್ನು ನಮೂದಿಸಿ.'
        )
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{
        eligibleRewardPoints?: number;
        rewardStatus?: string;
        becameEligible?: boolean;
      }>(
        `/api/employee/complaints/${complaintId}/verify`,
        {
          method: 'PATCH',
          token,
          body: { decision, remarks },
        }
      );
      setBanner(
        res.becameEligible && res.eligibleRewardPoints && res.eligibleRewardPoints > 0
          ? tr(
              lang,
              `Complaint verified and approved. Citizen is now eligible to claim +${res.eligibleRewardPoints} reward points.`,
              `ದೂರು ಪರಿಶೀಲಿಸಿ ಅನುಮೋದಿಸಲಾಗಿದೆ. ನಾಗರಿಕರು ಈಗ +${res.eligibleRewardPoints} ಬಹುಮಾನ ಅಂಕಗಳನ್ನು ಪಡೆಯಲು ಅರ್ಹರಾಗಿದ್ದಾರೆ.`
            )
          : tr(
              lang,
              `Complaint status updated to ${translateStatus('en', decision)}.`,
              `ದೂರಿನ ಸ್ಥಿತಿಯನ್ನು ${translateStatus('kn', decision)} ಗೆ ನವೀಕರಿಸಲಾಗಿದೆ.`
            )
      );
      await loadData();
    } catch (err: unknown) {
      setError(translateError(lang, err, 'Complaint verification failed.', 'ದೂರು ಪರಿಶೀಲನೆ ವಿಫಲವಾಗಿದೆ.'));
    } finally {
      setBusy(false);
    }
  };

  const handlePushTokenToOled = async (
    tokenNumber: string,
    deviceId?: number,
    counterNumber?: string
  ) => {
    if (!token || !tokenNumber.trim()) return;
    setPushingOled(true);
    setError(null);
    try {
      const targetCounter = counterNumber || data?.employee.counterNumber || 'Counter 1';
      const res = await apiFetch<{
        device: { deviceCode: string; lastTokenDisplayed: string };
      }>('/api/employee/iot/push-token', {
        method: 'POST',
        token,
        body: {
          deviceId: deviceId || data?.iotDevices?.[0]?.id,
          tokenNumber: tokenNumber.trim(),
          counterNumber: targetCounter,
        },
      });
      announceTokenVoice(tokenNumber.trim(), targetCounter, 'both');
      setBanner(
        tr(
          lang,
          `Token ${res.device.lastTokenDisplayed} pushed to ESP32 OLED (${res.device.deviceCode}) & counter speaker.`,
          `ಟೋಕನ್ ${res.device.lastTokenDisplayed} ಅನ್ನು ESP32 OLED (${res.device.deviceCode}) ಮತ್ತು ಸ್ಪೀಕರ್‌ಗೆ ಕಳುಹಿಸಲಾಗಿದೆ.`
        )
      );
      await loadData();
    } catch (err: unknown) {
      setError(translateError(lang, err, 'Unable to push token to ESP32 OLED.', 'ESP32 OLED ಗೆ ಟೋಕನ್ ಕಳುಹಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'));
    } finally {
      setPushingOled(false);
    }
  };

  const dispatchTokenSms = async (payload: {
    tokenNumber: string;
    message?: string;
    useArrivalTemplate?: boolean;
  }) => {
    if (!token) return;
    setSendingSms(true);
    setError(null);
    setSmsFeedback(null);
    try {
      const res = await apiFetch<{
        tokenNumber: string;
        citizenName: string;
        smsStatus: string;
        smsDetail: string;
        smsProvider?: string | null;
        smsRequestId?: string | null;
        mobileMasked?: string | null;
        composedMessage: string;
      }>('/api/employee/notify-token', {
        method: 'POST',
        token,
        body: payload,
      });
      setSmsFeedback({
        smsStatus: res.smsStatus,
        smsDetail: res.smsDetail,
        composedMessage: res.composedMessage,
        smsProvider: res.smsProvider ?? null,
        smsRequestId: res.smsRequestId ?? null,
        mobileMasked: res.mobileMasked ?? null,
      });
      setBanner(
        res.smsStatus === 'delivered'
          ? tr(
              lang,
              `SMS & in-app alert delivered for token ${res.tokenNumber}.`,
              `ಟೋಕನ್ ${res.tokenNumber} ಗಾಗಿ SMS ಮತ್ತು ಆ್ಯಪ್ ಎಚ್ಚರಿಕೆ ತಲುಪಿಸಲಾಗಿದೆ.`
            )
          : res.smsStatus === 'submitted'
            ? tr(
                lang,
                `SMS submitted to gateway${res.smsProvider ? ` (${res.smsProvider})` : ''} & in-app alert sent for token ${res.tokenNumber}.`,
                `ಟೋಕನ್ ${res.tokenNumber} ಗಾಗಿ SMS ಗೇಟ್‌ವೇಗೆ ಕಳುಹಿಸಲಾಗಿದೆ ಮತ್ತು ಆ್ಯಪ್ ಎಚ್ಚರಿಕೆ ತಲುಪಿದೆ.`
              )
            : tr(
                lang,
                `In-app alert sent for token ${res.tokenNumber}. External SMS status: ${res.smsStatus} (${res.smsDetail}).`,
                `ಟೋಕನ್ ${res.tokenNumber} ಗಾಗಿ ಆ್ಯಪ್ ಎಚ್ಚರಿಕೆ ಕಳುಹಿಸಲಾಗಿದೆ. ಬಾಹ್ಯ SMS ಸ್ಥಿತಿ: ${res.smsStatus}.`
              )
      );
    } catch (err: unknown) {
      setError(translateError(lang, err, 'Failed to send citizen SMS notification.', 'ನಾಗರಿಕರಿಗೆ SMS ಅಧಿಸೂಚನೆ ಕಳುಹಿಸಲು ವಿಫಲವಾಗಿದೆ.'));
    } finally {
      setSendingSms(false);
    }
  };

  const handleQuickArrivalSms = async (tokenNumber: string) => {
    if (!tokenNumber.trim()) return;
    setSmsTokenNumber(tokenNumber.trim());
    await dispatchTokenSms({
      tokenNumber: tokenNumber.trim(),
      useArrivalTemplate: true,
    });
  };

  const handleSendTokenSms = async (e: React.FormEvent, useArrivalTemplate = false) => {
    e.preventDefault();
    if (!token || !smsTokenNumber.trim()) return;
    if (!useArrivalTemplate && !smsMessage.trim()) return;
    await dispatchTokenSms({
      tokenNumber: smsTokenNumber.trim(),
      ...(useArrivalTemplate ? { useArrivalTemplate: true } : { message: smsMessage.trim() }),
    });
  };

  const handleDownloadDocument = async (docId: number, originalName: string) => {
    if (!token) return;
    setError(null);
    try {
      await downloadAuthorizedDocument(docId, originalName, token);
    } catch (err: unknown) {
      setError(translateError(lang, err, 'Could not download document.', 'ದಾಖಲೆಯನ್ನು ಡೌನ್‌ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'));
    }
  };

  const handlePreviewDocument = async (docId: number, originalName: string) => {
    if (!token) return;
    setError(null);
    try {
      const { url, contentType } = await fetchAuthorizedDocumentBlobUrl(docId, token);
      if (previewDoc?.url) {
        URL.revokeObjectURL(previewDoc.url);
      }
      setPreviewDoc({ id: docId, name: originalName, url, contentType });
    } catch (err: unknown) {
      setError(translateError(lang, err, 'Could not preview document.', 'ದಾಖಲೆಯನ್ನು ಪೂರ್ವವೀಕ್ಷಣೆ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'));
    }
  };

  const handleMarkAllNotificationsRead = async () => {
    if (!token) return;
    try {
      await apiFetch('/api/employee/notifications/read-all', {
        method: 'PATCH',
        token,
      });
      await loadData();
      setBanner(
        tr(
          lang,
          'All officer notifications marked as read.',
          'ಎಲ್ಲಾ ಅಧಿಕಾರಿ ಅಧಿಸೂಚನೆಗಳನ್ನು ಓದಿದೆ ಎಂದು ಗುರುತಿಸಲಾಗಿದೆ.'
        )
      );
    } catch (err: unknown) {
      setError(
        translateError(
          lang,
          err,
          'Unable to update officer notifications.',
          'ಅಧಿಕಾರಿ ಅಧಿಸೂಚನೆಗಳನ್ನು ನವೀಕರಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'
        )
      );
    }
  };

  const assignedDeptNames =
    data?.assignedDepartments && data.assignedDepartments.length > 0
      ? data.assignedDepartments.map((d) => localizedName(lang, d))
      : data?.department
        ? [localizedName(lang, data.department)]
        : [];
  const deptLabelSummary =
    assignedDeptNames.length > 2
      ? `${assignedDeptNames.slice(0, 2).join(', ')} +${assignedDeptNames.length - 2}`
      : assignedDeptNames.join(', ');

  const officeSubtitle = [
    data?.office ? localizedName(lang, data.office) : '',
    deptLabelSummary,
  ]
    .filter(Boolean)
    .join(' · ');

  const officerEntryLabel = (entry: OfficerNavEntry | null): string | null => {
    if (!entry) return null;
    if (entry.tab === 'queue') {
      if (entry.focusMode === 'counter') return tr(lang, 'Counter Queue', 'ಕೌಂಟರ್ ಸರತಿ');
      if (entry.focusMode === 'sms') return tr(lang, 'SMS Alerts', 'SMS ಎಚ್ಚರಿಕೆಗಳು');
      return tr(lang, 'Dashboard', 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್');
    }
    const labels: Record<Exclude<OfficerNavTabId, 'queue'>, string> = {
      applications: tr(lang, 'Applications', 'ಅರ್ಜಿಗಳು'),
      complaints: tr(lang, 'Complaints', 'ದೂರುಗಳು'),
      rewards: tr(lang, 'Rewards', 'ಬಹುಮಾನಗಳು'),
      holidays: tr(lang, 'Public Holidays', 'ಸಾರ್ವಜನಿಕ ರಜಾದಿನಗಳು'),
      iot: tr(lang, 'IoT Control', 'IoT ನಿಯಂತ್ರಣ'),
      reports: tr(lang, 'Reports & Analytics', 'ವರದಿಗಳು ಮತ್ತು ವಿಶ್ಲೇಷಣೆ'),
      smart_tools: tr(lang, 'Settings & Counter Tools', 'ಸೆಟ್ಟಿಂಗ್‌ಗಳು ಮತ್ತು ಕೌಂಟರ್ ಪರಿಕರಗಳು'),
    };
    return labels[entry.tab];
  };

  const canGoBack = navHistory.canGoBack || activeTab !== 'queue' || activeFocusMode !== 'dashboard';
  const handleOfficerBack = () => {
    const prev = navHistory.goBack({ tab: 'queue', focusMode: 'dashboard' });
    if (prev?.tab === 'queue') {
      setTimeout(() => {
        if (prev.focusMode === 'counter') {
          document.getElementById('officer-counter-queue-desk')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } else if (prev.focusMode === 'sms') {
          document.getElementById('officer-sms-alert-card')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } else {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }, 60);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <OfficerPortalShell
      activeTab={activeTab}
      queueFocusMode={activeFocusMode}
      onSelectTab={setActiveTab}
      onOpenLiveDisplay={onOpenLiveDisplay}
      officerName={data?.employee.fullName || user?.fullName || 'Municipal Officer'}
      employeeCode={data?.employee.employeeCode || user?.employeeProfile?.employeeCode || 'KA-MO'}
      officeSubtitle={officeSubtitle}
      isOnline={socketConnected || !error}
      unreadCount={data?.unreadNotificationCount ?? 0}
      notifications={data?.notifications || []}
      onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
      badges={{
        queue: waitingQueue.length,
        applications: data?.stats.pendingApplications ?? 0,
        complaints: openComplaintsCount,
      }}
      canGoBack={canGoBack}
      onGoBack={handleOfficerBack}
      currentPageLabel={officerEntryLabel(navHistory.current) || undefined}
      previousPageLabel={
        officerEntryLabel(navHistory.previous) ||
        (canGoBack ? officerEntryLabel({ tab: 'queue', focusMode: 'dashboard' }) : null)
      }
    >
      <React.Suspense
        fallback={
          <div className="flex min-h-[240px] items-center justify-center" role="status" aria-live="polite">
            <div className="w-7 h-7 border-2 border-[#0B2545] border-t-transparent rounded-full animate-spin mr-3" />
            <span className="text-sm text-slate-600 dark:text-slate-300">
              {tr(lang, 'Loading this section...', 'ಈ ವಿಭಾಗ ಲೋಡ್ ಆಗುತ್ತಿದೆ...')}
            </span>
          </div>
        }
      >
      {error && (
        <div className="mb-4 px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800 flex items-center justify-between gap-3 shadow-2xs">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-rose-700 hover:underline font-bold cursor-pointer"
          >
            {tr(lang, 'Dismiss', 'ಮುಚ್ಚಿ')}
          </button>
        </div>
      )}

      {banner && (
        <div className="mb-4 px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900 flex items-center justify-between gap-3 shadow-2xs">
          <span>{banner}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-emerald-800 hover:underline font-bold cursor-pointer"
          >
            {tr(lang, 'Dismiss', 'ಮುಚ್ಚಿ')}
          </button>
        </div>
      )}

      {/* TAB 1: COUNTER QUEUE DESK (MAIN EXECUTIVE WORKSPACE) */}
      {activeTab === 'queue' && (
        <OfficerQueueDeskView
          lang={lang}
          data={data}
          referenceData={referenceData}
          loading={loading}
          busy={busy}
          isLiveConnected={socketConnected || !error}
          lastUpdatedAt={lastUpdatedAt}
          activeServingToken={activeServingToken}
          waitingQueue={waitingQueue}
          selectedQueueTokenId={selectedQueueTokenId}
          onSelectQueueToken={setSelectedQueueTokenId}
          lastCompletedTokenNumber={lastCompletedTokenNumber}
          onNavigateTab={setActiveTab}
          onRefresh={loadData}
          onCallNext={handleCallNext}
          onTokenAction={handleTokenAction}
          transferCounter={transferCounter}
          setTransferCounter={setTransferCounter}
          transferDeptId={transferDeptId}
          setTransferDeptId={setTransferDeptId}
          onOpenQrModal={() => {
            setQrResult(null);
            setQrModalOpen(true);
          }}
          onQuickAppDecision={(appId, status, remarks) =>
            handleApplicationDecision(appId, status, remarks)
          }
          onPreviewDocument={handlePreviewDocument}
          onQuickComplaintDecision={(complaintId, decision, remarks) =>
            handleComplaintDecision(complaintId, decision, remarks)
          }
          onPushTokenToOled={(tokNum) => handlePushTokenToOled(tokNum)}
          pushingOled={pushingOled}
          smsTokenNumber={smsTokenNumber}
          setSmsTokenNumber={setSmsTokenNumber}
          smsMessage={smsMessage}
          setSmsMessage={setSmsMessage}
          sendingSms={sendingSms}
          smsFeedback={smsFeedback}
          onSendTokenSms={handleSendTokenSms}
          onQuickArrivalSms={handleQuickArrivalSms}
        />
      )}

      {/* TAB 2: APPLICATION VERIFICATION */}
      {activeTab === 'applications' && (
        <OfficerApplicationsTab
          lang={lang}
          token={token}
          currentEmployeeId={data?.employee.id}
          applications={data?.applications || []}
          rewardPriorityConfig={data?.rewardPriorityConfig}
          assignedDepartments={data?.assignedDepartments || []}
          workloadSummary={data?.workloadSummary}
          assignmentHistory={data?.assignmentHistory || []}
          remarksMap={remarksMap}
          setRemarksMap={setRemarksMap}
          onApplicationDecision={(appId, status) => handleApplicationDecision(appId, status)}
          onDocVerify={handleDocVerify}
          onDownloadDocument={handleDownloadDocument}
          onPreviewDocument={handlePreviewDocument}
          onRefresh={() => void loadData()}
        />
      )}

      {/* TAB 3: COMPLAINT VERIFICATION */}
      {activeTab === 'complaints' && (
        <OfficerComplaintsTab
          lang={lang}
          complaints={data?.complaints || []}
          canApproveComplaints={Boolean(data?.employee.canApproveComplaints)}
          remarksMap={remarksMap}
          setRemarksMap={setRemarksMap}
          pointsMap={pointsMap}
          setPointsMap={setPointsMap}
          onComplaintDecision={(complaintId, decision) =>
            handleComplaintDecision(complaintId, decision)
          }
        />
      )}

      {/* TAB 3B: REWARDS DASHBOARD (MUNICIPAL OFFICER EXCLUSIVE) */}
      {activeTab === 'rewards' && user?.role === 'employee' && (
        <OfficerRewardsDashboard
          lang={lang}
          token={token}
          onOpenReportsTab={() => setActiveTab('reports')}
        />
      )}

      {/* TAB 3C: PUBLIC HOLIDAYS / ಸಾರ್ವಜನಿಕ ರಜಾದಿನಗಳು (View Only — Assigned Office Scoped) */}
      {activeTab === 'holidays' && (
        <PublicHolidaysView
          mode="officer"
          lang={lang}
          token={token}
          onOpenOfficerApplications={() => setActiveTab('applications')}
        />
      )}

      {/* TAB 4: ESP32 OLED & SPEAKER */}
      {activeTab === 'iot' && (
        <Esp32Simulator
          devices={data?.iotDevices || []}
          lastCall={lastTokenCall}
          onTriggerTest={async (deviceId, tokenNumber, counterNumber) => {
            await handlePushTokenToOled(tokenNumber, deviceId, counterNumber);
          }}
        />
      )}

      {/* TAB 5: DAILY REPORTS */}
      {activeTab === 'reports' && <OfficerDailyReportsTab lang={lang} data={data} />}

      {/* TAB 6: SMART COUNTER TOOLS */}
      {activeTab === 'smart_tools' && (
        <SmartEmployeeTools
          officeId={data?.office?.id || null}
          queue={data?.queue || []}
          applications={data?.applications || []}
          onRefresh={loadData}
        />
      )}

      {/* QR Verification Modal */}
      {qrModalOpen && (
        <OfficerQrVerifyModal
          lang={lang}
          open={qrModalOpen}
          onClose={() => setQrModalOpen(false)}
          qrInput={qrInput}
          setQrInput={setQrInput}
          qrResult={qrResult}
          onSubmitVerify={handleVerifyQr}
        />
      )}

      {/* Authorized Document Preview Modal */}
      {previewDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/65 backdrop-blur-xs">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-3xl w-full max-h-[88vh] flex flex-col overflow-hidden">
            <div className="bg-gradient-to-r from-[#0F3F91] to-[#1755BE] px-5 py-3 text-white flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <PortalBackButton
                  lang={lang}
                  onClick={closePreviewDoc}
                  variant="dark"
                  className="!py-1 !px-2.5 text-xs"
                />
                <p className="text-sm font-bold truncate">{previewDoc.name}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleDownloadDocument(previewDoc.id, previewDoc.name)}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-bold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{tr(lang, 'Download', 'ಡೌನ್‌ಲೋಡ್')}</span>
                </button>
                <button
                  type="button"
                  onClick={closePreviewDoc}
                  className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 bg-slate-100 p-3 overflow-auto flex items-center justify-center min-h-[380px]">
              {previewDoc.contentType.startsWith('image/') ? (
                <img
                  src={previewDoc.url}
                  alt={previewDoc.name}
                  className="max-w-full max-h-[72vh] object-contain rounded-lg shadow-sm"
                />
              ) : (
                <iframe
                  src={previewDoc.url}
                  title={previewDoc.name}
                  className="w-full h-[72vh] rounded-lg bg-white border border-slate-200"
                />
              )}
            </div>
          </div>
        </div>
      )}
      </React.Suspense>
    </OfficerPortalShell>
  );
};
