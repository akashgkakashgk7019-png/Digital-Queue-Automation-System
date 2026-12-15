import React, { useCallback, useEffect, useState } from 'react';
import {
  AlarmClock,
  AlertCircle,
  Bell,
  BellOff,
  CalendarClock,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  FileWarning,
  Filter,
  Gift,
  History,
  Info,
  Mail,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  Smartphone,
  Ticket,
  X,
} from 'lucide-react';
import { tr, translateServerMessage } from '../i18n/translations.ts';
import { apiFetch, formatIstDateTime } from '../lib/api.ts';
import type { LangCode } from '../types/index.ts';
import { PortalBackButton } from './PortalBackButton.tsx';

export type CitizenReminderCategory =
  | 'appointment_upcoming'
  | 'token_approaching'
  | 'application_pending'
  | 'document_deadline'
  | 'application_status'
  | 'complaint_update'
  | 'reward_expiry'
  | 'appointment_change';

export interface ReminderDeliveryLogItem {
  id: number;
  reminderId: number;
  channel: 'in_app' | 'email' | 'sms' | string;
  status: string;
  providerName: string | null;
  providerMessageId: string | null;
  detail: string | null;
  attemptNumber: number;
  createdAt: string;
}

export interface CitizenReminderItem {
  id: number;
  category: CitizenReminderCategory;
  priority: 'low' | 'normal' | 'high' | 'urgent';
  titleEn: string;
  titleKn: string;
  descriptionEn: string;
  descriptionKn: string;
  requiredActionEn: string;
  requiredActionKn: string;
  referenceType: string | null;
  referenceId: number | null;
  referenceCode: string | null;
  targetTab: string;
  scheduledFor: string;
  dueAt: string | null;
  status: 'pending' | 'sent' | 'snoozed' | 'completed' | 'expired';
  bucket: 'today' | 'upcoming' | 'overdue' | 'completed' | 'history';
  isOverdue: boolean;
  isRead: boolean;
  readAt: string | null;
  snoozedUntil: string | null;
  snoozeCount: number;
  completedAt: string | null;
  lastNotifiedAt: string | null;
  inAppStatus: string;
  emailStatus: string;
  smsStatus: string;
  createdAt: string;
  updatedAt: string;
  deliveryLogs: ReminderDeliveryLogItem[];
}

export interface CitizenReminderCounts {
  total: number;
  unread: number;
  today: number;
  upcoming: number;
  overdue: number;
  completed: number;
  history: number;
  activeBadge: number;
}

export interface CitizenReminderPreferences {
  inAppEnabled: boolean;
  emailEnabled: boolean;
  smsEnabled: boolean;
  categoryAppointmentUpcoming: boolean;
  categoryTokenApproaching: boolean;
  categoryApplicationPending: boolean;
  categoryDocumentDeadline: boolean;
  categoryApplicationStatus: boolean;
  categoryComplaintUpdate: boolean;
  categoryRewardExpiry: boolean;
  categoryAppointmentChange: boolean;
}

interface CitizenRemindersResponse {
  reminders: CitizenReminderItem[];
  counts: CitizenReminderCounts;
  preferences: CitizenReminderPreferences;
  channelAvailability: {
    inAppConfigured: boolean;
    smtpConfigured: boolean;
    smsConfigured: boolean;
    smsProvider: string | null;
  };
  adminConfig: {
    reminderLeadHours: number;
    enabledCategories: string[];
  };
}

interface CitizenRemindersSectionProps {
  lang: LangCode;
  token: string | null;
  onNavigateTab: (tabId: string) => void;
  onCountsUpdated?: (counts: CitizenReminderCounts) => void;
  refreshTrigger?: number;
}

export function getReminderCategoryLabel(lang: LangCode, category: string): string {
  const map: Record<string, [string, string]> = {
    appointment_upcoming: ['Upcoming Appointment', 'ಮುಂಬರುವ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್'],
    token_approaching: ['Token Turn Approaching', 'ಟೋಕನ್ ಸರತಿ ಹತ್ತಿರದಲ್ಲಿದೆ'],
    application_pending: ['Pending Application', 'ಬಾಕಿ ಅರ್ಜಿ'],
    document_deadline: ['Document Deadline', 'ದಾಖಲೆ ಸಲ್ಲಿಕೆ ಗಡುವು'],
    application_status: ['Application Update', 'ಅರ್ಜಿ ಸ್ಥಿತಿ ನವೀಕರಣ'],
    complaint_update: ['Complaint Update', 'ದೂರು ನವೀಕರಣ'],
    reward_expiry: ['Reward / Voucher Expiry', 'ಬಹುಮಾನ / ಪಾಸ್ ಅವಧಿ'],
    appointment_change: ['Reschedule / Cancellation', 'ಮರುನಿಗದಿ / ರದ್ದತಿ'],
  };
  const pair = map[category];
  return pair ? tr(lang, pair[0], pair[1]) : category;
}

export function getDeliveryStatusMeta(lang: LangCode, status: string): { label: string; className: string } {
  switch (status) {
    case 'delivered':
      return {
        label: tr(lang, 'Delivered', 'ತಲುಪಿದೆ'),
        className: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800',
      };
    case 'submitted':
      return {
        label: tr(lang, 'Submitted to Carrier', 'ವಾಹಕಕ್ಕೆ ಕಳುಹಿಸಲಾಗಿದೆ'),
        className: 'bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800',
      };
    case 'not_configured':
      return {
        label: tr(lang, 'Gateway Not Configured', 'ಗೇಟ್‌ವೇ ಕಾನ್ಫಿಗರ್ ಆಗಿಲ್ಲ'),
        className: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
      };
    case 'opted_out':
      return {
        label: tr(lang, 'Disabled by Preference', 'ಆದ್ಯತೆಯಿಂದ ನಿಷ್ಕ್ರಿಯ'),
        className: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700',
      };
    case 'failed':
      return {
        label: tr(lang, 'Delivery Failed', 'ವಿತರಣೆ ವಿಫಲ'),
        className: 'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800',
      };
    case 'skipped':
      return {
        label: tr(lang, 'Skipped', 'ಬಿಟ್ಟುಬಿಡಲಾಗಿದೆ'),
        className: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700',
      };
    default:
      return {
        label: tr(lang, 'Scheduled', 'ನಿಗದಿಪಡಿಸಲಾಗಿದೆ'),
        className: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800',
      };
  }
}

