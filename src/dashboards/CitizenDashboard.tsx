import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Bell,
  Building2,
  Camera,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Eye,
  Globe,
  Info,
  Mail,
  MapPin,
  Monitor,
  Navigation,
  Phone,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  localizedName,
  t,
  tr,
  translateCategory,
  translateServerMessage,
  translateStatus,
} from '../i18n/translations.ts';
import { localizeNotification } from '../i18n/notificationLocalization.ts';
import {
  ApiError,
  apiFetch,
  downloadAuthorizedDocument,
  fetchAuthorizedDocumentBlobUrl,
  fetchComplaintPhotoBlobUrl,
  formatIstDateTime,
  reuploadAuthorizedDocument,
  reuploadComplaintPhoto,
  uploadFormDataWithProgress,
} from '../lib/api.ts';
import { announceTokenVoice, calculateDistanceKm } from '../lib/speech.ts';
import { useNavigationHistory } from '../lib/useNavigationHistory.ts';
import type { ReceiptPayload } from '../lib/exportReports.ts';
import { AnimatedCounter } from '../components/AnimatedCounter.tsx';
import { CitizenPortalShell, type CitizenTopNavItem } from '../components/CitizenPortalShell.tsx';
import { PortalBackButton } from '../components/PortalBackButton.tsx';
import { PriorityLevelBadge } from '../components/RewardPriorityManagementPanel.tsx';
import type { CitizenReminderCounts } from '../components/CitizenRemindersSection.tsx';
import {
  SearchableLocationSelect,
  buildLocationSearchText,
} from '../components/SearchableLocationSelect.tsx';
import type {
  CitizenDraftDoc,
  CitizenOverviewData,
  CitizenRewardWalletData,
  DocUploadFeedbackMap,
} from '../components/citizenTypes.ts';
import type {
  MapPin as OfficeMapPin,
  RegionFocusTarget,
} from '../components/GoogleOfficeMap.tsx';
import {
  buildGoogleMapsLinks,
  computeOfficeLocatorCounts,
  filterLocatorOffices,
  getDistrictFilterOptions,
  getNonMunicipalRuralInfo,
  getTalukFilterOptions,
  hasValidCoordinates,
  isOfficeVerified,
  parseCoordinate,
  sanitizeHttpUrl,
} from '../lib/officeLocator.ts';
import {
  type ApplicationReviewPayload,
  type ApplicationSuccessPayload,
} from '../components/ApplicationConfirmationModal.tsx';
import type { AppointmentSlotInfo, MunicipalOffice } from '../types/index.ts';

const CitizenOverviewSections = React.lazy(() =>
  import('../components/CitizenOverviewSections.tsx').then((module) => ({
    default: module.CitizenOverviewSections,
  }))
);
const CitizenRewardsCatalogueAndRedeem = React.lazy(() =>
  import('../components/CitizenRewardsCatalogueAndRedeem.tsx').then((module) => ({
    default: module.CitizenRewardsCatalogueAndRedeem,
  }))
);
const CitizenRemindersSection = React.lazy(() =>
  import('../components/CitizenRemindersSection.tsx').then((module) => ({
    default: module.CitizenRemindersSection,
  }))
);
const CitizenCategorySection = React.lazy(() =>
  import('../components/CitizenCategorySection.tsx').then((module) => ({
    default: module.CitizenCategorySection,
  }))
);
const PublicHolidaysView = React.lazy(() =>
  import('../components/PublicHolidaysView.tsx').then((module) => ({
    default: module.PublicHolidaysView,
  }))
);
const CitizenAppointmentsView = React.lazy(() =>
  import('../components/CitizenSecondaryViews.tsx').then((module) => ({
    default: module.CitizenAppointmentsView,
  }))
);
const CitizenDownloadsView = React.lazy(() =>
  import('../components/CitizenSecondaryViews.tsx').then((module) => ({
    default: module.CitizenDownloadsView,
  }))
);
const CitizenHelpView = React.lazy(() =>
  import('../components/CitizenSecondaryViews.tsx').then((module) => ({
    default: module.CitizenHelpView,
  }))
);
const CitizenProfileView = React.lazy(() =>
  import('../components/CitizenSecondaryViews.tsx').then((module) => ({
    default: module.CitizenProfileView,
  }))
);
const GoogleOfficeMap = React.lazy(() =>
  import('../components/GoogleOfficeMap.tsx').then((module) => ({
    default: module.GoogleOfficeMap,
  }))
);
const TokenReceiptModal = React.lazy(() =>
  import('../components/TokenReceiptModal.tsx').then((module) => ({
    default: module.TokenReceiptModal,
  }))
);
const ApplicationConfirmationModal = React.lazy(() =>
  import('../components/ApplicationConfirmationModal.tsx').then((module) => ({
    default: module.ApplicationConfirmationModal,
  }))
);
const SmartCitizenTools = React.lazy(() =>
  import('../components/SmartCitizenTools.tsx').then((module) => ({
    default: module.SmartCitizenTools,
  }))
);
const FindOfficeDocumentsView = React.lazy(() =>
  import('../components/FindOfficeDocumentsView.tsx').then((module) => ({
    default: module.FindOfficeDocumentsView,
  }))
);

const OFFICIAL_ULB_TYPES = [
  'City Corporation',
  'City Municipal Council (CMC)',
  'Town Municipal Council (TMC)',
  'Town Panchayat',
] as const;

interface EmbeddedHallBoard {
  date: string;
  currentlyServingToken: string | null;
  nextToken: string | null;
  totalWaiting: number;
  avgMinutesPerToken: number | null;
  estimatedWaitMinutes: number | null;
  hasSufficientWaitData: boolean;
  completedCount: number;
  serving: Array<{ id: number; tokenNumber: string; counterNumber: string; serviceNameEn: string }>;
  waiting: Array<{ id: number; tokenNumber: string; position: number; serviceNameEn: string; estimatedMinutes: number }>;
}

const ALL_COMPLAINT_CATEGORIES = [
  'garbage_overflow',
  'illegal_dumping',
  'drainage',
  'road_damage',
  'streetlight',
  'water_supply',
  'public_toilet_sanitation',
  'park_public_space',
  'stray_animals',
  'noise_air_pollution',
  'illegal_construction',
  'other',
] as const;

