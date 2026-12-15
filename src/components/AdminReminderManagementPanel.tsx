import React, { useCallback, useEffect, useState } from 'react';
import {
  AlarmClock,
  AlertCircle,
  Bell,
  CheckCircle2,
  Clock,
  Mail,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Settings,
  Smartphone,
} from 'lucide-react';
import { tr, translateServerMessage } from '../i18n/translations.ts';
import { apiFetch, formatIstDateTime } from '../lib/api.ts';
import type { LangCode } from '../types/index.ts';
import { getDeliveryStatusMeta, getReminderCategoryLabel } from './CitizenRemindersSection.tsx';

const ALL_CATEGORIES = [
  'appointment_upcoming',
  'token_approaching',
  'application_pending',
  'document_deadline',
  'application_status',
  'complaint_update',
  'reward_expiry',
  'appointment_change',
] as const;

interface AdminReminderOverviewResponse {
  stats: {
    total: number;
    today: number;
    upcoming: number;
    overdue: number;
    completed: number;
    snoozed: number;
    expired: number;
    deliveriesTotal: number;
    deliveriesSuccessful: number;
    deliveriesPending: number;
    deliveriesFailed: number;
    deliveriesNotConfigured: number;
    deliveriesOptedOut: number;
  };
  config: {
    reminderLeadHours: number;
    tokenTurnThreshold: number;
    docDeadlineHours: number;
    rewardExpiryDays: number;
    enabledCategories: string[];
  };
  channelStatus: {
    inAppConfigured: boolean;
    smtpConfigured: boolean;
    smtpHost: string | null;
    smsConfigured: boolean;
    smsProvider: string | null;
  };
  reminders: Array<{
    id: number;
    category: string;
    titleEn: string;
    referenceCode: string | null;
    dueAt: string | null;
    scheduledFor: string;
    status: string;
    bucket: string;
    isOverdue: boolean;
    inAppStatus: string;
    emailStatus: string;
    smsStatus: string;
    citizenName: string;
    citizenEmail: string;
    citizenMobileMasked: string | null;
  }>;
  deliveryLogs: Array<{
    id: number;
    reminderId: number;
    channel: string;
    status: string;
    providerName: string | null;
    providerMessageId: string | null;
    detail: string | null;
    attemptNumber: number;
    createdAt: string;
    reminderTitleEn: string;
    reminderCategory: string;
    referenceCode: string | null;
    citizenName: string;
    citizenEmail: string;
    citizenMobileMasked: string | null;
  }>;
}

interface AdminReminderManagementPanelProps {
  lang: LangCode;
  token: string | null;
  onNotifyBanner?: (msg: string) => void;
}