function getReminderStatusBadge(lang: LangCode, item: CitizenReminderItem) {
  if (item.status === 'completed') {
    return {
      label: tr(lang, 'Completed', 'ಪೂರ್ಣಗೊಂಡಿದೆ'),
      cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300',
    };
  }
  if (item.status === 'expired') {
    return {
      label: tr(lang, 'Expired', 'ಅವಧಿ ಮುಗಿದಿದೆ'),
      cls: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
    };
  }
  if (item.isOverdue) {
    return {
      label: tr(lang, 'Overdue', 'ಗಡುವು ಮೀರಿದೆ'),
      cls: 'bg-rose-100 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300',
    };
  }
  if (item.status === 'snoozed') {
    return {
      label: tr(lang, 'Snoozed', 'ಮುಂದೂಡಲಾಗಿದೆ'),
      cls: 'bg-purple-100 text-purple-800 dark:bg-purple-950/40 dark:text-purple-300',
    };
  }
  if (item.status === 'sent') {
    return {
      label: tr(lang, 'Active Alert', 'ಸಕ್ರಿಯ ಎಚ್ಚರಿಕೆ'),
      cls: 'bg-blue-100 text-blue-800 dark:bg-blue-950/40 dark:text-blue-300',
    };
  }
  return {
    label: tr(lang, 'Scheduled', 'ನಿಗದಿತ'),
    cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300',
  };
}

function getCategoryIcon(category: string) {
  switch (category) {
    case 'appointment_upcoming':
    case 'appointment_change':
      return <CalendarClock className="w-4 h-4 shrink-0" />;
    case 'token_approaching':
      return <Ticket className="w-4 h-4 shrink-0" />;
    case 'document_deadline':
    case 'application_pending':
    case 'application_status':
      return <FileWarning className="w-4 h-4 shrink-0" />;
    case 'complaint_update':
      return <MessageSquare className="w-4 h-4 shrink-0" />;
    case 'reward_expiry':
      return <Gift className="w-4 h-4 shrink-0" />;
    default:
      return <Bell className="w-4 h-4 shrink-0" />;
  }
}

