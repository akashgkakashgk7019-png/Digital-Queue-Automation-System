import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bell,
  Calendar,
  Check,
  Clock,
  Cpu,
  Home,
  Info,
  LayoutGrid,
  Leaf,
  List,
  Mail,
  MapPin,
  Maximize2,
  Megaphone,
  Minimize2,
  Monitor,
  PauseCircle,
  RefreshCw,
  Search,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import vidhanaSoudhaImg from '../assets/images/vidhana_soudha_hero_1796813470348.jpg';
import { apiFetch } from '../lib/api.ts';
import { announceTokenVoice } from '../lib/speech.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { localizedName, tr, translateStatus } from '../i18n/translations.ts';
import { KarnatakaEmblem } from './Emblem.tsx';
import { PortalInfoModal } from './PortalInfoModal.tsx';
import type { PublicModalKind } from './PortalPublicHeader.tsx';
import { SearchableOfficeSelector } from './SearchableOfficeSelector.tsx';
import type { IotDeviceInfo, LangCode, MunicipalOffice, TokenCallEvent } from '../types/index.ts';

interface ServingTokenItem {
  id: number;
  tokenNumber: string;
  counterNumber: string;
  assignedCounter: string;
  departmentNameEn: string;
  departmentNameKn: string;
  serviceNameEn: string;
  serviceNameKn: string;
  callStatus: 'called' | 'serving' | 'recalled';
  calledAt: string | null;
  startedAt: string | null;
  lastUpdatedAt: string | null;
}

interface WaitingTokenItem {
  id: number;
  tokenNumber: string;
  position: number;
  priorityScore: number;
  departmentNameEn: string;
  departmentNameKn: string;
  serviceNameEn: string;
  serviceNameKn: string;
  counterNumber: string | null;
  status: 'next' | 'waiting';
  estimatedMinutes: number | null;
}

interface TokenLookupResult {
  found: boolean;
  tokenNumber: string;
  status?: string;
  position?: number | null;
  tokensAhead?: number;
  estimatedWaitMinutes?: number | null;
  hasSufficientWaitData?: boolean;
  counterNumber?: string | null;
  departmentNameEn?: string;
  departmentNameKn?: string;
  serviceNameEn?: string;
  serviceNameKn?: string;
  calledAt?: string | null;
  completedAt?: string | null;
}

interface LiveBoardResponse {
  office: MunicipalOffice;
  district: { id: number; nameEn: string; nameKn: string } | null;
  taluk: { id: number; nameEn: string; nameKn: string } | null;
  date: string;
  serverTime?: string;
  currentlyServingToken: string | null;
  nextToken: string | null;
  nextTokenDetails?: {
    tokenNumber: string;
    counterNumber: string | null;
    departmentNameEn: string;
    departmentNameKn: string;
    serviceNameEn: string;
    serviceNameKn: string;
    status: 'next';
  } | null;
  serving: ServingTokenItem[];
  waiting: WaitingTokenItem[];
  totalWaiting: number;
  skippedCount: number;
  completedCount: number;
  totalToday: number;
  avgMinutesPerToken: number | null;
  estimatedWaitMinutes: number | null;
  hasSufficientWaitData: boolean;
  countersSummary?: {
    total: number;
    active: number;
    paused: number;
    closed: number;
    queueState: 'active' | 'paused' | 'no_active_counter' | 'idle';
  };
  oledMirror?: {
    hasActiveToken: boolean;
    tokenNumber: string | null;
    counterNumber: string | null;
    nextToken: string | null;
    deviceCode: string;
    deviceMode: 'simulation' | 'hardware';
    deviceStatus: 'online' | 'offline' | 'simulated';
    lastHeartbeatAt: string | null;
  };
  tokenLookup?: TokenLookupResult | null;
  iotDevices: IotDeviceInfo[];
}

interface OfficeAnnouncement {
  id: number;
  title: string;
  messageEn: string;
  messageKn: string;
  priority: string;
}