export const CitizenDashboard: React.FC<{ onOpenLiveDisplay: () => void }> = ({
  onOpenLiveDisplay,
}) => {
  const {
    user,
    token,
    lang,
    referenceData,
    referenceDataError,
    refreshReferenceData,
    socket,
    lastTokenCall,
  } = useAuth();
  const tabHistory = useNavigationHistory<string>('overview');
  const activeTab = tabHistory.current;
  const setActiveTab = tabHistory.navigate;
  const findOfficeStepBackRef = useRef<(() => boolean) | null>(null);
  const [findOfficeSubStepLabel, setFindOfficeSubStepLabel] = useState<string | null>(null);
  const [data, setData] = useState<CitizenOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [receiptModal, setReceiptModal] = useState<ReceiptPayload | null>(null);

  // Booking wizard form state
  const [bookDistrictId, setBookDistrictId] = useState('');
  const [bookTalukId, setBookTalukId] = useState('');
  const [bookOfficeId, setBookOfficeId] = useState('');
  const [bookDeptId, setBookDeptId] = useState('');
  const [bookServiceId, setBookServiceId] = useState('');
  const [bookDate, setBookDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [bookSlotId, setBookSlotId] = useState('');
  const [allDocsConfirmed, setAllDocsConfirmed] = useState(false);
  const [bookApplicationDetails, setBookApplicationDetails] = useState('');
  const [slotInfo, setSlotInfo] = useState<{
    isHoliday: boolean;
    holidayReason: string | null;
    slots: AppointmentSlotInfo[];
  } | null>(null);
  const [submittingBook, setSubmittingBook] = useState(false);
  const submitInFlightRef = useRef(false);
  const [confirmationStage, setConfirmationStage] = useState<'review' | 'success' | null>(null);
  const [reviewPayload, setReviewPayload] = useState<ApplicationReviewPayload | null>(null);
  const [successPayload, setSuccessPayload] = useState<ApplicationSuccessPayload | null>(null);
  const [confirmationError, setConfirmationError] = useState<string | null>(null);
  const [submissionIdempotencyKey, setSubmissionIdempotencyKey] = useState<string | null>(null);
  const [lastReceiptPayload, setLastReceiptPayload] = useState<ReceiptPayload | null>(null);
  const [trackedApplicationId, setTrackedApplicationId] = useState<number | null>(null);
  const [uploadingForAppt, setUploadingForAppt] = useState<number | null>(null);
  const [uploadingDraftDocId, setUploadingDraftDocId] = useState<number | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [docUploadFeedbackMap, setDocUploadFeedbackMap] = useState<DocUploadFeedbackMap>({});
  const draftUploadInFlightRef = useRef<Set<number>>(new Set());
  const [previewDoc, setPreviewDoc] = useState<{
    name: string;
    url: string;
    contentType: string;
  } | null>(null);
  const [socketConnected, setSocketConnected] = useState<boolean>(Boolean(socket?.connected));

  // Live in-app notification toast (queue moving / approaching / next / SMS)
  const [liveToast, setLiveToast] = useState<{ title: string; message: string; type: string } | null>(null);
  const [savingSmsConsent, setSavingSmsConsent] = useState(false);

  // Embedded Waiting Hall Display board state (for Live Queue tab)
  const [hallOfficeId, setHallOfficeId] = useState<number>(1);
  const [hallBoard, setHallBoard] = useState<EmbeddedHallBoard | null>(null);

  // Complaint reporting state
  const [compCategory, setCompCategory] = useState('garbage_overflow');
  const [compDistrictId, setCompDistrictId] = useState('');
  const [compTalukId, setCompTalukId] = useState('');
  const [compOfficeId, setCompOfficeId] = useState('');
  const [compLocation, setCompLocation] = useState('');
  const [compDescription, setCompDescription] = useState('');
  const [compLat, setCompLat] = useState<number | null>(14.4644);
  const [compLng, setCompLng] = useState<number | null>(75.9218);
  const [compFile, setCompFile] = useState<File | null>(null);
  const [compPreviewUrl, setCompPreviewUrl] = useState<string | null>(null);
  const [selectedComplaintId, setSelectedComplaintId] = useState<number | null>(null);
  const [compMapFocus, setCompMapFocus] = useState<[number, number] | null>(null);
  const [submittingComplaint, setSubmittingComplaint] = useState(false);

  // GPS & Office Locator state
  const [userCoords, setUserCoords] = useState<[number, number] | null>(null);
  const [gpsNotice, setGpsNotice] = useState<string | null>(null);
  const [gpsLocating, setGpsLocating] = useState(false);
  const [selectedOfficeId, setSelectedOfficeId] = useState<number | null>(null);
  const [officeMapFocus, setOfficeMapFocus] = useState<[number, number] | null>(null);
  const [officeFocusNonce, setOfficeFocusNonce] = useState(0);
  const [officeSearch, setOfficeSearch] = useState('');
  const [officeDistrictId, setOfficeDistrictId] = useState('');
  const [officeTalukId, setOfficeTalukId] = useState('');
  const [officeTypeFilter, setOfficeTypeFilter] = useState('');

  const loadData = useCallback(async () => {
    if (!token) return;
    try {
      const res = await apiFetch<CitizenOverviewData>('/api/citizen/overview', { token });
      setData(res);
      setError(null);
    } catch (err: unknown) {
      setError(
        translateServerMessage(
          lang,
          err instanceof Error
            ? err.message
            : tr(lang, 'Unable to load citizen dashboard.', 'ನಾಗರಿಕ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.')
        )
      );
    } finally {
      setLoading(false);
    }
  }, [token, lang]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Photo preview object URL cleanup
  useEffect(() => {
    if (!compFile) {
      setCompPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(compFile);
    setCompPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [compFile]);

  // Default Waiting Hall office to active queue office or first reference office
  useEffect(() => {
    if (data?.liveQueue?.officeId) {
      setHallOfficeId(data.liveQueue.officeId);
    } else if (referenceData?.offices[0]?.id && hallOfficeId === 1) {
      setHallOfficeId(referenceData.offices[0].id);
    }
  }, [data?.liveQueue?.officeId, referenceData?.offices, hallOfficeId]);

  const loadHallBoard = useCallback(async () => {
    if (!hallOfficeId) return;
    try {
      const res = await apiFetch<EmbeddedHallBoard>(`/api/public/live-board/${hallOfficeId}`);
      setHallBoard(res);
    } catch {
      // non-fatal
    }
  }, [hallOfficeId]);

  useEffect(() => {
    if (activeTab === 'queue') {
      loadHallBoard();
    }
  }, [activeTab, loadHallBoard]);

  // Subscribe to Socket.IO rooms for active queue office, selected waiting hall office, and personal alerts
  useEffect(() => {
    if (!socket) return;
    const rooms = new Set<number>();
    if (data?.liveQueue?.officeId) rooms.add(data.liveQueue.officeId);
    if (activeTab === 'queue' && hallOfficeId) rooms.add(hallOfficeId);
    rooms.forEach((oid) => socket.emit('join:office', oid));

    const handleRefresh = () => {
      loadData();
      if (activeTab === 'queue') loadHallBoard();
    };
    const handleNotification = (payload: { title?: string; message?: string; type?: string }) => {
      if (payload?.title && payload?.message) {
        setLiveToast({
          title: payload.title,
          message: payload.message,
          type: payload.type || 'info',
        });
      }
      loadData();
    };

    const handleReminderEvent = () => {
      setReminderRefreshNonce((n) => n + 1);
      loadData();
    };

    setSocketConnected(Boolean(socket.connected));
    const handleConnect = () => setSocketConnected(true);
    const handleDisconnect = () => setSocketConnected(false);

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('queue:updated', handleRefresh);
    socket.on('token:called', handleRefresh);
    socket.on('notification:new', handleNotification);
    socket.on('reminder:updated', handleReminderEvent);
    return () => {
      rooms.forEach((oid) => socket.emit('leave:office', oid));
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('queue:updated', handleRefresh);
      socket.off('token:called', handleRefresh);
      socket.off('notification:new', handleNotification);
      socket.off('reminder:updated', handleReminderEvent);
    };
  }, [socket, data?.liveQueue?.officeId, hallOfficeId, activeTab, loadData, loadHallBoard]);

  // Voice announcement if citizen's active token is called
  useEffect(() => {
    if (
      lastTokenCall &&
      lastTokenCall.active !== false &&
      lastTokenCall.shouldAnnounce !== false &&
      data?.liveQueue &&
      lastTokenCall.tokenNumber === data.liveQueue.tokenNumber
    ) {
      announceTokenVoice(lastTokenCall.tokenNumber, lastTokenCall.counterNumber, lang);
      setBanner(
        lang === 'kn'
          ? `ನಿಮ್ಮ ಟೋಕನ್ ${lastTokenCall.tokenNumber} ಅನ್ನು ಈಗ ${lastTokenCall.counterNumber} ನಲ್ಲಿ ಕರೆಯಲಾಗುತ್ತಿದೆ!`
          : `Your token ${lastTokenCall.tokenNumber} is now being called at ${lastTokenCall.counterNumber}!`
      );
    }
  }, [lastTokenCall, data?.liveQueue, lang]);

  // Fetch slot availability when office + date change
  useEffect(() => {
    if (!bookOfficeId || !bookDate) {
      setSlotInfo(null);
      return;
    }
    apiFetch<{ isHoliday: boolean; holidayReason: string | null; slots: AppointmentSlotInfo[] }>(
      `/api/public/slots?officeId=${bookOfficeId}&date=${bookDate}`
    )
      .then((res) => {
        setSlotInfo(res);
        setBookSlotId('');
      })
      .catch(() => setSlotInfo(null));
  }, [bookOfficeId, bookDate]);

  const filteredBookTaluks = useMemo(
    () => (referenceData?.taluks || []).filter((tk) => tk.districtId === Number(bookDistrictId)),
    [referenceData, bookDistrictId]
  );

  const filteredBookOffices = useMemo(() => {
    const all = referenceData?.offices || [];
    if (bookTalukId) {
      const exact = all.filter((o) => o.talukId === Number(bookTalukId));
      if (exact.length > 0) return exact;
    }
    if (bookDistrictId) {
      const byDist = all.filter((o) => o.districtId === Number(bookDistrictId));
      if (byDist.length > 0) return byDist;
    }
    return all;
  }, [referenceData, bookDistrictId, bookTalukId]);

  const filteredBookServices = useMemo(
    () => (referenceData?.services || []).filter((s) => s.departmentId === Number(bookDeptId)),
    [referenceData, bookDeptId]
  );

  const selectedService = useMemo(
    () => (referenceData?.services || []).find((s) => s.id === Number(bookServiceId)) || null,
    [referenceData, bookServiceId]
  );

  const uploadedDraftByDocId = useMemo(() => {
    const map: Record<number, NonNullable<CitizenOverviewData['draftDocuments']>[number]> = {};
    for (const d of data?.draftDocuments || []) {
      if (d.serviceDocumentId) {
        map[d.serviceDocumentId] = d;
      }
    }
    return map;
  }, [data?.draftDocuments]);

  const serviceDocUploadSummary = useMemo(() => {
    if (!selectedService) {
      return {
        totalMandatory: 0,
        uploadedMandatory: 0,
        allMandatoryUploaded: false,
        hasRejectedOrDuplicate: false,
        blockingReason: null as string | null,
        linkedDocIds: [] as number[],
      };
    }
    const mandatoryDocs = selectedService.documents.filter((d) => d.isMandatory);
    const isDocVerified = (d?: CitizenDraftDoc) =>
      Boolean(
        d &&
          d.verificationStatus !== 'rejected' &&
          d.verificationStatus !== 'duplicate_detected' &&
          d.autoVerificationStatus !== 'rejected' &&
          d.autoVerificationStatus !== 'duplicate_detected' &&
          (d.verificationStatus === 'verified' || d.autoVerificationStatus === 'verified')
      );

    const uploadedMandatory = mandatoryDocs.filter((d) => isDocVerified(uploadedDraftByDocId[d.id])).length;
    const missingMandatory = mandatoryDocs.filter((d) => !isDocVerified(uploadedDraftByDocId[d.id]));

    let blockingReason: string | null = null;
    let hasRejectedOrDuplicate = false;
    for (const d of selectedService.documents) {
      const fb = docUploadFeedbackMap[d.id];
      const uploaded = uploadedDraftByDocId[d.id];
      if (fb && (fb.status === 'rejected' || fb.status === 'duplicate_detected') && !isDocVerified(uploaded)) {
        hasRejectedOrDuplicate = true;
        if (!blockingReason) blockingReason = fb.message;
      } else if (uploaded && !isDocVerified(uploaded)) {
        hasRejectedOrDuplicate = true;
        if (!blockingReason) {
          blockingReason =
            uploaded.remarks ||
            uploaded.autoVerificationReason ||
            `Document "${uploaded.originalName}" has not passed verification.`;
        }
      }
    }

    if (!blockingReason && missingMandatory.length > 0) {
      blockingReason = tr(
        lang,
        `Please upload and verify all mandatory required documents before submitting: ${missingMandatory
          .map((d) => d.documentNameEn)
          .join(', ')}.`,
        `ಅರ್ಜಿ ಸಲ್ಲಿಸುವ ಮೊದಲು ಎಲ್ಲಾ ಕಡ್ಡಾಯ ದಾಖಲೆಗಳನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ ಪರಿಶೀಲಿಸಿ: ${missingMandatory
          .map((d) => d.documentNameKn)
          .join(', ')}.`
      );
    }

    const linkedDocIds = selectedService.documents
      .map((d) => uploadedDraftByDocId[d.id])
      .filter((u): u is CitizenDraftDoc => isDocVerified(u))
      .map((u) => u.id);

    return {
      totalMandatory: mandatoryDocs.length,
      uploadedMandatory,
      allMandatoryUploaded: uploadedMandatory === mandatoryDocs.length && !hasRejectedOrDuplicate,
      hasRejectedOrDuplicate,
      blockingReason,
      linkedDocIds,
    };
  }, [selectedService, uploadedDraftByDocId, docUploadFeedbackMap, lang]);

  const mandatoryDocsChecked = useMemo(() => {
    if (!selectedService) return false;
    return serviceDocUploadSummary.allMandatoryUploaded && allDocsConfirmed;
  }, [selectedService, serviceDocUploadSummary.allMandatoryUploaded, allDocsConfirmed]);

  const filteredCompTaluks = useMemo(
    () => (referenceData?.taluks || []).filter((tk) => tk.districtId === Number(compDistrictId)),
    [referenceData, compDistrictId]
  );

  // Auto-compute nearest municipal office from complaint pin (only among offices with verified coordinates)
  const nearestOffice = useMemo(() => {
    if (compLat == null || compLng == null || !referenceData?.offices?.length) return null;
    const withCoords = referenceData.offices.filter((o) =>
      hasValidCoordinates(o.latitude, o.longitude)
    );
    if (withCoords.length === 0) return null;
    let best = withCoords[0];
    let bestDist = calculateDistanceKm(
      compLat,
      compLng,
      parseCoordinate(best.latitude),
      parseCoordinate(best.longitude)
    );
    for (const o of withCoords.slice(1)) {
      const d = calculateDistanceKm(
        compLat,
        compLng,
        parseCoordinate(o.latitude),
        parseCoordinate(o.longitude)
      );
      if (d < bestDist) {
        best = o;
        bestDist = d;
      }
    }
    return { office: best, distanceKm: bestDist };
  }, [compLat, compLng, referenceData?.offices]);

  const handleUploadPreBookingDoc = async (serviceDocumentId: number, file: File) => {
    if (!token || draftUploadInFlightRef.current.has(serviceDocumentId)) return;
    draftUploadInFlightRef.current.add(serviceDocumentId);
    setUploadingDraftDocId(serviceDocumentId);
    setUploadProgress(10);
    setError(null);
    setDocUploadFeedbackMap((prev) => ({
      ...prev,
      [serviceDocumentId]: {
        status: 'pending',
        message: tr(lang, 'Verifying file readability, format, and duplicate checks...', 'ದಾಖಲೆ ಗುಣಮಟ್ಟ ಮತ್ತು ನಕಲಿ ಪರಿಶೀಲನೆ ನಡೆಯುತ್ತಿದೆ...'),
        fileName: file.name,
      },
    }));
    try {
      const fd = new FormData();
      fd.append('serviceDocumentId', String(serviceDocumentId));
      fd.append('file', file);
      const res = await uploadFormDataWithProgress<{
        verificationStatus?: string;
        document?: CitizenDraftDoc;
      }>('/api/citizen/documents/pre-upload', fd, token, (pct) => {
        setUploadProgress(pct);
      });
      setDocUploadFeedbackMap((prev) => ({
        ...prev,
        [serviceDocumentId]: {
          status: 'verified',
          message:
            res.document?.autoVerificationReason ||
            tr(lang, 'Verified — passed readability and duplicate checks.', 'ಪರಿಶೀಲಿಸಲಾಗಿದೆ — ಗುಣಮಟ್ಟ ಮತ್ತು ನಕಲಿ ಪರಿಶೀಲನೆ ಉತ್ತೀರ್ಣವಾಗಿದೆ.'),
          fileName: file.name,
        },
      }));
      setBanner(
        lang === 'kn'
          ? `ದಾಖಲೆ "${file.name}" ಪರಿಶೀಲಿಸಿ ಅಪ್‌ಲೋಡ್ ಮಾಡಲಾಗಿದೆ.`
          : `Verified and uploaded required document "${file.name}" securely.`
      );
      await loadData();
    } catch (err: unknown) {
      const apiErr = err instanceof ApiError ? err : null;
      const serverStatus =
        apiErr?.data && typeof apiErr.data.verificationStatus === 'string'
          ? apiErr.data.verificationStatus
          : apiErr?.status === 409
            ? 'duplicate_detected'
            : 'rejected';
      const rawMsg =
        err instanceof Error ? err.message : tr(lang, 'Document upload failed.', 'ದಾಖಲೆ ಅಪ್‌ಲೋಡ್ ವಿಫಲವಾಗಿದೆ.');
      const displayMsg = serverStatus === 'duplicate_detected' ? rawMsg : translateServerMessage(lang, rawMsg);
      setDocUploadFeedbackMap((prev) => ({
        ...prev,
        [serviceDocumentId]: {
          status: serverStatus === 'duplicate_detected' ? 'duplicate_detected' : 'rejected',
          message: displayMsg,
          fileName: file.name,
        },
      }));
      setError(displayMsg);
    } finally {
      draftUploadInFlightRef.current.delete(serviceDocumentId);
      setUploadingDraftDocId(null);
      setTimeout(() => setUploadProgress(null), 500);
    }
  };

  const handleDeletePreBookingDoc = async (docId: number, serviceDocId?: number | null) => {
    if (!token) return;
    setError(null);
    try {
      await apiFetch(`/api/citizen/documents/draft/${docId}`, {
        method: 'DELETE',
        token,
      });
      if (serviceDocId) {
        setDocUploadFeedbackMap((prev) => {
          const next = { ...prev };
          delete next[serviceDocId];
          return next;
        });
      }
      await loadData();
    } catch (err: unknown) {
      setError(
        translateServerMessage(
          lang,
          err instanceof Error ? err.message : tr(lang, 'Could not remove document.', 'ದಾಖಲೆಯನ್ನು ತೆಗೆದುಹಾಕಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.')
        )
      );
    }
  };

  const handleDownloadDocument = async (docId: number, originalName: string) => {
    if (!token) return;
    setError(null);
    try {
      await downloadAuthorizedDocument(docId, originalName, token);
    } catch (err: unknown) {
      setError(
        translateServerMessage(
          lang,
          err instanceof Error ? err.message : tr(lang, 'Could not download document.', 'ದಾಖಲೆ ಡೌನ್‌ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.')
        )
      );
    }
  };

  const [reuploadingDocId, setReuploadingDocId] = useState<number | null>(null);
  const [reuploadingComplaintId, setReuploadingComplaintId] = useState<number | null>(null);

  const handleReuploadDocument = async (docId: number, file: File) => {
    if (!token) return;
    setError(null);
    setBanner(null);
    setReuploadingDocId(docId);
    try {
      await reuploadAuthorizedDocument(docId, file, token);
      setBanner(
        tr(
          lang,
          'Document securely re-uploaded and saved in persistent municipal storage.',
          'ದಾಖಲೆಯನ್ನು ಸುರಕ್ಷಿತವಾಗಿ ಮರು-ಅಪ್‌ಲೋಡ್ ಮಾಡಿ ಶಾಶ್ವತ ಸಂಗ್ರಹಣೆಯಲ್ಲಿ ಉಳಿಸಲಾಗಿದೆ.'
        )
      );
      await loadData();
    } catch (err: unknown) {
      setError(
        translateServerMessage(
          lang,
          err instanceof Error
            ? err.message
            : tr(lang, 'Could not re-upload document.', 'ದಾಖಲೆ ಮರು-ಅಪ್‌ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.')
        )
      );
    } finally {
      setReuploadingDocId(null);
    }
  };

  const MAX_COMPLAINT_PHOTO_BYTES = 5 * 1024 * 1024;
  const ALLOWED_COMPLAINT_PHOTO_MIMES = new Set([
    'image/jpeg',
    'image/jpg',
    'image/pjpeg',
    'image/png',
    'image/webp',
  ]);
  const ALLOWED_COMPLAINT_PHOTO_EXT = /\.(jpe?g|png|webp)$/i;

  const validateComplaintPhotoFile = (file: File): string | null => {
    if (!file || file.size <= 0) {
      return tr(
        lang,
        'Selected image file is empty. Please choose a valid JPG, JPEG, PNG, or WebP photo.',
        'ಆಯ್ಕೆಮಾಡಿದ ಚಿತ್ರ ಫೈಲ್ ಖಾಲಿಯಾಗಿದೆ. ದಯವಿಟ್ಟು ಮಾನ್ಯ JPG, JPEG, PNG ಅಥವಾ WebP ಫೋಟೋ ಆಯ್ಕೆಮಾಡಿ.'
      );
    }
    const normalizedMime = (file.type || '').toLowerCase();
    const mimeOk = normalizedMime ? ALLOWED_COMPLAINT_PHOTO_MIMES.has(normalizedMime) : false;
    const extOk = ALLOWED_COMPLAINT_PHOTO_EXT.test(file.name || '');
    if (!mimeOk && !extOk) {
      return tr(
        lang,
        'Only JPG, JPEG, PNG, or WebP image files are allowed for complaint evidence.',
        'ದೂರಿನ ಪುರಾವೆಗಾಗಿ JPG, JPEG, PNG ಅಥವಾ WebP ಚಿತ್ರ ಫೈಲ್‌ಗಳಿಗೆ ಮಾತ್ರ ಅನುಮತಿ ಇದೆ.'
      );
    }
    if (file.size > MAX_COMPLAINT_PHOTO_BYTES) {
      const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
      return tr(
        lang,
        `Photo size (${sizeMb} MB) exceeds the 5 MB limit. Please select a smaller image.`,
        `ಫೋಟೋ ಗಾತ್ರ (${sizeMb} MB) 5 MB ಮಿತಿಯನ್ನು ಮೀರಿದೆ. ದಯವಿಟ್ಟು ಚಿಕ್ಕ ಚಿತ್ರವನ್ನು ಆಯ್ಕೆಮಾಡಿ.`
      );
    }
    return null;
  };

  const handleReuploadComplaintPhoto = async (complaintId: number, file: File) => {
    if (!token) return;
    const validationErr = validateComplaintPhotoFile(file);
    if (validationErr) {
      setError(validationErr);
      return;
    }
    setError(null);
    setBanner(null);
    setReuploadingComplaintId(complaintId);
    try {
      await reuploadComplaintPhoto(complaintId, file, token);
      setBanner(
        tr(
          lang,
          'Complaint photo securely re-uploaded and saved in persistent storage.',
          'ದೂರಿನ ಫೋಟೋವನ್ನು ಸುರಕ್ಷಿತವಾಗಿ ಮರು-ಅಪ್‌ಲೋಡ್ ಮಾಡಿ ಶಾಶ್ವತ ಸಂಗ್ರಹಣೆಯಲ್ಲಿ ಉಳಿಸಲಾಗಿದೆ.'
        )
      );
      await loadData();
    } catch (err: unknown) {
      setError(
        translateServerMessage(
          lang,
          err instanceof Error
            ? err.message
            : tr(lang, 'Could not re-upload complaint photo.', 'ದೂರಿನ ಫೋಟೋ ಮರು-ಅಪ್‌ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.')
        )
      );
    } finally {
      setReuploadingComplaintId(null);
    }
  };

  const handlePreviewDocument = async (docId: number, originalName: string) => {
    if (!token) return;
    setError(null);
    try {
      const { url, contentType } = await fetchAuthorizedDocumentBlobUrl(docId, token);
      if (previewDoc?.url) URL.revokeObjectURL(previewDoc.url);
      setPreviewDoc({ name: originalName, url, contentType });
    } catch (err: unknown) {
      setError(
        translateServerMessage(
          lang,
          err instanceof Error ? err.message : tr(lang, 'Could not preview document.', 'ದಾಖಲೆ ಮುನ್ನೋಟ ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.')
        )
      );
    }
  };

  const handlePreviewComplaintPhoto = async (storedPath: string, originalName: string) => {
    setError(null);
    try {
      const { url, contentType } = await fetchComplaintPhotoBlobUrl(storedPath);
      if (previewDoc?.url) URL.revokeObjectURL(previewDoc.url);
      setPreviewDoc({ name: originalName || 'Complaint Photo', url, contentType });
    } catch (err: unknown) {
      setError(
        translateServerMessage(
          lang,
          err instanceof Error ? err.message : tr(lang, 'Could not load complaint photo.', 'ದೂರಿನ ಫೋಟೋ ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.')
        )
      );
    }
  };

  const closePreviewModal = () => {
    if (previewDoc?.url) {
      URL.revokeObjectURL(previewDoc.url);
    }
    setPreviewDoc(null);
  };

  const generateSubmissionKey = () => {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `app-sub-${crypto.randomUUID()}`;
    }
    return `app-sub-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
  };

  // Step 3 -> Step 4: Validate entered fields and open Application Review & Confirmation screen
  const handleBookAppointment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setError(null);
    setBanner(null);

    if (!bookDistrictId || !bookTalukId || !bookOfficeId || !bookDeptId || !bookServiceId || !bookDate || !bookSlotId) {
      setError(
        tr(
          lang,
          'Please select District, Taluk, Municipal Office, Department, Service, Appointment Date, and Time Slot before submitting.',
          'ಸಲ್ಲಿಸುವ ಮೊದಲು ದಯವಿಟ್ಟು ಜಿಲ್ಲೆ, ತಾಲೂಕು, ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿ, ಇಲಾಖೆ, ಸೇವೆ, ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ದಿನಾಂಕ ಮತ್ತು ಸಮಯದ ಸ್ಲಾಟ್ ಆಯ್ಕೆಮಾಡಿ.'
        )
      );
      return;
    }

    if (slotInfo?.isHoliday) {
      setError(
        tr(
          lang,
          'Selected date is a municipal holiday. Please choose a working day.',
          'ಆಯ್ಕೆ ಮಾಡಿದ ದಿನಾಂಕ ನಗರ ಪಾಲಿಕೆ ರಜಾದಿನವಾಗಿದೆ. ದಯವಿಟ್ಟು ಕಾರ್ಯದಿನವನ್ನು ಆಯ್ಕೆಮಾಡಿ.'
        )
      );
      return;
    }

    if (!serviceDocUploadSummary.allMandatoryUploaded) {
      setError(
        serviceDocUploadSummary.blockingReason ||
          tr(
            lang,
            'Please upload and verify all mandatory required documents (PDF, JPG, PNG, or WebP) before reviewing and submitting your application.',
            'ನಿಮ್ಮ ಅರ್ಜಿಯನ್ನು ಪರಿಶೀಲಿಸಿ ಸಲ್ಲಿಸುವ ಮೊದಲು ಎಲ್ಲಾ ಕಡ್ಡಾಯ ದಾಖಲೆಗಳನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ ಪರಿಶೀಲಿಸಿ.'
          )
      );
      return;
    }

    if (!allDocsConfirmed) {
      setError(
        tr(
          lang,
          'Please confirm the document checklist checkbox before submitting your application.',
          'ನಿಮ್ಮ ಅರ್ಜಿಯನ್ನು ಸಲ್ಲಿಸುವ ಮೊದಲು ದಾಖಲೆ ಪರಿಶೀಲನಾ ಪೆಟ್ಟಿಗೆಯನ್ನು ಗುರುತಿಸಿ.'
        )
      );
      return;
    }

    if (bookApplicationDetails.trim().length > 1000) {
      setError(
        tr(
          lang,
          'Application details cannot exceed 1000 characters.',
          'ಅರ್ಜಿ ವಿವರಗಳು 1000 ಅಕ್ಷರಗಳನ್ನು ಮೀರಬಾರದು.'
        )
      );
      return;
    }

    const districtObj = (referenceData?.districts || []).find((d) => d.id === Number(bookDistrictId)) || null;
    const talukObj = (referenceData?.taluks || []).find((tk) => tk.id === Number(bookTalukId)) || null;
    const officeObj = (referenceData?.offices || []).find((o) => o.id === Number(bookOfficeId)) || null;
    const deptObj = (referenceData?.departments || []).find((d) => d.id === Number(bookDeptId)) || null;
    const slotObj = (slotInfo?.slots || []).find((s) => s.id === Number(bookSlotId)) || null;

    if (!officeObj || !deptObj || !selectedService || !slotObj) {
      setError(
        tr(
          lang,
          'Could not verify selected service, office, or slot details. Please review your selections and try again.',
          'ಆಯ್ಕೆ ಮಾಡಿದ ಸೇವೆ, ಕಚೇರಿ ಅಥವಾ ಸಮಯದ ಸ್ಲಾಟ್ ವಿವರಗಳನ್ನು ಪರಿಶೀಲಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ನಿಮ್ಮ ಆಯ್ಕೆಗಳನ್ನು ಪರಿಶೀಲಿಸಿ.'
        )
      );
      return;
    }

    const uploadedReviewDocs = selectedService.documents
      .map((doc) => {
        const uploaded = uploadedDraftByDocId[doc.id];
        if (!uploaded) return null;
        return {
          id: uploaded.id,
          requirementName: lang === 'kn' ? doc.documentNameKn : doc.documentNameEn,
          fileName: uploaded.originalName,
          isMandatory: doc.isMandatory,
          verificationStatus: uploaded.verificationStatus,
        };
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item));

    setReviewPayload({
      applicantName: user?.fullName || '',
      applicantEmail: user?.email || '',
      applicantMobile: user?.mobile || null,
      applicantAddress: data?.profile?.address || null,
      applicantWard: data?.profile?.wardNumber || null,
      serviceName: localizedName(lang, selectedService),
      departmentName: localizedName(lang, deptObj),
      officeName: localizedName(lang, officeObj),
      officeAddress: officeObj.address || null,
      districtName: districtObj ? localizedName(lang, districtObj) : '',
      talukName: talukObj ? localizedName(lang, talukObj) : '',
      appointmentDate: bookDate,
      reportingTime: slotObj.slotLabel,
      feeInr: selectedService.feeInr,
      estimatedMinutes: selectedService.estimatedMinutes,
      priorityRequested: false,
      applicationDetails: bookApplicationDetails.trim(),
      uploadedDocuments: uploadedReviewDocs,
      previewSubmissionIso: new Date().toISOString(),
    });
    setConfirmationError(null);
    setSuccessPayload(null);
    setSubmissionIdempotencyKey(generateSubmissionKey());
    setConfirmationStage('review');
  };

  // Step 6 -> Step 7 -> Step 8: Confirmed final submission with idempotency & transaction safety
  const handleConfirmApplicationSubmit = async () => {
    if (!token || submitInFlightRef.current || submittingBook) return;
    submitInFlightRef.current = true;
    setSubmittingBook(true);
    setConfirmationError(null);
    setError(null);
    setBanner(null);

    const idemKey = submissionIdempotencyKey || generateSubmissionKey();
    if (!submissionIdempotencyKey) {
      setSubmissionIdempotencyKey(idemKey);
    }

    try {
      const res = await apiFetch<{
        appointment: {
          id: number;
          appointmentCode: string;
          appointmentDate: string;
          reportingTime: string;
          priorityApplied: boolean;
        };
        token: { tokenNumber: string };
        application: {
          id: number;
          applicationNumber: string;
          status: string;
          remarks?: string | null;
          createdAt?: string;
        };
        office: { nameEn: string; nameKn?: string; address: string | null };
        department?: { nameEn: string; nameKn?: string } | null;
        district?: { nameEn: string; nameKn?: string } | null;
        taluk?: { nameEn: string; nameKn?: string } | null;
        service: { nameEn: string; nameKn?: string; feeInr: number };
        uploadedDocuments?: Array<{ id: number; originalName: string }>;
        applicant?: { fullName?: string };
        submittedAt?: string;
      }>('/api/citizen/appointments', {
        method: 'POST',
        token,
        idempotencyKey: idemKey,
        body: {
          officeId: Number(bookOfficeId),
          departmentId: Number(bookDeptId),
          serviceId: Number(bookServiceId),
          slotId: Number(bookSlotId),
          appointmentDate: bookDate,
          documentsConfirmed: true,
          uploadedDocumentIds: serviceDocUploadSummary.linkedDocIds,
          requireUploadedDocuments: true,
          applicationDetails: bookApplicationDetails.trim() || undefined,
        },
      });

      if (!res?.application?.applicationNumber) {
        throw new Error(
          tr(
            lang,
            'Server did not return a confirmed application reference number. Please verify and retry.',
            'ಸರ್ವರ್‌ನಿಂದ ದೃಢೀಕೃತ ಅರ್ಜಿ ಉಲ್ಲೇಖ ಸಂಖ್ಯೆ ಲಭ್ಯವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಪರಿಶೀಲಿಸಿ ಮರುಪ್ರಯತ್ನಿಸಿ.'
          )
        );
      }

      const fallbackDept = referenceData?.departments.find((d) => d.id === Number(bookDeptId));
      const serviceDisplay = lang === 'kn' && res.service.nameKn ? res.service.nameKn : res.service.nameEn;
      const departmentDisplay = res.department
        ? lang === 'kn' && res.department.nameKn
          ? res.department.nameKn
          : res.department.nameEn
        : fallbackDept
          ? localizedName(lang, fallbackDept)
          : reviewPayload?.departmentName || '';
      const officeDisplay = lang === 'kn' && res.office.nameKn ? res.office.nameKn : res.office.nameEn;
      const districtDisplay = res.district
        ? lang === 'kn' && res.district.nameKn
          ? res.district.nameKn
          : res.district.nameEn
        : reviewPayload?.districtName || '';
      const talukDisplay = res.taluk
        ? lang === 'kn' && res.taluk.nameKn
          ? res.taluk.nameKn
          : res.taluk.nameEn
        : reviewPayload?.talukName || '';
      const attachedNames =
        res.uploadedDocuments && res.uploadedDocuments.length > 0
          ? res.uploadedDocuments.map((d) => d.originalName)
          : (reviewPayload?.uploadedDocuments || []).map((d) => d.fileName);

      const submittedTimestamp = res.submittedAt || res.application.createdAt || new Date().toISOString();

      setLastReceiptPayload({
        tokenNumber: res.token.tokenNumber,
        appointmentCode: res.appointment.appointmentCode,
        citizenName: res.applicant?.fullName || user?.fullName || '',
        serviceName: serviceDisplay,
        departmentName: departmentDisplay,
        officeName: officeDisplay,
        officeAddress: res.office.address || '',
        appointmentDate: res.appointment.appointmentDate,
        reportingTime: res.appointment.reportingTime,
        priorityApplied: res.appointment.priorityApplied,
        feeInr: res.service.feeInr,
      });

      setSuccessPayload({
        applicationId: res.application.id,
        applicationNumber: res.application.applicationNumber,
        appointmentId: res.appointment.id,
        appointmentCode: res.appointment.appointmentCode,
        tokenNumber: res.token.tokenNumber,
        applicantName: res.applicant?.fullName || user?.fullName || '',
        serviceName: serviceDisplay,
        departmentName: departmentDisplay,
        officeName: officeDisplay,
        officeAddress: res.office.address || null,
        districtName: districtDisplay,
        talukName: talukDisplay,
        appointmentDate: res.appointment.appointmentDate,
        reportingTime: res.appointment.reportingTime,
        submittedAt: submittedTimestamp,
        status: res.application.status || 'submitted',
        priorityApplied: res.appointment.priorityApplied,
        feeInr: res.service.feeInr,
        uploadedDocumentNames: attachedNames,
        confirmationMessage:
          lang === 'kn'
            ? `ನಿಮ್ಮ ಅರ್ಜಿ (${res.application.applicationNumber}) ಮತ್ತು ಸರತಿ ಟೋಕನ್ (${res.token.tokenNumber}) ${officeDisplay} ಕಚೇರಿಯಲ್ಲಿ ${res.appointment.appointmentDate} (${res.appointment.reportingTime}) ರಂದು ಯಶಸ್ವಿಯಾಗಿ ನೋಂದಾಯಿಸಲಾಗಿದೆ. ${attachedNames.length} ದಾಖಲೆ(ಗಳನ್ನು) ಅಧಿಕಾರಿ ಪರಿಶೀಲನೆಗೆ ಲಗತ್ತಿಸಲಾಗಿದೆ.`
            : `Your application (${res.application.applicationNumber}) and queue token (${res.token.tokenNumber}) are confirmed at ${officeDisplay} for ${res.appointment.appointmentDate} (${res.appointment.reportingTime}), with ${attachedNames.length} uploaded document(s) attached for officer verification.`,
      });

      setConfirmationStage('success');
      setBookSlotId('');
      setAllDocsConfirmed(false);
      setBookApplicationDetails('');
      setSubmissionIdempotencyKey(null);
      await loadData();
    } catch (err: unknown) {
      const rawMessage =
        err instanceof Error
          ? err.message
          : tr(
              lang,
              'Application submission failed due to a network or server issue. Please retry.',
              'ನೆಟ್‌ವರ್ಕ್ ಅಥವಾ ಸರ್ವರ್ ದೋಷದಿಂದ ಅರ್ಜಿ ಸಲ್ಲಿಕೆ ವಿಫಲವಾಗಿದೆ. ದಯವಿಟ್ಟು ಮರುಪ್ರಯತ್ನಿಸಿ.'
            );
      setConfirmationError(translateServerMessage(lang, rawMessage));
    } finally {
      submitInFlightRef.current = false;
      setSubmittingBook(false);
    }
  };

  const handleBackToEdit = () => {
    if (submittingBook) return;
    setConfirmationStage(null);
    setConfirmationError(null);
    setSubmissionIdempotencyKey(null);
  };

  const handleTrackSubmittedApplication = (applicationId: number) => {
    setTrackedApplicationId(applicationId);
    setConfirmationStage(null);
    setActiveTab('smart_tools');
  };

  const handleBackToDashboardFromSuccess = () => {
    setConfirmationStage(null);
    setActiveTab('overview');
  };

  const handleUploadDoc = async (
    appointmentId: number,
    file: File,
    serviceDocumentId?: number | null
  ) => {
    if (!token) return;
    setUploadingForAppt(appointmentId);
    setUploadProgress(10);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      if (serviceDocumentId) {
        fd.append('serviceDocumentId', String(serviceDocumentId));
      }
      await uploadFormDataWithProgress(
        `/api/citizen/appointments/${appointmentId}/documents`,
        fd,
        token,
        (pct) => setUploadProgress(pct)
      );
      setBanner(
        lang === 'kn'
          ? `ಅಧಿಕಾರಿ ಪರಿಶೀಲನೆಗಾಗಿ "${file.name}" ಅಪ್‌ಲೋಡ್ ಮಾಡಲಾಗಿದೆ.`
          : `Uploaded "${file.name}" for officer verification.`
      );
      await loadData();
    } catch (err: unknown) {
      setError(
        translateServerMessage(
          lang,
          err instanceof Error ? err.message : tr(lang, 'Document upload failed.', 'ದಾಖಲೆ ಅಪ್‌ಲೋಡ್ ವಿಫಲವಾಗಿದೆ.')
        )
      );
    } finally {
      setUploadingForAppt(null);
      setTimeout(() => setUploadProgress(null), 500);
    }
  };

  const handleCancelAppointment = async (appointmentId: number) => {
    if (!token) return;
    try {
      await apiFetch(`/api/citizen/appointments/${appointmentId}/cancel`, {
        method: 'PATCH',
        token,
      });
      setBanner(tr(lang, 'Appointment cancelled.', 'ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ರದ್ದುಪಡಿಸಲಾಗಿದೆ.'));
      await loadData();
    } catch (err: unknown) {
      setError(
        translateServerMessage(
          lang,
          err instanceof Error ? err.message : tr(lang, 'Cancellation failed.', 'ರದ್ದುಪಡಿಸುವಿಕೆ ವಿಫಲವಾಗಿದೆ.')
        )
      );
    }
  };

  const compSubmitKeyRef = useRef<string | null>(null);

  useEffect(() => {
    compSubmitKeyRef.current = null;
  }, [
    compCategory,
    compDistrictId,
    compTalukId,
    compOfficeId,
    compLocation,
    compDescription,
    compLat,
    compLng,
    compFile,
  ]);

  const handleSubmitComplaint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || submittingComplaint) return;

    if (compFile) {
      const validationErr = validateComplaintPhotoFile(compFile);
      if (validationErr) {
        setError(validationErr);
        return;
      }
    }

    setSubmittingComplaint(true);
    setError(null);
    setBanner(null);
    try {
      if (!compSubmitKeyRef.current) {
        compSubmitKeyRef.current =
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? `cmp-sub-${crypto.randomUUID()}`
            : `cmp-sub-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
      }
      const fd = new FormData();
      fd.append('category', compCategory);
      fd.append('districtId', compDistrictId);
      fd.append('talukId', compTalukId);
      if (compOfficeId) fd.append('officeId', compOfficeId);
      fd.append('locationText', compLocation);
      fd.append('description', compDescription);
      if (compLat != null) fd.append('latitude', String(compLat));
      if (compLng != null) fd.append('longitude', String(compLng));
      if (compFile) fd.append('photo', compFile);

      const res = await apiFetch<{
        complaint: { trackingNumber: string; id: number; latitude: number | null; longitude: number | null };
        rewardPointsAwarded?: number;
      }>('/api/citizen/complaints', {
        method: 'POST',
        token,
        formData: fd,
        idempotencyKey: compSubmitKeyRef.current,
        timeoutMs: 45000,
      });

      compSubmitKeyRef.current = null;
      setBanner(
        lang === 'kn'
          ? `ನಾಗರಿಕ ಸಮಸ್ಯೆ ದಾಖಲಾಗಿದೆ. ಟ್ರ್ಯಾಕಿಂಗ್ ಸಂಖ್ಯೆ: ${res.complaint.trackingNumber} · ಬಹುಮಾನ ಸ್ಥಿತಿ: ಅಧಿಕಾರಿ ಪರಿಶೀಲನೆ ಬಾಕಿ ಇದೆ.`
          : `Civic issue registered. Tracking Number: ${res.complaint.trackingNumber} · Reward status: Pending Municipal Officer verification.`
      );
      setCompLocation('');
      setCompDescription('');
      setCompFile(null);
      if (res.complaint.latitude != null && res.complaint.longitude != null) {
        setSelectedComplaintId(res.complaint.id);
        setCompMapFocus([res.complaint.latitude, res.complaint.longitude]);
      }
      await loadData();
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status >= 400 && err.status < 500) {
        compSubmitKeyRef.current = null;
      }
      setError(
        translateServerMessage(
          lang,
          err instanceof Error ? err.message : tr(lang, 'Complaint submission failed.', 'ದೂರು ಸಲ್ಲಿಕೆ ವಿಫಲವಾಗಿದೆ.')
        )
      );
    } finally {
      setSubmittingComplaint(false);
    }
  };

  const handleDetectGps = (target: 'complaint' | 'office' = 'office') => {
    setGpsNotice(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsNotice(
        tr(
          lang,
          'GPS is unavailable on this device or browser. Click directly anywhere on the map to set your location manually.',
          'ಈ ಸಾಧನದಲ್ಲಿ GPS ಲಭ್ಯವಿಲ್ಲ. ನಿಮ್ಮ ಸ್ಥಳವನ್ನು ಗುರುತಿಸಲು ನೇರವಾಗಿ ನಕ್ಷೆಯ ಮೇಲೆ ಎಲ್ಲಿಯಾದರೂ ಕ್ಲಿಕ್ ಮಾಡಿ.'
        )
      );
      return;
    }
    setGpsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        setUserCoords([lat, lng]);
        setGpsNotice(null);
        if (target === 'complaint') {
          setCompLat(lat);
          setCompLng(lng);
          setCompMapFocus([lat, lng]);
        } else {
          setOfficeMapFocus([lat, lng]);
          setOfficeFocusNonce((n) => n + 1);
        }
        setGpsLocating(false);
      },
      (geoErr) => {
        setGpsLocating(false);
        if (geoErr.code === geoErr.PERMISSION_DENIED) {
          setGpsNotice(
            tr(
              lang,
              'Location permission was not granted. You can click directly anywhere on the map to pin your location manually.',
              'ಸ್ಥಳದ ಅನುಮತಿ ನೀಡಲಾಗಿಲ್ಲ. ನಿಮ್ಮ ಸ್ಥಳವನ್ನು ಗುರುತಿಸಲು ನೀವು ನೇರವಾಗಿ ನಕ್ಷೆಯ ಮೇಲೆ ಎಲ್ಲಿಯಾದರೂ ಕ್ಲಿಕ್ ಮಾಡಬಹುದು.'
            )
          );
        } else {
          setGpsNotice(
            tr(
              lang,
              'Unable to detect GPS right now. Click directly on the map to select your location manually.',
              'ಪ್ರಸ್ತುತ GPS ಪತ್ತೆಹಚ್ಚಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ನಿಮ್ಮ ಸ್ಥಳವನ್ನು ಆಯ್ಕೆ ಮಾಡಲು ನಕ್ಷೆಯ ಮೇಲೆ ನೇರವಾಗಿ ಕ್ಲಿಕ್ ಮಾಡಿ.'
            )
          );
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  };

  const handleMarkNotificationsRead = async () => {
    if (!token) return;
    try {
      await apiFetch('/api/citizen/notifications/read-all', { method: 'PATCH', token });
      await loadData();
    } catch (err: unknown) {
      setError(
        translateServerMessage(
          lang,
          err instanceof Error ? err.message : tr(lang, 'Could not update notifications.', 'ಅಧಿಸೂಚನೆ ನವೀಕರಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.')
        )
      );
    }
  };

  const handleMarkSingleNotificationRead = async (notifId: number) => {
    if (!token) return;
    try {
      await apiFetch(`/api/citizen/notifications/${notifId}/read`, { method: 'PATCH', token });
      await loadData();
    } catch (err: unknown) {
      setError(
        translateServerMessage(
          lang,
          err instanceof Error ? err.message : tr(lang, 'Could not mark notification as read.', 'ಅಧಿಸೂಚನೆ ಗುರುತಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.')
        )
      );
    }
  };

  const handleToggleSmsConsent = async (nextConsent: boolean) => {
    if (!token || savingSmsConsent) return;
    setSavingSmsConsent(true);
    setError(null);
    try {
      await apiFetch<{ smsConsent: boolean }>('/api/citizen/sms-consent', {
        method: 'PATCH',
        token,
        body: { smsConsent: nextConsent },
      });
      setBanner(
        nextConsent
          ? tr(
              lang,
              'SMS token arrival alerts enabled for your registered mobile number.',
              'ನಿಮ್ಮ ನೋಂದಾಯಿತ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಗೆ SMS ಟೋಕನ್ ಆಗಮನ ಎಚ್ಚರಿಕೆಗಳನ್ನು ಸಕ್ರಿಯಗೊಳಿಸಲಾಗಿದೆ.'
            )
          : tr(
              lang,
              'SMS alerts paused. You will continue receiving instant in-app queue notifications.',
              'SMS ಎಚ್ಚರಿಕೆಗಳನ್ನು ವಿರಾಮಗೊಳಿಸಲಾಗಿದೆ. ನೀವು ತಕ್ಷಣದ ಆ್ಯಪ್ ಸರತಿ ಅಧಿಸೂಚನೆಗಳನ್ನು ಪಡೆಯುವುದನ್ನು ಮುಂದುವರಿಸುತ್ತೀರಿ.'
            )
      );
      await loadData();
    } catch (err: unknown) {
      setError(
        translateServerMessage(
          lang,
          err instanceof Error ? err.message : tr(lang, 'Could not update SMS alert preference.', 'SMS ಎಚ್ಚರಿಕೆ ಆದ್ಯತೆಯನ್ನು ನವೀಕರಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.')
        )
      );
    } finally {
      setSavingSmsConsent(false);
    }
  };

  const handleFocusOfficeInLocator = (office: MunicipalOffice) => {
    setOfficeSearch('');
    setOfficeDistrictId('');
    setOfficeTalukId('');
    setOfficeTypeFilter('');
    setSelectedOfficeId(office.id);
    if (hasValidCoordinates(office.latitude, office.longitude)) {
      setOfficeMapFocus([parseCoordinate(office.latitude), parseCoordinate(office.longitude)]);
      setOfficeFocusNonce((n) => n + 1);
    } else {
      setOfficeMapFocus(null);
    }
    setActiveTab('offices');
  };

  const handleBookFromDirectory = (serviceId?: number, office?: MunicipalOffice) => {
    if (office) {
      setBookDistrictId(String(office.districtId));
      setBookTalukId(String(office.talukId));
      setBookOfficeId(String(office.id));
    }
    if (serviceId) {
      const matched = (referenceData?.services || []).find((s) => s.id === serviceId);
      if (matched) {
        setBookDeptId(String(matched.departmentId));
        setBookServiceId(String(matched.id));
      }
    }
    setActiveTab('book');
  };

  const unreadCount = (data?.notifications || []).filter((n) => !n.isRead).length;
  const [liveReminderCounts, setLiveReminderCounts] = useState<CitizenReminderCounts | null>(null);
  const [reminderRefreshNonce, setReminderRefreshNonce] = useState(0);
  const effectiveReminderCounts = liveReminderCounts || data?.reminderSummary || null;
  const unreadReminderBadge = effectiveReminderCounts
    ? effectiveReminderCounts.unread > 0
      ? effectiveReminderCounts.unread
      : effectiveReminderCounts.overdue
    : 0;

  const topNavItems: CitizenTopNavItem[] = [
    { id: 'overview', label: t(lang, 'navOverview') },
    { id: 'book', label: t(lang, 'navBookService') },
    { id: 'queue', label: t(lang, 'navLiveQueue') },
    { id: 'complaints', label: t(lang, 'navComplaints') },
    { id: 'rewards', label: t(lang, 'navRewards') },
    { id: 'offices', label: t(lang, 'navOfficeMap') },
    { id: 'find_office', label: tr(lang, 'Find Office & Documents', 'ಕಚೇರಿ ಮತ್ತು ದಾಖಲೆಗಳು') },
    { id: 'reminders', label: tr(lang, 'Reminders', 'ಜ್ಞಾಪನೆಗಳು'), badge: unreadReminderBadge },
    { id: 'notifications', label: t(lang, 'navNotifications'), badge: unreadCount },
    { id: 'smart_tools', label: tr(lang, 'Tracking & Feedback', 'ಟ್ರ್ಯಾಕಿಂಗ್ ಮತ್ತು ಪ್ರತಿಕ್ರಿಯೆ') },
  ];

  const [rewardWallet, setRewardWallet] = useState<CitizenRewardWalletData | null>(null);
  const [loadingRewardWallet, setLoadingRewardWallet] = useState(false);
  const [claimingComplaintId, setClaimingComplaintId] = useState<number | null>(null);

  const loadRewardWallet = useCallback(async () => {
    if (!token) return;
    setLoadingRewardWallet(true);
    try {
      const res = await apiFetch<CitizenRewardWalletData>('/api/citizen/rewards/wallet', { token });
      setRewardWallet(res);
    } catch (err) {
      setError(
        translateServerMessage(
          lang,
          err instanceof Error ? err.message : tr(lang, 'Unable to load reward wallet.', 'ಬಹುಮಾನ ವಾಲೆಟ್ ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.')
        )
      );
    } finally {
      setLoadingRewardWallet(false);
    }
  }, [token, lang]);

  const handleClaimComplaintReward = async (complaintId: number) => {
    if (!token || claimingComplaintId != null) return;
    setClaimingComplaintId(complaintId);
    setError(null);
    setBanner(null);
    try {
      const res = await apiFetch<{
        claimCode: string;
        trackingNumber: string;
        pointsCredited: number;
        balanceAfter: number;
      }>('/api/citizen/rewards/claim', {
        method: 'POST',
        token,
        body: { complaintId },
      });
      setBanner(
        tr(
          lang,
          `Reward claimed (${res.claimCode})! +${res.pointsCredited} pts from ${res.trackingNumber} credited to your wallet. Available balance: ${res.balanceAfter} pts.`,
          `ಬಹುಮಾನ ಪಡೆಯಲಾಗಿದೆ (${res.claimCode})! ${res.trackingNumber} ನಿಂದ +${res.pointsCredited} ಅಂಕಗಳು ಜಮಾ ಆಗಿವೆ. ಲಭ್ಯವಿರುವ ಬ್ಯಾಲೆನ್ಸ್: ${res.balanceAfter} ಅಂಕ.`
        )
      );
      await Promise.all([loadRewardWallet(), loadData()]);
    } catch (err) {
      setError(
        translateServerMessage(
          lang,
          err instanceof Error ? err.message : tr(lang, 'Unable to claim reward.', 'ಬಹುಮಾನ ಪಡೆಯಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.')
        )
      );
    } finally {
      setClaimingComplaintId(null);
    }
  };

  // Clear stale error messages when navigating between dashboard tabs
  useEffect(() => {
    setError(null);
    if (activeTab === 'rewards') {
      void loadRewardWallet();
    }
  }, [activeTab, loadRewardWallet]);

  // Ensure reference data is loaded whenever Citizen opens tabs requiring district/office lists
  useEffect(() => {
    if (activeTab === 'offices' || activeTab === 'complaints' || activeTab === 'book') {
      void refreshReferenceData();
    }
  }, [activeTab, refreshReferenceData]);

  const totalVerifiedOfficesCount = useMemo(
    () => (referenceData?.offices || []).filter((o) => isOfficeVerified(o)).length,
    [referenceData?.offices]
  );

  const totalPendingOfficesCount = useMemo(
    () => (referenceData?.offices || []).filter((o) => o.isActive && !isOfficeVerified(o)).length,
    [referenceData?.offices]
  );

  const officeDistrictOptions = useMemo(
    () => getDistrictFilterOptions(referenceData?.districts || [], referenceData?.offices || [], lang),
    [referenceData?.districts, referenceData?.offices, lang]
  );

  const officeTalukOptions = useMemo(
    () =>
      getTalukFilterOptions(
        referenceData?.taluks || [],
        referenceData?.districts || [],
        referenceData?.offices || [],
        officeDistrictId,
        lang
      ),
    [referenceData?.taluks, referenceData?.districts, referenceData?.offices, officeDistrictId, lang]
  );

  const selectedDistrictObj = useMemo(
    () =>
      officeDistrictId
        ? (referenceData?.districts || []).find((d) => String(d.id) === String(officeDistrictId)) || null
        : null,
    [referenceData?.districts, officeDistrictId]
  );

  const selectedTalukObj = useMemo(
    () =>
      officeTalukId
        ? (referenceData?.taluks || []).find((tl) => String(tl.id) === String(officeTalukId)) || null
        : null,
    [referenceData?.taluks, officeTalukId]
  );

  const selectedNonMunicipalRuralInfo = useMemo(
    () => getNonMunicipalRuralInfo(selectedDistrictObj, selectedTalukObj),
    [selectedDistrictObj, selectedTalukObj]
  );

  const activeServiceNames = useMemo(
    () => (referenceData?.services || []).filter((s) => s.isActive).map((s) => localizedName(lang, s)),
    [referenceData?.services, lang]
  );

  const filteredSortedOffices = useMemo(
    () =>
      filterLocatorOffices({
        offices: referenceData?.offices || [],
        districts: referenceData?.districts || [],
        taluks: referenceData?.taluks || [],
        searchQuery: officeSearch,
        districtId: officeDistrictId,
        talukId: officeTalukId,
        officeType: officeTypeFilter,
        userCoords,
        lang,
      }),
    [
      referenceData?.offices,
      referenceData?.districts,
      referenceData?.taluks,
      officeSearch,
      officeDistrictId,
      officeTalukId,
      officeTypeFilter,
      userCoords,
      lang,
    ]
  );

  const locatorCounts = useMemo(
    () => computeOfficeLocatorCounts(filteredSortedOffices),
    [filteredSortedOffices]
  );

  const verifiedFilteredCount = locatorCounts.verifiedOffices;
  const pendingFilteredCount = locatorCounts.officePendingVerification;

  // Keep selected office and map camera synchronized with active search / filter results
  useEffect(() => {
    const hasActiveFilter = Boolean(
      officeSearch.trim() || officeDistrictId || officeTalukId || officeTypeFilter
    );
    if (selectedOfficeId !== null) {
      const stillVisible = filteredSortedOffices.some((entry) => entry.office.id === selectedOfficeId);
      if (!stillVisible) {
        setSelectedOfficeId(null);
        setOfficeMapFocus(null);
      }
    }
    if (hasActiveFilter && filteredSortedOffices.length === 1) {
      const sole = filteredSortedOffices[0];
      if (selectedOfficeId !== sole.office.id) {
        setSelectedOfficeId(sole.office.id);
        if (sole.isLocationVerified && sole.hasValidCoords) {
          setOfficeMapFocus([sole.lat, sole.lng]);
          setOfficeFocusNonce((n) => n + 1);
        }
      }
    }
  }, [filteredSortedOffices, officeSearch, officeDistrictId, officeTalukId, officeTypeFilter, selectedOfficeId]);

  const selectedOfficeEntry = useMemo(
    () => filteredSortedOffices.find((entry) => entry.office.id === selectedOfficeId) || null,
    [filteredSortedOffices, selectedOfficeId]
  );

  const selectedOfficeNavLinks = useMemo(() => {
    if (!selectedOfficeEntry) return null;
    return buildGoogleMapsLinks({
      verified: selectedOfficeEntry.isVerified,
      locationVerified: selectedOfficeEntry.isLocationVerified,
      lat: selectedOfficeEntry.lat,
      lng: selectedOfficeEntry.lng,
      title: selectedOfficeEntry.office.nameEn,
      address: selectedOfficeEntry.office.address,
      talukName: selectedOfficeEntry.taluk?.nameEn,
      districtName: selectedOfficeEntry.district?.nameEn,
      originCoords: userCoords,
    });
  }, [selectedOfficeEntry, userCoords]);

  const officePins: OfficeMapPin[] = useMemo(
    () =>
      filteredSortedOffices
        .filter((entry) => entry.isLocationVerified && entry.hasValidCoords)
        .map(({ office: o, district, taluk, lat, lng, distanceKm, isVerified }) => {
          const districtLabel = district ? localizedName(lang, district) : '';
          const talukLabel = taluk ? localizedName(lang, taluk) : '';
          const locationLabel = [districtLabel, talukLabel].filter(Boolean).join(' · ');
          const detailParts = [o.officeCode];
          if (o.contactPhone) {
            detailParts.push(`${tr(lang, 'Tel:', 'ದೂರವಾಣಿ:')} ${o.contactPhone}`);
          }
          if (distanceKm !== null) {
            detailParts.push(`${distanceKm} ${tr(lang, 'km', 'ಕಿ.ಮೀ')}`);
          }
          return {
            id: o.id,
            lat,
            lng,
            title: localizedName(lang, o),
            officeType: o.officeType,
            locationLabel: locationLabel || undefined,
            address: o.address || undefined,
            verificationStatus: isVerified
              ? tr(
                  lang,
                  'Office Verified · Official Karnataka ULB',
                  'ಕಚೇರಿ ಪರಿಶೀಲಿತ · ಅಧಿಕೃತ ಕರ್ನಾಟಕ ನಗರ ಸ್ಥಳೀಯ ಸಂಸ್ಥೆ'
                )
              : tr(
                  lang,
                  'Office Pending Verification',
                  'ಕಚೇರಿ ಪರಿಶೀಲನೆ ಬಾಕಿ ಇದೆ'
                ),
            locationVerificationStatus: tr(
              lang,
              'GPS Location Verified',
              'GPS ಸ್ಥಳ ಪರಿಶೀಲಿತ'
            ),
            sourceUrl: o.sourceUrl || null,
            locationSourceUrl: o.locationSourceUrl || null,
            details: detailParts.join(' · '),
            services: activeServiceNames,
            verified: true,
            color: isVerified ? 'navy' : 'amber',
          };
        }),
    [filteredSortedOffices, lang, activeServiceNames]
  );

  // Smoothly focus map on selected district/taluk area when no verified GPS pins exist in the current filter (never places fake pins)
  const officeRegionFocus: RegionFocusTarget | null = useMemo(() => {
    if (officePins.length > 0) return null;
    if (
      selectedDistrictObj &&
      hasValidCoordinates(selectedDistrictObj.latitude, selectedDistrictObj.longitude)
    ) {
      return {
        lat: parseCoordinate(selectedDistrictObj.latitude),
        lng: parseCoordinate(selectedDistrictObj.longitude),
        zoom: officeTalukId ? 11 : 10,
        key: `dist-${selectedDistrictObj.id}-tal-${officeTalukId || 'all'}`,
      };
    }
    return null;
  }, [officePins.length, selectedDistrictObj, officeTalukId]);

  const handleResetOfficeFilters = () => {
    setOfficeSearch('');
    setOfficeDistrictId('');
    setOfficeTalukId('');
    setOfficeTypeFilter('');
    setSelectedOfficeId(null);
    setOfficeMapFocus(null);
  };

  const handleSelectOfficeRecord = (entry: (typeof filteredSortedOffices)[number]) => {
    setSelectedOfficeId(entry.office.id);
    if (entry.isLocationVerified && entry.hasValidCoords) {
      setOfficeMapFocus([entry.lat, entry.lng]);
      setOfficeFocusNonce((n) => n + 1);
    } else {
      setOfficeMapFocus(null);
    }
  };

  const complaintPins: OfficeMapPin[] = (data?.complaints || [])
    .filter((c) => c.latitude != null && c.longitude != null)
    .map((c) => ({
      id: c.id,
      lat: c.latitude!,
      lng: c.longitude!,
      title: `${c.trackingNumber} (${translateCategory(lang, c.category)})`,
      subtitle: `${c.locationText} · ${tr(lang, 'Status:', 'ಸ್ಥಿತಿ:')} ${translateStatus(lang, c.status)}`,
      color: c.status === 'verified_approved' || c.status === 'resolved' ? 'green' : 'amber',
    }));

  const citizenTabLabel = (tabId: string | null): string | null => {
    if (!tabId) return null;
    const labels: Record<string, string> = {
      overview: tr(lang, 'Citizen Dashboard', 'ನಾಗರಿಕ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್'),
      book: t(lang, 'navBookService'),
      queue: t(lang, 'navLiveQueue'),
      complaints: tr(lang, 'Civic Issue Reporting', 'ನಾಗರಿಕ ಸಮಸ್ಯೆ ವರದಿ'),
      rewards: t(lang, 'navRewards'),
      offices: tr(lang, 'Office Locator', 'ಕಚೇರಿ ಹುಡುಕಾಟ'),
      find_office: tr(lang, 'Find Office & Documents', 'ಕಚೇರಿ ಮತ್ತು ದಾಖಲೆಗಳು'),
      reminders: tr(lang, 'Reminders', 'ಜ್ಞಾಪನೆಗಳು'),
      notifications: t(lang, 'navNotifications'),
      smart_tools: tr(lang, 'Tracking & Feedback', 'ಟ್ರ್ಯಾಕಿಂಗ್ ಮತ್ತು ಪ್ರತಿಕ್ರಿಯೆ'),
      profile: tr(lang, 'My Profile', 'ನನ್ನ ಪ್ರೊಫೈಲ್'),
      citizen_category: tr(lang, 'Citizen Category', 'ನಾಗರಿಕರ ವರ್ಗ'),
      holidays: tr(lang, 'Public Holidays', 'ಸಾರ್ವಜನಿಕ ರಜಾದಿನಗಳು'),
      my_appointments: tr(lang, 'My Appointments', 'ನನ್ನ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್‌ಗಳು'),
      downloads: tr(lang, 'Download Centre', 'ಡೌನ್‌ಲೋಡ್ ಕೇಂದ್ರ'),
      help: tr(lang, 'Help & Support', 'ಸಹಾಯ ಮತ್ತು ಬೆಂಬಲ'),
    };
    return labels[tabId] || tabId;
  };

  const hasInnerFindOfficeStep = activeTab === 'find_office' && Boolean(findOfficeSubStepLabel);
  const canGoBack = hasInnerFindOfficeStep || tabHistory.canGoBack || activeTab !== 'overview';
  const handleCitizenBack = () => {
    if (activeTab === 'find_office' && findOfficeStepBackRef.current?.()) {
      return;
    }
    if (tabHistory.canGoBack) {
      tabHistory.goBack();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (activeTab !== 'overview') {
      tabHistory.goBack('overview');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <CitizenPortalShell
      topNavItems={topNavItems}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      onOpenLiveDisplay={onOpenLiveDisplay}
      unreadNotifications={unreadCount}
      unreadReminders={unreadReminderBadge}
      canGoBack={canGoBack}
      onGoBack={handleCitizenBack}
      currentPageLabel={
        hasInnerFindOfficeStep
          ? `${citizenTabLabel(activeTab)} · ${findOfficeSubStepLabel}`
          : citizenTabLabel(activeTab) || undefined
      }
      previousPageLabel={
        hasInnerFindOfficeStep
          ? tr(lang, 'Previous Step', 'ಹಿಂದಿನ ಹಂತ')
          : citizenTabLabel(tabHistory.previous) || (activeTab !== 'overview' ? citizenTabLabel('overview') : null)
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
        <div className="portal-alert mb-4 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="font-semibold underline shrink-0 cursor-pointer"
          >
            {tr(lang, 'Dismiss', 'ಮುಚ್ಚಿ')}
          </button>
        </div>
      )}
      {banner && (
        <div className="portal-alert mb-4 p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300 flex items-center justify-between gap-3">
          <span>{banner}</span>
          <button type="button" onClick={() => setBanner(null)} className="font-semibold underline shrink-0 cursor-pointer">
            {tr(lang, 'Dismiss', 'ಮುಚ್ಚಿ')}
          </button>
        </div>
      )}
      {liveToast && (
        <div
          role="status"
          className="portal-alert mb-4 p-4 rounded-xl bg-[#0B3B85] text-white border border-blue-400/50 shadow-md flex items-start justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <Bell className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
            <div>
              <p className="text-xs font-bold text-amber-300">{liveToast.title}</p>
              <p className="text-xs text-blue-50 mt-0.5">{liveToast.message}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setLiveToast(null)}
            className="text-blue-200 hover:text-white cursor-pointer"
            aria-label={tr(lang, 'Close notification', 'ಅಧಿಸೂಚನೆ ಮುಚ್ಚಿ')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* TAB 1: OVERVIEW (REDESIGNED KARNATAKA CITIZEN PORTAL DASHBOARD) */}
      {activeTab === 'overview' && (
        <CitizenOverviewSections
          lang={lang}
          user={user}
          data={data}
          loading={loading}
          referenceData={referenceData}
          socketConnected={socketConnected}
          bookDeptId={bookDeptId}
          bookServiceId={bookServiceId}
          onChangeDept={(deptId) => {
            setBookDeptId(deptId);
            setBookServiceId('');
            setAllDocsConfirmed(false);
          }}
          onChangeService={(serviceId) => {
            setBookServiceId(serviceId);
            setAllDocsConfirmed(false);
          }}
          onNavigateTab={setActiveTab}
          onOpenReceiptModal={setReceiptModal}
          onUploadPreBookingDoc={handleUploadPreBookingDoc}
          onDeletePreBookingDoc={handleDeletePreBookingDoc}
          onUploadApptDoc={handleUploadDoc}
          onDownloadDocument={handleDownloadDocument}
          onPreviewDocument={handlePreviewDocument}
          onCancelAppointment={handleCancelAppointment}
          onMarkSingleNotificationRead={handleMarkSingleNotificationRead}
          onFocusOfficeInLocator={handleFocusOfficeInLocator}
          uploadingDraftDocId={uploadingDraftDocId}
          uploadingForAppt={uploadingForAppt}
          uploadProgress={uploadProgress}
          docUploadFeedbackMap={docUploadFeedbackMap}
          onRefresh={loadData}
        />
      )}

      {/* TAB 2: MUNICIPAL SERVICE BOOKING & MANDATORY DOCUMENT CHECKLIST */}
      {activeTab === 'book' && (
        <form onSubmit={handleBookAppointment} className="space-y-6">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              {t(lang, 'navBookService')}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {tr(
                lang,
                'Select your Karnataka district, municipal office, department, and service. Confirm all required documents before generating your token.',
                'ನಿಮ್ಮ ಕರ್ನಾಟಕ ಜಿಲ್ಲೆ, ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿ, ಇಲಾಖೆ ಮತ್ತು ಸೇವೆಯನ್ನು ಆಯ್ಕೆಮಾಡಿ. ಟೋಕನ್ ಪಡೆಯುವ ಮೊದಲು ಅಗತ್ಯ ದಾಖಲೆಗಳನ್ನು ದೃಢೀಕರಿಸಿ.'
              )}
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-5">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {tr(lang, '01. Location & Municipal Service Selection', '01. ಸ್ಥಳ ಮತ್ತು ನಗರ ಪಾಲಿಕೆ ಸೇವೆ ಆಯ್ಕೆ')}
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {tr(lang, '1. Karnataka District', '1. ಕರ್ನಾಟಕ ಜಿಲ್ಲೆ')}
                </label>
                <SearchableLocationSelect
                  kind="district"
                  lang={lang}
                  required
                  value={bookDistrictId}
                  onChange={(nextVal) => {
                    setBookDistrictId(nextVal);
                    setBookTalukId('');
                    setBookOfficeId('');
                  }}
                  emptyOption={{
                    value: '',
                    label: tr(lang, 'Select District (31 Official)', 'ಜಿಲ್ಲೆ ಆಯ್ಕೆಮಾಡಿ (31 ಅಧಿಕೃತ)'),
                  }}
                  options={(referenceData?.districts || []).map((d) => ({
                    value: String(d.id),
                    label: localizedName(lang, d),
                    searchText: buildLocationSearchText(d),
                  }))}
                  ariaLabel={tr(lang, '1. Karnataka District', '1. ಕರ್ನಾಟಕ ಜಿಲ್ಲೆ')}
                  className="portal-input w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {tr(lang, '2. Taluk', '2. ತಾಲೂಕು')}
                </label>
                <SearchableLocationSelect
                  kind="taluk"
                  lang={lang}
                  required
                  value={bookTalukId}
                  onChange={(nextVal) => {
                    setBookTalukId(nextVal);
                    setBookOfficeId('');
                  }}
                  disabled={!bookDistrictId}
                  emptyOption={{ value: '', label: tr(lang, 'Select Taluk', 'ತಾಲೂಕು ಆಯ್ಕೆಮಾಡಿ') }}
                  options={filteredBookTaluks.map((tk) => ({
                    value: String(tk.id),
                    label: localizedName(lang, tk),
                    searchText: buildLocationSearchText(tk),
                  }))}
                  ariaLabel={tr(lang, '2. Taluk', '2. ತಾಲೂಕು')}
                  className="portal-input w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-50"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {tr(lang, '3. Municipal Office', '3. ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿ')}
                </label>
                <select
                  required
                  value={bookOfficeId}
                  onChange={(e) => setBookOfficeId(e.target.value)}
                  className="portal-input w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="">
                    {tr(lang, 'Select Municipal Corporation Office', 'ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿ ಆಯ್ಕೆಮಾಡಿ')}
                  </option>
                  {filteredBookOffices.map((o) => (
                    <option key={o.id} value={o.id}>
                      {localizedName(lang, o)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {tr(lang, '4. Municipal Department', '4. ನಗರ ಪಾಲಿಕೆ ಇಲಾಖೆ')}
                </label>
                <select
                  required
                  value={bookDeptId}
                  onChange={(e) => {
                    setBookDeptId(e.target.value);
                    setBookServiceId('');
                    setAllDocsConfirmed(false);
                  }}
                  className="portal-input w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="">{tr(lang, 'Select Department', 'ಇಲಾಖೆ ಆಯ್ಕೆಮಾಡಿ')}</option>
                  {(referenceData?.departments || []).map((d) => (
                    <option key={d.id} value={d.id}>
                      {localizedName(lang, d)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {tr(lang, '5. Required Municipal Service', '5. ಅಗತ್ಯವಿರುವ ನಗರ ಪಾಲಿಕೆ ಸೇವೆ')}
                </label>
                <select
                  required
                  value={bookServiceId}
                  onChange={(e) => {
                    setBookServiceId(e.target.value);
                    setAllDocsConfirmed(false);
                  }}
                  disabled={!bookDeptId}
                  className="portal-input w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-50"
                >
                  <option value="">{tr(lang, 'Select Service', 'ಸೇವೆ ಆಯ್ಕೆಮಾಡಿ')}</option>
                  {filteredBookServices.map((s) => (
                    <option key={s.id} value={s.id}>
                      {localizedName(lang, s)} (~{s.estimatedMinutes} {tr(lang, 'min', 'ನಿಮಿಷ')})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Mandatory Document Checklist & Pre-Booking Upload */}
          {selectedService && (
            <div className="portal-fade-in bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {tr(lang, '02. Required Documents — Upload & Verification —', '02. ಅಗತ್ಯ ದಾಖಲೆಗಳು — ಅಪ್‌ಲೋಡ್ ಮತ್ತು ಪರಿಶೀಲನೆ —')}{' '}
                    {localizedName(lang, selectedService)}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {lang === 'kn' ? selectedService.descriptionKn : selectedService.descriptionEn}
                  </p>
                </div>
                <div className="text-right text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                  <p>
                    {tr(lang, 'Indicative Fee: INR', 'ಅಂದಾಜು ಶುಲ್ಕ: ₹')} {selectedService.feeInr}
                  </p>
                  <p className="text-[11px] text-amber-700 dark:text-amber-400">{selectedService.feeNote}</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  {tr(
                    lang,
                    `Mandatory Documents Verified: ${serviceDocUploadSummary.uploadedMandatory} / ${serviceDocUploadSummary.totalMandatory}`,
                    `ಪರಿಶೀಲಿಸಲಾದ ಕಡ್ಡಾಯ ದಾಖಲೆಗಳು: ${serviceDocUploadSummary.uploadedMandatory} / ${serviceDocUploadSummary.totalMandatory}`
                  )}
                </span>
                <span className="text-slate-500">
                  {tr(
                    lang,
                    'Supported formats: PDF, JPG, PNG, WebP (max 5 MB each · automatic duplicate protection)',
                    'ಬೆಂಬಲಿತ ಫಾರ್ಮ್ಯಾಟ್‌ಗಳು: PDF, JPG, PNG, WebP (ಪ್ರತಿ ಫೈಲ್ ಗರಿಷ್ಠ 5 MB · ಸ್ವಯಂಚಾಲಿತ ನಕಲಿ ತಡೆ)'
                  )}
                </span>
              </div>

              {serviceDocUploadSummary.blockingReason && (
                <div className="rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" />
                  <span className="font-medium">{serviceDocUploadSummary.blockingReason}</span>
                </div>
              )}

              <ol className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-b border-slate-200 dark:border-slate-800">
                {selectedService.documents.map((doc, idx) => {
                  const uploaded = uploadedDraftByDocId[doc.id];
                  const feedback = docUploadFeedbackMap[doc.id];
                  const effectiveStatus =
                    feedback?.status === 'pending' ||
                    feedback?.status === 'rejected' ||
                    feedback?.status === 'duplicate_detected'
                      ? feedback.status
                      : uploaded?.verificationStatus || null;
                  const isBusy = uploadingDraftDocId === doc.id;
                  return (
                    <li
                      key={doc.id}
                      className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm px-2"
                    >
                      <div className="flex items-start gap-3 flex-1 min-w-0">
                        <span className="w-6 h-6 rounded-full bg-[#0B2545] text-white text-xs font-mono font-bold flex items-center justify-center shrink-0 mt-0.5">
                          {idx + 1}
                        </span>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-medium text-slate-900 dark:text-slate-100">
                              {lang === 'kn' ? doc.documentNameKn : doc.documentNameEn}
                              <span
                                className={`ml-2 text-xs font-medium ${
                                  doc.isMandatory ? 'text-rose-700 dark:text-rose-400' : 'text-slate-500'
                                }`}
                              >
                                · {doc.isMandatory ? tr(lang, 'Mandatory', 'ಕಡ್ಡಾಯ') : tr(lang, 'Optional if applicable', 'ಅನ್ವಯಿಸಿದರೆ ಐಚ್ಛಿಕ')}
                              </span>
                            </p>
                            {effectiveStatus && (
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10.5px] font-bold uppercase tracking-wide ${
                                  effectiveStatus === 'verified'
                                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                    : effectiveStatus === 'pending'
                                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                      : 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300'
                                }`}
                              >
                                {translateStatus(lang, effectiveStatus)}
                              </span>
                            )}
                          </div>
                          {uploaded ? (
                            <p className="text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{uploaded.originalName}</span>
                              {uploaded.imageWidth && uploaded.imageHeight && (
                                <span className="text-[10.5px] text-slate-500 font-mono">
                                  ({uploaded.imageWidth}×{uploaded.imageHeight}px)
                                </span>
                              )}
                            </p>
                          ) : (
                            <p className="text-xs text-slate-500">
                              {doc.isMandatory
                                ? tr(lang, 'Required before completing booking', 'ಬುಕಿಂಗ್ ಪೂರ್ಣಗೊಳಿಸುವ ಮೊದಲು ಕಡ್ಡಾಯ')
                                : tr(lang, 'Optional supporting document', 'ಐಚ್ಛಿಕ ಪೂರಕ ದಾಖಲೆ')}
                            </p>
                          )}
                          {feedback && (feedback.status === 'rejected' || feedback.status === 'duplicate_detected') && (
                            <div className="rounded-md bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 px-2.5 py-1.5 text-xs text-red-800 dark:text-red-200 flex items-start gap-1.5">
                              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
                              <span className="font-medium">{feedback.message}</span>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {uploaded && (
                          <>
                            <button
                              type="button"
                              onClick={() => handlePreviewDocument(uploaded.id, uploaded.originalName)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>{tr(lang, 'Preview', 'ನೋಡಿ')}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownloadDocument(uploaded.id, uploaded.originalName)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>{tr(lang, 'Download', 'ಡೌನ್‌ಲೋಡ್')}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeletePreBookingDoc(uploaded.id, doc.id)}
                              className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium rounded-md text-red-700 dark:text-red-400 border border-red-200 dark:border-red-900 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                              aria-label={tr(lang, 'Remove uploaded document', 'ಅಪ್‌ಲೋಡ್ ಮಾಡಿದ ದಾಖಲೆ ತೆಗೆದುಹಾಕಿ')}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                        <label
                          className={`portal-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md text-white ${
                            isBusy
                              ? 'bg-slate-400 cursor-not-allowed'
                              : 'bg-[#0B2545] hover:bg-[#13315C] cursor-pointer'
                          }`}
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>
                            {isBusy
                              ? tr(lang, 'Verifying...', 'ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ...')
                              : feedback && (feedback.status === 'rejected' || feedback.status === 'duplicate_detected')
                                ? tr(lang, 'Upload Different File', 'ಬೇರೆ ಫೈಲ್ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ')
                                : uploaded
                                  ? tr(lang, 'Replace File', 'ಫೈಲ್ ಬದಲಿಸಿ')
                                  : tr(lang, 'Upload File', 'ಫೈಲ್ ಅಪ್‌ಲೋಡ್')}
                          </span>
                          <input
                            type="file"
                            accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
                            disabled={isBusy}
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) handleUploadPreBookingDoc(doc.id, f);
                              e.target.value = '';
                            }}
                          />
                        </label>
                      </div>
                    </li>
                  );
                })}
              </ol>

              <label className="flex items-start gap-3 p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={allDocsConfirmed}
                  onChange={(e) => setAllDocsConfirmed(e.target.checked)}
                  className="mt-0.5 rounded"
                />
                <span className="text-slate-800 dark:text-slate-200 font-medium">
                  {tr(
                    lang,
                    'I confirm that all uploaded documents are genuine and I will also bring the original documents to the municipal office counter.',
                    'ಅಪ್‌ಲೋಡ್ ಮಾಡಿದ ಎಲ್ಲಾ ದಾಖಲೆಗಳು ನೈಜವಾಗಿವೆ ಮತ್ತು ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿ ಕೌಂಟರ್‌ಗೆ ಮೂಲ ದಾಖಲೆಗಳನ್ನು ತರುತ್ತೇನೆ ಎಂದು ದೃಢೀಕರಿಸುತ್ತೇನೆ.'
                  )}
                </span>
              </label>

              {data?.rewards.priorityEligible && (
                <div className="flex items-start gap-3 p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs">
                  <Info className="w-4 h-4 text-emerald-700 dark:text-emerald-300 shrink-0 mt-0.5" />
                  <span className="text-emerald-900 dark:text-emerald-200">
                    {lang === 'kn'
                      ? `ನಿಮ್ಮಲ್ಲಿ ${data.rewards.totalPoints} ಬಹುಮಾನ ಅಂಕಗಳು ಲಭ್ಯವಿವೆ. ಅರ್ಜಿ ಸಲ್ಲಿಸಿದ ನಂತರ ಅಧಿಕೃತ ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ ಅಥವಾ ಆಡಳಿತಾಧಿಕಾರಿ ನಿಮ್ಮ ಅಂಕಗಳನ್ನು ಬಳಸಿ ಈ ಅರ್ಜಿಗೆ ಪ್ರಥಮ ಅಥವಾ ದ್ವಿತೀಯ ಆದ್ಯತೆ ನೀಡಬಹುದು.`
                      : `You have ${data.rewards.totalPoints} available reward points. After submitting this application, an authorized Municipal Officer or Administrator can apply your reward points to grant Second Priority (${data.rewardPriorityConfig?.secondPriorityPoints ?? 50} pts) or First Priority (${data.rewardPriorityConfig?.firstPriorityPoints ?? 100} pts).`}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Date & Smart Holiday-Aware Slot Picker */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {tr(lang, '03. Appointment Date & Smart Time Slot', '03. ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ದಿನಾಂಕ ಮತ್ತು ಸ್ಮಾರ್ಟ್ ಸಮಯದ ಸ್ಲಾಟ್')}
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {tr(lang, '6. Appointment Date', '6. ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ದಿನಾಂಕ')}
                </label>
                <input
                  type="date"
                  required
                  min={new Date().toISOString().slice(0, 10)}
                  value={bookDate}
                  onChange={(e) => setBookDate(e.target.value)}
                  className="portal-input w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div className="md:col-span-2 text-xs text-slate-500 dark:text-slate-400">
                {tr(
                  lang,
                  'Weekly holidays (Sundays) and Karnataka State/Office Holidays are automatically enforced. Reminders are scheduled 1 day prior to your appointment.',
                  'ವಾರದ ರಜೆಗಳು (ಭಾನುವಾರ) ಮತ್ತು ಕರ್ನಾಟಕ ರಾಜ್ಯ/ಕಚೇರಿ ರಜೆಗಳನ್ನು ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಅನ್ವಯಿಸಲಾಗುತ್ತದೆ. ನಿಮ್ಮ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್‌ಗಿಂತ 1 ದಿನ ಮುಂಚಿತವಾಗಿ ಜ್ಞಾಪನೆ ಕಳುಹಿಸಲಾಗುತ್ತದೆ.'
                )}
              </div>
            </div>

            {slotInfo?.isHoliday ? (
              <div className="portal-alert p-4 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
                {lang === 'kn'
                  ? `${bookDate} ರಂದು ಬುಕಿಂಗ್ ಲಭ್ಯವಿಲ್ಲ: ${slotInfo.holidayReason}. ದಯವಿಟ್ಟು ಬೇರೆ ಕಾರ್ಯದಿನವನ್ನು ಆಯ್ಕೆಮಾಡಿ.`
                  : `Bookings are unavailable on ${bookDate}: ${slotInfo.holidayReason}. Please select another working day.`}
              </div>
            ) : slotInfo && slotInfo.slots.length > 0 ? (
              <div>
                <p className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
                  {tr(lang, '7. Available Appointment Slots', '7. ಲಭ್ಯವಿರುವ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಸ್ಲಾಟ್‌ಗಳು')}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {slotInfo.slots.map((slot) => (
                    <button
                      key={slot.id}
                      type="button"
                      disabled={slot.isFull}
                      onClick={() => setBookSlotId(String(slot.id))}
                      className={`portal-card p-3.5 rounded-lg border text-left transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                        bookSlotId === String(slot.id)
                          ? 'border-[#0B2545] bg-[#0B2545] text-white'
                          : 'border-slate-200 dark:border-slate-700 hover:border-slate-400 bg-white dark:bg-slate-950'
                      }`}
                    >
                      <p className="text-xs font-semibold font-mono tabular-nums">{slot.slotLabel}</p>
                      <p
                        className={`text-[11px] mt-1 font-mono tabular-nums ${
                          bookSlotId === String(slot.id) ? 'text-slate-200' : 'text-slate-500'
                        }`}
                      >
                        {slot.isFull
                          ? tr(lang, 'Slot Full', 'ಸ್ಲಾಟ್ ಭರ್ತಿಯಾಗಿದೆ')
                          : lang === 'kn'
                          ? `${slot.maxCapacity} ರಲ್ಲಿ ${slot.available} ಟೋಕನ್‌ಗಳು ಲಭ್ಯ`
                          : `${slot.available} of ${slot.maxCapacity} tokens left`}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                {tr(
                  lang,
                  'Select a municipal office and date to inspect available slots.',
                  'ಲಭ್ಯವಿರುವ ಸ್ಲಾಟ್‌ಗಳನ್ನು ನೋಡಲು ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿ ಮತ್ತು ದಿನಾಂಕವನ್ನು ಆಯ್ಕೆಮಾಡಿ.'
                )}
              </p>
            )}

            <div className="pt-2">
              <label
                htmlFor="citizen-application-details"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                {tr(
                  lang,
                  '8. Application Details / Additional Notes (Optional)',
                  '8. ಅರ್ಜಿ ವಿವರಗಳು / ಹೆಚ್ಚುವರಿ ಟಿಪ್ಪಣಿಗಳು (ಐಚ್ಛಿಕ)'
                )}
              </label>
              <textarea
                id="citizen-application-details"
                rows={3}
                maxLength={1000}
                value={bookApplicationDetails}
                onChange={(e) => setBookApplicationDetails(e.target.value)}
                placeholder={tr(
                  lang,
                  'Enter any relevant property ID, certificate purpose, or remarks for the municipal officer (optional)...',
                  'ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿಗಾಗಿ ಸಂಬಂಧಿತ ಆಸ್ತಿ ಸಂಖ್ಯೆ, ಪ್ರಮಾಣಪತ್ರದ ಉದ್ದೇಶ ಅಥವಾ ಟಿಪ್ಪಣಿಗಳನ್ನು ನಮೂದಿಸಿ (ಐಚ್ಛಿಕ)...'
                )}
                className="portal-input w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 resize-y"
              />
              <p className="text-[11px] text-slate-400 mt-1 text-right font-mono tabular-nums">
                {bookApplicationDetails.length} / 1000
              </p>
            </div>

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {mandatoryDocsChecked
                  ? tr(
                      lang,
                      'All mandatory documents uploaded & confirmed. Click "Submit Application" to review your details before final registration.',
                      'ಎಲ್ಲಾ ಕಡ್ಡಾಯ ದಾಖಲೆಗಳನ್ನು ಅಪ್‌ಲೋಡ್ ಮತ್ತು ದೃಢೀಕರಿಸಲಾಗಿದೆ. ಅಂತಿಮ ನೋಂದಣಿಗೂ ಮುನ್ನ ವಿವರಗಳನ್ನು ಪರಿಶೀಲಿಸಲು "ಅರ್ಜಿ ಸಲ್ಲಿಸಿ" ಕ್ಲಿಕ್ ಮಾಡಿ.'
                    )
                  : tr(
                      lang,
                      'Upload all mandatory documents above and check the confirmation box before submitting your application.',
                      'ಅರ್ಜಿ ಸಲ್ಲಿಸುವ ಮೊದಲು ಮೇಲಿನ ಎಲ್ಲಾ ಕಡ್ಡಾಯ ದಾಖಲೆಗಳನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ ಮತ್ತು ದೃಢೀಕರಣ ಪೆಟ್ಟಿಗೆಯನ್ನು ಗುರುತಿಸಿ.'
                    )}
              </p>
              <button
                type="submit"
                disabled={submittingBook || !mandatoryDocsChecked || !bookSlotId}
                className="portal-btn px-6 py-2.5 text-sm font-semibold rounded-lg bg-[#0B2545] hover:bg-[#13315C] text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2545] focus-visible:ring-offset-2 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                {submittingBook
                  ? tr(lang, 'Submitting Application...', 'ಅರ್ಜಿ ಸಲ್ಲಿಸಲಾಗುತ್ತಿದೆ...')
                  : tr(lang, 'Submit Application', 'ಅರ್ಜಿ ಸಲ್ಲಿಸಿ')}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* TAB 3: REAL-TIME QUEUE TRACKING & WAITING HALL DISPLAY */}
      {activeTab === 'queue' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                {tr(lang, 'Live Queue & Waiting Hall Display', 'ನೇರ ಸರತಿ ಮತ್ತು ನಿರೀಕ್ಷಣಾ ಸಭಾಂಗಣ ಪ್ರದರ್ಶನ')}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {tr(
                  lang,
                  'Updates automatically without refreshing when counters advance. In-app alerts trigger as your token approaches.',
                  'ಕೌಂಟರ್ ಮುಂದುವರಿದಂತೆ ಪುಟ ರಿಫ್ರೆಶ್ ಮಾಡದೆ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ನವೀಕರಣಗೊಳ್ಳುತ್ತದೆ. ನಿಮ್ಮ ಟೋಕನ್ ಹತ್ತಿರವಾದಾಗ ತಕ್ಷಣ ಎಚ್ಚರಿಕೆ ಬರುತ್ತದೆ.'
                )}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onOpenLiveDisplay}
                className="portal-btn inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#0B2545] hover:bg-[#13315C] text-white cursor-pointer"
              >
                <Monitor className="w-3.5 h-3.5" />
                <span>{tr(lang, 'Full Waiting Hall Screen', 'ಪೂರ್ಣ ನಿರೀಕ್ಷಣಾ ಪರದೆ')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  loadData();
                  loadHallBoard();
                }}
                className="portal-btn inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{tr(lang, 'Sync Now', 'ಈಗ ಸಿಂಕ್ ಮಾಡಿ')}</span>
              </button>
            </div>
          </div>

          {!data?.liveQueue ? (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center">
              <Clock className="w-9 h-9 text-slate-400 mx-auto mb-2.5" />
              <p className="text-base font-semibold text-slate-800 dark:text-slate-200">
                {tr(lang, 'No Active Queue Token Today', 'ಇಂದು ಯಾವುದೇ ಸಕ್ರಿಯ ಸರತಿ ಟೋಕನ್ ಇಲ್ಲ')}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {tr(
                  lang,
                  'Book a municipal service token to track your personal position, or monitor the live Waiting Hall Display below.',
                  'ನಿಮ್ಮ ವೈಯಕ್ತಿಕ ಸ್ಥಾನವನ್ನು ಟ್ರ್ಯಾಕ್ ಮಾಡಲು ಟೋಕನ್ ಬುಕ್ ಮಾಡಿ ಅಥವಾ ಕೆಳಗಿನ ನೇರ ನಿರೀಕ್ಷಣಾ ಸಭಾಂಗಣ ಪ್ರದರ್ಶನವನ್ನು ವೀಕ್ಷಿಸಿ.'
                )}
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('book')}
                className="portal-btn mt-4 px-5 py-2 text-xs font-semibold rounded-lg bg-[#0B2545] text-white cursor-pointer"
              >
                {tr(lang, 'Book Service Token', 'ಸೇವಾ ಟೋಕನ್ ಬುಕ್ ಮಾಡಿ')}
              </button>
            </div>
          ) : (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-6">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {tr(lang, 'Your Active Token Number', 'ನಿಮ್ಮ ಸಕ್ರಿಯ ಟೋಕನ್ ಸಂಖ್ಯೆ')}
                  </p>
                  <p className="text-4xl font-mono font-bold text-[#0B2545] dark:text-white tracking-wider tabular-nums mt-1">
                    {data.liveQueue.tokenNumber}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                    {data.liveQueue.serviceNameEn} ·{' '}
                    {lang === 'kn' ? data.liveQueue.officeNameKn : data.liveQueue.officeNameEn}
                  </p>
                </div>
                <div className="text-left md:text-right">
                  <p className="text-xs text-slate-500">{tr(lang, 'Current Status', 'ಪ್ರಸ್ತುತ ಸ್ಥಿತಿ')}</p>
                  <p
                    className={`text-xl font-bold mt-1 ${
                      data.liveQueue.status === 'serving' || data.liveQueue.status === 'called'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {translateStatus(lang, data.liveQueue.status)}
                  </p>
                  <p className="text-xs font-mono text-slate-500 mt-1">
                    {data.liveQueue.tokenDate} · {data.liveQueue.reportingTime}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="portal-card p-4 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
                  <p className="text-xs text-slate-500">{tr(lang, 'Currently Serving', 'ಈಗ ಸೇವೆಯಲ್ಲಿ')}</p>
                  <p className="text-xl font-mono font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                    {data.liveQueue.currentlyServingToken || tr(lang, 'Awaiting Call', 'ಕರೆಗಾಗಿ ಕಾಯುತ್ತಿದೆ')}
                  </p>
                </div>
                <div className="portal-card p-4 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
                  <p className="text-xs text-slate-500">{tr(lang, 'Next Token', 'ಮುಂದಿನ ಟೋಕನ್')}</p>
                  <p className="text-xl font-mono font-bold text-[#0B2545] dark:text-sky-300 mt-1 tabular-nums">
                    {data.liveQueue.nextTokenNumber || '—'}
                  </p>
                </div>
                <div className="portal-card p-4 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
                  <p className="text-xs text-slate-500">{tr(lang, 'Total Citizens Waiting', 'ಒಟ್ಟು ಕಾಯುತ್ತಿರುವ ನಾಗರಿಕರು')}</p>
                  <p className="text-xl font-mono font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                    <AnimatedCounter value={data.liveQueue.totalWaiting ?? 0} />
                  </p>
                </div>
                <div className="portal-card p-4 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
                  <p className="text-xs text-slate-500">{tr(lang, 'Your Queue Position', 'ನಿಮ್ಮ ಸರತಿ ಸ್ಥಾನ')}</p>
                  <p className="text-xl font-mono font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                    {data.liveQueue.citizenPosition
                      ? `#${data.liveQueue.citizenPosition}`
                      : data.liveQueue.status === 'called' || data.liveQueue.status === 'serving'
                        ? tr(lang, 'Now Serving', 'ಈಗ ಸೇವೆಯಲ್ಲಿ')
                        : '—'}
                  </p>
                </div>
                <div className="portal-card p-4 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
                  <p className="text-xs text-slate-500">{tr(lang, 'Estimated Wait', 'ಅಂದಾಜು ಕಾಯುವಿಕೆ')}</p>
                  <p className="text-xl font-mono font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                    ~<AnimatedCounter value={data.liveQueue.estimatedWaitMinutes} /> {tr(lang, 'mins', 'ನಿಮಿಷ')}
                  </p>
                </div>
                <div className="portal-card p-4 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
                  <p className="text-xs text-slate-500">{tr(lang, 'Assigned Counter', 'ನಿಯೋಜಿತ ಕೌಂಟರ್')}</p>
                  <p className="text-xl font-mono font-bold text-slate-900 dark:text-white mt-1">
                    {data.liveQueue.assignedCounter || tr(lang, 'Pending Call', 'ಕರೆ ಬಾಕಿ ಇದೆ')}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Live Waiting Hall Display Board Widget */}
          <div className="bg-slate-900 text-slate-100 rounded-xl border border-slate-800 p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <Monitor className="w-5 h-5 text-amber-400" />
                <div>
                  <h2 className="text-sm font-bold text-white">
                    {tr(lang, 'Live Waiting Hall Token Board', 'ನೇರ ನಿರೀಕ್ಷಣಾ ಸಭಾಂಗಣ ಟೋಕನ್ ಬೋರ್ಡ್')}
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    {tr(lang, 'Real-time office queue status · Auto-updates via live connection', 'ನೈಜ-ಸಮಯದ ಕಚೇರಿ ಸರತಿ ಸ್ಥಿತಿ · ಸ್ವಯಂಚಾಲಿತವಾಗಿ ನವೀಕರಣಗೊಳ್ಳುತ್ತದೆ')}
                  </p>
                </div>
              </div>
              <select
                value={hallOfficeId}
                onChange={(e) => setHallOfficeId(Number(e.target.value))}
                className="px-3 py-1.5 text-xs rounded-md bg-slate-950 border border-slate-700 text-white"
              >
                {(referenceData?.offices || []).map((o) => (
                  <option key={o.id} value={o.id}>
                    {localizedName(lang, o)}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-4 rounded-lg bg-slate-950 border border-amber-500/40">
                <p className="text-[11px] uppercase text-amber-300 font-semibold">
                  {tr(lang, 'Currently Serving', 'ಈಗ ಸೇವೆಯಲ್ಲಿ')}
                </p>
                <p className="text-2xl font-mono font-bold text-white mt-1 tabular-nums">
                  {hallBoard?.currentlyServingToken || '—'}
                </p>
              </div>
              <div className="p-4 rounded-lg bg-slate-950 border border-sky-500/30">
                <p className="text-[11px] uppercase text-sky-300 font-semibold">
                  {tr(lang, 'Next Token', 'ಮುಂದಿನ ಟೋಕನ್')}
                </p>
                <p className="text-2xl font-mono font-bold text-sky-300 mt-1 tabular-nums">
                  {hallBoard?.nextToken || '—'}
                </p>
              </div>
              <div className="p-4 rounded-lg bg-slate-950 border border-slate-800">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] uppercase text-slate-400 font-semibold">
                    {tr(lang, 'Total Waiting', 'ಒಟ್ಟು ಕಾಯುತ್ತಿರುವವರು')}
                  </p>
                  <Users className="w-3.5 h-3.5 text-slate-400" />
                </div>
                <p className="text-2xl font-mono font-bold text-white mt-1 tabular-nums">
                  {hallBoard?.totalWaiting ?? 0}
                </p>
              </div>
              <div className="p-4 rounded-lg bg-slate-950 border border-slate-800">
                <p className="text-[11px] uppercase text-emerald-300 font-semibold">
                  {tr(lang, 'Est. Wait Time', 'ಅಂದಾಜು ಕಾಯುವಿಕೆ')}
                </p>
                <p className="text-xl font-mono font-bold text-emerald-300 mt-1 tabular-nums">
                  {hallBoard?.estimatedWaitMinutes !== null && hallBoard?.estimatedWaitMinutes !== undefined
                    ? `~${hallBoard.estimatedWaitMinutes} ${tr(lang, 'min', 'ನಿಮಿಷ')}`
                    : tr(lang, 'Updating', 'ನವೀಕರಿಸಲಾಗುತ್ತಿದೆ')}
                </p>
              </div>
            </div>

            {hallBoard && hallBoard.waiting.length > 0 && (
              <div className="pt-2">
                <p className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold mb-2">
                  {tr(lang, 'Upcoming Tokens in Queue', 'ಸರತಿಯಲ್ಲಿರುವ ಮುಂದಿನ ಟೋಕನ್‌ಗಳು')}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {hallBoard.waiting.slice(0, 6).map((w) => {
                    const isMine = data?.liveQueue?.tokenNumber === w.tokenNumber;
                    return (
                      <div
                        key={w.id}
                        className={`px-3 py-2.5 rounded-lg border flex items-center justify-between text-xs ${
                          isMine
                            ? 'bg-sky-950/60 border-sky-400 text-white'
                            : 'bg-slate-950 border-slate-800 text-slate-200'
                        }`}
                      >
                        <div>
                          <p className="font-mono font-bold text-sky-300">
                            {w.tokenNumber}
                            {isMine && (
                              <span className="ml-1.5 text-[10px] text-amber-300 font-sans">
                                ({tr(lang, 'Your Token', 'ನಿಮ್ಮ ಟೋಕನ್')})
                              </span>
                            )}
                          </p>
                          <p className="text-[11px] text-slate-400 truncate max-w-[160px]">{w.serviceNameEn}</p>
                        </div>
                        <span className="font-mono text-[11px] text-slate-400">#{w.position}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: CIVIC ISSUE REPORTING */}
      {activeTab === 'complaints' && (
        <div className="space-y-6">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              {t(lang, 'navComplaints')}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {tr(
                lang,
                'Report civic issues with camera or JPG photo evidence and exact map pin. Valid reports earn +10 reward points automatically plus bonus points upon officer verification.',
                'ಕ್ಯಾಮೆರಾ ಅಥವಾ JPG ಛಾಯಾಚಿತ್ರ ಮತ್ತು ನಿಖರವಾದ ನಕ್ಷೆ ಪಿನ್‌ನೊಂದಿಗೆ ನಾಗರಿಕ ಸಮಸ್ಯೆಗಳನ್ನು ವರದಿ ಮಾಡಿ. ಮಾನ್ಯ ವರದಿಗಳಿಗೆ ಸ್ವಯಂಚಾಲಿತವಾಗಿ +10 ಬಹುಮಾನ ಅಂಕಗಳು ಮತ್ತು ಅಧಿಕಾರಿ ಪರಿಶೀಲನೆಯ ನಂತರ ಹೆಚ್ಚುವರಿ ಅಂಕಗಳು ದೊರೆಯುತ್ತವೆ.'
              )}
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form
              onSubmit={handleSubmitComplaint}
              className="lg:col-span-6 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-4"
            >
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                {tr(lang, 'Submit Civic Issue Report', 'ನಾಗರಿಕ ಸಮಸ್ಯೆ ವರದಿ ಸಲ್ಲಿಸಿ')}
              </h2>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tr(lang, 'Complaint Category', 'ದೂರಿನ ವರ್ಗ')}
                </label>
                <select
                  value={compCategory}
                  onChange={(e) => setCompCategory(e.target.value)}
                  className="portal-input w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {ALL_COMPLAINT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {translateCategory(lang, cat)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tr(lang, 'District', 'ಜಿಲ್ಲೆ')}
                  </label>
                  <SearchableLocationSelect
                    kind="district"
                    lang={lang}
                    required
                    value={compDistrictId}
                    onChange={(nextVal) => {
                      setCompDistrictId(nextVal);
                      setCompTalukId('');
                    }}
                    emptyOption={{ value: '', label: tr(lang, 'Select District', 'ಜಿಲ್ಲೆ ಆಯ್ಕೆಮಾಡಿ') }}
                    options={(referenceData?.districts || []).map((d) => ({
                      value: String(d.id),
                      label: localizedName(lang, d),
                      searchText: buildLocationSearchText(d),
                    }))}
                    ariaLabel={tr(lang, 'District', 'ಜಿಲ್ಲೆ')}
                    className="portal-input w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {tr(lang, 'Taluk', 'ತಾಲೂಕು')}
                  </label>
                  <SearchableLocationSelect
                    kind="taluk"
                    lang={lang}
                    required
                    value={compTalukId}
                    onChange={(nextVal) => setCompTalukId(nextVal)}
                    disabled={!compDistrictId}
                    emptyOption={{ value: '', label: tr(lang, 'Select Taluk', 'ತಾಲೂಕು ಆಯ್ಕೆಮಾಡಿ') }}
                    options={filteredCompTaluks.map((tk) => ({
                      value: String(tk.id),
                      label: localizedName(lang, tk),
                      searchText: buildLocationSearchText(tk),
                    }))}
                    ariaLabel={tr(lang, 'Taluk', 'ತಾಲೂಕು')}
                    className="portal-input w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-50"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tr(lang, 'Nearest Municipal Office (Optional)', 'ಹತ್ತಿರದ ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿ (ಐಚ್ಛಿಕ)')}
                </label>
                <select
                  value={compOfficeId}
                  onChange={(e) => setCompOfficeId(e.target.value)}
                  className="portal-input w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="">{tr(lang, 'Optional — Auto-route by District', 'ಐಚ್ಛಿಕ — ಜಿಲ್ಲೆಯ ಪ್ರಕಾರ ಸ್ವಯಂ ನಿಯೋಜನೆ')}</option>
                  {(referenceData?.offices || []).map((o) => (
                    <option key={o.id} value={o.id}>
                      {localizedName(lang, o)}
                    </option>
                  ))}
                </select>
                {nearestOffice && (
                  <div className="mt-2 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-white">
                          {tr(lang, 'Nearest Municipal Office:', 'ಹತ್ತಿರದ ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿ:')}{' '}
                          {localizedName(lang, nearestOffice.office)}
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {nearestOffice.office.address} · {tr(lang, 'Tel:', 'ದೂರವಾಣಿ:')} {nearestOffice.office.contactPhone}
                        </p>
                      </div>
                      <span className="font-mono text-[11px] font-semibold text-[#0B2545] dark:text-sky-300 whitespace-nowrap">
                        {nearestOffice.distanceKm} {tr(lang, 'km', 'ಕಿ.ಮೀ')}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setCompOfficeId(String(nearestOffice.office.id))}
                        className="px-2.5 py-1 text-[11px] font-semibold rounded bg-[#0B2545] hover:bg-[#13315C] text-white cursor-pointer"
                      >
                        {compOfficeId === String(nearestOffice.office.id)
                          ? tr(lang, 'Selected', 'ಆಯ್ಕೆಯಾಗಿದೆ')
                          : tr(lang, 'Use Nearest Office', 'ಹತ್ತಿರದ ಕಚೇರಿ ಆಯ್ಕೆಮಾಡಿ')}
                      </button>
                      {compOfficeId && (
                        <button
                          type="button"
                          onClick={() => setCompOfficeId('')}
                          className="text-[11px] text-slate-500 hover:underline cursor-pointer"
                        >
                          {tr(lang, 'Leave Optional', 'ಐಚ್ಛಿಕವಾಗಿ ಬಿಡಿ')}
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tr(lang, 'Street / Landmark Location', 'ಬೀದಿ / ಗುರುತಿನ ಸ್ಥಳ')}
                </label>
                <input
                  type="text"
                  required
                  value={compLocation}
                  onChange={(e) => setCompLocation(e.target.value)}
                  placeholder={tr(lang, 'e.g., Near Vidyanagar Bus Stop, 3rd Cross', 'ಉದಾ: ವಿದ್ಯಾನಗರ ಬಸ್ ನಿಲ್ದಾಣದ ಹತ್ತಿರ, 3ನೇ ಕ್ರಾಸ್')}
                  className="portal-input w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {tr(lang, 'Issue Description', 'ಸಮಸ್ಯೆಯ ವಿವರಣೆ')}
                </label>
                <textarea
                  rows={3}
                  required
                  minLength={10}
                  value={compDescription}
                  onChange={(e) => setCompDescription(e.target.value)}
                  placeholder={tr(
                    lang,
                    'Describe the civic issue clearly so municipal staff can verify and resolve it...',
                    'ನಗರ ಪಾಲಿಕೆ ಸಿಬ್ಬಂದಿ ಪರಿಶೀಲಿಸಿ ಪರಿಹರಿಸಲು ಅನುಕೂಲವಾಗುವಂತೆ ಸಮಸ್ಯೆಯನ್ನು ಸ್ಪಷ್ಟವಾಗಿ ವಿವರಿಸಿ...'
                  )}
                  className="portal-input w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              {/* Photo Evidence: Camera Capture + JPG/JPEG Upload + Live Preview */}
              <div className="space-y-2.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {tr(lang, 'Photo Evidence (Capture Camera or Upload JPG / JPEG / PNG, max 5 MB)', 'ಛಾಯಾಚಿತ್ರ ಪುರಾವೆ (ಕ್ಯಾಮೆರಾ ಅಥವಾ JPG / JPEG / PNG ಅಪ್‌ಲೋಡ್, ಗರಿಷ್ಠ 5 MB)')}
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="portal-btn inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-[#0B2545] hover:bg-[#13315C] text-white cursor-pointer">
                    <Camera className="w-3.5 h-3.5" />
                    <span>{tr(lang, 'Capture Photo (Camera)', 'ಕ್ಯಾಮೆರಾದಿಂದ ಫೋಟೋ ತೆಗೆಯಿರಿ')}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/jpg,image/png,image/webp"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0] || null;
                        if (f) {
                          const validationErr = validateComplaintPhotoFile(f);
                          if (validationErr) {
                            setError(validationErr);
                          } else {
                            setError(null);
                            setCompFile(f);
                          }
                        }
                        e.target.value = '';
                      }}
                    />
                  </label>

                  <label className="portal-btn inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{tr(lang, 'Upload JPG / Image', 'JPG / ಚಿತ್ರ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ')}</span>
                    <input
                      type="file"
                      accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0] || null;
                        if (f) {
                          const validationErr = validateComplaintPhotoFile(f);
                          if (validationErr) {
                            setError(validationErr);
                          } else {
                            setError(null);
                            setCompFile(f);
                          }
                        }
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>

                {compFile && compPreviewUrl && (
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center gap-3">
                    <img
                      src={compPreviewUrl}
                      alt={tr(lang, 'Selected complaint evidence preview', 'ಆಯ್ಕೆಮಾಡಿದ ದೂರಿನ ಫೋಟೋ ಮುನ್ನೋಟ')}
                      className="w-20 h-20 object-cover rounded-lg border border-slate-300 dark:border-slate-600 shrink-0"
                    />
                    <div className="min-w-0 flex-1 text-xs">
                      <p className="font-medium text-slate-900 dark:text-white truncate">{compFile.name}</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {(compFile.size / 1024).toFixed(1)} KB · {compFile.type || 'image/jpeg'}
                      </p>
                      <button
                        type="button"
                        onClick={() => setCompFile(null)}
                        className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-red-700 dark:text-red-400 hover:underline cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>{tr(lang, 'Remove photo', 'ಫೋಟೋ ತೆಗೆದುಹಾಕಿ')}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-2 pt-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                    {tr(lang, 'Pinned Coordinates:', 'ಪಿನ್ ಮಾಡಿದ ನಿರ್ದೇಶಾಂಕಗಳು:')} {compLat ?? '--'}, {compLng ?? '--'}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDetectGps('complaint')}
                    disabled={gpsLocating}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B2545] dark:text-sky-400 hover:underline disabled:opacity-50 cursor-pointer"
                  >
                    <Navigation className="w-3.5 h-3.5" />
                    <span>
                      {gpsLocating
                        ? tr(lang, 'Detecting GPS...', 'GPS ಪತ್ತೆಹಚ್ಚುತ್ತಿದೆ...')
                        : tr(lang, 'Use My Current GPS', 'ನನ್ನ ಪ್ರಸ್ತುತ GPS ಬಳಸಿ')}
                    </span>
                  </button>
                </div>
                {gpsNotice && (
                  <div className="p-2.5 rounded-lg bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 text-xs text-sky-900 dark:text-sky-200 flex items-start gap-2">
                    <Info className="w-4 h-4 shrink-0 mt-0.5 text-sky-600 dark:text-sky-400" />
                    <span>{gpsNotice}</span>
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={submittingComplaint}
                className="portal-btn w-full py-2.5 px-4 text-sm font-semibold rounded-lg bg-[#0B2545] hover:bg-[#13315C] text-white disabled:opacity-50 cursor-pointer"
              >
                {submittingComplaint
                  ? tr(lang, 'Submitting Report...', 'ವರದಿ ಸಲ್ಲಿಸಲಾಗುತ್ತಿದೆ...')
                  : tr(lang, 'Submit Civic Issue Report', 'ನಾಗರಿಕ ಸಮಸ್ಯೆ ವರದಿ ಸಲ್ಲಿಸಿ')}
              </button>
            </form>

            {/* Interactive Complaint Location Picker & Tracking Map */}
            <div className="lg:col-span-6 space-y-4">
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5">
                <p className="text-xs font-semibold text-slate-900 dark:text-white mb-1">
                  {tr(lang, 'Pin Issue Location & Complaint Tracking Map', 'ಸಮಸ್ಯೆಯ ಸ್ಥಳ ಗುರುತಿಸಿ ಮತ್ತು ದೂರು ಟ್ರ್ಯಾಕಿಂಗ್ ನಕ್ಷೆ')}
                </p>
                <p className="text-xs text-slate-500 mb-3">
                  {tr(
                    lang,
                    'Click anywhere on the map to place the red complaint pin. Amber/green pins show your submitted complaints.',
                    'ಕೆಂಪು ದೂರು ಪಿನ್ ಇರಿಸಲು ನಕ್ಷೆಯ ಮೇಲೆ ಎಲ್ಲಿಯಾದರೂ ಕ್ಲಿಕ್ ಮಾಡಿ. ಹಳದಿ/ಹಸಿರು ಪಿನ್‌ಗಳು ನಿಮ್ಮ ಸಲ್ಲಿಸಿದ ದೂರುಗಳನ್ನು ತೋರಿಸುತ್ತವೆ.'
                  )}
                </p>
                <GoogleOfficeMap
                  pins={[
                    ...complaintPins,
                    ...(compLat != null && compLng != null
                      ? [
                          {
                            id: 'draft',
                            lat: compLat,
                            lng: compLng,
                            title: tr(lang, 'Selected Complaint Pin', 'ಆಯ್ಕೆಮಾಡಿದ ದೂರು ಪಿನ್'),
                            subtitle: `${compLat}, ${compLng}`,
                            color: 'red' as const,
                          },
                        ]
                      : []),
                  ]}
                  userLocation={userCoords}
                  selectedPinId={selectedComplaintId}
                  focusLocation={compMapFocus}
                  onSelectLocation={(lat, lng) => {
                    setCompLat(lat);
                    setCompLng(lng);
                    setGpsNotice(null);
                  }}
                  onPinClick={(pin) => {
                    if (typeof pin.id === 'number') {
                      setSelectedComplaintId(pin.id);
                    }
                  }}
                  height={340}
                />
              </div>

              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800">
                <div className="px-5 py-3">
                  <h3 className="text-sm font-semibold">
                    {tr(lang, 'My Submitted Reports', 'ನಾನು ಸಲ್ಲಿಸಿದ ವರದಿಗಳು')} ({data?.complaints.length ?? 0})
                  </h3>
                </div>
                {(data?.complaints || []).length === 0 ? (
                  <p className="p-5 text-xs text-slate-500">
                    {tr(lang, 'No civic complaints submitted yet.', 'ಇನ್ನೂ ಯಾವುದೇ ನಾಗರಿಕ ದೂರುಗಳನ್ನು ಸಲ್ಲಿಸಿಲ್ಲ.')}
                  </p>
                ) : (
                  (data?.complaints || []).map((c) => (
                    <div
                      key={c.id}
                      onClick={() => {
                        if (c.latitude != null && c.longitude != null) {
                          setSelectedComplaintId(c.id);
                          setCompMapFocus([c.latitude, c.longitude]);
                        }
                      }}
                      className={`p-4 flex items-start justify-between gap-4 transition-colors ${
                        c.latitude != null ? 'cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50' : ''
                      } ${selectedComplaintId === c.id ? 'bg-sky-50/70 dark:bg-sky-950/30' : ''}`}
                    >
                      <div className="space-y-1">
                        <p className="text-xs font-mono font-semibold text-[#0B2545] dark:text-sky-300">
                          {c.trackingNumber} · {translateCategory(lang, c.category)}
                        </p>
                        <p className="text-xs text-slate-700 dark:text-slate-300">{c.description}</p>
                        <p className="text-[11px] text-slate-500">
                          {c.locationText} · {c.districtName} ({c.talukName})
                          {c.latitude != null && c.longitude != null && (
                            <span className="ml-1.5 font-mono">
                              · [{c.latitude.toFixed(4)}, {c.longitude.toFixed(4)}]
                            </span>
                          )}
                        </p>
                        {c.verificationRemarks && (
                          <p className="text-[11px] text-slate-600 dark:text-slate-400">
                            {tr(lang, 'Officer Remarks:', 'ಅಧಿಕಾರಿಯ ಟಿಪ್ಪಣಿ:')} {c.verificationRemarks}
                          </p>
                        )}
                      </div>
                      <div className="text-right shrink-0 space-y-1">
                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                          {translateStatus(lang, c.status)}
                        </p>
                        {c.rewardPointsAwarded > 0 && (
                          <p className="text-xs font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                            +{c.rewardPointsAwarded} {tr(lang, 'pts', 'ಅಂಕ')}
                          </p>
                        )}
                        {c.images[0] &&
                          (c.images[0].fileAvailable === false ? (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="space-y-1 text-right"
                            >
                              <p className="text-[10px] font-bold text-amber-700 dark:text-amber-300">
                                {tr(lang, 'Photo missing on server', 'ಫೋಟೋ ಸರ್ವರ್‌ನಲ್ಲಿ ಲಭ್ಯವಿಲ್ಲ')}
                              </p>
                              <label className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-600 hover:bg-amber-700 text-white text-[10px] font-bold cursor-pointer">
                                <Upload className="w-3 h-3" />
                                <span>
                                  {reuploadingComplaintId === c.id
                                    ? tr(lang, 'Uploading...', 'ಅಪ್‌ಲೋಡ್...')
                                    : tr(lang, 'Re-upload Photo', 'ಫೋಟೋ ಮರು-ಅಪ್‌ಲೋಡ್')}
                                </span>
                                <input
                                  type="file"
                                  accept=".jpg,.jpeg,.png,.webp"
                                  className="hidden"
                                  disabled={reuploadingComplaintId === c.id}
                                  onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    if (f) handleReuploadComplaintPhoto(c.id, f);
                                    e.target.value = '';
                                  }}
                                />
                              </label>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handlePreviewComplaintPhoto(
                                  c.images[0].storedPath,
                                  c.images[0].originalName || `${c.trackingNumber}-photo`
                                );
                              }}
                              className="block ml-auto text-[11px] text-[#0B2545] dark:text-sky-400 underline cursor-pointer"
                            >
                              {tr(lang, 'View Photo', 'ಫೋಟೋ ನೋಡಿ')}
                            </button>
                          ))}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: REWARD POINTS */}
      {activeTab === 'rewards' && (
        <div className="space-y-6">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              {t(lang, 'navRewards')}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {tr(
                lang,
                'Civic reports start with Pending reward status. Once a Municipal Officer verifies and approves your report, claim your configured reward points into your Reward Wallet and redeem eligible municipal rewards. Duplicate claims and negative balances are strictly prevented.',
                'ನಾಗರಿಕ ವರದಿಗಳು ಬಾಕಿ ಇರುವ ಬಹುಮಾನ ಸ್ಥಿತಿಯೊಂದಿಗೆ ಪ್ರಾರಂಭವಾಗುತ್ತವೆ. ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ ಪರಿಶೀಲಿಸಿ ಅನುಮೋದಿಸಿದ ನಂತರ, ನಿಮ್ಮ ಬಹುಮಾನ ವಾಲೆಟ್‌ಗೆ ಅಂಕಗಳನ್ನು ಪಡೆದುಕೊಳ್ಳಿ ಮತ್ತು ಅರ್ಹ ಬಹುಮಾನಗಳನ್ನು ರಿಡೀಮ್ ಮಾಡಿ.'
              )}
            </p>
          </div>

          {(() => {
            const history = data?.rewards.history || [];
            const availablePts = rewardWallet?.summary.availablePoints ?? data?.rewards.totalPoints ?? 0;
            const earnedPts =
              rewardWallet?.summary.earnedPoints ??
              (history.reduce((acc, h) => (h.pointsDelta > 0 ? acc + h.pointsDelta : acc), 0) ||
                (data?.rewards.totalPoints ?? 0));
            const usedPts =
              rewardWallet?.summary.redeemedPoints ??
              history.reduce((acc, h) => (h.pointsDelta < 0 ? acc + Math.abs(h.pointsDelta) : acc), 0);
            const pendingCount =
              rewardWallet?.summary.pendingRewardsCount ?? data?.rewards.pendingRewardsCount ?? 0;
            const eligibleCount =
              rewardWallet?.summary.eligibleRewardsCount ?? data?.rewards.eligibleRewardsCount ?? 0;
            const threshold =
              rewardWallet?.summary.priorityThreshold ?? data?.priorityThreshold ?? 50;

            return (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="portal-card bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5">
                  <p className="text-xs text-slate-500">{tr(lang, 'Total Available Points', 'ಒಟ್ಟು ಲಭ್ಯವಿರುವ ಅಂಕಗಳು')}</p>
                  <p className="text-3xl font-mono font-bold text-[#1557B0] dark:text-sky-400 mt-1 tabular-nums">
                    <AnimatedCounter value={availablePts} />{' '}
                    <span className="text-sm font-semibold">{tr(lang, 'pts', 'ಅಂಕ')}</span>
                  </p>
                  <div className="mt-3">
                    <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-amber-500 rounded-full transition-all"
                        style={{
                          width: `${Math.min(100, Math.round((availablePts / threshold) * 100))}%`,
                        }}
                      />
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">
                      {availablePts >= threshold
                        ? tr(lang, 'Priority service eligibility unlocked!', 'ಆದ್ಯತಾ ಸೇವಾ ಅರ್ಹತೆ ಸಕ್ರಿಯವಾಗಿದೆ!')
                        : `${availablePts} / ${threshold} ${tr(lang, 'pts for priority services', 'ಅಂಕಗಳು ಆದ್ಯತಾ ಸೇವೆಗಳಿಗೆ')}`}
                    </p>
                  </div>
                </div>
                <div className="portal-card bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5">
                  <p className="text-xs text-slate-500">{tr(lang, 'Total Earned Points', 'ಒಟ್ಟು ಗಳಿಸಿದ ಅಂಕಗಳು')}</p>
                  <p className="text-3xl font-mono font-bold text-emerald-700 dark:text-emerald-400 mt-1 tabular-nums">
                    <AnimatedCounter value={earnedPts} />{' '}
                    <span className="text-sm font-semibold">{tr(lang, 'pts', 'ಅಂಕ')}</span>
                  </p>
                  <p className="text-[11px] text-slate-500 mt-2">
                    {tr(lang, 'From verified & claimed civic reports', 'ಪರಿಶೀಲಿತ ಮತ್ತು ಪಡೆದ ನಾಗರಿಕ ವರದಿಗಳಿಂದ')}
                  </p>
                </div>
                <div className="portal-card bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5">
                  <p className="text-xs text-slate-500">{tr(lang, 'Total Redeemed Points', 'ಒಟ್ಟು ರಿಡೀಮ್ ಮಾಡಿದ ಅಂಕಗಳು')}</p>
                  <p className="text-3xl font-mono font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                    <AnimatedCounter value={usedPts} />{' '}
                    <span className="text-sm font-semibold">{tr(lang, 'pts', 'ಅಂಕ')}</span>
                  </p>
                  <p className="text-[11px] text-slate-500 mt-2">
                    {tr(lang, 'Redeemed for rewards & priority', 'ಬಹುಮಾನಗಳು ಮತ್ತು ಆದ್ಯತೆಗಾಗಿ ಬಳಸಲಾಗಿದೆ')}
                  </p>
                </div>
                <div className="portal-card bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5">
                  <p className="text-xs text-slate-500">{tr(lang, 'Pending / Eligible Rewards', 'ಬಾಕಿ / ಅರ್ಹ ಬಹುಮಾನಗಳು')}</p>
                  <p className="text-3xl font-mono font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                    <AnimatedCounter value={pendingCount} /> /{' '}
                    <AnimatedCounter value={eligibleCount} />
                  </p>
                  <p className="text-[11px] text-slate-500 mt-2">
                    {tr(lang, 'Verified / Rejected:', 'ಪರಿಶೀಲಿತ / ತಿರಸ್ಕೃತ:')}{' '}
                    {data?.rewards.verifiedComplaints ?? 0} / {data?.rewards.rejectedComplaints ?? 0}
                  </p>
                </div>
              </div>
            );
          })()}

          {/* Civic Report Reward Claims */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">
                {tr(lang, 'Civic Report Rewards & Claims', 'ನಾಗರಿಕ ವರದಿ ಬಹುಮಾನಗಳು ಮತ್ತು ಕ್ಲೈಮ್‌ಗಳು')}
              </h2>
              <button
                type="button"
                onClick={() => void loadRewardWallet()}
                disabled={loadingRewardWallet}
                className="text-xs font-semibold text-[#0B2545] dark:text-sky-400 hover:underline cursor-pointer"
              >
                {loadingRewardWallet
                  ? tr(lang, 'Refreshing...', 'ರಿಫ್ರೆಶ್ ಆಗುತ್ತಿದೆ...')
                  : tr(lang, 'Refresh Wallet', 'ವಾಲೆಟ್ ರಿಫ್ರೆಶ್ ಮಾಡಿ')}
              </button>
            </div>
            {!rewardWallet || rewardWallet.complaintRewards.length === 0 ? (
              <p className="p-6 text-xs text-slate-500">
                {tr(
                  lang,
                  'No civic report rewards yet. Submit a civic report and once verified by a Municipal Officer, you can claim your points here.',
                  'ಇನ್ನೂ ಯಾವುದೇ ನಾಗರಿಕ ವರದಿ ಬಹುಮಾನಗಳಿಲ್ಲ. ನಾಗರಿಕ ವರದಿ ಸಲ್ಲಿಸಿ, ಅಧಿಕಾರಿ ಪರಿಶೀಲಿಸಿದ ನಂತರ ಇಲ್ಲಿ ಅಂಕಗಳನ್ನು ಪಡೆದುಕೊಳ್ಳಿ.'
                )}
              </p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {rewardWallet.complaintRewards.map((cr) => (
                  <div key={cr.complaintId} className="px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div>
                      <p className="font-mono font-semibold text-[#0B2545] dark:text-sky-300">
                        {cr.trackingNumber} · {translateCategory(lang, cr.category)}
                      </p>
                      <p className="text-slate-600 dark:text-slate-400 mt-0.5">
                        {cr.locationText} · {translateStatus(lang, cr.complaintStatus)}
                        {cr.claimCode ? ` · ${cr.claimCode}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                          cr.rewardStatus === 'eligible'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : cr.rewardStatus === 'claimed'
                              ? 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300'
                              : cr.rewardStatus === 'not_eligible'
                                ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                                : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                        }`}
                      >
                        {cr.rewardStatus === 'eligible'
                          ? tr(lang, `Eligible to Claim (+${cr.eligiblePoints} pts)`, `ಪಡೆಯಲು ಅರ್ಹ (+${cr.eligiblePoints} ಅಂಕ)`)
                          : cr.rewardStatus === 'claimed'
                            ? tr(lang, `Claimed (+${cr.claimedPoints} pts)`, `ಪಡೆದಿದೆ (+${cr.claimedPoints} ಅಂಕ)`)
                            : cr.rewardStatus === 'not_eligible'
                              ? tr(lang, 'Not Eligible', 'ಅರ್ಹವಲ್ಲ')
                              : tr(lang, 'Pending', 'ಬಾಕಿ ಇದೆ')}
                      </span>
                      {cr.rewardStatus === 'eligible' && (
                        <button
                          type="button"
                          onClick={() => void handleClaimComplaintReward(cr.complaintId)}
                          disabled={claimingComplaintId === cr.complaintId}
                          className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                        >
                          {claimingComplaintId === cr.complaintId
                            ? tr(lang, 'Claiming...', 'ಪಡೆಯಲಾಗುತ್ತಿದೆ...')
                            : tr(lang, 'Claim Reward', 'ಬಹುಮಾನ ಪಡೆಯಿರಿ')}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Separate Feature 1: Redeemable Rewards Catalogue (Info) & Feature 2: Redeem Rewards (Interactive Exchange) */}
          <CitizenRewardsCatalogueAndRedeem
            lang={lang}
            token={token}
            wallet={rewardWallet}
            fallbackAvailablePoints={data?.rewards.totalPoints ?? 0}
            onRefreshWallet={async () => {
              await Promise.all([loadRewardWallet(), loadData()]);
            }}
            onError={(msg) => setError(translateServerMessage(lang, msg))}
            onSuccessBanner={(msg) => setBanner(msg)}
          />

          {/* Application Priority Benefits Overview (View-Only for Citizens) */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  {tr(lang, 'Reward Priority Eligibility & Your Prioritized Applications', 'ಬಹುಮಾನ ಆದ್ಯತೆ ಅರ್ಹತೆ ಮತ್ತು ನಿಮ್ಮ ಆದ್ಯತಾ ಅರ್ಜಿಗಳು')}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {tr(
                    lang,
                    `Eligibility starts at ${data?.rewardPriorityConfig?.eligibilityThreshold ?? data?.priorityThreshold ?? 50} pts · Second Priority: ${data?.rewardPriorityConfig?.secondPriorityPoints ?? 50} pts · First Priority: ${data?.rewardPriorityConfig?.firstPriorityPoints ?? 100} pts. Priority is applied by an authorized Municipal Officer or Administrator.`,
                    `ಅರ್ಹತೆ ${data?.rewardPriorityConfig?.eligibilityThreshold ?? data?.priorityThreshold ?? 50} ಅಂಕಗಳಿಂದ ಪ್ರಾರಂಭ · ದ್ವಿತೀಯ ಆದ್ಯತೆ: ${data?.rewardPriorityConfig?.secondPriorityPoints ?? 50} ಅಂಕ · ಪ್ರಥಮ ಆದ್ಯತೆ: ${data?.rewardPriorityConfig?.firstPriorityPoints ?? 100} ಅಂಕ. ಅಧಿಕೃತ ಅಧಿಕಾರಿ ಅಥವಾ ಆಡಳಿತಾಧಿಕಾರಿ ಮಾತ್ರ ಆದ್ಯತೆ ಅನ್ವಯಿಸುತ್ತಾರೆ.`
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <PriorityLevelBadge level="first_priority" lang={lang} size="xs" />
                <PriorityLevelBadge level="second_priority" lang={lang} size="xs" />
                <PriorityLevelBadge level="normal" lang={lang} size="xs" />
              </div>
            </div>

            {(() => {
              const prioritizedApps = (data?.appointments || []).filter(
                (a) => a.application && a.application.priorityLevel && a.application.priorityLevel !== 'normal'
              );
              if (prioritizedApps.length === 0) {
                return (
                  <p className="text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/50 rounded-lg p-3">
                    {tr(
                      lang,
                      'None of your applications currently have reward-based priority applied. Once an Administrator or Municipal Officer approves priority for one of your eligible applications, the badge, approval date, and reason will appear here.',
                      'ನಿಮ್ಮ ಯಾವುದೇ ಅರ್ಜಿಗಳಿಗೆ ಪ್ರಸ್ತುತ ಬಹುಮಾನ ಆದ್ಯತೆ ಅನ್ವಯಿಸಲಾಗಿಲ್ಲ. ಅಧಿಕೃತ ಅಧಿಕಾರಿ ಆದ್ಯತೆ ಅನುಮೋದಿಸಿದ ನಂತರ ವಿವರಗಳು ಇಲ್ಲಿ ಕಾಣಿಸುತ್ತವೆ.'
                    )}
                  </p>
                );
              }
              return (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                  {prioritizedApps.map((a) => (
                    <div key={a.id} className="p-3.5 flex flex-wrap items-start justify-between gap-3 text-xs">
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-[#0B2545] dark:text-sky-300">
                            {a.application!.applicationNumber}
                          </span>
                          <PriorityLevelBadge level={a.application!.priorityLevel} lang={lang} size="xs" />
                        </div>
                        <p className="font-semibold text-slate-900 dark:text-white">
                          {localizedName(lang, a.service)} · {localizedName(lang, a.department)}
                        </p>
                        {a.application!.priorityReason && (
                          <p className="text-slate-600 dark:text-slate-400">
                            {tr(lang, 'Reason:', 'ಕಾರಣ:')} {a.application!.priorityReason}
                          </p>
                        )}
                      </div>
                      <div className="text-right text-[11px] text-slate-500">
                        <p className="font-mono font-bold text-amber-700 dark:text-amber-300">
                          -{a.application!.rewardPointsUsed || 0} {tr(lang, 'pts used', 'ಅಂಕ ಬಳಸಲಾಗಿದೆ')}
                        </p>
                        {a.application!.priorityApprovedByName && (
                          <p>
                            {tr(lang, 'By:', 'ಅನುಮೋದಿಸಿದವರು:')} {a.application!.priorityApprovedByName}
                          </p>
                        )}
                        {a.application!.priorityApprovedAt && (
                          <p className="font-mono">
                            {new Date(a.application!.priorityApprovedAt).toLocaleString('en-IN')}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-sm font-semibold">
                {tr(lang, 'Reward Transaction History', 'ಬಹುಮಾನ ವಹಿವಾಟು ಇತಿಹಾಸ')}
              </h2>
              <button
                type="button"
                onClick={() => setActiveTab('complaints')}
                className="text-xs font-semibold text-[#0B2545] dark:text-sky-400 hover:underline cursor-pointer"
              >
                {tr(lang, 'Submit Civic Report to Earn Points', 'ಅಂಕ ಗಳಿಸಲು ನಾಗರಿಕ ವರದಿ ಸಲ್ಲಿಸಿ')}
              </button>
            </div>
            {(() => {
              const txRows = rewardWallet?.transactions || (data?.rewards.history || []).map((r) => ({
                id: r.id,
                description: r.reason,
                pointsDelta: r.pointsDelta,
                transactionType: r.pointsDelta >= 0 ? 'claim_credit' : 'redemption_debit',
                status: 'completed',
                complaintTrackingNumber: null as string | null,
                applicationNumber: null as string | null,
                referenceCode: null as string | null,
                createdAt: r.createdAt,
              }));
              if (txRows.length === 0) {
                return (
                  <p className="p-6 text-xs text-slate-500">
                    {tr(
                      lang,
                      'No reward point transactions recorded yet. Submit a civic report and claim points after Municipal Officer verification.',
                      'ಇನ್ನೂ ಯಾವುದೇ ಬಹುಮಾನ ಅಂಕಗಳ ವಹಿವಾಟು ದಾಖಲಾಗಿಲ್ಲ.'
                    )}
                  </p>
                );
              }
              return (
                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {txRows.map((r) => {
                    const relatedId =
                      r.complaintTrackingNumber || r.applicationNumber || r.referenceCode;
                    return (
                      <div key={r.id} className="px-6 py-3.5 flex items-center justify-between gap-4 text-xs">
                        <div>
                          <p className="font-medium text-slate-900 dark:text-slate-100">{r.description}</p>
                          <p className="text-slate-500 font-mono mt-0.5">
                            {new Date(r.createdAt).toLocaleString('en-IN')}
                            {relatedId ? ` · Ref: ${relatedId}` : ''} · {r.status.toUpperCase()}
                          </p>
                        </div>
                        <span
                          className={`font-mono font-bold tabular-nums shrink-0 ${
                            r.pointsDelta >= 0
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {r.pointsDelta >= 0 ? `+${r.pointsDelta}` : r.pointsDelta} {tr(lang, 'pts', 'ಅಂಕ')}
                        </span>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* TAB 6: MUNICIPAL OFFICE LOCATOR MAP + DISTANCE CALCULATION */}
      {activeTab === 'offices' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                {tr(lang, 'Karnataka Municipal Office Locator', 'ಕರ್ನಾಟಕ ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿ ಪತ್ತೆದಾರ')}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {tr(
                  lang,
                  'Click any municipal office marker to inspect full details, or click anywhere on the map (or use GPS) to set your location and calculate distances.',
                  'ಪೂರ್ಣ ವಿವರಗಳನ್ನು ನೋಡಲು ಯಾವುದೇ ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿ ಗುರುತಿನ ಮೇಲೆ ಕ್ಲಿಕ್ ಮಾಡಿ, ಅಥವಾ ದೂರವನ್ನು ಲೆಕ್ಕಹಾಕಲು ನಕ್ಷೆಯ ಮೇಲೆ ಎಲ್ಲಿಯಾದರೂ ಕ್ಲಿಕ್ ಮಾಡಿ (ಅಥವಾ GPS ಬಳಸಿ).'
                )}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleDetectGps('office')}
                disabled={gpsLocating}
                className="portal-btn inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#0B2545] text-white hover:bg-[#13315C] disabled:opacity-50 cursor-pointer"
              >
                <Navigation className="w-3.5 h-3.5" />
                <span>
                  {gpsLocating
                    ? tr(lang, 'Locating...', 'ಸ್ಥಳ ಪತ್ತೆಹಚ್ಚುತ್ತಿದೆ...')
                    : tr(lang, 'Use My GPS Location', 'ನನ್ನ GPS ಸ್ಥಳ ಬಳಸಿ')}
                </span>
              </button>
              {userCoords && (
                <button
                  type="button"
                  onClick={() => {
                    setUserCoords(null);
                    setOfficeMapFocus(null);
                  }}
                  className="portal-btn px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {tr(lang, 'Clear My Location', 'ನನ್ನ ಸ್ಥಳ ತೆರವುಗೊಳಿಸಿ')}
                </button>
              )}
            </div>
          </div>

          {gpsNotice && (
            <div className="p-3 rounded-lg bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 text-xs text-sky-900 dark:text-sky-200 flex items-start gap-2">
              <Info className="w-4 h-4 shrink-0 mt-0.5 text-sky-600 dark:text-sky-400" />
              <span>{gpsNotice}</span>
            </div>
          )}

          {!referenceData && (
            <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-3">
              <span>
                {referenceDataError
                  ? tr(
                      lang,
                      `Unable to load municipal offices right now: ${referenceDataError}`,
                      `ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿಗಳನ್ನು ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ: ${referenceDataError}`
                    )
                  : tr(
                      lang,
                      'Loading verified Karnataka municipal offices from the database...',
                      'ಡೇಟಾಬೇಸ್‌ನಿಂದ ಪರಿಶೀಲಿತ ಕರ್ನಾಟಕ ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿಗಳನ್ನು ಲೋಡ್ ಮಾಡಲಾಗುತ್ತಿದೆ...'
                    )}
              </span>
              <button
                type="button"
                onClick={() => refreshReferenceData()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{tr(lang, 'Retry', 'ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ')}</span>
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
              <div className="relative flex-1 min-w-[220px] max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={officeSearch}
                  onChange={(e) => setOfficeSearch(e.target.value)}
                  placeholder={tr(
                    lang,
                    'Search office, district, taluk, city, or ULB type...',
                    'ಕಚೇರಿ, ಜಿಲ್ಲೆ, ತಾಲೂಕು, ನಗರ ಅಥವಾ ಸಂಸ್ಥೆಯ ವಿಧ ಹುಡುಕಿ...'
                  )}
                  className="portal-input w-full pl-9 pr-8 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                {officeSearch && (
                  <button
                    type="button"
                    aria-label={tr(lang, 'Clear search', 'ಹುಡುಕಾಟ ತೆರವುಗೊಳಿಸಿ')}
                    onClick={() => setOfficeSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <SearchableLocationSelect
                kind="district"
                lang={lang}
                ariaLabel={tr(lang, 'Filter by District', 'ಜಿಲ್ಲೆ ಆಯ್ಕೆಮಾಡಿ')}
                value={officeDistrictId}
                onChange={(nextVal) => {
                  setOfficeDistrictId(nextVal);
                  setOfficeTalukId('');
                  setSelectedOfficeId(null);
                  setOfficeMapFocus(null);
                }}
                emptyOption={{
                  value: '',
                  label: tr(
                    lang,
                    `All ${officeDistrictOptions.all.length || 31} Karnataka Districts (${totalVerifiedOfficesCount} verified)`,
                    `ಎಲ್ಲಾ ${officeDistrictOptions.all.length || 31} ಕರ್ನಾಟಕ ಜಿಲ್ಲೆಗಳು (${totalVerifiedOfficesCount} ಪರಿಶೀಲಿತ)`
                  ),
                }}
                options={officeDistrictOptions.all.map(({ district: d, officeCount, gpsVerifiedCount }) => ({
                  value: String(d.id),
                  label: `${localizedName(lang, d)} (${officeCount} ${tr(lang, 'offices', 'ಕಚೇರಿಗಳು')} · ${gpsVerifiedCount} ${tr(lang, 'GPS', 'GPS')})`,
                  searchText: buildLocationSearchText(d),
                }))}
                className="portal-input w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100"
              />
              <SearchableLocationSelect
                kind="taluk"
                lang={lang}
                ariaLabel={tr(lang, 'Filter by Taluk', 'ತಾಲೂಕು ಆಯ್ಕೆಮಾಡಿ')}
                value={officeTalukId}
                onChange={(nextVal) => {
                  setOfficeTalukId(nextVal);
                  setSelectedOfficeId(null);
                  setOfficeMapFocus(null);
                }}
                disabled={officeTalukOptions.all.length === 0}
                emptyOption={{
                  value: '',
                  label: officeDistrictId
                    ? tr(lang, 'All Taluks in District', 'ಜಿಲ್ಲೆಯ ಎಲ್ಲಾ ತಾಲೂಕುಗಳು')
                    : tr(lang, 'All Taluks', 'ಎಲ್ಲಾ ತಾಲೂಕುಗಳು'),
                }}
                options={officeTalukOptions.all.map(({ taluk: tl, officeCount, gpsVerifiedCount, isNonMunicipalRural }) => ({
                  value: String(tl.id),
                  label: `${localizedName(lang, tl)}${
                    isNonMunicipalRural
                      ? ` (${tr(lang, 'Rural GP', 'ಗ್ರಾಮ ಪಂಚಾಯಿತಿ')})`
                      : ` (${officeCount} · ${gpsVerifiedCount} GPS)`
                  }`,
                  searchText: buildLocationSearchText(tl),
                }))}
                className="portal-input w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100 disabled:opacity-50"
              />
              <select
                aria-label={tr(lang, 'Filter by Municipal Body Type', 'ಸ್ಥಳೀಯ ಸಂಸ್ಥೆಯ ವಿಧ ಆಯ್ಕೆಮಾಡಿ')}
                value={officeTypeFilter}
                onChange={(e) => {
                  setOfficeTypeFilter(e.target.value);
                  setSelectedOfficeId(null);
                  setOfficeMapFocus(null);
                }}
                className="portal-input px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100"
              >
                <option value="">{tr(lang, 'All ULB Body Types', 'ಎಲ್ಲಾ ನಗರ ಸಂಸ್ಥೆ ವಿಧಗಳು')}</option>
                {OFFICIAL_ULB_TYPES.map((typeName) => (
                  <option key={typeName} value={typeName}>
                    {typeName}
                  </option>
                ))}
              </select>
              {(officeSearch || officeDistrictId || officeTalukId || officeTypeFilter) && (
                <button
                  type="button"
                  onClick={handleResetOfficeFilters}
                  className="portal-btn px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {tr(lang, 'Reset Filters', 'ಫಿಲ್ಟರ್ ತೆರವುಗೊಳಿಸಿ')}
                </button>
              )}
            </div>
            {userCoords && (
              <p className="text-xs font-mono text-slate-500">
                {`${tr(lang, 'Your Pin:', 'ನಿಮ್ಮ ಸ್ಥಳ:')} ${userCoords[0].toFixed(4)}, ${userCoords[1].toFixed(4)}`}
              </p>
            )}
          </div>

          {/* 5 Separate Office & GPS Verification Counts (never conflates 0 map markers with 0 offices) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2.5">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {tr(lang, 'Total Municipal Offices', 'ಒಟ್ಟು ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿಗಳು')}
              </p>
              <p className="text-lg font-bold text-[#0B2D6B] dark:text-white tabular-nums mt-0.5">
                {locatorCounts.totalOffices}
              </p>
            </div>
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/30 px-3.5 py-2.5">
              <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                {tr(lang, 'Verified Municipal Offices', 'ಪರಿಶೀಲಿತ ಕಚೇರಿಗಳು')}
              </p>
              <p className="text-lg font-bold text-emerald-800 dark:text-emerald-200 tabular-nums mt-0.5">
                {locatorCounts.verifiedOffices}
              </p>
            </div>
            <div className="rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/60 dark:bg-blue-950/30 px-3.5 py-2.5">
              <p className="text-[11px] font-medium text-[#1557B0] dark:text-sky-300">
                {tr(lang, 'Verified GPS Coordinates', 'ಪರಿಶೀಲಿತ GPS ನಿರ್ದೇಶಾಂಕಗಳು')}
              </p>
              <p className="text-lg font-bold text-[#0B2D6B] dark:text-sky-200 tabular-nums mt-0.5">
                {locatorCounts.gpsVerifiedOffices}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 px-3.5 py-2.5">
              <p className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                {tr(lang, 'Awaiting GPS Verification', 'GPS ಪರಿಶೀಲನೆ ಬಾಕಿ')}
              </p>
              <p className="text-lg font-bold text-slate-800 dark:text-slate-200 tabular-nums mt-0.5">
                {locatorCounts.gpsPendingOffices}
              </p>
            </div>
            <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/60 dark:bg-amber-950/30 px-3.5 py-2.5">
              <p className="text-[11px] font-medium text-amber-800 dark:text-amber-300">
                {tr(lang, 'Pending Office Verification', 'ಕಚೇರಿ ಪರಿಶೀಲನೆ ಬಾಕಿ')}
              </p>
              <p className="text-lg font-bold text-amber-900 dark:text-amber-200 tabular-nums mt-0.5">
                {locatorCounts.officePendingVerification}
              </p>
            </div>
          </div>

          <GoogleOfficeMap
            pins={officePins}
            userLocation={userCoords}
            selectedPinId={selectedOfficeId}
            focusLocation={officeMapFocus}
            focusNonce={officeFocusNonce}
            regionFocus={officeRegionFocus}
            fitToPins={!selectedOfficeId && officePins.length > 0}
            onSelectLocation={(lat, lng) => {
              setUserCoords([lat, lng]);
              setGpsNotice(null);
            }}
            onPinClick={(pin) => {
              if (typeof pin.id === 'number') {
                setSelectedOfficeId(pin.id);
                setOfficeMapFocus([pin.lat, pin.lng]);
                setOfficeFocusNonce((n) => n + 1);
              }
            }}
            height={420}
          />

          {officePins.length === 0 && locatorCounts.totalOffices > 0 && (
            <div className="p-3.5 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 text-xs text-sky-900 dark:text-sky-200 flex items-start gap-2.5">
              <Info className="w-4 h-4 shrink-0 mt-0.5 text-sky-600 dark:text-sky-400" />
              <span>
                {tr(
                  lang,
                  `${locatorCounts.totalOffices} municipal ${locatorCounts.totalOffices === 1 ? 'office is' : 'offices are'} listed below for this selection (${locatorCounts.verifiedOffices} officially verified, ${locatorCounts.gpsPendingOffices} awaiting exact GPS coordinate verification). Map markers are displayed only after exact office building coordinates are verified — no approximate town or district centre coordinates are plotted.`,
                  `ಈ ಆಯ್ಕೆಗೆ ${locatorCounts.totalOffices} ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿಗಳು ಕೆಳಗೆ ಪಟ್ಟಿ ಮಾಡಲಾಗಿದೆ (${locatorCounts.verifiedOffices} ಅಧಿಕೃತವಾಗಿ ಪರಿಶೀಲಿತ, ${locatorCounts.gpsPendingOffices} ನಿಖರ GPS ನಿರ್ದೇಶಾಂಕ ಪರಿಶೀಲನೆ ಬಾಕಿ). ನಿಖರ ಕಚೇರಿ ಕಟ್ಟಡದ ನಿರ್ದೇಶಾಂಕಗಳು ಪರಿಶೀಲಿಸಲ್ಪಟ್ಟ ನಂತರ ಮಾತ್ರ ನಕ್ಷೆ ಪಿನ್‌ಗಳನ್ನು ತೋರಿಸಲಾಗುತ್ತದೆ.`
                )}
              </span>
            </div>
          )}

          {selectedOfficeEntry && (() => {
            const safeSourceUrl = sanitizeHttpUrl(selectedOfficeEntry.office.sourceUrl);
            const safeLocationSourceUrl = sanitizeHttpUrl(selectedOfficeEntry.office.locationSourceUrl);
            const verifiedAddress = selectedOfficeEntry.office.isDemoData
              ? null
              : selectedOfficeEntry.office.address;
            const isVerifiedRec = selectedOfficeEntry.isVerified;
            const isLocVerified = selectedOfficeEntry.isLocationVerified;
            const statusLabel =
              selectedOfficeEntry.verificationStatus === 'verified'
                ? tr(lang, 'Office Verified · Official Karnataka ULB', 'ಕಚೇರಿ ಪರಿಶೀಲಿತ · ಅಧಿಕೃತ ಕರ್ನಾಟಕ ನಗರ ಸ್ಥಳೀಯ ಸಂಸ್ಥೆ')
                : selectedOfficeEntry.verificationStatus === 'needs_review'
                  ? tr(lang, 'Office Marked for Review', 'ಕಚೇರಿ ಪರಿಶೀಲನೆಗೆ ಗುರುತಿಸಲಾಗಿದೆ')
                  : tr(lang, 'Office Pending Verification', 'ಕಚೇರಿ ಪರಿಶೀಲನೆ ಬಾಕಿ ಇದೆ');
            const locStatusLabel = isLocVerified
              ? tr(lang, 'GPS Location Verified', 'GPS ಸ್ಥಳ ಪರಿಶೀಲಿತ')
              : selectedOfficeEntry.locationVerificationStatus === 'needs_review'
                ? tr(lang, 'GPS Location Needs Review', 'GPS ಸ್ಥಳ ಪರಿಶೀಲನೆ ಅಗತ್ಯ')
                : tr(lang, 'Awaiting GPS Verification', 'GPS ಪರಿಶೀಲನೆ ಬಾಕಿ ಇದೆ');
            return (
              <div className="bg-white dark:bg-slate-900 rounded-xl border-2 border-[#0B2545] dark:border-sky-500 p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] uppercase tracking-wider font-semibold text-[#0B2545] dark:text-sky-400">
                        {tr(lang, 'Selected Municipal Office', 'ಆಯ್ಕೆಮಾಡಿದ ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿ')} · {selectedOfficeEntry.office.officeCode}
                      </span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-[11px] font-semibold text-[#1557B0] dark:text-sky-300">
                        <Building2 className="w-3 h-3" />
                        <span>{selectedOfficeEntry.office.officeType}</span>
                      </span>
                    </div>
                    <h2 className="text-lg font-bold text-slate-900 dark:text-white mt-1">
                      {localizedName(lang, selectedOfficeEntry.office)}
                    </h2>
                    {(selectedOfficeEntry.district || selectedOfficeEntry.taluk) && (
                      <p className="text-xs font-medium text-slate-600 dark:text-slate-300 mt-0.5">
                        {selectedOfficeEntry.district
                          ? `${tr(lang, 'District:', 'ಜಿಲ್ಲೆ:')} ${localizedName(lang, selectedOfficeEntry.district)}`
                          : ''}
                        {selectedOfficeEntry.district && selectedOfficeEntry.taluk ? ' · ' : ''}
                        {selectedOfficeEntry.taluk
                          ? `${tr(lang, 'Taluk:', 'ತಾಲೂಕು:')} ${localizedName(lang, selectedOfficeEntry.taluk)}`
                          : ''}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-3 mt-1.5">
                      <p
                        className={`text-xs font-semibold flex items-center gap-1 ${
                          isVerifiedRec
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {isVerifiedRec ? (
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>{statusLabel}</span>
                      </p>
                      <p
                        className={`text-xs font-semibold flex items-center gap-1 ${
                          isLocVerified
                            ? 'text-[#1557B0] dark:text-sky-400'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        <MapPin className="w-3.5 h-3.5 shrink-0" />
                        <span>{locStatusLabel}</span>
                      </p>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                      {verifiedAddress ||
                        tr(
                          lang,
                          'Official street address pending verification.',
                          'ಅಧಿಕೃತ ರಸ್ತೆ ವಿಳಾಸ ಪರಿಶೀಲನೆ ಬಾಕಿ ಇದೆ.'
                        )}
                    </p>
                    {safeSourceUrl && (
                      isVerifiedRec && (
                        <div className="mt-2">
                          <a
                            href={safeSourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="portal-btn inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold rounded-lg bg-white dark:bg-slate-900 border border-[#1557B0] text-[#1557B0] dark:border-sky-400 dark:text-sky-400 hover:bg-blue-50 dark:hover:bg-slate-800"
                          >
                            <Globe className="w-3.5 h-3.5" />
                            <span>{tr(lang, 'Open Official Website', 'ಅಧಿಕೃತ ವೆಬ್‌ಸೈಟ್ ತೆರೆಯಿರಿ')}</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        </div>
                      )
                    )}
                    {safeLocationSourceUrl && safeLocationSourceUrl !== safeSourceUrl && (
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-[#1557B0] dark:text-sky-400 shrink-0" />
                        <span className="font-medium text-slate-700 dark:text-slate-300">
                          {tr(lang, 'GPS Verification Source:', 'GPS ಪರಿಶೀಲನಾ ಮೂಲ:')}
                        </span>
                        <a
                          href={safeLocationSourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[#1557B0] dark:text-sky-400 hover:underline break-all"
                        >
                          {safeLocationSourceUrl}
                        </a>
                      </p>
                    )}
                  </div>
                  {selectedOfficeEntry.distanceKm !== null && (
                    <div className="px-3 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-right">
                      <p className="text-[10px] uppercase text-emerald-700 dark:text-emerald-400 font-semibold">
                        {tr(lang, 'Distance', 'ದೂರ')}
                      </p>
                      <p className="text-base font-mono font-bold text-emerald-800 dark:text-emerald-300 tabular-nums">
                        {selectedOfficeEntry.distanceKm} {tr(lang, 'km', 'ಕಿ.ಮೀ')}
                      </p>
                    </div>
                  )}
                </div>

                {!isVerifiedRec && (
                  <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
                    {tr(
                      lang,
                      'Office information not yet verified. Official address, contact details, and exact GPS coordinates will be published once verified by a Karnataka Municipal Administrator.',
                      'ಕಚೇರಿ ಮಾಹಿತಿಯನ್ನು ಇನ್ನೂ ಪರಿಶೀಲಿಸಲಾಗಿಲ್ಲ. ಅಧಿಕೃತ ವಿಳಾಸ, ಸಂಪರ್ಕ ವಿವರಗಳು ಮತ್ತು GPS ನಿರ್ದೇಶಾಂಕಗಳನ್ನು ನಿರ್ವಾಹಕರು ಪರಿಶೀಲಿಸಿದ ನಂತರ ಪ್ರಕಟಿಸಲಾಗುತ್ತದೆ.'
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs pt-2 border-t border-slate-200 dark:border-slate-800">
                  <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                    <Phone className="w-3.5 h-3.5 text-[#1557B0] dark:text-sky-400 shrink-0" />
                    <span className="font-mono">
                      {(selectedOfficeEntry.office.isDemoData
                        ? null
                        : selectedOfficeEntry.office.contactPhone) ||
                        tr(lang, 'Pending verification', 'ಪರಿಶೀಲನೆ ಬಾಕಿ')}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                    <Clock className="w-3.5 h-3.5 text-[#1557B0] dark:text-sky-400 shrink-0" />
                    <span>{tr(lang, 'Mon–Sat · 10:00 AM – 5:30 PM', 'ಸೋಮ–ಶನಿ · ಬೆ 10:00 – ಸಂ 5:30')}</span>
                  </div>
                  <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                    <Mail className="w-3.5 h-3.5 text-[#1557B0] dark:text-sky-400 shrink-0" />
                    <span className="truncate">
                      {(selectedOfficeEntry.office.isDemoData
                        ? null
                        : selectedOfficeEntry.office.contactEmail) ||
                        tr(lang, 'Pending verification', 'ಪರಿಶೀಲನೆ ಬಾಕಿ')}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300 font-mono">
                    <MapPin className="w-3.5 h-3.5 text-[#1557B0] dark:text-sky-400 shrink-0" />
                    <span>
                      {selectedOfficeEntry.isLocationVerified && selectedOfficeEntry.hasValidCoords
                        ? `${selectedOfficeEntry.lat.toFixed(4)}, ${selectedOfficeEntry.lng.toFixed(4)}`
                        : tr(lang, 'Awaiting GPS verification', 'GPS ಪರಿಶೀಲನೆ ಬಾಕಿ')}
                    </span>
                  </div>
                </div>

                {activeServiceNames.length > 0 && (
                  <div className="pt-1 text-xs">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      {tr(lang, 'Available Services:', 'ಲಭ್ಯವಿರುವ ಸೇವೆಗಳು:')}{' '}
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      {activeServiceNames.join(' · ')}
                    </span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                  <span className="text-xs text-slate-500">
                    {tr(lang, 'Daily Token Capacity:', 'ದೈನಂದಿನ ಟೋಕನ್ ಸಾಮರ್ಥ್ಯ:')} {selectedOfficeEntry.office.dailyCapacity}/{tr(lang, 'day', 'ದಿನ')}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {selectedOfficeNavLinks?.canNavigate && selectedOfficeNavLinks.openUrl && (
                      <>
                        <a
                          href={selectedOfficeNavLinks.openUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="portal-btn inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>
                            {selectedOfficeNavLinks.destinationType === 'search_only'
                              ? tr(lang, 'Search in Google Maps', 'ಗೂಗಲ್ ಮ್ಯಾಪ್ಸ್‌ನಲ್ಲಿ ಹುಡುಕಿ')
                              : tr(lang, 'Open in Google Maps', 'ಗೂಗಲ್ ಮ್ಯಾಪ್ಸ್‌ನಲ್ಲಿ ತೆರೆಯಿರಿ')}
                          </span>
                        </a>
                        {selectedOfficeNavLinks.directionsUrl && (
                          <a
                            href={selectedOfficeNavLinks.directionsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="portal-btn inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-blue-200 dark:border-slate-700 text-[#1557B0] dark:text-sky-300 hover:bg-blue-50 dark:hover:bg-slate-800"
                          >
                            <Navigation className="w-3.5 h-3.5" />
                            <span>{tr(lang, 'Get Directions', 'ಮಾರ್ಗದರ್ಶನ ಪಡೆಯಿರಿ')}</span>
                          </a>
                        )}
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setBookDistrictId(String(selectedOfficeEntry.office.districtId));
                        setBookTalukId(String(selectedOfficeEntry.office.talukId));
                        setBookOfficeId(String(selectedOfficeEntry.office.id));
                        setActiveTab('book');
                      }}
                      className="portal-btn px-4 py-2 text-xs font-semibold rounded-lg bg-[#1557B0] hover:bg-[#0E438C] text-white cursor-pointer"
                    >
                      {tr(lang, 'Book Service at This Office', 'ಈ ಕಚೇರಿಯಲ್ಲಿ ಸೇವೆ ಬುಕ್ ಮಾಡಿ')}
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Distinct State 1: No municipal body applicable to the selected location (Rural GP/TP jurisdiction) */}
          {filteredSortedOffices.length === 0 && selectedNonMunicipalRuralInfo ? (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-sky-200 dark:border-sky-800 p-6 space-y-3">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0">
                  <Info className="w-5 h-5" />
                </div>
                <div className="space-y-1.5">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {tr(
                      lang,
                      'No municipal body applicable to the selected location',
                      'ಆಯ್ಕೆಮಾಡಿದ ಸ್ಥಳಕ್ಕೆ ಯಾವುದೇ ನಗರ ಸ್ಥಳೀಯ ಸಂಸ್ಥೆ ಅನ್ವಯಿಸುವುದಿಲ್ಲ'
                    )}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {lang === 'kn'
                      ? selectedNonMunicipalRuralInfo.reasonKn
                      : selectedNonMunicipalRuralInfo.reasonEn}
                  </p>
                  {sanitizeHttpUrl(selectedNonMunicipalRuralInfo.sourceUrl) && (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {tr(lang, 'Official District Reference:', 'ಅಧಿಕೃತ ಜಿಲ್ಲಾ ಉಲ್ಲೇಖ:')}{' '}
                      <a
                        href={sanitizeHttpUrl(selectedNonMunicipalRuralInfo.sourceUrl)!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#1557B0] dark:text-sky-400 hover:underline font-medium"
                      >
                        {selectedNonMunicipalRuralInfo.sourceUrl}
                      </a>
                    </p>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {selectedDistrictObj && (
                  <button
                    type="button"
                    onClick={() => {
                      setOfficeTalukId('');
                      setOfficeTypeFilter('');
                      setOfficeSearch('');
                    }}
                    className="portal-btn px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#0B2545] text-white hover:bg-[#13315C] cursor-pointer"
                  >
                    {tr(
                      lang,
                      `View All Municipal Offices in ${selectedDistrictObj.nameEn}`,
                      `${localizedName(lang, selectedDistrictObj)} ಜಿಲ್ಲೆಯ ಎಲ್ಲಾ ನಗರ ಕಚೇರಿಗಳನ್ನು ನೋಡಿ`
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleResetOfficeFilters}
                  className="portal-btn px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {tr(lang, 'Reset Filters', 'ಫಿಲ್ಟರ್ ತೆರವುಗೊಳಿಸಿ')}
                </button>
              </div>
            </div>
          ) : filteredSortedOffices.length === 0 ? (
            /* Distinct State 2: No matching office found */
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {tr(lang, 'No matching office found', 'ಹೊಂದಿಕೆಯಾಗುವ ಕಚೇರಿ ಕಂಡುಬಂದಿಲ್ಲ')}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {tr(
                    lang,
                    `No municipal office matched your current search or filter criteria. All 31 Karnataka districts (${totalVerifiedOfficesCount} verified offices${totalPendingOfficesCount > 0 ? `, ${totalPendingOfficesCount} pending verification` : ''}) are available — try clearing the search box or switching the taluk/body type filter.`,
                    `ನಿಮ್ಮ ಪ್ರಸ್ತುತ ಹುಡುಕಾಟ ಅಥವಾ ಫಿಲ್ಟರ್ ಮಾನದಂಡಗಳಿಗೆ ಯಾವುದೇ ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿ ಹೊಂದಿಕೆಯಾಗಿಲ್ಲ. ಎಲ್ಲಾ 31 ಕರ್ನಾಟಕ ಜಿಲ್ಲೆಗಳ (${totalVerifiedOfficesCount} ಪರಿಶೀಲಿತ ಕಚೇರಿಗಳು) ಮಾಹಿತಿ ಲಭ್ಯವಿದೆ — ಫಿಲ್ಟರ್ ತೆರವುಗೊಳಿಸಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.`
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleResetOfficeFilters}
                  className="portal-btn px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#0B2545] text-white hover:bg-[#13315C] cursor-pointer"
                >
                  {tr(lang, 'Reset Filters & Show All Offices', 'ಫಿಲ್ಟರ್ ತೆರವುಗೊಳಿಸಿ ಎಲ್ಲಾ ಕಚೇರಿಗಳನ್ನು ತೋರಿಸಿ')}
                </button>
                {selectedDistrictObj && (officeTalukId || officeTypeFilter || officeSearch) && (
                  <button
                    type="button"
                    onClick={() => {
                      setOfficeSearch('');
                      setOfficeTalukId('');
                      setOfficeTypeFilter('');
                    }}
                    className="portal-btn px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    {tr(
                      lang,
                      `Show All in ${selectedDistrictObj.nameEn}`,
                      `${localizedName(lang, selectedDistrictObj)} ಜಿಲ್ಲೆಯ ಎಲ್ಲಾ ಕಚೇರಿಗಳನ್ನು ತೋರಿಸಿ`
                    )}
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Distinct State 3: Office information not yet verified */}
              {verifiedFilteredCount === 0 && pendingFilteredCount > 0 && (
                <div className="bg-amber-50 dark:bg-amber-950/40 rounded-xl border border-amber-200 dark:border-amber-800 p-4 flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <h3 className="text-sm font-bold text-amber-900 dark:text-amber-200">
                      {tr(
                        lang,
                        'Office information not yet verified',
                        'ಕಚೇರಿ ಮಾಹಿತಿಯನ್ನು ಇನ್ನೂ ಪರಿಶೀಲಿಸಲಾಗಿಲ್ಲ'
                      )}
                    </h3>
                    <p className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
                      {tr(
                        lang,
                        `${pendingFilteredCount} municipal body ${pendingFilteredCount === 1 ? 'record is' : 'records are'} listed for this location, awaiting official source URL, address, and GPS verification by a Karnataka Municipal Administrator.`,
                        `ಈ ಸ್ಥಳಕ್ಕೆ ${pendingFilteredCount} ನಗರ ಸ್ಥಳೀಯ ಸಂಸ್ಥೆ ದಾಖಲೆಗಳು ಪಟ್ಟಿ ಮಾಡಲಾಗಿದ್ದು, ಅಧಿಕೃತ ಮೂಲ URL, ವಿಳಾಸ ಮತ್ತು GPS ಪರಿಶೀಲನೆ ಬಾಕಿ ಇದೆ.`
                      )}
                    </p>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredSortedOffices.map((entry) => {
                  const { office: o, district, taluk, distanceKm } = entry;
                  const isSelected = selectedOfficeId === o.id;
                  const safeSource = sanitizeHttpUrl(o.sourceUrl);
                  const verifiedAddress = o.isDemoData ? null : o.address;
                  const verifiedContactPhone = o.isDemoData ? null : o.contactPhone;
                  const cardNavLinks = buildGoogleMapsLinks({
                    verified: entry.isVerified,
                    locationVerified: entry.isLocationVerified,
                    lat: entry.lat,
                    lng: entry.lng,
                    title: o.nameEn,
                    address: o.address,
                    talukName: taluk?.nameEn,
                    districtName: district?.nameEn,
                    originCoords: userCoords,
                  });
                  return (
                    <div
                      key={o.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleSelectOfficeRecord(entry)}
                      onKeyDown={(ev) => {
                        if (ev.key === 'Enter' || ev.key === ' ') {
                          ev.preventDefault();
                          handleSelectOfficeRecord(entry);
                        }
                      }}
                      className={`portal-card text-left bg-white dark:bg-slate-900 rounded-xl border p-5 cursor-pointer transition-colors ${
                        isSelected
                          ? 'border-[#0B2545] dark:border-sky-400 ring-1 ring-[#0B2545]/30'
                          : 'border-slate-200 dark:border-slate-800 hover:border-slate-400'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 mb-1">
                            <span className="inline-flex items-center px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold text-[#0B2545] dark:text-sky-300">
                              {o.officeType}
                            </span>
                            {entry.isVerified ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                                <CheckCircle2 className="w-2.5 h-2.5" />
                                <span>{tr(lang, 'Office Verified', 'ಕಚೇರಿ ಪರಿಶೀಲಿತ')}</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/60 text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                                <AlertTriangle className="w-2.5 h-2.5" />
                                <span>
                                  {entry.verificationStatus === 'needs_review'
                                    ? tr(lang, 'Office Needs Review', 'ಕಚೇರಿ ಪರಿಶೀಲನೆ ಅಗತ್ಯ')
                                    : tr(lang, 'Office Pending', 'ಕಚೇರಿ ಪರಿಶೀಲನೆ ಬಾಕಿ')}
                                </span>
                              </span>
                            )}
                            {entry.isLocationVerified ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-[10px] font-semibold text-[#1557B0] dark:text-sky-300">
                                <MapPin className="w-2.5 h-2.5" />
                                <span>{tr(lang, 'GPS Verified', 'GPS ಪರಿಶೀಲಿತ')}</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold text-slate-600 dark:text-slate-400">
                                <MapPin className="w-2.5 h-2.5" />
                                <span>{tr(lang, 'GPS Pending', 'GPS ಬಾಕಿ')}</span>
                              </span>
                            )}
                          </div>
                          <p className="text-sm font-semibold text-slate-900 dark:text-white">
                            {localizedName(lang, o)}
                          </p>
                          {(district || taluk) && (
                            <p className="text-[11px] font-medium text-[#1557B0] dark:text-sky-400 mt-0.5">
                              {[district ? localizedName(lang, district) : '', taluk ? localizedName(lang, taluk) : '']
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          )}
                          <p className="text-xs text-slate-500 mt-1">
                            {verifiedAddress ||
                              tr(
                                lang,
                                'Official address pending verification',
                                'ಅಧಿಕೃತ ವಿಳಾಸ ಪರಿಶೀಲನೆ ಬಾಕಿ ಇದೆ'
                              )}
                          </p>
                        </div>
                        {distanceKm !== null && (
                          <span className="font-mono text-xs font-semibold text-[#0B2545] dark:text-sky-400 whitespace-nowrap tabular-nums">
                            {distanceKm} {tr(lang, 'km', 'ಕಿ.ಮೀ')}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 font-mono mt-3">
                        {o.officeCode}
                        {verifiedContactPhone
                          ? ` · ${tr(lang, 'Tel:', 'ದೂರವಾಣಿ:')} ${verifiedContactPhone}`
                          : ''}
                        {` · ${tr(lang, 'Capacity:', 'ಸಾಮರ್ಥ್ಯ:')} ${o.dailyCapacity}/${tr(lang, 'day', 'ದಿನ')}`}
                      </p>
                      {(cardNavLinks.canNavigate || safeSource) && (
                        <div className="flex flex-wrap items-center gap-2 mt-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                          {cardNavLinks.canNavigate && cardNavLinks.openUrl && (
                            <a
                              href={cardNavLinks.openUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(ev) => ev.stopPropagation()}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span>
                                {cardNavLinks.destinationType === 'search_only'
                                  ? tr(lang, 'Search in Google Maps', 'ಗೂಗಲ್ ಮ್ಯಾಪ್ಸ್‌ನಲ್ಲಿ ಹುಡುಕಿ')
                                  : tr(lang, 'Open in Google Maps', 'ಗೂಗಲ್ ಮ್ಯಾಪ್ಸ್‌ನಲ್ಲಿ ತೆರೆಯಿರಿ')}
                              </span>
                            </a>
                          )}
                          {cardNavLinks.canNavigate && cardNavLinks.directionsUrl && (
                            <a
                              href={cardNavLinks.directionsUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(ev) => ev.stopPropagation()}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md bg-[#1557B0] hover:bg-[#0B2D6B] text-white"
                            >
                              <Navigation className="w-3 h-3" />
                              <span>{tr(lang, 'Get Directions', 'ಮಾರ್ಗದರ್ಶನ ಪಡೆಯಿರಿ')}</span>
                            </a>
                          )}
                          {safeSource && entry.isVerified && (
                            <a
                              href={safeSource}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(ev) => ev.stopPropagation()}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md text-[#1557B0] dark:text-sky-400 hover:underline"
                            >
                              <Globe className="w-3 h-3" />
                              <span>{tr(lang, 'Open Official Website', 'ಅಧಿಕೃತ ವೆಬ್‌ಸೈಟ್ ತೆರೆಯಿರಿ')}</span>
                            </a>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB: CITIZEN REMINDERS (Integrated inside existing Citizen Dashboard layout) */}
      {activeTab === 'reminders' && (
        <CitizenRemindersSection
          lang={lang}
          token={token}
          onNavigateTab={setActiveTab}
          onCountsUpdated={setLiveReminderCounts}
          refreshTrigger={reminderRefreshNonce}
        />
      )}

      {/* TAB: CITIZEN CATEGORY / ನಾಗರಿಕರ ವರ್ಗ (Integrated inside existing Citizen Dashboard layout) */}
      {activeTab === 'citizen_category' && (
        <CitizenCategorySection
          lang={lang}
          token={token}
          onUpdated={loadData}
        />
      )}

      {/* TAB: PUBLIC HOLIDAYS / ಸಾರ್ವಜನಿಕ ರಜಾದಿನಗಳು (View Only — Connected to Admin Holiday Management) */}
      {activeTab === 'holidays' && (
        <PublicHolidaysView
          mode="citizen"
          lang={lang}
          token={token}
          onRescheduleAppointments={() => setActiveTab('my_appointments')}
          onOpenBookAppointment={() => setActiveTab('book')}
        />
      )}

      {/* TAB 7: NOTIFICATION CENTRE */}
      {activeTab === 'notifications' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                {t(lang, 'navNotifications')}
              </h1>
              <p className="text-xs text-slate-500 mt-1">
                {tr(
                  lang,
                  'Queue alerts, 1-day-prior appointment reminders, and SMS/Email delivery status logs.',
                  'ಸರತಿ ಎಚ್ಚರಿಕೆಗಳು, 1 ದಿನ ಮುಂಚಿತ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಜ್ಞಾಪನೆಗಳು ಮತ್ತು SMS/ಇಮೇಲ್ ವಿತರಣಾ ಸ್ಥಿತಿ ದಾಖಲೆಗಳು.'
                )}
              </p>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkNotificationsRead}
                className="portal-btn inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{tr(lang, 'Mark All Read', 'ಎಲ್ಲವನ್ನೂ ಓದಿದೆ ಎಂದು ಗುರುತಿಸಿ')}</span>
              </button>
            )}
          </div>

          {/* SMS Token Arrival Consent Control */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                {tr(lang, 'SMS Token Arrival Alerts', 'SMS ಟೋಕನ್ ಆಗಮನ ಎಚ್ಚರಿಕೆಗಳು')}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                {user?.mobile
                  ? tr(
                      lang,
                      `Receive automatic SMS alerts when your municipal queue token is called to a counter (Registered mobile: ****${user.mobile.slice(-4)}).`,
                      `ನಿಮ್ಮ ಟೋಕನ್ ಕೌಂಟರ್‌ಗೆ ಕರೆದಾಗ ಸ್ವಯಂಚಾಲಿತ SMS ಎಚ್ಚರಿಕೆ ಪಡೆಯಿರಿ (ನೋಂದಾಯಿತ ಮೊಬೈಲ್: ****${user.mobile.slice(-4)}).`
                    )
                  : tr(
                      lang,
                      'No mobile number is registered on your account yet. In-app alerts remain active.',
                      'ನಿಮ್ಮ ಖಾತೆಯಲ್ಲಿ ಇನ್ನೂ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ನೋಂದಾಯಿಸಿಲ್ಲ. ಆ್ಯಪ್ ಎಚ್ಚರಿಕೆಗಳು ಸಕ್ರಿಯವಾಗಿರುತ್ತವೆ.'
                    )}
              </p>
            </div>
            <label className="inline-flex items-center gap-2.5 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={data?.profile?.smsConsent !== false}
                disabled={savingSmsConsent}
                onChange={(e) => handleToggleSmsConsent(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-[#0B2545] focus:ring-[#1557B0] cursor-pointer"
              />
              <span>
                {savingSmsConsent
                  ? tr(lang, 'Saving...', 'ಉಳಿಸುತ್ತಿದೆ...')
                  : data?.profile?.smsConsent !== false
                    ? tr(lang, 'SMS Alerts Enabled', 'SMS ಎಚ್ಚರಿಕೆ ಸಕ್ರಿಯ')
                    : tr(lang, 'SMS Alerts Opted Out', 'SMS ಎಚ್ಚರಿಕೆ ವಿರಾಮ')}
              </span>
            </label>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800">
            {!data || data.notifications.length === 0 ? (
              <p className="p-8 text-center text-xs text-slate-500">
                {tr(lang, 'No notifications yet.', 'ಇನ್ನೂ ಯಾವುದೇ ಅಧಿಸೂಚನೆಗಳಿಲ್ಲ.')}
              </p>
            ) : (
              data.notifications.map((n) => {
                const localized = localizeNotification(lang, n, referenceData);
                return (
                  <div
                    key={n.id}
                    className={`p-4 flex items-start justify-between gap-4 ${
                      n.isRead ? '' : 'bg-blue-50/50 dark:bg-slate-800/50'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-slate-900 dark:text-white">
                          {localized.title}
                        </p>
                        <span className="text-[11px] font-semibold text-[#0756C8] dark:text-sky-400">
                          · {localized.typeLabel}
                        </span>
                        <span
                          className={`text-[11px] font-semibold ${
                            n.isRead
                              ? 'text-slate-400'
                              : 'text-[#1557B0] dark:text-sky-400'
                          }`}
                        >
                          · {n.isRead ? tr(lang, 'Read', 'ಓದಲಾಗಿದೆ') : tr(lang, 'Unread', 'ಓದಿಲ್ಲ')}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 whitespace-pre-line">
                        {localized.message}
                      </p>
                      <p className="text-[11px] text-slate-500 font-mono mt-1.5">
                        {tr(lang, 'Channel:', 'ಮಾಧ್ಯಮ:')} {localized.channelLabel}
                        {n.providerName && n.providerName !== 'portal_in_app'
                          ? ` (${n.providerName.toUpperCase()})`
                          : ''}{' '}
                        · {tr(lang, 'Status:', 'ಸ್ಥಿತಿ:')}{' '}
                        {localized.statusLabel || translateStatus(lang, n.deliveryStatus)}
                        {n.recipientMobileMasked ? ` · ${n.recipientMobileMasked}` : ''}
                        {localized.deliveryDetail ? ` · ${localized.deliveryDetail}` : ''}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-2 shrink-0">
                      <span className="text-[11px] font-mono text-slate-400 whitespace-nowrap">
                        {formatIstDateTime(n.createdAt, lang)}
                      </span>
                      {!n.isRead && (
                        <button
                          type="button"
                          onClick={() => handleMarkSingleNotificationRead(n.id)}
                          className="px-2.5 py-1 text-[11px] font-semibold rounded-md border border-blue-200 dark:border-slate-700 text-[#1557B0] dark:text-sky-300 hover:bg-blue-50 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          {tr(lang, 'Mark as Read', 'ಓದಿದೆ ಎಂದು ಗುರುತಿಸಿ')}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {activeTab === 'smart_tools' && (
        <SmartCitizenTools
          appointments={data?.appointments || []}
          onDataChanged={loadData}
          initialApplicationId={trackedApplicationId}
        />
      )}

      {/* SIDEBAR & QUICK LINK VIEWS */}
      {activeTab === 'profile' && (
        <CitizenProfileView
          lang={lang}
          user={user}
          data={data}
          referenceData={referenceData}
          onNavigateTab={setActiveTab}
        />
      )}

      {activeTab === 'my_appointments' && (
        <CitizenAppointmentsView
          lang={lang}
          user={user}
          data={data}
          referenceData={referenceData}
          onNavigateTab={setActiveTab}
          onOpenReceiptModal={setReceiptModal}
          onUploadApptDoc={handleUploadDoc}
          onDownloadDocument={handleDownloadDocument}
          onPreviewDocument={handlePreviewDocument}
          onReuploadDocument={handleReuploadDocument}
          reuploadingDocId={reuploadingDocId}
          onCancelAppointment={handleCancelAppointment}
          uploadingForAppt={uploadingForAppt}
        />
      )}

      {activeTab === 'downloads' && (
        <CitizenDownloadsView
          lang={lang}
          user={user}
          data={data}
          referenceData={referenceData}
          onNavigateTab={setActiveTab}
          onDownloadDocument={handleDownloadDocument}
          onPreviewDocument={handlePreviewDocument}
          onReuploadDocument={handleReuploadDocument}
          reuploadingDocId={reuploadingDocId}
        />
      )}

      {activeTab === 'find_office' && (
        <FindOfficeDocumentsView
          lang={lang}
          user={user}
          referenceData={referenceData}
          onBookMunicipalService={handleBookFromDirectory}
          onViewMunicipalOfficeOnMap={handleFocusOfficeInLocator}
          stepBackRef={findOfficeStepBackRef}
          onSubStepChange={setFindOfficeSubStepLabel}
        />
      )}

      {activeTab === 'help' && (
        <CitizenHelpView
          lang={lang}
          user={user}
          data={data}
          referenceData={referenceData}
          onNavigateTab={setActiveTab}
        />
      )}

      {/* Secure Uploaded Document Preview Modal */}
      {previewDoc && (
        <div className="portal-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <div className="portal-modal-panel w-full max-w-3xl bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
            <div className="bg-[#0E3F8A] text-white px-5 py-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <PortalBackButton
                  lang={lang}
                  onClick={closePreviewModal}
                  variant="dark"
                  className="!py-1 !px-2.5 text-xs"
                />
                <p className="text-sm font-bold truncate">{previewDoc.name}</p>
              </div>
              <button
                type="button"
                onClick={closePreviewModal}
                className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer"
                aria-label={tr(lang, 'Close preview', 'ಮುನ್ನೋಟ ಮುಚ್ಚಿ')}
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 bg-slate-100 dark:bg-slate-950 p-4 overflow-auto flex items-center justify-center min-h-[360px]">
              {previewDoc.contentType.startsWith('image/') ? (
                <img
                  src={previewDoc.url}
                  alt={previewDoc.name}
                  className="max-w-full max-h-[68vh] object-contain rounded-lg shadow-sm"
                />
              ) : (
                <iframe
                  src={previewDoc.url}
                  title={previewDoc.name}
                  className="w-full h-[68vh] rounded-lg border border-slate-200 dark:border-slate-800 bg-white"
                />
              )}
            </div>
          </div>
        </div>
      )}

      {confirmationStage && (
        <ApplicationConfirmationModal
          lang={lang}
          stage={confirmationStage}
          reviewData={reviewPayload}
          successData={successPayload}
          submitting={submittingBook}
          submitError={confirmationError}
          onBackToEdit={handleBackToEdit}
          onConfirmSubmit={handleConfirmApplicationSubmit}
          onTrackApplication={handleTrackSubmittedApplication}
          onBackToDashboard={handleBackToDashboardFromSuccess}
          onViewTokenReceipt={
            lastReceiptPayload
              ? () => {
                  setConfirmationStage(null);
                  setReceiptModal(lastReceiptPayload);
                }
              : undefined
          }
        />
      )}

      {receiptModal && (
        <TokenReceiptModal receipt={receiptModal} onClose={() => setReceiptModal(null)} />
      )}
      </React.Suspense>
    </CitizenPortalShell>
  );
};