function getTargetTabLabel(lang: LangCode, tabId: string): string {
  const labels: Record<string, [string, string]> = {
    my_appointments: ['Open My Appointments', 'ನನ್ನ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್‌ಗಳು ತೆರೆಯಿರಿ'],
    queue: ['Open Live Queue & Tokens', 'ನೇರ ಸರತಿ ಮತ್ತು ಟೋಕನ್ ತೆರೆಯಿರಿ'],
    complaints: ['Open My Complaints', 'ನನ್ನ ದೂರುಗಳು ತೆರೆಯಿರಿ'],
    rewards: ['Open Reward Points', 'ಬಹುಮಾನ ಅಂಕಗಳು ತೆರೆಯಿರಿ'],
    smart_tools: ['Open Tracking & Feedback', 'ಟ್ರ್ಯಾಕಿಂಗ್ ತೆರೆಯಿರಿ'],
    book: ['Open Service Booking', 'ಸೇವಾ ಬುಕಿಂಗ್ ತೆರೆಯಿರಿ'],
    notifications: ['Open Notifications', 'ಅಧಿಸೂಚನೆಗಳು ತೆರೆಯಿರಿ'],
  };
  const pair = labels[tabId];
  return pair ? tr(lang, pair[0], pair[1]) : tr(lang, 'Open Dashboard', 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ತೆರೆಯಿರಿ');
}

export const CitizenRemindersSection: React.FC<CitizenRemindersSectionProps> = ({
  lang,
  token,
  onNavigateTab,
  onCountsUpdated,
  refreshTrigger = 0,
}) => {
  const [bucket, setBucket] = useState<'today' | 'upcoming' | 'overdue' | 'completed' | 'history'>('today');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [showPreferences, setShowPreferences] = useState(false);

  const [data, setData] = useState<CitizenRemindersResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [snoozeOpenId, setSnoozeOpenId] = useState<number | null>(null);
  const [detailItem, setDetailItem] = useState<CitizenReminderItem | null>(null);

  const [prefsDraft, setPrefsDraft] = useState<CitizenReminderPreferences | null>(null);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [didAutoSelectBucket, setDidAutoSelectBucket] = useState(false);

  const loadReminders = useCallback(
    async (opts?: { skipSync?: boolean }) => {
      if (!token) return;
      setLoading(true);
      setError(null);
      try {
        const qs = new URLSearchParams();
        if (opts?.skipSync) qs.set('skipSync', 'true');
        const res = await apiFetch<CitizenRemindersResponse>(
          `/api/citizen/reminders${qs.toString() ? `?${qs.toString()}` : ''}`,
          { token }
        );
        setData(res);
        setPrefsDraft(res.preferences);
        onCountsUpdated?.(res.counts);

        // On first load, if Today is empty, gently focus whichever active bucket has items so the citizen immediately sees them
        if (!didAutoSelectBucket) {
          setDidAutoSelectBucket(true);
          if (res.counts.overdue > 0) setBucket('overdue');
          else if (res.counts.today > 0) setBucket('today');
          else if (res.counts.upcoming > 0) setBucket('upcoming');
          else if (res.counts.completed > 0) setBucket('completed');
          else setBucket('history');
        }
      } catch (err) {
        setError(
          translateServerMessage(
            lang,
            err instanceof Error ? err.message : tr(lang, 'Unable to load reminders.', 'ಜ್ಞಾಪನೆಗಳನ್ನು ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.')
          )
        );
      } finally {
        setLoading(false);
      }
    },
    [token, lang, onCountsUpdated, didAutoSelectBucket]
  );

  useEffect(() => {
    void loadReminders();
  }, [loadReminders, refreshTrigger]);

  const handleAction = async (
    reminderId: number,
    action: 'mark_read' | 'mark_unread' | 'complete' | 'reopen' | 'snooze',
    extra?: { snoozeMinutes?: number }
  ) => {
    if (!token) return;
    setBusyId(reminderId);
    setError(null);
    setBanner(null);
    try {
      await apiFetch(`/api/citizen/reminders/${reminderId}`, {
        method: 'PATCH',
        token,
        body: { action, ...extra },
      });
      setSnoozeOpenId(null);
      const msgs: Record<typeof action, [string, string]> = {
        mark_read: ['Reminder marked as read.', 'ಜ್ಞಾಪನೆಯನ್ನು ಓದಿದಂತೆ ಗುರುತಿಸಲಾಗಿದೆ.'],
        mark_unread: ['Reminder marked as unread.', 'ಜ್ಞಾಪನೆಯನ್ನು ಓದದಂತೆ ಗುರುತಿಸಲಾಗಿದೆ.'],
        complete: ['Reminder marked as completed.', 'ಜ್ಞಾಪನೆಯನ್ನು ಪೂರ್ಣಗೊಂಡಂತೆ ಗುರುತಿಸಲಾಗಿದೆ.'],
        reopen: ['Reminder reopened.', 'ಜ್ಞಾಪನೆಯನ್ನು ಮತ್ತೆ ತೆರೆಯಲಾಗಿದೆ.'],
        snooze: ['Reminder snoozed successfully.', 'ಜ್ಞಾಪನೆಯನ್ನು ಯಶಸ್ವಿಯಾಗಿ ಮುಂದೂಡಲಾಗಿದೆ.'],
      };
      setBanner(tr(lang, msgs[action][0], msgs[action][1]));
      await loadReminders({ skipSync: true });
      if (detailItem && detailItem.id === reminderId) {
        setDetailItem(null);
      }
    } catch (err) {
      setError(
        translateServerMessage(
          lang,
          err instanceof Error ? err.message : tr(lang, 'Failed to update reminder.', 'ಜ್ಞಾಪನೆ ನವೀಕರಿಸಲು ವಿಫಲವಾಗಿದೆ.')
        )
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkAllRead = async () => {
    if (!token) return;
    setError(null);
    try {
      const res = await apiFetch<{ updatedCount: number }>('/api/citizen/reminders/mark-all-read', {
        method: 'POST',
        token,
      });
      setBanner(
        tr(
          lang,
          `Marked ${res.updatedCount} reminder(s) as read.`,
          `${res.updatedCount} ಜ್ಞಾಪನೆ(ಗಳನ್ನು) ಓದಿದಂತೆ ಗುರುತಿಸಲಾಗಿದೆ.`
        )
      );
      await loadReminders({ skipSync: true });
    } catch (err) {
      setError(
        translateServerMessage(
          lang,
          err instanceof Error ? err.message : tr(lang, 'Unable to mark reminders read.', 'ಜ್ಞಾಪನೆಗಳನ್ನು ಓದಿದಂತೆ ಗುರುತಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.')
        )
      );
    }
  };

  const handleSavePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !prefsDraft) return;
    setSavingPrefs(true);
    setError(null);
    setBanner(null);
    try {
      const res = await apiFetch<{ preferences: CitizenReminderPreferences }>('/api/citizen/reminders/preferences', {
        method: 'PUT',
        token,
        body: prefsDraft,
      });
      setPrefsDraft(res.preferences);
      setBanner(
        tr(lang, 'Reminder notification preferences saved.', 'ಜ್ಞಾಪನೆ ಅಧಿಸೂಚನೆ ಆದ್ಯತೆಗಳನ್ನು ಉಳಿಸಲಾಗಿದೆ.')
      );
      await loadReminders({ skipSync: true });
    } catch (err) {
      setError(
        translateServerMessage(
          lang,
          err instanceof Error ? err.message : tr(lang, 'Failed to save preferences.', 'ಆದ್ಯತೆಗಳನ್ನು ಉಳಿಸಲು ವಿಫಲವಾಗಿದೆ.')
        )
      );
    } finally {
      setSavingPrefs(false);
    }
  };

  const allReminders = data?.reminders || [];
  const counts = data?.counts || {
    total: 0,
    unread: 0,
    today: 0,
    upcoming: 0,
    overdue: 0,
    completed: 0,
    history: 0,
    activeBadge: 0,
  };

  const filteredReminders = allReminders.filter((item) => {
    if (bucket !== 'history' && item.bucket !== bucket) return false;
    if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const hay = [
        item.titleEn,
        item.titleKn,
        item.descriptionEn,
        item.descriptionKn,
        item.referenceCode || '',
        item.category,
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const bucketTabs: Array<{
    id: 'today' | 'upcoming' | 'overdue' | 'completed' | 'history';
    label: string;
    count: number;
    accent: string;
  }> = [
    {
      id: 'today',
      label: tr(lang, "Today's Reminders", 'ಇಂದಿನ ಜ್ಞಾಪನೆಗಳು'),
      count: counts.today,
      accent: 'text-[#0756C8]',
    },
    {
      id: 'upcoming',
      label: tr(lang, 'Upcoming Reminders', 'ಮುಂಬರುವ ಜ್ಞಾಪನೆಗಳು'),
      count: counts.upcoming,
      accent: 'text-sky-700',
    },
    {
      id: 'overdue',
      label: tr(lang, 'Overdue Reminders', 'ಗಡುವು ಮೀರಿದವು'),
      count: counts.overdue,
      accent: 'text-rose-700',
    },
    {
      id: 'completed',
      label: tr(lang, 'Completed Reminders', 'ಪೂರ್ಣಗೊಂಡವು'),
      count: counts.completed,
      accent: 'text-emerald-700',
    },
    {
      id: 'history',
      label: tr(lang, 'Reminder History', 'ಜ್ಞಾಪನೆ ಇತಿಹಾಸ'),
      count: counts.history,
      accent: 'text-slate-700',
    },
  ];

  const preferenceCategories: Array<{
    key: keyof CitizenReminderPreferences;
    catId: CitizenReminderCategory;
    label: string;
  }> = [
    {
      key: 'categoryAppointmentUpcoming',
      catId: 'appointment_upcoming',
      label: getReminderCategoryLabel(lang, 'appointment_upcoming'),
    },
    {
      key: 'categoryTokenApproaching',
      catId: 'token_approaching',
      label: getReminderCategoryLabel(lang, 'token_approaching'),
    },
    {
      key: 'categoryApplicationPending',
      catId: 'application_pending',
      label: getReminderCategoryLabel(lang, 'application_pending'),
    },
    {
      key: 'categoryDocumentDeadline',
      catId: 'document_deadline',
      label: getReminderCategoryLabel(lang, 'document_deadline'),
    },
    {
      key: 'categoryApplicationStatus',
      catId: 'application_status',
      label: getReminderCategoryLabel(lang, 'application_status'),
    },
    {
      key: 'categoryComplaintUpdate',
      catId: 'complaint_update',
      label: getReminderCategoryLabel(lang, 'complaint_update'),
    },
    {
      key: 'categoryRewardExpiry',
      catId: 'reward_expiry',
      label: getReminderCategoryLabel(lang, 'reward_expiry'),
    },
    {
      key: 'categoryAppointmentChange',
      catId: 'appointment_change',
      label: getReminderCategoryLabel(lang, 'appointment_change'),
    },
  ];

  return (
    <div className="space-y-5">
      {/* Header Banner inside existing Citizen Dashboard layout */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#C9DDF8] dark:border-slate-800 shadow-xs p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#06265B] to-[#0756C8] text-[#FFC928] flex items-center justify-center shrink-0 shadow-xs">
              <AlarmClock className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-[#06265B] dark:text-white">
                {tr(lang, 'Citizen Reminders', 'ನಾಗರಿಕ ಜ್ಞಾಪನೆಗಳು')}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 max-w-2xl">
                {tr(
                  lang,
                  `Automatic reminders for upcoming appointments (${data?.adminConfig.reminderLeadHours ?? 24}h lead time), approaching tokens, document deadlines, application & complaint updates, and reward validity.`,
                  `ಮುಂಬರುವ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್‌ಗಳು (${data?.adminConfig.reminderLeadHours ?? 24} ಗಂಟೆ ಮುಂಚಿತವಾಗಿ), ಹತ್ತಿರದ ಟೋಕನ್‌ಗಳು, ದಾಖಲೆ ಗಡುವುಗಳು, ಅರ್ಜಿ ಮತ್ತು ದೂರು ನವೀಕರಣಗಳು ಹಾಗೂ ಬಹುಮಾನ ಅವಧಿಗೆ ಸ್ವಯಂಚಾಲಿತ ಜ್ಞಾಪನೆಗಳು.`
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {counts.unread > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-xl border border-[#BFD8FA] dark:border-slate-700 bg-[#F5F9FF] dark:bg-slate-800 text-[#06265B] dark:text-sky-200 hover:bg-[#EAF3FF] cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>{tr(lang, 'Mark All Read', 'ಎಲ್ಲವನ್ನೂ ಓದಿದಂತೆ ಗುರುತಿಸಿ')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowPreferences((p) => !p)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-xl border transition-colors cursor-pointer ${
                showPreferences
                  ? 'bg-[#06265B] text-[#FFC928] border-[#06265B]'
                  : 'border-[#BFD8FA] dark:border-slate-700 bg-white dark:bg-slate-800 text-[#06265B] dark:text-slate-200 hover:bg-[#EAF3FF]'
              }`}
            >
              <Settings className="w-3.5 h-3.5" />
              <span>{tr(lang, 'Preferences', 'ಆದ್ಯತೆಗಳು')}</span>
            </button>
            <button
              type="button"
              onClick={() => void loadReminders()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-xl bg-gradient-to-r from-[#0756C8] to-[#1675E8] text-white hover:from-[#0645A3] hover:to-[#0F62CC] disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{tr(lang, 'Sync Now', 'ಈಗ ಸಿಂಕ್ ಮಾಡಿ')}</span>
            </button>
          </div>
        </div>

        {/* Channel Status Indicators (Honest provider availability) */}
        {data?.channelAvailability && (
          <div className="mt-4 pt-3.5 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2.5 text-[11px]">
            <span className="font-bold text-slate-600 dark:text-slate-400">
              {tr(lang, 'Delivery Channels:', 'ವಿತರಣಾ ಮಾರ್ಗಗಳು:')}
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 font-semibold">
              <Bell className="w-3 h-3" />
              {tr(lang, 'Dashboard: Active', 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್: ಸಕ್ರಿಯ')}
            </span>
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-semibold ${
                data.channelAvailability.smtpConfigured
                  ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Mail className="w-3 h-3" />
              {data.channelAvailability.smtpConfigured
                ? tr(lang, 'Email: Active', 'ಇಮೇಲ್: ಸಕ್ರಿಯ')
                : tr(lang, 'Email: Unavailable', 'ಇಮೇಲ್: ಲಭ್ಯವಿಲ್ಲ')}
            </span>
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-semibold ${
                data.channelAvailability.smsConfigured
                  ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Smartphone className="w-3 h-3" />
              {data.channelAvailability.smsConfigured
                ? tr(
                    lang,
                    `SMS (${(data.channelAvailability.smsProvider || 'Gateway').toUpperCase()}): Active`,
                    `SMS (${(data.channelAvailability.smsProvider || 'ಗೇಟ್‌ವೇ').toUpperCase()}): ಸಕ್ರಿಯ`
                  )
                : tr(lang, 'SMS Gateway: Not Configured', 'SMS ಗೇಟ್‌ವೇ: ಕಾನ್ಫಿಗರ್ ಆಗಿಲ್ಲ')}
            </span>
          </div>
        )}
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </span>
          <button type="button" onClick={() => setError(null)} className="font-bold underline cursor-pointer">
            {tr(lang, 'Dismiss', 'ಮುಚ್ಚಿ')}
          </button>
        </div>
      )}

      {banner && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300 flex items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{banner}</span>
          </span>
          <button type="button" onClick={() => setBanner(null)} className="font-bold underline cursor-pointer">
            {tr(lang, 'Dismiss', 'ಮುಚ್ಚಿ')}
          </button>
        </div>
      )}

      {/* Citizen Reminder Preferences Drawer/Panel (Inline inside Reminders section) */}
      {showPreferences && prefsDraft && (
        <form
          onSubmit={handleSavePreferences}
          className="bg-white dark:bg-slate-900 rounded-2xl border border-[#BFD8FA] dark:border-slate-800 shadow-xs p-5 space-y-5"
        >
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-extrabold text-[#06265B] dark:text-white">
                {tr(lang, 'Reminder Notification Preferences', 'ಜ್ಞಾಪನೆ ಅಧಿಸೂಚನೆ ಆದ್ಯತೆಗಳು')}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {tr(
                  lang,
                  'Choose which reminder channels and categories you want to receive. Official appointment and application records remain unchanged.',
                  'ನೀವು ಸ್ವೀಕರಿಸಲು ಬಯಸುವ ಜ್ಞಾಪನೆ ಮಾರ್ಗಗಳು ಮತ್ತು ವರ್ಗಗಳನ್ನು ಆಯ್ಕೆಮಾಡಿ.'
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowPreferences(false)}
              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              aria-label={tr(lang, 'Close preferences', 'ಆದ್ಯತೆಗಳನ್ನು ಮುಚ್ಚಿ')}
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Channels */}
          <div>
            <p className="text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-2.5">
              {tr(lang, 'Notification Channels', 'ಅಧಿಸೂಚನೆ ಮಾರ್ಗಗಳು')}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 cursor-pointer">
                <input
                  type="checkbox"
                  checked={prefsDraft.inAppEnabled}
                  onChange={(e) => setPrefsDraft((p) => (p ? { ...p, inAppEnabled: e.target.checked } : p))}
                  className="mt-0.5 accent-[#0756C8]"
                />
                <div className="text-xs">
                  <p className="font-bold text-slate-900 dark:text-white">
                    {tr(lang, 'Dashboard Notifications', 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ಅಧಿಸೂಚನೆಗಳು')}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {tr(lang, 'Real-time alerts in your Citizen Dashboard', 'ನಿಮ್ಮ ನಾಗರಿಕ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್‌ನಲ್ಲಿ ನೇರ ಎಚ್ಚರಿಕೆಗಳು')}
                  </p>
                </div>
              </label>

              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 cursor-pointer">
                <input
                  type="checkbox"
                  checked={prefsDraft.emailEnabled}
                  onChange={(e) => setPrefsDraft((p) => (p ? { ...p, emailEnabled: e.target.checked } : p))}
                  className="mt-0.5 accent-[#0756C8]"
                />
                <div className="text-xs">
                  <p className="font-bold text-slate-900 dark:text-white">
                    {tr(lang, 'Email Reminders', 'ಇಮೇಲ್ ಜ್ಞಾಪನೆಗಳು')}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {data?.channelAvailability.smtpConfigured
                      ? tr(lang, 'Sent to your registered email address', 'ನಿಮ್ಮ ನೋಂದಾಯಿತ ಇಮೇಲ್‌ಗೆ ಕಳುಹಿಸಲಾಗುತ್ತದೆ')
                      : tr(lang, 'Outgoing email delivery is currently unavailable', 'ಇಮೇಲ್ ವಿತರಣೆ ಪ್ರಸ್ತುತ ಲಭ್ಯವಿಲ್ಲ')}
                  </p>
                </div>
              </label>

              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 cursor-pointer">
                <input
                  type="checkbox"
                  checked={prefsDraft.smsEnabled}
                  onChange={(e) => setPrefsDraft((p) => (p ? { ...p, smsEnabled: e.target.checked } : p))}
                  className="mt-0.5 accent-[#0756C8]"
                />
                <div className="text-xs">
                  <p className="font-bold text-slate-900 dark:text-white">
                    {tr(lang, 'SMS Reminders', 'SMS ಜ್ಞಾಪನೆಗಳು')}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {data?.channelAvailability.smsConfigured
                      ? tr(lang, 'Sent to your registered mobile number', 'ನಿಮ್ಮ ನೋಂದಾಯಿತ ಮೊಬೈಲ್‌ಗೆ ಕಳುಹಿಸಲಾಗುತ್ತದೆ')
                      : tr(lang, 'Portal SMS gateway not configured yet', 'SMS ಗೇಟ್‌ವೇ ಇನ್ನೂ ಕಾನ್ಫಿಗರ್ ಆಗಿಲ್ಲ')}
                  </p>
                </div>
              </label>
            </div>
          </div>

          {/* Categories */}
          <div>
            <p className="text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-2.5">
              {tr(lang, 'Automatic Reminder Categories', 'ಸ್ವಯಂಚಾಲಿತ ಜ್ಞಾಪನೆ ವರ್ಗಗಳು')}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {preferenceCategories.map((cat) => {
                const adminDisabled =
                  data?.adminConfig.enabledCategories &&
                  !data.adminConfig.enabledCategories.includes(cat.catId);
                return (
                  <label
                    key={cat.key}
                    className={`flex items-center gap-2 p-2.5 rounded-xl border text-xs cursor-pointer ${
                      adminDisabled
                        ? 'border-slate-200 bg-slate-100/80 dark:bg-slate-800/60 opacity-65'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(prefsDraft[cat.key])}
                      onChange={(e) =>
                        setPrefsDraft((p) => (p ? { ...p, [cat.key]: e.target.checked } : p))
                      }
                      className="accent-[#0756C8]"
                    />
                    <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                      {cat.label}
                      {adminDisabled && (
                        <span className="block text-[10px] font-normal text-amber-700">
                          {tr(lang, 'Paused by Admin', 'ಆಡಳಿತಾಧಿಕಾರಿಯಿಂದ ವಿರಾಮ')}
                        </span>
                      )}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setShowPreferences(false)}
              className="px-4 py-2 text-xs font-bold rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              {tr(lang, 'Cancel', 'ರದ್ದುಮಾಡಿ')}
            </button>
            <button
              type="submit"
              disabled={savingPrefs}
              className="px-5 py-2 text-xs font-extrabold rounded-xl bg-[#06265B] hover:bg-[#0756C8] text-white disabled:opacity-60 cursor-pointer"
            >
              {savingPrefs
                ? tr(lang, 'Saving...', 'ಉಳಿಸಲಾಗುತ್ತಿದೆ...')
                : tr(lang, 'Save Preferences', 'ಆದ್ಯತೆಗಳನ್ನು ಉಳಿಸಿ')}
            </button>
          </div>
        </form>
      )}

      {/* Bucket Summary Cards / View Tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {bucketTabs.map((tab) => {
          const active = bucket === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setBucket(tab.id)}
              className={`text-left p-3.5 rounded-2xl border transition-all cursor-pointer ${
                active
                  ? 'bg-gradient-to-br from-[#06265B] to-[#0B47A1] text-white border-[#06265B] shadow-md'
                  : 'bg-white dark:bg-slate-900 border-[#CFE0F8] dark:border-slate-800 hover:border-[#0756C8] text-[#06265B] dark:text-slate-100'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className={`text-xs font-bold truncate ${active ? 'text-blue-100' : 'text-slate-600 dark:text-slate-400'}`}>
                  {tab.label}
                </span>
                {tab.id === 'overdue' && tab.count > 0 && (
                  <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
                )}
              </div>
              <p className={`text-2xl font-extrabold tabular-nums mt-1 ${active ? 'text-[#FFC928]' : tab.accent}`}>
                {tab.count}
              </p>
            </button>
          );
        })}
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#C9DDF8] dark:border-slate-800 p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tr(lang, 'Search by reference code, title, or description...', 'ಉಲ್ಲೇಖ ಸಂಖ್ಯೆ, ಶೀರ್ಷಿಕೆ ಅಥವಾ ವಿವರ ಹುಡುಕಿ...')}
            className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          />
        </div>
        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-slate-400 shrink-0" />
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200"
          >
            <option value="all">{tr(lang, 'All Categories', 'ಎಲ್ಲಾ ವರ್ಗಗಳು')}</option>
            <option value="appointment_upcoming">{getReminderCategoryLabel(lang, 'appointment_upcoming')}</option>
            <option value="token_approaching">{getReminderCategoryLabel(lang, 'token_approaching')}</option>
            <option value="application_pending">{getReminderCategoryLabel(lang, 'application_pending')}</option>
            <option value="document_deadline">{getReminderCategoryLabel(lang, 'document_deadline')}</option>
            <option value="application_status">{getReminderCategoryLabel(lang, 'application_status')}</option>
            <option value="complaint_update">{getReminderCategoryLabel(lang, 'complaint_update')}</option>
            <option value="reward_expiry">{getReminderCategoryLabel(lang, 'reward_expiry')}</option>
            <option value="appointment_change">{getReminderCategoryLabel(lang, 'appointment_change')}</option>
          </select>
        </div>
      </div>

      {/* Reminders List */}
      {loading && !data ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#C9DDF8] dark:border-slate-800 p-10 text-center text-sm text-slate-500">
          {tr(lang, 'Synchronizing your reminders...', 'ನಿಮ್ಮ ಜ್ಞಾಪನೆಗಳನ್ನು ಸಿಂಕ್ ಮಾಡಲಾಗುತ್ತಿದೆ...')}
        </div>
      ) : filteredReminders.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#C9DDF8] dark:border-slate-800 p-10 text-center space-y-2">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-[#EAF3FF] dark:bg-slate-800 text-[#0756C8] flex items-center justify-center">
            {bucket === 'completed' ? <CheckCircle2 className="w-6 h-6" /> : <BellOff className="w-6 h-6" />}
          </div>
          <p className="text-sm font-extrabold text-[#06265B] dark:text-white">
            {tr(lang, 'No reminders in this view', 'ಈ ವಿಭಾಗದಲ್ಲಿ ಯಾವುದೇ ಜ್ಞಾಪನೆಗಳಿಲ್ಲ')}
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {tr(
              lang,
              'Automatic reminders appear here whenever you have upcoming appointments, approaching token turns, pending documents, complaint updates, or expiring rewards.',
              'ನಿಮಗೆ ಮುಂಬರುವ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್‌ಗಳು, ಹತ್ತಿರದ ಟೋಕನ್ ಸರತಿ, ಬಾಕಿ ದಾಖಲೆಗಳು, ದೂರು ನವೀಕರಣಗಳು ಅಥವಾ ಅವಧಿ ಮುಗಿಯುವ ಬಹುಮಾನಗಳಿದ್ದಾಗ ಸ್ವಯಂಚಾಲಿತ ಜ್ಞಾಪನೆಗಳು ಇಲ್ಲಿ ಕಾಣಿಸುತ್ತವೆ.'
            )}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredReminders.map((item) => {
            const statusBadge = getReminderStatusBadge(lang, item);
            const title = lang === 'kn' ? item.titleKn || item.titleEn : item.titleEn;
            const description = lang === 'kn' ? item.descriptionKn || item.descriptionEn : item.descriptionEn;
            const requiredAction = lang === 'kn' ? item.requiredActionKn || item.requiredActionEn : item.requiredActionEn;
            const isBusy = busyId === item.id;
            const canSnooze = item.status !== 'completed' && item.status !== 'expired';
            const inAppMeta = getDeliveryStatusMeta(lang, item.inAppStatus);
            const emailMeta = getDeliveryStatusMeta(lang, item.emailStatus);
            const smsMeta = getDeliveryStatusMeta(lang, item.smsStatus);

            return (
              <div
                key={item.id}
                className={`bg-white dark:bg-slate-900 rounded-2xl border transition-all p-4 sm:p-5 ${
                  item.isOverdue
                    ? 'border-rose-300 dark:border-rose-800/80 shadow-xs'
                    : !item.isRead && item.status !== 'completed'
                      ? 'border-[#0756C8] dark:border-sky-600 shadow-xs'
                      : 'border-[#CFE0F8] dark:border-slate-800'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                        item.isOverdue
                          ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                          : item.status === 'completed'
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                            : 'bg-[#EAF3FF] text-[#0756C8] dark:bg-slate-800 dark:text-sky-300'
                      }`}
                    >
                      {getCategoryIcon(item.category)}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        {!item.isRead && item.status !== 'completed' && (
                          <span
                            className="w-2.5 h-2.5 rounded-full bg-[#0756C8] shrink-0"
                            title={tr(lang, 'Unread', 'ಓದಿಲ್ಲ')}
                          />
                        )}
                        <h3 className="text-sm sm:text-base font-extrabold text-[#06265B] dark:text-white leading-snug">
                          {title}
                        </h3>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="px-2 py-0.5 rounded-md font-bold bg-[#EAF3FF] dark:bg-slate-800 text-[#06265B] dark:text-sky-300">
                          {getReminderCategoryLabel(lang, item.category)}
                        </span>
                        <span className={`px-2 py-0.5 rounded-md font-bold ${statusBadge.cls}`}>
                          {statusBadge.label}
                        </span>
                        {item.referenceCode && (
                          <span className="px-2 py-0.5 rounded-md font-mono font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                            {tr(lang, 'Ref:', 'ಉಲ್ಲೇಖ:')} {item.referenceCode}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400 font-medium">
                          <Clock className="w-3.5 h-3.5" />
                          {item.dueAt
                            ? `${tr(lang, 'Due / Event:', 'ಸಮಯ:')} ${formatIstDateTime(item.dueAt)}`
                            : `${tr(lang, 'Scheduled:', 'ನಿಗದಿತ:')} ${formatIstDateTime(item.scheduledFor)}`}
                        </span>
                        {item.status === 'snoozed' && item.snoozedUntil && (
                          <span className="inline-flex items-center gap-1 text-purple-700 dark:text-purple-300 font-semibold">
                            <AlarmClock className="w-3.5 h-3.5" />
                            {tr(lang, 'Snoozed until:', 'ಮುಂದೂಡಿದ ಸಮಯ:')} {formatIstDateTime(item.snoozedUntil)}
                          </span>
                        )}
                      </div>

                      <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                        {description}
                      </p>

                      <div className="p-2.5 rounded-xl bg-[#F5F9FF] dark:bg-slate-800/60 border border-[#DCE8FA] dark:border-slate-700 text-xs flex items-start gap-2">
                        <Info className="w-4 h-4 text-[#0756C8] dark:text-sky-400 shrink-0 mt-0.5" />
                        <div>
                          <span className="font-extrabold text-[#06265B] dark:text-sky-200">
                            {tr(lang, 'Required Action:', 'ಅಗತ್ಯ ಕ್ರಮ:')}{' '}
                          </span>
                          <span className="text-slate-700 dark:text-slate-300">{requiredAction}</span>
                        </div>
                      </div>

                      {/* Honest Per-Channel Delivery Status Strip */}
                      <div className="flex flex-wrap items-center gap-2 pt-1 text-[10.5px]">
                        <span className={`px-2 py-0.5 rounded-md border font-semibold ${inAppMeta.className}`}>
                          {tr(lang, 'Dashboard:', 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್:')} {inAppMeta.label}
                        </span>
                        <span className={`px-2 py-0.5 rounded-md border font-semibold ${emailMeta.className}`}>
                          {tr(lang, 'Email:', 'ಇಮೇಲ್:')} {emailMeta.label}
                        </span>
                        <span className={`px-2 py-0.5 rounded-md border font-semibold ${smsMeta.className}`}>
                          {tr(lang, 'SMS:', 'SMS:')} {smsMeta.label}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Action Bar */}
                <div className="mt-4 pt-3 border-t border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDetailItem(item);
                        if (!item.isRead) {
                          void handleAction(item.id, 'mark_read');
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>{tr(lang, 'View Details', 'ವಿವರ ನೋಡಿ')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onNavigateTab(item.targetTab || 'overview')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-xl bg-[#EAF3FF] dark:bg-slate-800 text-[#0756C8] dark:text-sky-300 hover:bg-[#DCEBFF] cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>{getTargetTabLabel(lang, item.targetTab)}</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 relative">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleAction(item.id, item.isRead ? 'mark_unread' : 'mark_read')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>
                        {item.isRead
                          ? tr(lang, 'Mark Unread', 'ಓದಿಲ್ಲ ಎಂದು ಗುರುತಿಸಿ')
                          : tr(lang, 'Mark Read', 'ಓದಿದಂತೆ ಗುರುತಿಸಿ')}
                      </span>
                    </button>

                    {canSnooze && (
                      <div className="relative">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setSnoozeOpenId((prev) => (prev === item.id ? null : item.id))}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-xl border border-purple-200 dark:border-purple-800 text-purple-700 dark:text-purple-300 hover:bg-purple-50 dark:hover:bg-purple-950/40 disabled:opacity-50 cursor-pointer"
                        >
                          <AlarmClock className="w-3.5 h-3.5" />
                          <span>{tr(lang, 'Snooze', 'ಮುಂದೂಡಿ')}</span>
                        </button>
                        {snoozeOpenId === item.id && (
                          <div className="absolute right-0 bottom-full mb-1.5 w-44 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-lg p-1.5 z-20 space-y-1 text-xs">
                            <button
                              type="button"
                              onClick={() => void handleAction(item.id, 'snooze', { snoozeMinutes: 30 })}
                              className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold cursor-pointer"
                            >
                              {tr(lang, 'Snooze 30 minutes', '30 ನಿಮಿಷ ಮುಂದೂಡಿ')}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleAction(item.id, 'snooze', { snoozeMinutes: 120 })}
                              className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold cursor-pointer"
                            >
                              {tr(lang, 'Snooze 2 hours', '2 ಗಂಟೆ ಮುಂದೂಡಿ')}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleAction(item.id, 'snooze', { snoozeMinutes: 1440 })}
                              className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold cursor-pointer"
                            >
                              {tr(lang, 'Snooze 24 hours', '24 ಗಂಟೆ ಮುಂದೂಡಿ')}
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {item.status !== 'completed' && item.status !== 'expired' ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleAction(item.id, 'complete')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-50 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{tr(lang, 'Mark Completed', 'ಪೂರ್ಣಗೊಂಡಿದೆ')}</span>
                      </button>
                    ) : item.status === 'completed' ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleAction(item.id, 'reopen')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>{tr(lang, 'Reopen', 'ಮತ್ತೆ ತೆರೆಯಿರಿ')}</span>
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Reminder Detail Modal (Read-only on official records, consistent Back button) */}
      {detailItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#C9DDF8] dark:border-slate-700 shadow-2xl max-w-xl w-full overflow-hidden">
            <div className="bg-gradient-to-r from-[#06265B] via-[#0756C8] to-[#1675E8] px-5 py-4 text-white flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#FFC928]">
                  {getReminderCategoryLabel(lang, detailItem.category)}
                </p>
                <h3 className="text-sm sm:text-base font-extrabold truncate mt-0.5">
                  {lang === 'kn' ? detailItem.titleKn || detailItem.titleEn : detailItem.titleEn}
                </h3>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <PortalBackButton lang={lang} onClick={() => setDetailItem(null)} variant="dark" size="sm" />
                <button
                  type="button"
                  onClick={() => setDetailItem(null)}
                  className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer"
                  aria-label={tr(lang, 'Close details', 'ವಿವರ ಮುಚ್ಚಿ')}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto text-xs">
              <p className="text-slate-700 dark:text-slate-300 leading-relaxed text-sm">
                {lang === 'kn' ? detailItem.descriptionKn || detailItem.descriptionEn : detailItem.descriptionEn}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                  <p className="text-[11px] font-semibold text-slate-500">{tr(lang, 'Reference Code', 'ಉಲ್ಲೇಖ ಸಂಖ್ಯೆ')}</p>
                  <p className="font-mono font-extrabold text-slate-900 dark:text-white mt-0.5">
                    {detailItem.referenceCode || '—'}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                  <p className="text-[11px] font-semibold text-slate-500">{tr(lang, 'Scheduled / Due Time', 'ನಿಗದಿತ ಸಮಯ')}</p>
                  <p className="font-bold text-slate-900 dark:text-white mt-0.5">
                    {formatIstDateTime(detailItem.dueAt || detailItem.scheduledFor)}
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-[#F5F9FF] dark:bg-slate-800/60 border border-[#DCE8FA] dark:border-slate-700">
                <p className="font-extrabold text-[#06265B] dark:text-sky-200">
                  {tr(lang, 'Required Citizen Action', 'ಅಗತ್ಯವಿರುವ ನಾಗರಿಕ ಕ್ರಮ')}
                </p>
                <p className="text-slate-700 dark:text-slate-300 mt-1">
                  {lang === 'kn'
                    ? detailItem.requiredActionKn || detailItem.requiredActionEn
                    : detailItem.requiredActionEn}
                </p>
              </div>

              {/* Delivery Attempt History */}
              <div>
                <p className="font-extrabold text-slate-800 dark:text-slate-200 mb-2 flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5 text-[#0756C8]" />
                  <span>{tr(lang, 'Channel Delivery Status History', 'ವಿತರಣಾ ಸ್ಥಿತಿ ಇತಿಹಾಸ')}</span>
                </p>
                {detailItem.deliveryLogs.length === 0 ? (
                  <p className="text-slate-500 italic">
                    {tr(lang, 'Scheduled for upcoming automatic delivery.', 'ಮುಂಬರುವ ಸ್ವಯಂಚಾಲಿತ ವಿತರಣೆಗೆ ನಿಗದಿಪಡಿಸಲಾಗಿದೆ.')}
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {detailItem.deliveryLogs.map((log) => {
                      const meta = getDeliveryStatusMeta(lang, log.status);
                      return (
                        <div
                          key={log.id}
                          className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700"
                        >
                          <div className="min-w-0">
                            <span className="font-bold uppercase text-[10.5px] text-slate-700 dark:text-slate-200">
                              {log.channel === 'in_app' ? tr(lang, 'Dashboard', 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್') : log.channel.toUpperCase()}
                            </span>
                            {log.detail && (
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{log.detail}</p>
                            )}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className={`px-2 py-0.5 rounded-md border text-[10.5px] font-bold ${meta.className}`}>
                              {meta.label}
                            </span>
                            <span className="font-mono text-[10px] text-slate-400">
                              {formatIstDateTime(log.createdAt)}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-900 dark:text-amber-200 flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  {tr(
                    lang,
                    'Reminders are informational alerts only. Completing or snoozing a reminder does not modify official appointment, application, or token records.',
                    'ಜ್ಞಾಪನೆಗಳು ಮಾಹಿತಿ ಎಚ್ಚರಿಕೆಗಳು ಮಾತ್ರ. ಜ್ಞಾಪನೆಯನ್ನು ಪೂರ್ಣಗೊಳಿಸುವುದರಿಂದ ಅಥವಾ ಮುಂದೂಡುವುದರಿಂದ ಅಧಿಕೃತ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್, ಅರ್ಜಿ ಅಥವಾ ಟೋಕನ್ ದಾಖಲೆಗಳು ಬದಲಾಗುವುದಿಲ್ಲ.'
                  )}
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <PortalBackButton lang={lang} onClick={() => setDetailItem(null)} size="sm" />
                <button
                  type="button"
                  onClick={() => {
                    const tab = detailItem.targetTab || 'overview';
                    setDetailItem(null);
                    onNavigateTab(tab);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0756C8] hover:bg-[#06265B] text-white font-bold cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{getTargetTabLabel(lang, detailItem.targetTab)}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