export const AdminReminderManagementPanel: React.FC<AdminReminderManagementPanelProps> = ({
  lang,
  token,
  onNotifyBanner,
}) => {
  const [data, setData] = useState<AdminReminderOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const [subView, setSubView] = useState<'reminders' | 'logs' | 'config'>('reminders');
  const [statusFilter, setStatusFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [channelFilter, setChannelFilter] = useState('all');
  const [deliveryStatusFilter, setDeliveryStatusFilter] = useState('all');
  const [search, setSearch] = useState('');

  const [configDraft, setConfigDraft] = useState({
    reminderLeadHours: 24,
    tokenTurnThreshold: 3,
    docDeadlineHours: 48,
    rewardExpiryDays: 7,
    enabledCategories: [...ALL_CATEGORIES] as string[],
  });
  const [savingConfig, setSavingConfig] = useState(false);
  const [triggering, setTriggering] = useState(false);
  const [retryingLogId, setRetryingLogId] = useState<number | null>(null);

  const loadOverview = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (statusFilter !== 'all') qs.set('status', statusFilter);
      if (categoryFilter !== 'all') qs.set('category', categoryFilter);
      if (channelFilter !== 'all') qs.set('channel', channelFilter);
      if (deliveryStatusFilter !== 'all') qs.set('deliveryStatus', deliveryStatusFilter);
      if (search.trim()) qs.set('search', search.trim());

      const res = await apiFetch<AdminReminderOverviewResponse>(
        `/api/admin/reminders/overview?${qs.toString()}`,
        { token }
      );
      setData(res);
      setConfigDraft(res.config);
    } catch (err) {
      setError(
        translateServerMessage(
          lang,
          err instanceof Error ? err.message : tr(lang, 'Failed to load reminder overview.', 'ಜ್ಞಾಪನೆ ವಿವರ ಲೋಡ್ ಆಗಲಿಲ್ಲ.')
        )
      );
    } finally {
      setLoading(false);
    }
  }, [token, lang, statusFilter, categoryFilter, channelFilter, deliveryStatusFilter, search]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setSavingConfig(true);
    setError(null);
    setBanner(null);
    try {
      await apiFetch('/api/admin/reminders/config', {
        method: 'PUT',
        token,
        body: configDraft,
      });
      const msg = tr(
        lang,
        'Reminder timing and category settings saved to PostgreSQL.',
        'ಜ್ಞಾಪನೆ ಸಮಯ ಮತ್ತು ವರ್ಗ ಸೆಟ್ಟಿಂಗ್‌ಗಳನ್ನು ಡೇಟಾಬೇಸ್‌ನಲ್ಲಿ ಉಳಿಸಲಾಗಿದೆ.'
      );
      setBanner(msg);
      onNotifyBanner?.(msg);
      await loadOverview();
    } catch (err) {
      setError(
        translateServerMessage(
          lang,
          err instanceof Error ? err.message : tr(lang, 'Failed to save reminder configuration.', 'ಜ್ಞಾಪನೆ ಸೆಟ್ಟಿಂಗ್ ಉಳಿಸಲು ವಿಫಲವಾಗಿದೆ.')
        )
      );
    } finally {
      setSavingConfig(false);
    }
  };

  const handleRunSchedulerNow = async () => {
    if (!token) return;
    setTriggering(true);
    setError(null);
    setBanner(null);
    try {
      const res = await apiFetch<{
        checkedDate: string;
        leadHours: number;
        createdCount: number;
        dispatchedCount: number;
        snoozeWokenCount: number;
        autoResolvedCount: number;
      }>('/api/admin/reminders/trigger', { method: 'POST', token });

      const msg = tr(
        lang,
        `Reminder sweep complete (${res.leadHours}h lead): created ${res.createdCount}, dispatched ${res.dispatchedCount}, woke ${res.snoozeWokenCount} snoozed, auto-resolved ${res.autoResolvedCount}.`,
        `ಜ್ಞಾಪನೆ ಪರಿಶೀಲನೆ ಪೂರ್ಣ (${res.leadHours} ಗಂಟೆ ಮುಂಚಿತ): ${res.createdCount} ರಚಿಸಲಾಗಿದೆ, ${res.dispatchedCount} ವಿತರಿಸಲಾಗಿದೆ, ${res.autoResolvedCount} ಸ್ವಯಂ-ಪೂರ್ಣಗೊಂಡಿವೆ.`
      );
      setBanner(msg);
      onNotifyBanner?.(msg);
      await loadOverview();
    } catch (err) {
      setError(
        translateServerMessage(
          lang,
          err instanceof Error ? err.message : tr(lang, 'Failed to run reminder scheduler.', 'ಜ್ಞಾಪನೆ ಶೆಡ್ಯೂಲರ್ ನಡೆಸಲು ವಿಫಲವಾಗಿದೆ.')
        )
      );
    } finally {
      setTriggering(false);
    }
  };

  const handleRetryLog = async (logId: number) => {
    if (!token) return;
    setRetryingLogId(logId);
    setError(null);
    try {
      const res = await apiFetch<{ status: string; detail: string }>(
        `/api/admin/reminders/deliveries/${logId}/retry`,
        { method: 'POST', token }
      );
      setBanner(
        tr(
          lang,
          `Retry result: ${res.status.toUpperCase()} — ${res.detail}`,
          `ಮರುಪ್ರಯತ್ನ ಫಲಿತಾಂಶ: ${res.status.toUpperCase()} — ${res.detail}`
        )
      );
      await loadOverview();
    } catch (err) {
      setError(
        translateServerMessage(
          lang,
          err instanceof Error ? err.message : tr(lang, 'Retry failed.', 'ಮರುಪ್ರಯತ್ನ ವಿಫಲವಾಗಿದೆ.')
        )
      );
    } finally {
      setRetryingLogId(null);
    }
  };

  const toggleCategory = (cat: string) => {
    setConfigDraft((prev) => {
      const exists = prev.enabledCategories.includes(cat);
      return {
        ...prev,
        enabledCategories: exists
          ? prev.enabledCategories.filter((c) => c !== cat)
          : [...prev.enabledCategories, cat],
      };
    });
  };

  const stats = data?.stats;

  return (
    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-start gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#06265B] text-[#FFC928] flex items-center justify-center shrink-0">
            <AlarmClock className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-[#06265B] dark:text-white">
              {tr(lang, 'Citizen Reminder System Management & Delivery Monitor', 'ನಾಗರಿಕ ಜ್ಞಾಪನೆ ವ್ಯವಸ್ಥೆ ನಿರ್ವಹಣೆ ಮತ್ತು ವಿತರಣಾ ಮೇಲ್ವಿಚಾರಣೆ')}
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {tr(
                lang,
                'Configure reminder lead time, enable/disable automatic categories, monitor overdue & failed deliveries, and inspect channel logs.',
                'ಜ್ಞಾಪನೆ ಮುಂಚಿತ ಸಮಯ, ವರ್ಗಗಳನ್ನು ನಿಯಂತ್ರಿಸಿ ಮತ್ತು ವಿತರಣಾ ಲಾಗ್‌ಗಳನ್ನು ಮೇಲ್ವಿಚಾರಣೆ ಮಾಡಿ.'
              )}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleRunSchedulerNow()}
            disabled={triggering}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-60 cursor-pointer"
          >
            <Bell className={`w-3.5 h-3.5 ${triggering ? 'animate-pulse' : ''}`} />
            <span>
              {triggering
                ? tr(lang, 'Running Sweep...', 'ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ...')
                : tr(lang, 'Run Reminder Check Now', 'ಈಗ ಜ್ಞಾಪನೆ ಪರಿಶೀಲನೆ ನಡೆಸಿ')}
            </span>
          </button>
          <button
            type="button"
            onClick={() => void loadOverview()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{tr(lang, 'Refresh', 'ರಿಫ್ರೆಶ್')}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {banner && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{banner}</span>
        </div>
      )}

      {/* Statistics KPI Row */}
      {stats && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
          <div className="p-3 rounded-xl bg-[#F5F9FF] dark:bg-slate-800/60 border border-[#DCE8FA] dark:border-slate-700">
            <p className="text-[11px] text-slate-500 font-semibold">{tr(lang, 'Total Reminders', 'ಒಟ್ಟು ಜ್ಞಾಪನೆಗಳು')}</p>
            <p className="text-xl font-extrabold text-[#06265B] dark:text-white tabular-nums mt-0.5">{stats.total}</p>
          </div>
          <div className="p-3 rounded-xl bg-blue-50/70 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-800">
            <p className="text-[11px] text-blue-700 dark:text-blue-300 font-semibold">{tr(lang, 'Today & Upcoming', 'ಇಂದು ಮತ್ತು ಮುಂಬರುವ')}</p>
            <p className="text-xl font-extrabold text-blue-800 dark:text-blue-200 tabular-nums mt-0.5">
              {stats.today + stats.upcoming}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-rose-50/70 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-800">
            <p className="text-[11px] text-rose-700 dark:text-rose-300 font-semibold">{tr(lang, 'Overdue', 'ಗಡುವು ಮೀರಿದವು')}</p>
            <p className="text-xl font-extrabold text-rose-800 dark:text-rose-200 tabular-nums mt-0.5">{stats.overdue}</p>
          </div>
          <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800">
            <p className="text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold">{tr(lang, 'Successful Deliveries', 'ಯಶಸ್ವಿ ವಿತರಣೆ')}</p>
            <p className="text-xl font-extrabold text-emerald-800 dark:text-emerald-200 tabular-nums mt-0.5">
              {stats.deliveriesSuccessful}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800">
            <p className="text-[11px] text-amber-700 dark:text-amber-300 font-semibold">{tr(lang, 'Not Configured / Pending', 'ಕಾನ್ಫಿಗರ್ ಆಗಿಲ್ಲ / ಬಾಕಿ')}</p>
            <p className="text-xl font-extrabold text-amber-800 dark:text-amber-200 tabular-nums mt-0.5">
              {stats.deliveriesNotConfigured + stats.deliveriesPending}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
            <p className="text-[11px] text-rose-600 dark:text-rose-400 font-semibold">{tr(lang, 'Failed Deliveries', 'ವಿಫಲ ವಿತರಣೆ')}</p>
            <p className="text-xl font-extrabold text-rose-700 dark:text-rose-300 tabular-nums mt-0.5">
              {stats.deliveriesFailed}
            </p>
          </div>
        </div>
      )}

      {/* Channel Status Row */}
      {data?.channelStatus && (
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold">
            <Bell className="w-3 h-3" />
            {tr(lang, 'Dashboard In-App: Active', 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್: ಸಕ್ರಿಯ')}
          </span>
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-semibold ${
              data.channelStatus.smtpConfigured
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-amber-50 border-amber-200 text-amber-800'
            }`}
          >
            <Mail className="w-3 h-3" />
            {data.channelStatus.smtpConfigured
              ? tr(lang, 'Email Channel: Active', 'ಇಮೇಲ್ ಮಾರ್ಗ: ಸಕ್ರಿಯ')
              : tr(lang, 'Email Channel: Unavailable', 'ಇಮೇಲ್ ಮಾರ್ಗ: ಲಭ್ಯವಿಲ್ಲ')}
          </span>
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-semibold ${
              data.channelStatus.smsConfigured
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-amber-50 border-amber-200 text-amber-800'
            }`}
          >
            <Smartphone className="w-3 h-3" />
            {data.channelStatus.smsConfigured
              ? tr(lang, `SMS Gateway: Active (${(data.channelStatus.smsProvider || '').toUpperCase()})`, 'SMS ಗೇಟ್‌ವೇ: ಸಕ್ರಿಯ')
              : tr(lang, 'SMS Gateway: Not Configured', 'SMS ಗೇಟ್‌ವೇ: ಕಾನ್ಫಿಗರ್ ಆಗಿಲ್ಲ')}
          </span>
        </div>
      )}

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        <button
          type="button"
          onClick={() => setSubView('reminders')}
          className={`px-3.5 py-2 text-xs font-bold rounded-xl cursor-pointer transition-colors ${
            subView === 'reminders'
              ? 'bg-[#06265B] text-[#FFC928]'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200'
          }`}
        >
          {tr(lang, 'Monitor Reminders', 'ಜ್ಞಾಪನೆಗಳ ಮೇಲ್ವಿಚಾರಣೆ')} ({data?.reminders.length ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setSubView('logs')}
          className={`px-3.5 py-2 text-xs font-bold rounded-xl cursor-pointer transition-colors ${
            subView === 'logs'
              ? 'bg-[#06265B] text-[#FFC928]'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200'
          }`}
        >
          {tr(lang, 'Delivery Logs', 'ವಿತರಣಾ ಲಾಗ್‌ಗಳು')} ({data?.deliveryLogs.length ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setSubView('config')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl cursor-pointer transition-colors ${
            subView === 'config'
              ? 'bg-[#06265B] text-[#FFC928]'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200'
          }`}
        >
          <Settings className="w-3.5 h-3.5" />
          <span>{tr(lang, 'Timing & Category Controls', 'ಸಮಯ ಮತ್ತು ವರ್ಗ ನಿಯಂತ್ರಣ')}</span>
        </button>
      </div>

      {/* Sub-view 1: Reminders Monitor */}
      {subView === 'reminders' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tr(lang, 'Search citizen, email, reference, or title...', 'ನಾಗರಿಕ, ಇಮೇಲ್, ಉಲ್ಲೇಖ ಅಥವಾ ಶೀರ್ಷಿಕೆ ಹುಡುಕಿ...')}
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="all">{tr(lang, 'All Statuses', 'ಎಲ್ಲಾ ಸ್ಥಿತಿಗಳು')}</option>
              <option value="today">{tr(lang, 'Today', 'ಇಂದು')}</option>
              <option value="upcoming">{tr(lang, 'Upcoming', 'ಮುಂಬರುವ')}</option>
              <option value="overdue">{tr(lang, 'Overdue', 'ಗಡುವು ಮೀರಿದವು')}</option>
              <option value="snoozed">{tr(lang, 'Snoozed', 'ಮುಂದೂಡಲಾಗಿದೆ')}</option>
              <option value="completed">{tr(lang, 'Completed', 'ಪೂರ್ಣಗೊಂಡಿದೆ')}</option>
              <option value="expired">{tr(lang, 'Expired', 'ಅವಧಿ ಮುಗಿದಿದೆ')}</option>
            </select>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="all">{tr(lang, 'All Categories', 'ಎಲ್ಲಾ ವರ್ಗಗಳು')}</option>
              {ALL_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {getReminderCategoryLabel(lang, c)}
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="py-2.5 px-3">{tr(lang, 'Citizen', 'ನಾಗರಿಕ')}</th>
                  <th className="py-2.5 px-3">{tr(lang, 'Reminder & Reference', 'ಜ್ಞಾಪನೆ ಮತ್ತು ಉಲ್ಲೇಖ')}</th>
                  <th className="py-2.5 px-3">{tr(lang, 'Due / Scheduled', 'ಸಮಯ')}</th>
                  <th className="py-2.5 px-3">{tr(lang, 'Status', 'ಸ್ಥಿತಿ')}</th>
                  <th className="py-2.5 px-3">{tr(lang, 'Channels (App / Email / SMS)', 'ಮಾರ್ಗಗಳು')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {(data?.reminders || []).length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-500">
                      {tr(lang, 'No citizen reminders match the selected filters.', 'ಆಯ್ಕೆಮಾಡಿದ ಫಿಲ್ಟರ್‌ಗಳಿಗೆ ಯಾವುದೇ ಜ್ಞಾಪನೆಗಳಿಲ್ಲ.')}
                    </td>
                  </tr>
                ) : (
                  (data?.reminders || []).map((row) => {
                    const appMeta = getDeliveryStatusMeta(lang, row.inAppStatus);
                    const emailMeta = getDeliveryStatusMeta(lang, row.emailStatus);
                    const smsMeta = getDeliveryStatusMeta(lang, row.smsStatus);
                    return (
                      <tr key={row.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                        <td className="py-2.5 px-3">
                          <p className="font-bold text-slate-900 dark:text-white">{row.citizenName}</p>
                          <p className="text-[10.5px] text-slate-500">{row.citizenEmail}</p>
                        </td>
                        <td className="py-2.5 px-3 max-w-xs">
                          <p className="font-bold text-[#06265B] dark:text-sky-200 truncate">{row.titleEn}</p>
                          <p className="text-[10.5px] text-slate-500">
                            {getReminderCategoryLabel(lang, row.category)}
                            {row.referenceCode ? ` · ${row.referenceCode}` : ''}
                          </p>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px] whitespace-nowrap">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3 text-slate-400" />
                            {formatIstDateTime(row.dueAt || row.scheduledFor)}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded-md font-bold text-[10.5px] ${
                              row.isOverdue
                                ? 'bg-rose-100 text-rose-800'
                                : row.status === 'completed'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : row.status === 'snoozed'
                                    ? 'bg-purple-100 text-purple-800'
                                    : 'bg-blue-100 text-blue-800'
                            }`}
                          >
                            {row.isOverdue ? tr(lang, 'Overdue', 'ಗಡುವು ಮೀರಿದೆ') : row.status}
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex flex-wrap gap-1 text-[10px]">
                            <span className={`px-1.5 py-0.5 rounded border font-semibold ${appMeta.className}`}>
                              App: {appMeta.label}
                            </span>
                            <span className={`px-1.5 py-0.5 rounded border font-semibold ${emailMeta.className}`}>
                              Email: {emailMeta.label}
                            </span>
                            <span className={`px-1.5 py-0.5 rounded border font-semibold ${smsMeta.className}`}>
                              SMS: {smsMeta.label}
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Sub-view 2: Delivery Logs */}
      {subView === 'logs' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={channelFilter}
              onChange={(e) => setChannelFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="all">{tr(lang, 'All Channels', 'ಎಲ್ಲಾ ಮಾರ್ಗಗಳು')}</option>
              <option value="in_app">{tr(lang, 'Dashboard (In-App)', 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್')}</option>
              <option value="email">{tr(lang, 'Email (SMTP)', 'ಇಮೇಲ್ (SMTP)')}</option>
              <option value="sms">{tr(lang, 'SMS Gateway', 'SMS ಗೇಟ್‌ವೇ')}</option>
            </select>
            <select
              value={deliveryStatusFilter}
              onChange={(e) => setDeliveryStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="all">{tr(lang, 'All Delivery Statuses', 'ಎಲ್ಲಾ ವಿತರಣಾ ಸ್ಥಿತಿಗಳು')}</option>
              <option value="delivered">{tr(lang, 'Delivered', 'ತಲುಪಿದೆ')}</option>
              <option value="submitted">{tr(lang, 'Submitted', 'ಕಳುಹಿಸಲಾಗಿದೆ')}</option>
              <option value="failed">{tr(lang, 'Failed', 'ವಿಫಲ')}</option>
              <option value="not_configured">{tr(lang, 'Not Configured', 'ಕಾನ್ಫಿಗರ್ ಆಗಿಲ್ಲ')}</option>
              <option value="opted_out">{tr(lang, 'Opted Out', 'ನಿಷ್ಕ್ರಿಯ')}</option>
            </select>
          </div>

          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="py-2.5 px-3">{tr(lang, 'Time', 'ಸಮಯ')}</th>
                  <th className="py-2.5 px-3">{tr(lang, 'Citizen & Reminder', 'ನಾಗರಿಕ ಮತ್ತು ಜ್ಞಾಪನೆ')}</th>
                  <th className="py-2.5 px-3">{tr(lang, 'Channel', 'ಮಾರ್ಗ')}</th>
                  <th className="py-2.5 px-3">{tr(lang, 'Status & Detail', 'ಸ್ಥಿತಿ ಮತ್ತು ವಿವರ')}</th>
                  <th className="py-2.5 px-3 text-right">{tr(lang, 'Action', 'ಕ್ರಿಯೆ')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {(data?.deliveryLogs || []).length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-500">
                      {tr(lang, 'No delivery log entries recorded yet.', 'ಇನ್ನೂ ಯಾವುದೇ ವಿತರಣಾ ಲಾಗ್‌ಗಳಿಲ್ಲ.')}
                    </td>
                  </tr>
                ) : (
                  (data?.deliveryLogs || []).map((log) => {
                    const meta = getDeliveryStatusMeta(lang, log.status);
                    const canRetry = log.status === 'failed' || log.status === 'pending' || log.status === 'not_configured';
                    return (
                      <tr key={log.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                        <td className="py-2.5 px-3 font-mono text-[11px] whitespace-nowrap text-slate-500">
                          {formatIstDateTime(log.createdAt)}
                        </td>
                        <td className="py-2.5 px-3 max-w-xs">
                          <p className="font-bold text-slate-900 dark:text-white truncate">{log.citizenName}</p>
                          <p className="text-[10.5px] text-slate-500 truncate">
                            {log.reminderTitleEn}
                            {log.referenceCode ? ` (${log.referenceCode})` : ''}
                          </p>
                        </td>
                        <td className="py-2.5 px-3 uppercase font-mono font-bold text-[10.5px]">
                          {log.channel === 'in_app' ? 'DASHBOARD' : log.channel}
                          <span className="block text-[10px] font-normal text-slate-400">#{log.attemptNumber}</span>
                        </td>
                        <td className="py-2.5 px-3">
                          <span className={`inline-block px-2 py-0.5 rounded border text-[10.5px] font-bold ${meta.className}`}>
                            {meta.label}
                          </span>
                          {log.detail && (
                            <p className="text-[10.5px] text-slate-500 mt-0.5 max-w-md">{log.detail}</p>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          {canRetry ? (
                            <button
                              type="button"
                              disabled={retryingLogId === log.id}
                              onClick={() => void handleRetryLog(log.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold rounded-lg border border-blue-200 text-[#0756C8] hover:bg-blue-50 disabled:opacity-50 cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>{tr(lang, 'Retry', 'ಮರುಪ್ರಯತ್ನಿಸಿ')}</span>
                            </button>
                          ) : (
                            <span className="text-[10.5px] text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Sub-view 3: Timing & Category Configuration */}
      {subView === 'config' && (
        <form onSubmit={handleSaveConfig} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="block space-y-1">
              <span className="font-bold text-slate-700 dark:text-slate-200">
                {tr(lang, 'Appointment Lead Time (Hours)', 'ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಮುಂಚಿತ ಸಮಯ (ಗಂಟೆ)')}
              </span>
              <input
                type="number"
                min={1}
                max={168}
                value={configDraft.reminderLeadHours}
                onChange={(e) =>
                  setConfigDraft((p) => ({ ...p, reminderLeadHours: Number(e.target.value) || 24 }))
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono font-bold"
              />
              <span className="text-[10.5px] text-slate-500">
                {tr(lang, 'Uses system key reminder_lead_hours (default 24h).', 'reminder_lead_hours ಸೆಟ್ಟಿಂಗ್ (ಡೀಫಾಲ್ಟ್ 24 ಗಂಟೆ).')}
              </span>
            </label>

            <label className="block space-y-1">
              <span className="font-bold text-slate-700 dark:text-slate-200">
                {tr(lang, 'Token Turn Alert Threshold', 'ಟೋಕನ್ ಸರತಿ ಎಚ್ಚರಿಕೆ ಮಿತಿ')}
              </span>
              <input
                type="number"
                min={1}
                max={15}
                value={configDraft.tokenTurnThreshold}
                onChange={(e) =>
                  setConfigDraft((p) => ({ ...p, tokenTurnThreshold: Number(e.target.value) || 3 }))
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono font-bold"
              />
              <span className="text-[10.5px] text-slate-500">
                {tr(lang, 'Alert citizens when within N turns (default 3).', 'N ಸರತಿಗಳ ಒಳಗೆ ಇದ್ದಾಗ ಎಚ್ಚರಿಕೆ (ಡೀಫಾಲ್ಟ್ 3).')}
              </span>
            </label>

            <label className="block space-y-1">
              <span className="font-bold text-slate-700 dark:text-slate-200">
                {tr(lang, 'Document Deadline Window (Hours)', 'ದಾಖಲೆ ಸಲ್ಲಿಕೆ ಗಡುವು (ಗಂಟೆ)')}
              </span>
              <input
                type="number"
                min={6}
                max={336}
                value={configDraft.docDeadlineHours}
                onChange={(e) =>
                  setConfigDraft((p) => ({ ...p, docDeadlineHours: Number(e.target.value) || 48 }))
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono font-bold"
              />
              <span className="text-[10.5px] text-slate-500">
                {tr(lang, 'Default window when missing documents flagged.', 'ದಾಖಲೆ ಬಾಕಿ ಇದ್ದಾಗ ಗಡುವು ಸಮಯ.')}
              </span>
            </label>

            <label className="block space-y-1">
              <span className="font-bold text-slate-700 dark:text-slate-200">
                {tr(lang, 'Reward Expiry Notice (Days)', 'ಬಹುಮಾನ ಅವಧಿ ಮುನ್ನೆಚ್ಚರಿಕೆ (ದಿನ)')}
              </span>
              <input
                type="number"
                min={1}
                max={30}
                value={configDraft.rewardExpiryDays}
                onChange={(e) =>
                  setConfigDraft((p) => ({ ...p, rewardExpiryDays: Number(e.target.value) || 7 }))
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono font-bold"
              />
              <span className="text-[10.5px] text-slate-500">
                {tr(lang, 'Alert before reward voucher expiry (default 7d).', 'ಬಹುಮಾನ ಪಾಸ್ ಅವಧಿ ಮುಗಿಯುವ ಮುನ್ನ ಎಚ್ಚರಿಕೆ.')}
              </span>
            </label>
          </div>

          <div>
            <p className="font-bold text-slate-700 dark:text-slate-200 mb-2">
              {tr(lang, 'Enable / Disable Reminder Categories Portal-Wide', 'ಜ್ಞಾಪನೆ ವರ್ಗಗಳನ್ನು ಸಕ್ರಿಯ / ನಿಷ್ಕ್ರಿಯಗೊಳಿಸಿ')}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              {ALL_CATEGORIES.map((cat) => {
                const enabled = configDraft.enabledCategories.includes(cat);
                return (
                  <label
                    key={cat}
                    className={`flex items-center gap-2 p-2.5 rounded-xl border cursor-pointer ${
                      enabled
                        ? 'border-emerald-300 bg-emerald-50/50 dark:bg-emerald-950/20'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={enabled}
                      onChange={() => toggleCategory(cat)}
                      className="accent-[#0756C8]"
                    />
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      {getReminderCategoryLabel(lang, cat)}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="submit"
              disabled={savingConfig}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#06265B] hover:bg-[#0756C8] text-white font-bold disabled:opacity-60 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>
                {savingConfig
                  ? tr(lang, 'Saving...', 'ಉಳಿಸಲಾಗುತ್ತಿದೆ...')
                  : tr(lang, 'Save Reminder Settings', 'ಜ್ಞಾಪನೆ ಸೆಟ್ಟಿಂಗ್‌ಗಳನ್ನು ಉಳಿಸಿ')}
              </span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