function formatClockDate(date: Date, lang: LangCode): string {
  try {
    return date.toLocaleDateString(lang === 'kn' ? 'kn-IN' : 'en-IN', {
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function formatTimeShort(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
}

function getStatusAccentClass(status: string | undefined): string {
  switch ((status || '').toLowerCase()) {
    case 'serving':
    case 'called':
    case 'recalled':
      return 'text-[#16A34A] font-bold';
    case 'next':
      return 'text-[#0645A8] font-bold';
    case 'waiting':
    case 'booked':
    case 'confirmed':
      return 'text-[#082B60] font-semibold';
    case 'completed':
      return 'text-slate-600 font-semibold';
    case 'skipped':
    case 'missed':
      return 'text-[#D97706] font-semibold';
    case 'cancelled':
      return 'text-rose-700 font-semibold';
    default:
      return 'text-slate-700 font-semibold';
  }
}

export const LiveDisplayBoard: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { user, referenceData, socket, socketConnected, lang, setLang } = useAuth();

  const defaultOfficeId = useMemo(() => {
    if (user?.employeeProfile?.officeId) return user.employeeProfile.officeId;
    return referenceData?.offices?.[0]?.id || 1;
  }, [user, referenceData]);

  const [selectedOfficeId, setSelectedOfficeId] = useState<number>(defaultOfficeId);
  const hasUserSelectedOfficeRef = useRef(false);

  useEffect(() => {
    if (!hasUserSelectedOfficeRef.current && defaultOfficeId && defaultOfficeId !== selectedOfficeId) {
      setSelectedOfficeId(defaultOfficeId);
    }
  }, [defaultOfficeId, selectedOfficeId]);

  const [board, setBoard] = useState<LiveBoardResponse | null>(null);
  const [loadingBoard, setLoadingBoard] = useState<boolean>(true);
  const [announcements, setAnnouncements] = useState<OfficeAnnouncement[]>([]);
  const [lookupInput, setLookupInput] = useState('');
  const [activeLookupToken, setActiveLookupToken] = useState('');
  const [lookupBusy, setLookupBusy] = useState(false);

  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);

  const [audioEnabled, setAudioEnabled] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [clock, setClock] = useState(() => new Date());
  const [activeModal, setActiveModal] = useState<PublicModalKind>(null);
  const [noticeExpanded, setNoticeExpanded] = useState(false);

  const [liveCallEvent, setLiveCallEvent] = useState<TokenCallEvent | null>(null);
  const [highlightActive, setHighlightActive] = useState(false);
  const highlightTimerRef = useRef<number | null>(null);
  const boardContainerRef = useRef<HTMLDivElement | null>(null);
  const tokenInputRef = useRef<HTMLInputElement | null>(null);

  const triggerHighlight = useCallback(() => {
    setHighlightActive(true);
    if (highlightTimerRef.current) {
      window.clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightActive(false);
    }, 4500);
  }, []);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  const loadBoard = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!selectedOfficeId) return;
      if (!opts?.silent) {
        setLoadingBoard(true);
      }
      try {
        const qs = activeLookupToken.trim()
          ? `?tokenNumber=${encodeURIComponent(activeLookupToken.trim())}`
          : '';
        const [data, annRes] = await Promise.all([
          apiFetch<LiveBoardResponse>(`/api/public/live-board/${selectedOfficeId}${qs}`),
          apiFetch<{ announcements: OfficeAnnouncement[] }>(
            `/api/smart/announcements?officeId=${selectedOfficeId}`
          ).catch(() => ({ announcements: [] })),
        ]);
        setBoard((prev) => {
          if (data.office.id !== selectedOfficeId) return prev;
          return data;
        });
        setAnnouncements(annRes.announcements || []);
        setSyncError(null);
        setLastSyncedAt(new Date());
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to synchronize live queue data with the server.';
        setSyncError(message);
      } finally {
        setLoadingBoard(false);
        setLookupBusy(false);
      }
    },
    [selectedOfficeId, activeLookupToken]
  );

  // Strict office-wise isolation on office change
  const handleSelectOffice = useCallback((nextOfficeId: number) => {
    hasUserSelectedOfficeRef.current = true;
    setSelectedOfficeId(nextOfficeId);
    setBoard(null);
    setAnnouncements([]);
    setLiveCallEvent(null);
    setHighlightActive(false);
    setLookupInput('');
    setActiveLookupToken('');
    setSyncError(null);
    setLoadingBoard(true);
  }, []);

  useEffect(() => {
    loadBoard();
    const onOnline = () => {
      setIsOnline(true);
      loadBoard({ silent: true });
    };
    const onOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [loadBoard]);

  // Automatic background recovery polling only when connection is degraded
  useEffect(() => {
    if (isOnline && socketConnected && !syncError) return;
    const retryTimer = window.setInterval(() => {
      if (navigator.onLine) {
        loadBoard({ silent: true });
      }
    }, 8000);
    return () => window.clearInterval(retryTimer);
  }, [isOnline, socketConnected, syncError, loadBoard]);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Socket.IO room subscription, live updates, voice announcement & auto re-join
  useEffect(() => {
    if (!socket || !selectedOfficeId) return;

    const joinOfficeRoom = () => {
      socket.emit('join:office', selectedOfficeId);
    };

    joinOfficeRoom();

    const onConnect = () => {
      joinOfficeRoom();
      loadBoard({ silent: true });
    };

    const onQueueUpdated = (payload: { officeId?: number }) => {
      if (payload?.officeId && payload.officeId !== selectedOfficeId) return;
      loadBoard({ silent: true });
    };

    const onTokenCalled = (payload: TokenCallEvent) => {
      if (!payload || payload.officeId !== selectedOfficeId) return;
      if (payload.active === false || payload.tokenNumber === 'No Active Token') {
        setLiveCallEvent(null);
      } else {
        setLiveCallEvent(payload);
        triggerHighlight();
        if (audioEnabled && payload.shouldAnnounce !== false && payload.tokenNumber) {
          announceTokenVoice(payload.tokenNumber, payload.counterNumber || 'Counter 1', lang);
        }
      }
      loadBoard({ silent: true });
    };

    const onIotDisplayUpdate = (payload: TokenCallEvent) => {
      if (!payload || payload.officeId !== selectedOfficeId) return;
      if (payload.active === false || payload.tokenNumber === 'No Active Token') {
        setLiveCallEvent(null);
      } else {
        setLiveCallEvent(payload);
      }
      loadBoard({ silent: true });
    };

    socket.on('connect', onConnect);
    socket.on('queue:updated', onQueueUpdated);
    socket.on('token:called', onTokenCalled);
    socket.on('iot:display_update', onIotDisplayUpdate);

    return () => {
      socket.emit('leave:office', selectedOfficeId);
      socket.off('connect', onConnect);
      socket.off('queue:updated', onQueueUpdated);
      socket.off('token:called', onTokenCalled);
      socket.off('iot:display_update', onIotDisplayUpdate);
    };
  }, [socket, selectedOfficeId, loadBoard, audioEnabled, lang, triggerHighlight]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        if (boardContainerRef.current?.requestFullscreen) {
          await boardContainerRef.current.requestFullscreen();
        } else if (document.documentElement.requestFullscreen) {
          await document.documentElement.requestFullscreen();
        }
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      setIsFullscreen((prev) => !prev);
    }
  };

  const selectedOffice = useMemo(() => {
    if (board?.office && board.office.id === selectedOfficeId) return board.office;
    return referenceData?.offices?.find((o) => o.id === selectedOfficeId) || null;
  }, [board, referenceData, selectedOfficeId]);

  const districtInfo = useMemo(() => {
    if (board?.district && board.office.id === selectedOfficeId) return board.district;
    if (!selectedOffice) return null;
    return referenceData?.districts?.find((d) => d.id === selectedOffice.districtId) || null;
  }, [board, selectedOffice, referenceData, selectedOfficeId]);

  const talukInfo = useMemo(() => {
    if (board?.taluk && board.office.id === selectedOfficeId) return board.taluk;
    if (!selectedOffice) return null;
    return referenceData?.taluks?.find((tk) => tk.id === selectedOffice.talukId) || null;
  }, [board, selectedOffice, referenceData, selectedOfficeId]);

  // Deduplicate office announcements so each notice appears strictly once
  const uniqueAnnouncements = useMemo(() => {
    const seen = new Set<string>();
    const result: OfficeAnnouncement[] = [];
    for (const ann of announcements) {
      const key = `${(ann.title || '').trim().toLowerCase()}::${(ann.messageEn || '').trim().toLowerCase()}`;
      if (!seen.has(key)) {
        seen.add(key);
        result.push(ann);
      }
    }
    return result;
  }, [announcements]);

  // Derived active serving state — strictly NEVER shows a completed token as active
  const primaryServing: ServingTokenItem | null = board?.serving?.[0] || null;
  const secondaryServing: ServingTokenItem[] = board?.serving?.slice(1) || [];
  const nextTokenDetails = board?.nextTokenDetails || null;
  const queueState = board?.countersSummary?.queueState || (primaryServing ? 'active' : 'idle');

  // Canonical ESP32 OLED mirror state synchronized with live queue
  const oledHasActive = Boolean(primaryServing);
  const oledTokenNumber = primaryServing ? primaryServing.tokenNumber : null;
  const oledCounterNumber = primaryServing ? primaryServing.counterNumber : null;
  const oledNextToken = board?.nextToken || null;
  const oledDeviceCode =
    board?.oledMirror?.deviceCode || board?.iotDevices?.[0]?.deviceCode || 'ESP32 - SIM';

  const isFullySynced = isOnline && socketConnected && !syncError;
  const syncStatusLabel = !isOnline
    ? tr(lang, 'Offline', 'ಆಫ್‌ಲೈನ್')
    : syncError
      ? tr(lang, 'Sync Warning', 'ಸಿಂಕ್ ಎಚ್ಚರಿಕೆ')
      : !socketConnected
        ? tr(lang, 'Reconnecting...', 'ಮರುಸಂಪರ್ಕಿಸಲಾಗುತ್ತಿದೆ...')
        : tr(lang, 'Live Sync Active', 'ನೇರ ಸಿಂಕ್ ಸಕ್ರಿಯ');

  const activeCallAnnouncement = useMemo(() => {
    if (primaryServing) {
      const isRecalled =
        primaryServing.callStatus === 'recalled' ||
        (liveCallEvent?.tokenNumber === primaryServing.tokenNumber && liveCallEvent?.isRecall);
      return {
        kind: isRecalled ? ('recalled' as const) : ('called' as const),
        tokenNumber: primaryServing.tokenNumber,
        counterNumber: primaryServing.counterNumber,
        departmentName:
          lang === 'kn' ? primaryServing.departmentNameKn : primaryServing.departmentNameEn,
        serviceName:
          lang === 'kn' ? primaryServing.serviceNameKn : primaryServing.serviceNameEn,
        updatedAt: primaryServing.lastUpdatedAt || primaryServing.calledAt,
      };
    }
    if (queueState === 'paused') {
      return { kind: 'paused' as const };
    }
    return { kind: 'no_active_counter' as const };
  }, [primaryServing, liveCallEvent, queueState, lang]);

  const handleTrackSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = lookupInput.trim().toUpperCase();
    if (!cleaned) return;
    setLookupBusy(true);
    if (cleaned === activeLookupToken) {
      loadBoard({ silent: true });
    } else {
      setActiveLookupToken(cleaned);
    }
  };

  const handleFocusTokenTracker = () => {
    setActiveModal(null);
    tokenInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    window.setTimeout(() => {
      tokenInputRef.current?.focus();
    }, 250);
  };

  const handleExitToPortal = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    onClose();
  };

  return (
    <div
      ref={boardContainerRef}
      className={`min-h-screen bg-[#F1F5FB] text-[#082B60] flex flex-col portal-fade-in ${
        isFullscreen ? 'fixed inset-0 z-50 overflow-y-auto' : ''
      }`}
    >
      {/* 1. TOP WHITE GOVERNMENT OF KARNATAKA HEADER */}
      <header className="bg-white border-b border-slate-200/90 shadow-2xs relative z-20">
        <div className="max-w-[1520px] mx-auto px-4 sm:px-6 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Left: Emblem + Government of Karnataka + Portal Title */}
          <div className="flex items-center gap-3.5 flex-wrap sm:flex-nowrap min-w-0">
            <div className="flex items-center gap-3 shrink-0">
              <KarnatakaEmblem className="w-11 h-11 shrink-0" />
              <div className="leading-tight">
                <p className="text-sm sm:text-[15px] font-extrabold text-[#082B60]">
                  {tr(lang, 'Government of Karnataka', 'ಕರ್ನಾಟಕ ಸರ್ಕಾರ')}
                </p>
                <p className="text-xs font-medium text-slate-600 mt-0.5">
                  {tr(lang, 'Directorate of Municipal Administration', 'ಪೌರಾಡಳಿತ ನಿರ್ದೇಶನಾಲಯ')}
                </p>
              </div>
            </div>

            <div className="hidden sm:block h-9 w-px bg-slate-300 shrink-0" aria-hidden="true" />

            <div className="min-w-0 leading-tight">
              <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-[#082B60] truncate">
                {tr(
                  lang,
                  'KA Municipal Queue – Live Token Display',
                  'ಕೆಎ ಮುನ್ಸಿಪಲ್ ಕ್ಯೂ – ನೇರ ಟೋಕನ್ ಪ್ರದರ್ಶನ'
                )}
              </h1>
              <p className="text-xs font-medium text-slate-600 mt-0.5 truncate">
                {tr(
                  lang,
                  'Digital Queue Automation System',
                  'ಡಿಜಿಟಲ್ ಕ್ಯೂ ಆಟೋಮೇಷನ್ ವ್ಯವಸ್ಥೆ'
                )}
              </p>
            </div>
          </div>

          {/* Right: Live Sync Indicator, Date & Time, Language Selector */}
          <div className="flex items-center gap-3 flex-wrap lg:justify-end">
            {/* Live Sync Status Indicator */}
            <div
              className={`inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-bold rounded-full border ${
                isFullySynced
                  ? 'bg-[#ECFDF3] border-[#16A34A]/50 text-[#15803D]'
                  : 'bg-[#FFF8E7] border-[#F59E0B]/60 text-[#92400E]'
              }`}
              title={
                lastSyncedAt
                  ? `${tr(lang, 'Last synced', 'ಕೊನೆಯ ಸಿಂಕ್')}: ${lastSyncedAt.toLocaleTimeString('en-IN')}`
                  : undefined
              }
            >
              <span
                className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                  isFullySynced ? 'bg-[#16A34A]' : 'bg-[#F59E0B] animate-pulse'
                }`}
                aria-hidden="true"
              />
              <span className="whitespace-nowrap">{syncStatusLabel}</span>
            </div>

            <div className="hidden sm:block h-7 w-px bg-slate-200" aria-hidden="true" />

            {/* Current Date & Time */}
            <div className="inline-flex items-center gap-2 text-right font-mono tabular-nums">
              <Clock className="w-4 h-4 text-[#082B60] shrink-0" />
              <div>
                <div className="text-xs sm:text-sm font-extrabold text-[#082B60] leading-tight whitespace-nowrap">
                  {clock.toLocaleTimeString('en-IN', {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                    hour12: true,
                  })}
                </div>
                <div className="text-[11px] font-sans font-medium text-slate-600 leading-tight whitespace-nowrap">
                  {formatClockDate(clock, lang)}
                </div>
              </div>
            </div>

            {/* English / Kannada Language Selector */}
            <div
              className="inline-flex items-center gap-1.5"
              role="group"
              aria-label={tr(lang, 'Language selector', 'ಭಾಷೆ ಆಯ್ಕೆ')}
            >
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`h-9 px-3.5 text-xs font-bold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  lang === 'en'
                    ? 'bg-[#0645A8] border-[#0645A8] text-white shadow-2xs'
                    : 'bg-white border-slate-300 text-[#082B60] hover:bg-[#EAF3FF]'
                }`}
              >
                English
              </button>
              <button
                type="button"
                onClick={() => setLang('kn')}
                className={`h-9 px-3.5 text-xs font-bold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  lang === 'kn'
                    ? 'bg-[#0645A8] border-[#0645A8] text-white shadow-2xs'
                    : 'bg-white border-slate-300 text-[#082B60] hover:bg-[#EAF3FF]'
                }`}
              >
                ಕನ್ನಡ
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* 2. VIDHANA SOUDHA HERO BANNER WITH GOLD CURVED BOTTOM BORDER */}
      <section
        aria-label={tr(lang, 'Selected Municipal Office Banner', 'ಆಯ್ಕೆಮಾಡಿದ ನಗರ ಪಾಲಿಕೆ ಬ್ಯಾನರ್')}
        className="relative bg-[#082B60] text-white overflow-hidden"
      >
        {/* Realistic Vidhana Soudha Photo Background on Right */}
        <div className="absolute inset-0 pointer-events-none select-none">
          <img
            src={vidhanaSoudhaImg}
            alt={tr(lang, 'Vidhana Soudha, Bengaluru', 'ವಿಧಾನ ಸೌಧ, ಬೆಂಗಳೂರು')}
            className="w-full h-full object-cover object-[72%_28%] sm:object-[78%_28%]"
          />
          {/* Deep Karnataka Navy Left-to-Right Blending Gradient */}
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(90deg, #082B60 0%, rgba(8, 43, 96, 0.96) 36%, rgba(6, 69, 168, 0.72) 56%, rgba(6, 69, 168, 0.14) 78%, rgba(8, 43, 96, 0.08) 100%)',
            }}
          />
        </div>

        {/* Hero Foreground Content: Municipal Office Name & Location */}
        <div className="relative z-10 max-w-[1520px] mx-auto px-4 sm:px-6 pt-5 pb-9 sm:pt-6 sm:pb-11 flex items-center justify-between gap-4">
          <div className="flex items-start gap-3 max-w-2xl">
            <div className="mt-0.5 shrink-0">
              <MapPin className="w-6 h-6 text-[#FFC928] drop-shadow-xs" />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg sm:text-xl md:text-2xl font-extrabold tracking-tight text-white leading-snug drop-shadow-xs">
                {selectedOffice
                  ? localizedName(lang, selectedOffice)
                  : tr(
                      lang,
                      'Karnataka Municipal Waiting Hall',
                      'ಕರ್ನಾಟಕ ನಗರ ಪಾಲಿಕೆ ನಿರೀಕ್ಷಣಾ ಸಭಾಂಗಣ'
                    )}
              </h2>
              <p className="text-xs sm:text-sm font-medium text-blue-100 mt-0.5">
                {districtInfo
                  ? `${localizedName(lang, districtInfo)}${
                      talukInfo ? `, ${localizedName(lang, talukInfo)}` : ''
                    }`
                  : tr(lang, 'Government of Karnataka · Urban Local Bodies', 'ಕರ್ನಾಟಕ ಸರ್ಕಾರ · ನಗರ ಸ್ಥಳೀಯ ಸಂಸ್ಥೆಗಳು')}
              </p>
            </div>
          </div>
        </div>

        {/* Gold Curved Decorative Bottom Border sweeping into Navigation Bar */}
        <svg
          viewBox="0 0 1440 44"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="absolute bottom-0 left-0 right-0 w-full h-7 sm:h-9 pointer-events-none z-10"
        >
          {/* Sweeping Government Gold Wave */}
          <path
            d="M0,4 C160,36 390,10 640,22 C930,36 1180,44 1440,34 L1440,44 L0,44 Z"
            fill="#FFC928"
          />
          {/* Deep Navy Seamless Transition into Nav Bar */}
          <path
            d="M0,18 C170,42 400,22 650,31 C940,42 1200,44 1440,38 L1440,44 L0,44 Z"
            fill="#082B60"
          />
        </svg>
      </section>

      {/* 3. OFFICIAL NAVY NAVIGATION BAR */}
      <nav
        aria-label={tr(lang, 'Portal Navigation', 'ಪೋರ್ಟಲ್ ನ್ಯಾವಿಗೇಷನ್')}
        className="bg-[#082B60] text-white border-b border-[#0645A8]/60 shadow-sm relative z-20"
      >
        <div className="max-w-[1520px] mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
          {/* Left Menu Links */}
          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => {
                setActiveModal(null);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={`inline-flex items-center gap-1.5 h-9 px-4 text-xs sm:text-sm font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeModal === null
                  ? 'bg-[#FFC928] text-[#082B60] shadow-xs'
                  : 'text-white/90 hover:bg-white/10'
              }`}
            >
              <Home className="w-4 h-4 shrink-0" />
              <span>{tr(lang, 'Home', 'ಮುಖಪುಟ')}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveModal('services')}
              className={`inline-flex items-center gap-1.5 h-9 px-3.5 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeModal === 'services'
                  ? 'bg-[#FFC928] text-[#082B60] font-bold'
                  : 'text-white hover:bg-white/10'
              }`}
            >
              <LayoutGrid className="w-4 h-4 text-[#FFC928] shrink-0" />
              <span>{tr(lang, 'Services', 'ಸೇವೆಗಳು')}</span>
            </button>

            <button
              type="button"
              onClick={handleFocusTokenTracker}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs sm:text-sm font-semibold rounded-lg text-white hover:bg-white/10 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Search className="w-4 h-4 text-[#FFC928] shrink-0" />
              <span>{tr(lang, 'Track Queue', 'ಸರತಿ ಟ್ರ್ಯಾಕ್')}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveModal('complaints')}
              className={`inline-flex items-center gap-1.5 h-9 px-3.5 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeModal === 'complaints'
                  ? 'bg-[#FFC928] text-[#082B60] font-bold'
                  : 'text-white hover:bg-white/10'
              }`}
            >
              <Megaphone className="w-4 h-4 text-blue-200 shrink-0" />
              <span>{tr(lang, 'Civic Complaints', 'ನಾಗರಿಕ ದೂರುಗಳು')}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveModal('about')}
              className={`inline-flex items-center gap-1.5 h-9 px-3.5 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeModal === 'about'
                  ? 'bg-[#FFC928] text-[#082B60] font-bold'
                  : 'text-white hover:bg-white/10'
              }`}
            >
              <Info className="w-4 h-4 text-blue-200 shrink-0" />
              <span>{tr(lang, 'About', 'ಬಗ್ಗೆ')}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveModal('contact')}
              className={`inline-flex items-center gap-1.5 h-9 px-3.5 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeModal === 'contact'
                  ? 'bg-[#FFC928] text-[#082B60] font-bold'
                  : 'text-white hover:bg-white/10'
              }`}
            >
              <Mail className="w-4 h-4 text-[#FFC928] shrink-0" />
              <span>{tr(lang, 'Contact', 'ಸಂಪರ್ಕ')}</span>
            </button>
          </div>

          {/* Right Utility Actions: Voice ON, Full Screen, Back to Portal */}
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setAudioEnabled((v) => !v)}
              aria-pressed={audioEnabled}
              className={`inline-flex items-center justify-center gap-1.5 h-9 px-3.5 text-xs font-bold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                audioEnabled
                  ? 'bg-[#0645A8] border-blue-400/50 text-white hover:bg-[#0A54C4]'
                  : 'bg-white/10 border-white/20 text-slate-200 hover:bg-white/15'
              }`}
            >
              {audioEnabled ? (
                <Volume2 className="w-4 h-4 text-[#FFC928]" />
              ) : (
                <VolumeX className="w-4 h-4 text-slate-300" />
              )}
              <span>
                {audioEnabled
                  ? tr(lang, 'Voice ON', 'ಧ್ವನಿ ON')
                  : tr(lang, 'Voice OFF', 'ಧ್ವನಿ OFF')}
              </span>
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 text-xs font-bold rounded-lg bg-[#0645A8] hover:bg-[#0A54C4] border border-blue-400/50 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title={tr(lang, 'Toggle Full Screen Display', 'ಪೂರ್ಣ ಪರದೆ ಪ್ರದರ್ಶನ')}
            >
              {isFullscreen ? (
                <Minimize2 className="w-4 h-4 text-blue-100" />
              ) : (
                <Maximize2 className="w-4 h-4 text-blue-100" />
              )}
              <span>
                {isFullscreen
                  ? tr(lang, 'Exit Full Screen', 'ಪೂರ್ಣ ಪರದೆ ಮುಚ್ಚಿ')
                  : tr(lang, 'Full Screen', 'ಪೂರ್ಣ ಪರದೆ')}
              </span>
            </button>

            <button
              type="button"
              onClick={handleExitToPortal}
              className="inline-flex items-center justify-center gap-1.5 h-9 px-4 text-xs font-extrabold rounded-lg bg-white text-[#082B60] hover:bg-[#FFC928] hover:text-[#082B60] transition-colors whitespace-nowrap shrink-0 shadow-2xs cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{tr(lang, 'Back to Portal', 'ಪೋರ್ಟಲ್‌ಗೆ ಹಿಂತಿರುಗಿ')}</span>
            </button>
          </div>
        </div>
      </nav>

      {/* CONNECTION FAILURE / RECONNECTING WARNING BANNER */}
      {!isFullySynced && (
        <div
          role="alert"
          className="bg-[#FFF8E7] border-b border-[#F59E0B]/50 px-4 sm:px-6 py-2.5 text-amber-950"
        >
          <div className="max-w-[1520px] mx-auto flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0" />
              <span className="font-medium">
                {!isOnline
                  ? tr(
                      lang,
                      'Network connection lost. Live queue synchronization will automatically resume once connection returns.',
                      'ನೆಟ್‌ವರ್ಕ್ ಸಂಪರ್ಕ ಕಡಿತಗೊಂಡಿದೆ. ಸಂಪರ್ಕ ಮರಳಿದ ತಕ್ಷಣ ನೇರ ಸರತಿ ಸಿಂಕ್ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಪುನರಾರಂಭವಾಗುತ್ತದೆ.'
                    )
                  : syncError
                    ? tr(
                        lang,
                        `Live synchronization warning: ${syncError} Automatically retrying...`,
                        'ನೇರ ಸಿಂಕ್ ಎಚ್ಚರಿಕೆ: ಸರ್ವರ್‌ನೊಂದಿಗೆ ಸಂಪರ್ಕಿಸಲು ಸಾಧ್ಯವಾಗುತ್ತಿಲ್ಲ. ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಮರುಪ್ರಯತ್ನಿಸಲಾಗುತ್ತಿದೆ...'
                      )
                    : tr(
                        lang,
                        'Live update channel is reconnecting. Queue information will refresh automatically once connected.',
                        'ನೇರ ನವೀಕರಣ ಸಂಪರ್ಕ ಮರುಸ್ಥಾಪಿಸಲಾಗುತ್ತಿದೆ. ಸಂಪರ್ಕಗೊಂಡ ತಕ್ಷಣ ಸರತಿ ಮಾಹಿತಿ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ನವೀಕರಣಗೊಳ್ಳುತ್ತದೆ.'
                      )}
              </span>
            </div>
            <button
              type="button"
              onClick={() => loadBoard({ silent: true })}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-[#082B60] text-white hover:bg-[#0645A8] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{tr(lang, 'Retry Sync', 'ಮರುಪ್ರಯತ್ನಿಸಿ')}</span>
            </button>
          </div>
        </div>
      )}

      {/* MAIN CONTENT CONTAINER */}
      <main className="flex-1 max-w-[1520px] w-full mx-auto px-4 sm:px-6 py-5 flex flex-col gap-4 sm:gap-5">
        {/* 4. SELECTED MUNICIPAL OFFICE CARD */}
        <section aria-label={tr(lang, 'Municipal Office Selection', 'ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿ ಆಯ್ಕೆ')}>
          <SearchableOfficeSelector
            offices={referenceData?.offices || []}
            districts={referenceData?.districts || []}
            taluks={referenceData?.taluks || []}
            selectedOfficeId={selectedOfficeId}
            onSelectOffice={handleSelectOffice}
            onRefresh={() => loadBoard({ silent: true })}
            refreshing={loadingBoard}
            lang={lang}
          />
        </section>

        {/* 5. FOUR COLOURFUL EQUAL-HEIGHT STATISTICS CARDS */}
        <section
          aria-label={tr(lang, 'Live Queue Statistics', 'ನೇರ ಸರತಿ ಅಂಕಿಅಂಶಗಳು')}
          className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch"
        >
          {/* Card 1: CURRENTLY SERVING — Navy Blue */}
          <div
            className={`relative overflow-hidden h-full min-h-[148px] rounded-2xl p-5 bg-gradient-to-br from-[#082B60] via-[#0B3C88] to-[#0645A8] text-white border shadow-sm flex flex-col justify-between transition-all duration-300 ${
              highlightActive
                ? 'border-[#FFC928] ring-4 ring-[#FFC928]/40'
                : 'border-[#0645A8]'
            }`}
          >
            {/* Subtle decorative bottom curve */}
            <svg
              viewBox="0 0 320 60"
              preserveAspectRatio="none"
              aria-hidden="true"
              className="absolute bottom-0 left-0 right-0 w-full h-12 pointer-events-none opacity-25"
            >
              <path d="M0,45 Q110,15 220,38 T320,20 L320,60 L0,60 Z" fill="#60A5FA" />
            </svg>

            <div className="relative z-10 flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-full bg-white text-[#082B60] flex items-center justify-center shrink-0 shadow-xs">
                <Check className="w-6 h-6 stroke-[3]" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-extrabold tracking-wider text-white/95">
                    {tr(lang, 'CURRENTLY SERVING', 'ಈಗ ಸೇವೆಯಲ್ಲಿ')}
                  </p>
                  <span className="px-2 py-0.5 rounded bg-[#FFC928] text-[#082B60] text-[10px] font-extrabold tracking-wider whitespace-nowrap">
                    {primaryServing
                      ? tr(lang, 'NOW SERVING', 'ಸಕ್ರಿಯ')
                      : tr(lang, 'STANDBY', 'ನಿರೀಕ್ಷೆ')}
                  </span>
                </div>
                <p
                  className={`font-mono font-extrabold tracking-wide tabular-nums mt-2 leading-tight text-[#FFC928] ${
                    primaryServing
                      ? isFullscreen
                        ? 'text-4xl'
                        : 'text-3xl'
                      : 'text-2xl'
                  }`}
                >
                  {loadingBoard && !board
                    ? '...'
                    : primaryServing?.tokenNumber ||
                      tr(lang, 'No Active Token', 'ಸಕ್ರಿಯ ಟೋಕನ್ ಇಲ್ಲ')}
                </p>
              </div>
            </div>

            <div className="relative z-10 mt-3 text-xs text-blue-100">
              {primaryServing ? (
                <p className="truncate font-medium">
                  <span className="font-bold text-[#FFC928]">
                    {primaryServing.counterNumber}
                  </span>
                  <span aria-hidden="true"> · </span>
                  <span>
                    {lang === 'kn' ? primaryServing.departmentNameKn : primaryServing.departmentNameEn}
                  </span>
                </p>
              ) : (
                <p>
                  {tr(
                    lang,
                    'Waiting for the next counter announcement.',
                    'ಮುಂದಿನ ಕೌಂಟರ್ ಪ್ರಕಟಣೆಗಾಗಿ ಕಾಯಲಾಗುತ್ತಿದೆ.'
                  )}
                </p>
              )}
            </div>
          </div>

          {/* Card 2: NEXT TOKEN — Light Blue */}
          <div className="relative overflow-hidden h-full min-h-[148px] rounded-2xl p-5 bg-gradient-to-br from-[#EAF3FF] via-[#F4F9FF] to-white border border-[#BFDBFE] shadow-sm flex flex-col justify-between">
            <svg
              viewBox="0 0 320 60"
              preserveAspectRatio="none"
              aria-hidden="true"
              className="absolute bottom-0 left-0 right-0 w-full h-12 pointer-events-none opacity-60"
            >
              <path d="M0,48 Q120,54 220,30 T320,12 L320,60 L0,60 Z" fill="#93C5FD" />
            </svg>

            <div className="relative z-10 flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-[#0645A8]/10 text-[#0645A8] flex items-center justify-center shrink-0">
                <Calendar className="w-6 h-6" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-extrabold tracking-wider text-[#0645A8]">
                  {tr(lang, 'NEXT TOKEN', 'ಮುಂದಿನ ಟೋಕನ್')}
                </p>
                <p
                  className={`font-mono font-extrabold tracking-wide tabular-nums mt-2 leading-tight ${
                    board?.nextToken
                      ? isFullscreen
                        ? 'text-4xl text-[#082B60]'
                        : 'text-3xl text-[#082B60]'
                      : 'text-3xl text-[#082B60]'
                  }`}
                >
                  {loadingBoard && !board ? '...' : board?.nextToken || '—'}
                </p>
              </div>
            </div>

            <div className="relative z-10 mt-3 text-xs text-slate-700 font-medium">
              {nextTokenDetails ? (
                <p className="truncate">
                  <span className="font-bold text-[#082B60]">
                    {nextTokenDetails.counterNumber ||
                      tr(lang, 'Next in Queue', 'ಸರತಿಯಲ್ಲಿ ಮುಂದಿನದು')}
                  </span>
                  <span aria-hidden="true"> · </span>
                  <span>
                    {lang === 'kn' ? nextTokenDetails.serviceNameKn : nextTokenDetails.serviceNameEn}
                  </span>
                </p>
              ) : (
                <p>{tr(lang, 'No tokens waiting currently.', 'ಪ್ರಸ್ತುತ ಯಾವುದೇ ಟೋಕನ್ ಕಾಯುತ್ತಿಲ್ಲ.')}</p>
              )}
            </div>
          </div>

          {/* Card 3: CITIZENS WAITING — Light Green */}
          <div className="relative overflow-hidden h-full min-h-[148px] rounded-2xl p-5 bg-gradient-to-br from-[#ECFDF3] via-[#F4FDF7] to-white border border-[#BBF7D0] shadow-sm flex flex-col justify-between">
            <svg
              viewBox="0 0 320 60"
              preserveAspectRatio="none"
              aria-hidden="true"
              className="absolute bottom-0 left-0 right-0 w-full h-12 pointer-events-none opacity-65"
            >
              <path d="M0,44 Q110,56 210,32 T320,16 L320,60 L0,60 Z" fill="#86EFAC" />
            </svg>

            <div className="relative z-10 flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-[#16A34A]/12 text-[#16A34A] flex items-center justify-center shrink-0">
                <Users className="w-6 h-6" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-extrabold tracking-wider text-[#15803D]">
                  {tr(lang, 'CITIZENS WAITING', 'ಸರತಿಯಲ್ಲಿರುವ ನಾಗರಿಕರು')}
                </p>
                <p
                  className={`font-mono font-extrabold tabular-nums mt-2 leading-tight text-[#082B60] ${
                    isFullscreen ? 'text-4xl' : 'text-3xl'
                  }`}
                >
                  {loadingBoard && !board ? '...' : board?.totalWaiting ?? 0}
                </p>
              </div>
            </div>

            <div className="relative z-10 mt-3 flex items-center flex-wrap gap-x-2 gap-y-1 text-xs text-slate-700 font-medium tabular-nums">
              <span>
                {tr(lang, 'Completed:', 'ಪೂರ್ಣ:')}{' '}
                <strong className="text-[#16A34A]">{board?.completedCount ?? 0}</strong>
              </span>
              <span aria-hidden="true" className="text-slate-400">|</span>
              <span>
                {tr(lang, 'Skipped:', 'ಬಿಟ್ಟವು:')}{' '}
                <strong className="text-[#D97706]">{board?.skippedCount ?? 0}</strong>
              </span>
              <span aria-hidden="true" className="text-slate-400">|</span>
              <span>
                {tr(lang, 'Total:', 'ಒಟ್ಟು:')}{' '}
                <strong className="text-[#082B60]">{board?.totalToday ?? 0}</strong>
              </span>
            </div>
          </div>

          {/* Card 4: ESTIMATED WAIT TIME — Light Orange */}
          <div className="relative overflow-hidden h-full min-h-[148px] rounded-2xl p-5 bg-gradient-to-br from-[#FFF8E7] via-[#FFFDF5] to-white border border-[#FDE68A] shadow-sm flex flex-col justify-between">
            <svg
              viewBox="0 0 320 60"
              preserveAspectRatio="none"
              aria-hidden="true"
              className="absolute bottom-0 left-0 right-0 w-full h-12 pointer-events-none opacity-65"
            >
              <path d="M0,42 Q120,56 220,30 T320,16 L320,60 L0,60 Z" fill="#FCD34D" />
            </svg>

            <div className="relative z-10 flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-full bg-[#F59E0B] text-white flex items-center justify-center shrink-0 shadow-xs">
                <Clock className="w-6 h-6" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-extrabold tracking-wider text-[#B45309]">
                  {tr(lang, 'ESTIMATED WAIT TIME', 'ಅಂದಾಜು ಕಾಯುವ ಸಮಯ')}
                </p>
                <p
                  className={`font-mono font-extrabold tabular-nums mt-2 leading-tight text-[#082B60] ${
                    board?.hasSufficientWaitData && board.estimatedWaitMinutes !== null
                      ? isFullscreen
                        ? 'text-4xl'
                        : 'text-3xl'
                      : 'text-2xl'
                  }`}
                >
                  {loadingBoard && !board
                    ? '...'
                    : board?.hasSufficientWaitData && board.estimatedWaitMinutes !== null
                      ? board.estimatedWaitMinutes === 0
                        ? tr(lang, '0 min', '0 ನಿಮಿಷ')
                        : `~${board.estimatedWaitMinutes} ${tr(lang, 'min', 'ನಿಮಿಷ')}`
                      : tr(lang, 'Calculating...', 'ಲೆಕ್ಕಹಾಕಲಾಗುತ್ತಿದೆ...')}
                </p>
              </div>
            </div>

            <div className="relative z-10 mt-3 text-xs text-slate-700 font-medium">
              {board?.hasSufficientWaitData && board.avgMinutesPerToken !== null ? (
                <p className="font-mono tabular-nums truncate">
                  {tr(
                    lang,
                    `Actual pace: ~${board.avgMinutesPerToken} min / token`,
                    `ನೈಜ ವೇಗ: ~${board.avgMinutesPerToken} ನಿಮಿಷ / ಟೋಕನ್`
                  )}
                </p>
              ) : (
                <p className="leading-snug">
                  {tr(
                    lang,
                    'Calculated automatically once service completions are recorded.',
                    'ಸೇವಾ ಪೂರ್ಣಗೊಳಿಸುವಿಕೆ ದಾಖಲಾದ ನಂತರ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಲೆಕ್ಕಹಾಕಲಾಗುತ್ತದೆ.'
                  )}
                </p>
              )}
            </div>
          </div>
        </section>

        {/* 6. TOKEN TRACKING BAR WITH ROYAL BLUE BUTTON */}
        <section
          aria-label={tr(lang, 'Track Your Token', 'ನಿಮ್ಮ ಟೋಕನ್ ಟ್ರ್ಯಾಕ್ ಮಾಡಿ')}
          className="bg-white border border-slate-200/90 rounded-2xl shadow-sm p-3 sm:p-3.5"
        >
          <form
            onSubmit={handleTrackSubmit}
            className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3"
          >
            <div className="relative flex-1">
              <Search className="w-5 h-5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={tokenInputRef}
                type="text"
                value={lookupInput}
                onChange={(e) => setLookupInput(e.target.value)}
                placeholder={tr(
                  lang,
                  'Enter Token No. (e.g., KMB-001) to check your current queue position.',
                  'ನಿಮ್ಮ ಪ್ರಸ್ತುತ ಸರತಿ ಸ್ಥಾನ ಪರಿಶೀಲಿಸಲು ಟೋಕನ್ ಸಂಖ್ಯೆ ನಮೂದಿಸಿ (ಉದಾ., KMB-001)'
                )}
                aria-label={tr(lang, 'Track Your Token', 'ನಿಮ್ಮ ಟೋಕನ್ ಟ್ರ್ಯಾಕ್ ಮಾಡಿ')}
                className="w-full h-12 pl-12 pr-10 text-sm font-mono uppercase rounded-xl border border-slate-300 bg-[#F8FAFE] text-[#082B60] placeholder:text-slate-500 placeholder:normal-case placeholder:font-sans focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#0645A8]/25 focus:border-[#0645A8]"
              />
              {lookupInput && (
                <button
                  type="button"
                  onClick={() => {
                    setLookupInput('');
                    setActiveLookupToken('');
                  }}
                  aria-label={tr(lang, 'Clear token input', 'ಟೋಕನ್ ತೆರವುಗೊಳಿಸಿ')}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#082B60] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="submit"
                disabled={!lookupInput.trim() || lookupBusy}
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 h-12 px-6 text-sm font-bold rounded-xl bg-[#0645A8] hover:bg-[#082B60] text-white transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 shadow-xs cursor-pointer"
              >
                <MapPin className="w-4 h-4 text-white" />
                <span>
                  {lookupBusy
                    ? tr(lang, 'Checking...', 'ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ...')
                    : tr(lang, 'Track Token', 'ಟೋಕನ್ ಟ್ರ್ಯಾಕ್ ಮಾಡಿ')}
                </span>
              </button>

              {activeLookupToken && (
                <button
                  type="button"
                  onClick={() => {
                    setLookupInput('');
                    setActiveLookupToken('');
                  }}
                  className="h-12 px-4 text-sm font-semibold rounded-xl border border-slate-300 text-slate-700 hover:bg-[#EAF3FF] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {tr(lang, 'Clear', 'ತೆರವುಗೊಳಿಸಿ')}
                </button>
              )}
            </div>
          </form>

          {/* Tracked Token Live Position Result */}
          {board?.tokenLookup && (
            <div className="mt-3.5 pt-3.5 border-t border-slate-200">
              {board.tokenLookup.found ? (
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center bg-[#EAF3FF]/65 border border-[#BFDBFE] rounded-xl p-4">
                  <div className="md:col-span-5">
                    <p className="text-xs font-semibold text-slate-600">
                      {tr(lang, 'Tracked Token & Service', 'ಟ್ರ್ಯಾಕ್ ಮಾಡಿದ ಟೋಕನ್ ಮತ್ತು ಸೇವೆ')}
                    </p>
                    <p className="text-xl font-mono font-extrabold text-[#082B60] mt-0.5 tabular-nums">
                      {board.tokenLookup.tokenNumber}
                    </p>
                    <p className="text-xs text-slate-700 mt-1">
                      {lang === 'kn'
                        ? board.tokenLookup.departmentNameKn || board.tokenLookup.departmentNameEn
                        : board.tokenLookup.departmentNameEn}
                      {board.tokenLookup.serviceNameEn && (
                        <>
                          <span aria-hidden="true"> · </span>
                          {lang === 'kn'
                            ? board.tokenLookup.serviceNameKn || board.tokenLookup.serviceNameEn
                            : board.tokenLookup.serviceNameEn}
                        </>
                      )}
                    </p>
                  </div>

                  <div className="md:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div>
                      <p className="text-slate-600">{tr(lang, 'Current Status', 'ಪ್ರಸ್ತುತ ಸ್ಥಿತಿ')}</p>
                      <p className={`text-sm mt-0.5 ${getStatusAccentClass(board.tokenLookup.status)}`}>
                        {translateStatus(lang, board.tokenLookup.status)}
                      </p>
                    </div>

                    <div>
                      <p className="text-slate-600">{tr(lang, 'Tokens Ahead', 'ಮುಂದಿರುವ ಟೋಕನ್‌ಗಳು')}</p>
                      <p className="text-sm font-mono font-bold text-[#082B60] mt-0.5 tabular-nums">
                        {board.tokenLookup.status === 'waiting' || board.tokenLookup.status === 'next'
                          ? `${board.tokenLookup.tokensAhead ?? 0} (${tr(lang, 'Pos', 'ಸ್ಥಾನ')} #${board.tokenLookup.position})`
                          : board.tokenLookup.status === 'called' ||
                              board.tokenLookup.status === 'serving' ||
                              board.tokenLookup.status === 'recalled'
                            ? tr(lang, '0 (Your Turn)', '0 (ನಿಮ್ಮ ಸರದಿ)')
                            : '—'}
                      </p>
                    </div>

                    <div>
                      <p className="text-slate-600">{tr(lang, 'Assigned Counter', 'ನಿಯೋಜಿತ ಕೌಂಟರ್')}</p>
                      <p className="text-sm font-semibold text-[#082B60] mt-0.5">
                        {board.tokenLookup.counterNumber ||
                          tr(lang, 'Not Assigned Yet', 'ಇನ್ನೂ ನಿಯೋಜಿಸಿಲ್ಲ')}
                      </p>
                    </div>

                    <div>
                      <p className="text-slate-600">{tr(lang, 'Estimated Wait', 'ಅಂದಾಜು ಕಾಯುವಿಕೆ')}</p>
                      <p className="text-sm font-mono font-bold text-[#082B60] mt-0.5 tabular-nums">
                        {board.tokenLookup.status === 'called' ||
                        board.tokenLookup.status === 'serving' ||
                        board.tokenLookup.status === 'recalled'
                          ? tr(lang, 'Now', 'ಈಗಲೇ')
                          : board.tokenLookup.status === 'waiting' ||
                              board.tokenLookup.status === 'next'
                            ? board.tokenLookup.hasSufficientWaitData &&
                              board.tokenLookup.estimatedWaitMinutes !== null &&
                              board.tokenLookup.estimatedWaitMinutes !== undefined
                              ? `~${board.tokenLookup.estimatedWaitMinutes} ${tr(lang, 'min', 'ನಿಮಿಷ')}`
                              : tr(lang, 'Calculating...', 'ಲೆಕ್ಕಹಾಕಲಾಗುತ್ತಿದೆ...')
                            : '—'}
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="bg-[#FFF8E7] border border-[#F59E0B]/50 rounded-xl px-4 py-3 text-xs sm:text-sm text-amber-950">
                  {tr(
                    lang,
                    `Token "${board.tokenLookup.tokenNumber}" was not found in today's queue for ${selectedOffice ? localizedName(lang, selectedOffice) : 'this municipal office'}. Please verify the token number and selected office.`,
                    `ಈ ಕಚೇರಿಯ ಇಂದಿನ ಸರತಿಯಲ್ಲಿ "${board.tokenLookup.tokenNumber}" ಟೋಕನ್ ಕಂಡುಬಂದಿಲ್ಲ. ದಯವಿಟ್ಟು ಟೋಕನ್ ಸಂಖ್ಯೆ ಮತ್ತು ಆಯ್ಕೆಮಾಡಿದ ಕಚೇರಿಯನ್ನು ಪರಿಶೀಲಿಸಿ.`
                  )}
                </div>
              )}
            </div>
          )}
        </section>

        {/* 7. THREE EQUAL-HEIGHT QUEUE DISPLAY PANELS */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          {/* LEFT: NOW SERVING PANEL (4 cols) */}
          <section
            aria-label={tr(lang, 'Now Serving', 'ಈಗ ಸೇವೆಯಲ್ಲಿ')}
            className="lg:col-span-4 bg-white border border-[#BFDBFE] rounded-2xl shadow-sm overflow-hidden flex flex-col h-full"
          >
            <div className="px-5 py-3.5 bg-[#082B60] text-white flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <Megaphone className="w-5 h-5 text-white shrink-0" />
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-extrabold leading-tight">
                    {tr(lang, 'Now Serving', 'ಈಗ ಸೇವೆಯಲ್ಲಿ')}
                  </h2>
                  <p className="text-[11px] text-blue-200 truncate mt-0.5">
                    {selectedOffice ? localizedName(lang, selectedOffice) : ''}
                    {board?.date ? ` - ${board.date}` : ''}
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#4ADE80] whitespace-nowrap shrink-0">
                <span
                  className={`w-2 h-2 rounded-full ${
                    isFullySynced ? 'bg-[#16A34A]' : 'bg-[#F59E0B] animate-pulse'
                  }`}
                  aria-hidden="true"
                />
                {isFullySynced ? tr(lang, 'Live', 'ನೇರ') : tr(lang, 'Syncing', 'ಸಿಂಕ್')}
              </span>
            </div>

            <div className="relative p-5 flex-1 flex flex-col justify-center bg-gradient-to-b from-[#EAF3FF]/75 via-[#F7FAFF] to-white overflow-hidden">
              {/* Subtle curved wave at panel bottom */}
              <svg
                viewBox="0 0 400 50"
                preserveAspectRatio="none"
                aria-hidden="true"
                className="absolute bottom-0 left-0 right-0 w-full h-12 pointer-events-none opacity-45"
              >
                <path d="M0,25 Q120,5 250,30 T400,15 L400,50 L0,50 Z" fill="#BFDBFE" />
              </svg>

              {!primaryServing ? (
                <div className="relative z-10 py-10 px-4 text-center">
                  <Monitor className="w-11 h-11 text-[#082B60]/75 mx-auto mb-3" />
                  <p className="text-xl font-extrabold text-[#082B60]">
                    {tr(lang, 'No Active Token', 'ಯಾವುದೇ ಸಕ್ರಿಯ ಟೋಕನ್ ಇಲ್ಲ')}
                  </p>
                  <p className="text-xs sm:text-sm font-medium text-slate-600 mt-1.5">
                    {tr(
                      lang,
                      'Please wait for the next counter announcement.',
                      'ದಯವಿಟ್ಟು ಮುಂದಿನ ಕೌಂಟರ್ ಪ್ರಕಟಣೆಗಾಗಿ ಕಾಯಿರಿ.'
                    )}
                  </p>
                </div>
              ) : (
                <div className="relative z-10 space-y-4">
                  <div
                    className={`rounded-xl p-5 bg-gradient-to-br from-[#082B60] to-[#0645A8] text-white border transition-all duration-300 shadow-sm ${
                      highlightActive
                        ? 'border-[#FFC928] ring-4 ring-[#FFC928]/35'
                        : 'border-[#0645A8]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs pb-2.5 border-b border-white/15">
                      <span className="font-extrabold tracking-wider text-[#FFC928]">
                        {primaryServing.counterNumber.toUpperCase()}
                      </span>
                      <span className="font-bold text-[#4ADE80]">
                        {translateStatus(lang, primaryServing.callStatus).toUpperCase()}
                      </span>
                    </div>

                    <div className="py-4 text-center">
                      <p className="text-[11px] text-blue-200 font-semibold">
                        {tr(lang, 'Token Number', 'ಟೋಕನ್ ಸಂಖ್ಯೆ')}
                      </p>
                      <p
                        className={`font-mono font-extrabold tracking-widest text-white tabular-nums mt-1 ${
                          isFullscreen ? 'text-5xl' : 'text-4xl'
                        }`}
                      >
                        {primaryServing.tokenNumber}
                      </p>
                      <p className="text-base font-extrabold text-[#FFC928] mt-2">
                        {primaryServing.counterNumber}
                      </p>
                    </div>

                    <div className="pt-3 border-t border-white/15 space-y-1 text-xs">
                      <p className="font-semibold text-white truncate">
                        {lang === 'kn' ? primaryServing.departmentNameKn : primaryServing.departmentNameEn}
                      </p>
                      <p className="text-blue-100 truncate">
                        {lang === 'kn' ? primaryServing.serviceNameKn : primaryServing.serviceNameEn}
                      </p>
                      <p className="font-mono text-[11px] text-blue-200 tabular-nums pt-1">
                        {tr(lang, 'Updated:', 'ನವೀಕರಣ:')}{' '}
                        {formatTimeShort(primaryServing.lastUpdatedAt || primaryServing.calledAt)}
                      </p>
                    </div>
                  </div>

                  {secondaryServing.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-[11px] font-bold text-[#082B60]">
                        {tr(lang, 'Other Active Counters', 'ಇತರ ಸಕ್ರಿಯ ಕೌಂಟರ್‌ಗಳು')}
                      </p>
                      <div className="space-y-2">
                        {secondaryServing.slice(0, 3).map((item) => (
                          <div
                            key={item.id}
                            className="px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 flex items-center justify-between gap-2 text-xs shadow-2xs"
                          >
                            <div className="min-w-0">
                              <span className="font-mono font-bold text-[#082B60] tabular-nums">
                                {item.tokenNumber}
                              </span>
                              <p className="text-[11px] text-slate-600 truncate">
                                {lang === 'kn' ? item.departmentNameKn : item.departmentNameEn}
                              </p>
                            </div>
                            <div className="text-right shrink-0">
                              <p className="font-bold text-[#0645A8]">{item.counterNumber}</p>
                              <p className="text-[11px] font-semibold text-[#16A34A]">
                                {translateStatus(lang, item.callStatus)}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>

          {/* MIDDLE: UPCOMING TOKENS PANEL (5 cols) */}
          <section
            aria-label={tr(lang, 'Upcoming Tokens', 'ಮುಂದಿನ ಟೋಕನ್‌ಗಳು')}
            className="lg:col-span-5 bg-white border border-[#BFDBFE] rounded-2xl shadow-sm overflow-hidden flex flex-col h-full"
          >
            <div className="px-5 py-3.5 bg-[#0645A8] text-white flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <List className="w-5 h-5 text-white shrink-0" />
                <h2 className="text-sm sm:text-base font-extrabold leading-tight">
                  {tr(lang, 'Upcoming Tokens', 'ಮುಂದಿನ ಟೋಕನ್‌ಗಳು')}
                </h2>
              </div>
              <span className="text-xs font-mono font-bold text-white/95 tabular-nums whitespace-nowrap">
                {tr(
                  lang,
                  `${board?.totalWaiting ?? 0} waiting`,
                  `${board?.totalWaiting ?? 0} ಕಾಯುತ್ತಿವೆ`
                )}
              </span>
            </div>

            <div className="relative flex-1 flex flex-col bg-gradient-to-b from-[#F4F9FF] via-white to-white overflow-hidden">
              {!board || board.waiting.length === 0 ? (
                <div className="relative flex-1 py-12 px-5 flex flex-col items-center justify-center text-center">
                  <svg
                    viewBox="0 0 400 50"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                    className="absolute bottom-0 left-0 right-0 w-full h-12 pointer-events-none opacity-45"
                  >
                    <path d="M0,32 Q140,10 270,34 T400,18 L400,50 L0,50 Z" fill="#BFDBFE" />
                  </svg>
                  <Users className="relative z-10 w-12 h-12 text-[#0645A8]/45 mb-3" />
                  <p className="relative z-10 text-base font-extrabold text-[#082B60]">
                    {tr(lang, 'No tokens waiting currently.', 'ಪ್ರಸ್ತುತ ಯಾವುದೇ ಟೋಕನ್ ಕಾಯುತ್ತಿಲ್ಲ.')}
                  </p>
                  <p className="relative z-10 text-xs text-slate-600 mt-1.5 max-w-sm leading-relaxed">
                    {tr(
                      lang,
                      'New tokens issued for this municipal office today will appear here automatically.',
                      'ಈ ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿಗೆ ಇಂದು ನೀಡಲಾಗುವ ಹೊಸ ಟೋಕನ್‌ಗಳು ಇಲ್ಲಿ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಕಾಣಿಸುತ್ತವೆ.'
                    )}
                  </p>
                </div>
              ) : (
                <div className="max-h-[360px] overflow-y-auto overflow-x-auto flex-1">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 bg-[#EAF3FF] border-b border-[#BFDBFE] text-[11px] font-extrabold text-[#082B60]">
                      <tr>
                        <th className="py-2.5 px-3 whitespace-nowrap">
                          {tr(lang, 'Pos', 'ಸ್ಥಾನ')}
                        </th>
                        <th className="py-2.5 px-3 whitespace-nowrap">
                          {tr(lang, 'Token No.', 'ಟೋಕನ್ ಸಂಖ್ಯೆ')}
                        </th>
                        <th className="py-2.5 px-3">
                          {tr(lang, 'Department / Service', 'ಇಲಾಖೆ / ಸೇವೆ')}
                        </th>
                        <th className="py-2.5 px-3 whitespace-nowrap">
                          {tr(lang, 'Counter', 'ಕೌಂಟರ್')}
                        </th>
                        <th className="py-2.5 px-3 text-right whitespace-nowrap">
                          {tr(lang, 'Status', 'ಸ್ಥಿತಿ')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {board.waiting.map((item) => (
                        <tr
                          key={item.id}
                          className={
                            item.position === 1
                              ? 'bg-[#FFF8E7] hover:bg-[#FEF3C7]'
                              : 'hover:bg-[#EAF3FF]/50'
                          }
                        >
                          <td className="py-2.5 px-3 font-mono font-bold text-slate-700 tabular-nums whitespace-nowrap">
                            #{item.position}
                          </td>
                          <td className="py-2.5 px-3 font-mono font-extrabold text-[#082B60] tabular-nums whitespace-nowrap">
                            {item.tokenNumber}
                          </td>
                          <td className="py-2.5 px-3 min-w-[130px]">
                            <p className="font-bold text-[#082B60] leading-snug">
                              {lang === 'kn' ? item.serviceNameKn : item.serviceNameEn}
                            </p>
                            <p className="text-[11px] text-slate-600">
                              {lang === 'kn' ? item.departmentNameKn : item.departmentNameEn}
                            </p>
                          </td>
                          <td className="py-2.5 px-3 text-slate-700 font-medium whitespace-nowrap">
                            {item.counterNumber || '—'}
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            <span className={getStatusAccentClass(item.status)}>
                              {translateStatus(lang, item.status)}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>

          {/* RIGHT: ESP32 SSD1306 OLED MIRROR PANEL (3 cols) */}
          <section
            aria-label={tr(lang, 'ESP32 SSD1306 OLED Mirror', 'ESP32 SSD1306 OLED ಪ್ರತಿಬಿಂಬ')}
            className="lg:col-span-3 bg-[#082B60] text-white border border-[#0645A8] rounded-2xl shadow-sm overflow-hidden flex flex-col h-full"
          >
            <div className="px-4 py-3.5 border-b border-white/15 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Cpu className="w-4 h-4 text-[#FFC928] shrink-0" />
                <h2 className="text-xs font-extrabold tracking-wider text-white truncate">
                  {tr(lang, 'ESP32 SSD1306 OLED MIRROR', 'ESP32 SSD1306 OLED ಪ್ರತಿಬಿಂಬ')}
                </h2>
              </div>
              <span className="font-mono text-[10px] text-blue-200 tabular-nums shrink-0">
                {oledDeviceCode}
              </span>
            </div>

            {/* Authentic Dual-Zone SSD1306 128x64 OLED Display */}
            <div className="p-4 flex-1 flex flex-col justify-between gap-3">
              <div className="flex-1 flex flex-col justify-between bg-[#04070D] border-2 border-[#0645A8] rounded-xl p-3.5 font-mono shadow-inner">
                {/* Yellow Header Band */}
                <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-[#FFC928] border-b border-[#FFC928]/30 pb-2">
                  <span>{tr(lang, 'KA MUNICIPAL QUEUE', 'ಕೆಎ ಮುನ್ಸಿಪಲ್ ಕ್ಯೂ')}</span>
                  <span>
                    {isFullySynced
                      ? tr(lang, 'SYNC OK', 'ಸಿಂಕ್ ಸರಿ')
                      : tr(lang, 'WAIT', 'ನಿರೀಕ್ಷೆ')}
                  </span>
                </div>

                {/* Cyan Main Token Band */}
                <div className="py-5 text-center space-y-1.5">
                  <p className="text-[11px] font-bold tracking-widest text-cyan-300">
                    {tr(lang, 'NOW SERVING', 'ಈಗ ಸೇವೆಯಲ್ಲಿ')}
                  </p>
                  <p
                    className={`font-extrabold tracking-wider tabular-nums leading-tight ${
                      oledHasActive
                        ? 'text-2xl xl:text-3xl text-white'
                        : 'text-lg xl:text-xl text-white'
                    }`}
                  >
                    {oledTokenNumber || tr(lang, 'NO ACTIVE TOKEN', 'ಸಕ್ರಿಯ ಟೋಕನ್ ಇಲ್ಲ')}
                  </p>
                  <p className="text-sm font-bold text-[#FFC928] tracking-wide">
                    {oledHasActive && oledCounterNumber
                      ? oledCounterNumber.toUpperCase()
                      : '--'}
                  </p>
                </div>

                {/* Bottom Next Token Band */}
                <div className="pt-2 border-t border-cyan-400/20 flex items-center justify-between text-[11px] tabular-nums">
                  {oledNextToken ? (
                    <>
                      <span className="text-slate-400">
                        {tr(lang, 'NEXT TOKEN', 'ಮುಂದಿನ ಟೋಕನ್')}
                      </span>
                      <span className="font-bold text-cyan-300">{oledNextToken}</span>
                    </>
                  ) : oledHasActive ? (
                    <>
                      <span className="text-slate-400">
                        {tr(lang, 'NEXT TOKEN', 'ಮುಂದಿನ ಟೋಕನ್')}
                      </span>
                      <span className="font-bold text-slate-400">
                        {tr(lang, 'NONE', 'ಇಲ್ಲ')}
                      </span>
                    </>
                  ) : (
                    <span className="w-full text-center text-slate-400">
                      {tr(lang, 'NO ACTIVE TOKEN', 'ಸಕ್ರಿಯ ಟೋಕನ್ ಇಲ್ಲ')}
                    </span>
                  )}
                </div>
              </div>

              <p className="text-[11px] text-center text-blue-100 leading-relaxed">
                {tr(
                  lang,
                  'Real-time Socket.IO & hardware mirror. Completed tokens are cleared automatically.',
                  'ನೇರ Socket.IO ಮತ್ತು ಹಾರ್ಡ್‌ವೇರ್ ಪ್ರತಿಬಿಂಬ. ಪೂರ್ಣಗೊಂಡ ಟೋಕನ್‌ಗಳನ್ನು ಸ್ವಯಂಚಾಲಿತವಾಗಿ ತೆರವುಗೊಳಿಸಲಾಗುತ್ತದೆ.'
                )}
              </p>
            </div>
          </section>
        </div>

        {/* 8. BOTTOM SECTIONS: LIVE ANNOUNCEMENTS | OFFICE NOTICES */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          {/* Live Announcements Card */}
          <section
            aria-label={tr(lang, 'Live Announcements', 'ನೇರ ಪ್ರಕಟಣೆಗಳು')}
            className="lg:col-span-6 bg-white border border-slate-200/90 rounded-2xl shadow-sm p-5 flex flex-col justify-between gap-4"
          >
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
                <div className="flex items-center gap-2">
                  <Megaphone className="w-5 h-5 text-[#0645A8]" />
                  <h2 className="text-sm sm:text-base font-extrabold text-[#082B60]">
                    {tr(lang, 'Live Announcements', 'ನೇರ ಪ್ರಕಟಣೆಗಳು')}
                  </h2>
                </div>

                {primaryServing && (
                  <button
                    type="button"
                    onClick={() =>
                      announceTokenVoice(
                        primaryServing.tokenNumber,
                        primaryServing.counterNumber,
                        lang
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg border border-[#0645A8]/40 bg-[#EAF3FF] hover:bg-[#0645A8] hover:text-white text-[#082B60] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>{tr(lang, 'Announce Token', 'ಟೋಕನ್ ಘೋಷಿಸಿ')}</span>
                  </button>
                )}
              </div>

              <div className="mt-4">
                {activeCallAnnouncement.kind === 'called' ||
                activeCallAnnouncement.kind === 'recalled' ? (
                  <div
                    className={`rounded-xl p-4 border transition-colors ${
                      highlightActive
                        ? 'bg-[#FFF8E7] border-[#FFC928]'
                        : 'bg-[#EAF3FF]/65 border-[#BFDBFE]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-extrabold text-[#082B60]">
                        {activeCallAnnouncement.kind === 'recalled'
                          ? tr(lang, 'Token Recalled', 'ಟೋಕನ್ ಮರುಕರೆಯಲಾಗಿದೆ')
                          : tr(lang, 'Token Called', 'ಟೋಕನ್ ಕರೆಯಲಾಗಿದೆ')}
                      </span>
                      <span className="font-mono text-slate-600 tabular-nums">
                        {formatTimeShort(activeCallAnnouncement.updatedAt)}
                      </span>
                    </div>
                    <p className="text-lg font-extrabold text-[#082B60] mt-1">
                      <span className="font-mono tabular-nums">
                        {activeCallAnnouncement.tokenNumber}
                      </span>
                      <span className="mx-2 text-slate-400" aria-hidden="true">→</span>
                      <span className="text-[#0645A8]">{activeCallAnnouncement.counterNumber}</span>
                    </p>
                    <p className="text-xs sm:text-sm font-medium text-slate-700 mt-1">
                      {tr(
                        lang,
                        `Please Proceed to ${activeCallAnnouncement.counterNumber}.`,
                        `ದಯವಿಟ್ಟು ${activeCallAnnouncement.counterNumber} ಗೆ ತೆರಳಿ.`
                      )}
                    </p>
                  </div>
                ) : activeCallAnnouncement.kind === 'paused' ? (
                  <div className="rounded-xl p-4 bg-[#FFF8E7] border border-[#F59E0B]/50 flex items-start gap-3">
                    <PauseCircle className="w-5 h-5 text-[#D97706] shrink-0 mt-0.5" />
                    <div>
                      <p className="text-sm font-extrabold text-amber-950">
                        {tr(lang, 'Queue Paused', 'ಸರತಿ ವಿರಾಮಗೊಳಿಸಲಾಗಿದೆ')}
                      </p>
                      <p className="text-xs text-amber-900 mt-0.5 leading-relaxed">
                        {tr(
                          lang,
                          'Service counters are temporarily paused. Announcements will resume automatically when counters reopen.',
                          'ಸೇವಾ ಕೌಂಟರ್‌ಗಳನ್ನು ತಾತ್ಕಾಲಿಕವಾಗಿ ವಿರಾಮಗೊಳಿಸಲಾಗಿದೆ. ಕೌಂಟರ್‌ಗಳು ಮತ್ತೆ ತೆರೆದಾಗ ಪ್ರಕಟಣೆಗಳು ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಪುನರಾರಂಭವಾಗುತ್ತವೆ.'
                        )}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl p-4 bg-[#F4F8FF] border border-[#DCE8FA]">
                    <p className="text-sm font-extrabold text-[#082B60]">
                      {tr(lang, 'No Active Counter', 'ಯಾವುದೇ ಸಕ್ರಿಯ ಕೌಂಟರ್ ಇಲ್ಲ')}
                    </p>
                    <p className="text-xs text-slate-700 mt-1 leading-relaxed">
                      {tr(
                        lang,
                        'Waiting for municipal counter officers to call the next token. Live counter calls will appear here automatically.',
                        'ಮುಂದಿನ ಟೋಕನ್ ಕರೆಯಲು ನಗರ ಪಾಲಿಕೆ ಕೌಂಟರ್ ಅಧಿಕಾರಿಗಳಿಗಾಗಿ ಕಾಯಲಾಗುತ್ತಿದೆ. ನೇರ ಕೌಂಟರ್ ಕರೆಗಳು ಇಲ್ಲಿ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಕಾಣಿಸುತ್ತವೆ.'
                      )}
                    </p>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Office Notices Card — Each Notice Displayed Strictly Once */}
          <section
            aria-label={tr(lang, 'Office Notices', 'ಕಚೇರಿ ಸೂಚನೆಗಳು')}
            className="lg:col-span-6 bg-white border border-slate-200/90 rounded-2xl shadow-sm p-5 flex flex-col gap-3.5"
          >
            <div className="flex items-center gap-2 pb-3 border-b border-slate-200">
              <Bell className="w-5 h-5 text-[#082B60]" />
              <h2 className="text-sm sm:text-base font-extrabold text-[#082B60]">
                {tr(lang, 'Office Notices', 'ಕಚೇರಿ ಸೂಚನೆಗಳು')}
              </h2>
            </div>

            {uniqueAnnouncements.length > 0 && (
              <div className="space-y-2">
                {uniqueAnnouncements.slice(0, 2).map((ann) => (
                  <div
                    key={ann.id}
                    className="p-3.5 rounded-xl bg-[#F8FBFF] border border-[#DCE8FA] text-xs"
                  >
                    <p className="font-extrabold text-[#082B60]">{ann.title}</p>
                    <p className="text-slate-700 mt-0.5 leading-relaxed">
                      {lang === 'kn' ? ann.messageKn || ann.messageEn : ann.messageEn}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {/* Single Citizen Service Notice with Read More Toggle */}
            <div className="rounded-xl p-4 bg-[#F4F8FF] border border-[#DCE8FA] flex flex-col sm:flex-row sm:items-center justify-between gap-3 mt-auto">
              <div className="text-xs leading-relaxed">
                <p className="font-extrabold text-[#082B60]">
                  {tr(lang, 'Citizen Service Notice', 'ನಾಗರಿಕ ಸೇವಾ ಸೂಚನೆ')}
                </p>
                <p className="text-slate-700 mt-1">
                  {tr(
                    lang,
                    'Please keep your original documents and QR token receipt ready before proceeding to your called counter. Senior citizens and persons with disabilities may request official counter priority.',
                    'ಕರೆಯಲಾದ ಕೌಂಟರ್‌ಗೆ ತೆರಳುವ ಮೊದಲು ದಯವಿಟ್ಟು ನಿಮ್ಮ ಮೂಲ ದಾಖಲೆಗಳು ಮತ್ತು QR ಟೋಕನ್ ರಸೀದಿಯನ್ನು ಸಿದ್ಧವಾಗಿಟ್ಟುಕೊಳ್ಳಿ. ಹಿರಿಯ ನಾಗರಿಕರು ಮತ್ತು ದಿವ್ಯಾಂಗರು ಅಧಿಕೃತ ಕೌಂಟರ್ ಆದ್ಯತೆಯನ್ನು ಕೋರಬಹುದು.'
                  )}
                </p>
                {noticeExpanded && (
                  <p className="text-slate-700 mt-2 pt-2 border-t border-[#DCE8FA]">
                    {tr(
                      lang,
                      'Tokens are served strictly according to department counter availability and verified priority rules. If your token is skipped, please approach the helpdesk or re-verify your queue status using the Token Tracker above.',
                      'ಇಲಾಖಾ ಕೌಂಟರ್ ಲಭ್ಯತೆ ಮತ್ತು ಪರಿಶೀಲಿತ ಆದ್ಯತಾ ನಿಯಮಗಳ ಪ್ರಕಾರ ಟೋಕನ್‌ಗಳಿಗೆ ಸೇವೆ ನೀಡಲಾಗುತ್ತದೆ. ನಿಮ್ಮ ಟೋಕನ್ ಬಿಟ್ಟುಹೋಗಿದ್ದರೆ, ದಯವಿಟ್ಟು ಸಹಾಯ ಕೇಂದ್ರವನ್ನು ಸಂಪರ್ಕಿಸಿ ಅಥವಾ ಮೇಲಿನ ಟೋಕನ್ ಟ್ರ್ಯಾಕರ್ ಬಳಸಿ ಸ್ಥಿತಿಯನ್ನು ಪರಿಶೀಲಿಸಿ.'
                    )}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => setNoticeExpanded((prev) => !prev)}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg bg-[#EAF3FF] hover:bg-[#0645A8] text-[#0645A8] hover:text-white border border-[#BFDBFE] transition-colors whitespace-nowrap shrink-0 self-start sm:self-center cursor-pointer"
              >
                <span>
                  {noticeExpanded
                    ? tr(lang, 'Show Less', 'ಕಡಿಮೆ ತೋರಿಸಿ')
                    : tr(lang, 'Read More', 'ಹೆಚ್ಚು ಓದಿ')}
                </span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </section>
        </div>
      </main>

      {/* 9. GOVERNMENT FOOTER WITH GOLD CURVED TOP BORDER */}
      <footer className="relative mt-auto pt-7">
        {/* Sweeping Gold Curved Top Border */}
        <svg
          viewBox="0 0 1440 44"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="absolute top-0 left-0 right-0 w-full h-8 pointer-events-none"
        >
          <path
            d="M0,18 C260,40 520,8 840,12 C1120,16 1300,32 1440,12 L1440,44 L0,44 Z"
            fill="#FFC928"
          />
          <path
            d="M0,28 C280,44 540,18 850,22 C1120,25 1300,38 1440,22 L1440,44 L0,44 Z"
            fill="#082B60"
          />
        </svg>

        <div className="bg-[#082B60] text-white relative z-10">
          <div className="max-w-[1520px] mx-auto px-4 sm:px-6 py-4 flex flex-col md:flex-row items-center justify-between gap-3 text-xs">
            {/* Left Copyright */}
            <p className="font-semibold text-white/95 text-center md:text-left">
              © 2026 {tr(lang, 'KA Municipal Queue | Government of Karnataka', 'ಕೆಎ ಮುನ್ಸಿಪಲ್ ಕ್ಯೂ | ಕರ್ನಾಟಕ ಸರ್ಕಾರ')}
            </p>

            {/* Center Clean City - Green Karnataka */}
            <div className="inline-flex items-center gap-2 font-bold text-[#FFC928]">
              <Leaf className="w-4 h-4 text-[#22C55E] shrink-0" />
              <span>{tr(lang, 'Clean City - Green Karnataka', 'ಸ್ವಚ್ಛ ನಗರ - ಹಸಿರು ಕರ್ನಾಟಕ')}</span>
            </div>

            {/* Kannada Slogan */}
            <p className="font-bold text-white tracking-wide">
              ಸ್ವಚ್ಛ ನಗರ, ಉತ್ತಮ ಕರ್ನಾಟಕ
            </p>

            {/* Official Social / Contact Buttons */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveModal('contact')}
                aria-label={tr(lang, 'Government Information Channel', 'ಸರ್ಕಾರಿ ಮಾಹಿತಿ ವಾಹಿನಿ')}
                className="w-7 h-7 rounded-md bg-[#DC2626] hover:bg-[#B91C1C] text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2 31.4 31.4 0 0 0 0 12a31.4 31.4 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1A31.4 31.4 0 0 0 24 12a31.4 31.4 0 0 0-.5-5.8ZM9.6 15.6V8.4l6.3 3.6-6.3 3.6Z" />
                </svg>
              </button>
              <button
                type="button"
                onClick={() => setActiveModal('contact')}
                aria-label={tr(lang, 'Official Municipal Updates', 'ಅಧಿಕೃತ ನಗರ ಪಾಲಿಕೆ ನವೀಕರಣಗಳು')}
                className="w-7 h-7 rounded-md bg-[#1877F2] hover:bg-[#145DBF] text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M13.5 22v-8.2h2.8l.4-3.2h-3.2V8.5c0-.9.3-1.6 1.6-1.6h1.7V4.1c-.3 0-1.3-.1-2.5-.1-2.5 0-4.1 1.5-4.1 4.2v2.4H7.5v3.2h2.7V22h3.3Z" />
                </svg>
              </button>
              <button
                type="button"
                onClick={() => setActiveModal('contact')}
                aria-label={tr(lang, 'Municipal Helpline & Social Contact', 'ನಗರ ಪಾಲಿಕೆ ಸಹಾಯವಾಣಿ ಮತ್ತು ಸಂಪರ್ಕ')}
                className="w-7 h-7 rounded-md bg-[#0F172A] hover:bg-slate-800 border border-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M18.9 2H22l-6.8 7.8L23.2 22h-6.3l-4.9-6.4L6.4 22H3.3l7.3-8.3L.8 2h6.5l4.4 5.9L18.9 2Zm-1.1 18h1.7L6.3 3.9H4.5L17.8 20Z" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      </footer>

      {/* PORTAL INFORMATION MODAL FOR SERVICES, COMPLAINTS, ABOUT & CONTACT */}
      {activeModal && (
        <PortalInfoModal
          kind={activeModal}
          lang={lang}
          referenceData={referenceData}
          helplineNumber="1800-425-0000"
          supportEmail="helpdesk@kamunicipalqueue.gov.in"
          onClose={() => setActiveModal(null)}
          onProceedCitizenSignIn={handleExitToPortal}
          onOpenLiveDisplay={() => setActiveModal(null)}
        />
      )}
    </div>
  );
};
