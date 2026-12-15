import { and, asc, desc, eq, inArray, isNull } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  appointments,
  citizenProfiles,
  municipalOffices,
  notifications,
  services,
  systemSettings,
  tokens,
  users,
} from '../db/schema.ts';
import { emitUserNotification } from './socket.ts';
import {
  localizeNotificationMessage,
  localizeNotificationTitle,
} from '../i18n/notificationLocalization.ts';
import type { LangCode } from '../types/index.ts';

export type SmsProviderType = 'fast2sms' | 'msg91' | 'twilio' | 'generic';

export type SmsDeliveryStatus =
  | 'pending'
  | 'submitted'
  | 'delivered'
  | 'failed'
  | 'not_configured'
  | 'opted_out';

export const SMS_SETTING_KEYS = [
  'sms_provider',
  'sms_sender_id',
  'sms_dlt_entity_id',
  'sms_template_id',
  'sms_auto_send_on_token_call',
] as const;

export interface DetailedSmsConfigStatus {
  smtpConfigured: boolean;
  smtpHost: string | null;
  smtpFrom: string | null;
  smsConfigured: boolean;
  smsProvider: SmsProviderType | null;
  configuredProvider: SmsProviderType | 'auto';
  smsSenderId: string;
  dltEntityId: string;
  dltTemplateId: string;
  smsTemplateConfigured: boolean;
  dltConfigured: boolean;
  autoSendOnTokenCall: boolean;
  webhookSecretConfigured: boolean;
  fast2SmsRoute: string;
  missingRequirements: string[];
}

export function maskIndianMobile(mobile: string | null | undefined): string | null {
  if (!mobile) return null;
  const digits = mobile.replace(/\D/g, '');
  if (digits.length < 4) return '******';
  return `XXXXXX${digits.slice(-4)}`;
}

export function normalizeIndianMobile10(mobile: string | null | undefined): string | null {
  if (!mobile) return null;
  const digitsOnly = mobile.replace(/\D/g, '');
  const mobile10 =
    digitsOnly.length === 12 && digitsOnly.startsWith('91')
      ? digitsOnly.slice(2)
      : digitsOnly.length === 11 && digitsOnly.startsWith('0')
        ? digitsOnly.slice(1)
        : digitsOnly;
  if (!/^[6-9]\d{9}$/.test(mobile10)) return null;
  return mobile10;
}

export function formatCounterLabel(counterNumber?: string | null): string {
  const raw = (counterNumber || '1').trim();
  if (!raw) return '1';
  return raw.replace(/^counter\s+/i, '').trim() || raw;
}

export function buildTokenArrivalSmsMessage(params: {
  tokenNumber: string;
  officeName: string;
  counterNumber: string;
  serviceName: string;
}): string {
  const counterVal = formatCounterLabel(params.counterNumber);
  return `KA Municipal Queue: Dear Citizen, your token ${params.tokenNumber} has arrived. Please come to ${params.officeName}, Counter ${counterVal}, immediately. Service: ${params.serviceName}. Thank you.`;
}

export function buildTokenRecallSmsMessage(params: {
  tokenNumber: string;
  officeName: string;
  counterNumber: string;
  serviceName: string;
}): string {
  const counterVal = formatCounterLabel(params.counterNumber);
  return `KA Municipal Queue: Dear Citizen, your token ${params.tokenNumber} has been recalled. Please come to ${params.officeName}, Counter ${counterVal}, immediately. Service: ${params.serviceName}. Thank you.`;
}

function isNonPlaceholderEnv(val: string | undefined | null): boolean {
  if (!val) return false;
  const trimmed = val.trim();
  if (!trimmed) return false;
  return !/^(YOUR_|CHANGE_ME|REPLACE_|EXAMPLE_|PLACEHOLDER)/i.test(trimmed);
}

function detectSmsProvider(gatewayUrl: string, explicitProvider?: string): SmsProviderType {
  const explicit = (explicitProvider || '').trim().toLowerCase();
  if (
    explicit === 'fast2sms' ||
    explicit === 'msg91' ||
    explicit === 'twilio' ||
    explicit === 'generic'
  ) {
    return explicit;
  }
  const lower = gatewayUrl.toLowerCase();
  if (lower.includes('fast2sms.com')) return 'fast2sms';
  if (lower.includes('msg91.com')) return 'msg91';
  if (lower.includes('twilio.com')) return 'twilio';
  if (
    isNonPlaceholderEnv(process.env.TWILIO_ACCOUNT_SID) &&
    isNonPlaceholderEnv(process.env.TWILIO_AUTH_TOKEN)
  ) {
    return 'twilio';
  }
  return 'generic';
}

function sanitizeGatewayError(raw: string, secrets: Array<string | undefined>): string {
  let clean = raw.replace(/\s+/g, ' ').trim();
  for (const secret of secrets) {
    if (secret && secret.length >= 6) {
      clean = clean.split(secret).join('[REDACTED]');
    }
  }
  return clean.slice(0, 260);
}

function isBlockedInternalHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    h === '169.254.169.254' ||
    h === 'metadata.google.internal' ||
    h === 'metadata' ||
    h.startsWith('169.254.')
  ) {
    return true;
  }
  const allowLocalTest = process.env.SMS_ALLOW_LOCAL_GATEWAY_TEST === 'true';
  if (!allowLocalTest) {
    if (
      h === 'localhost' ||
      h === '127.0.0.1' ||
      h === '::1' ||
      h === '0.0.0.0' ||
      h.startsWith('10.') ||
      h.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(h)
    ) {
      return true;
    }
  }
  return false;
}

async function readDbSmsSettings(): Promise<Record<string, string>> {
  try {
    const rows = await db
      .select({ key: systemSettings.key, value: systemSettings.value })
      .from(systemSettings)
      .where(inArray(systemSettings.key, [...SMS_SETTING_KEYS]));
    const map: Record<string, string> = {};
    for (const r of rows) {
      map[r.key] = (r.value || '').trim();
    }
    return map;
  } catch {
    return {};
  }
}

function computeSmsConfigFromValues(dbSettings: Record<string, string>): DetailedSmsConfigStatus {
  const dbProvider = (dbSettings.sms_provider || '').trim().toLowerCase();
  const envProvider = (process.env.SMS_PROVIDER || '').trim().toLowerCase();
  const chosenProviderRaw = dbProvider || envProvider;

  const rawGatewayUrl = process.env.SMS_GATEWAY_URL?.trim() || '';
  const rawApiKey = process.env.SMS_API_KEY?.trim() || '';
  const twilioSid = process.env.TWILIO_ACCOUNT_SID?.trim() || '';
  const twilioToken = process.env.TWILIO_AUTH_TOKEN?.trim() || '';
  const twilioFrom = process.env.TWILIO_FROM_NUMBER?.trim() || '';

  const effectiveProvider: SmsProviderType = detectSmsProvider(rawGatewayUrl, chosenProviderRaw);
  const configuredProvider: SmsProviderType | 'auto' =
    chosenProviderRaw === 'fast2sms' ||
    chosenProviderRaw === 'msg91' ||
    chosenProviderRaw === 'twilio' ||
    chosenProviderRaw === 'generic'
      ? chosenProviderRaw
      : 'auto';

  const senderId = (
    dbSettings.sms_sender_id ||
    process.env.SMS_SENDER_ID ||
    'KMUNIC'
  )
    .trim()
    .toUpperCase();
  const dltEntityId = (
    dbSettings.sms_dlt_entity_id ||
    process.env.SMS_DLT_ENTITY_ID ||
    ''
  ).trim();
  const dltTemplateId = (
    dbSettings.sms_template_id ||
    process.env.SMS_TEMPLATE_ID ||
    process.env.MSG91_TEMPLATE_ID ||
    ''
  ).trim();
  const fast2SmsRoute = (process.env.FAST2SMS_ROUTE || 'dlt').trim().toLowerCase();
  const autoSendOnTokenCall = dbSettings.sms_auto_send_on_token_call !== 'false';
  const webhookSecretConfigured = isNonPlaceholderEnv(process.env.SMS_WEBHOOK_SECRET);

  const missingRequirements: string[] = [];
  let smsConfigured = false;

  if (effectiveProvider === 'twilio') {
    const hasSid = isNonPlaceholderEnv(twilioSid);
    const hasToken = isNonPlaceholderEnv(twilioToken);
    const hasFrom = isNonPlaceholderEnv(twilioFrom);
    if (!hasSid) missingRequirements.push('TWILIO_ACCOUNT_SID');
    if (!hasToken) missingRequirements.push('TWILIO_AUTH_TOKEN');
    if (!hasFrom) missingRequirements.push('TWILIO_FROM_NUMBER');
    smsConfigured = hasSid && hasToken && hasFrom;
  } else if (effectiveProvider === 'fast2sms') {
    const hasKey = isNonPlaceholderEnv(rawApiKey);
    if (!hasKey) missingRequirements.push('SMS_API_KEY');
    if (fast2SmsRoute === 'dlt' && !isNonPlaceholderEnv(dltTemplateId)) {
      missingRequirements.push('SMS_TEMPLATE_ID (TRAI DLT Template ID)');
    }
    smsConfigured = hasKey && (fast2SmsRoute !== 'dlt' || isNonPlaceholderEnv(dltTemplateId));
  } else if (effectiveProvider === 'msg91') {
    const hasKey = isNonPlaceholderEnv(rawApiKey);
    const hasTemplate = isNonPlaceholderEnv(dltTemplateId);
    if (!hasKey) missingRequirements.push('SMS_API_KEY');
    if (!hasTemplate) missingRequirements.push('SMS_TEMPLATE_ID (MSG91 DLT Flow Template ID)');
    smsConfigured = hasKey && hasTemplate;
  } else {
    const hasUrl = isNonPlaceholderEnv(rawGatewayUrl);
    const hasKey = isNonPlaceholderEnv(rawApiKey);
    if (!hasUrl) missingRequirements.push('SMS_GATEWAY_URL');
    if (!hasKey) missingRequirements.push('SMS_API_KEY');
    smsConfigured = hasUrl && hasKey;
  }

  return {
    smtpConfigured: false,
    smtpHost: null,
    smtpFrom: null,
    smsConfigured,
    smsProvider: smsConfigured ? effectiveProvider : null,
    configuredProvider,
    smsSenderId: senderId || 'KMUNIC',
    dltEntityId,
    dltTemplateId,
    smsTemplateConfigured: isNonPlaceholderEnv(dltTemplateId),
    dltConfigured: isNonPlaceholderEnv(dltEntityId) && isNonPlaceholderEnv(dltTemplateId),
    autoSendOnTokenCall,
    webhookSecretConfigured,
    fast2SmsRoute,
    missingRequirements,
  };
}

// Synchronous env-only status helper kept for backwards compatibility
export function getExternalMessagingConfigStatus() {
  return computeSmsConfigFromValues({});
}

// Async DB + env merged configuration status (always keeps API secrets strictly in process.env)
export async function getDetailedSmsConfigStatus(): Promise<DetailedSmsConfigStatus> {
  const dbSettings = await readDbSmsSettings();
  return computeSmsConfigFromValues(dbSettings);
}

export function getUnavailableEmailChannelResult(): {
  status: 'delivered' | 'not_configured' | 'failed';
  detail: string;
  messageId: string | null;
  errorCode: string | null;
} {
  return {
    status: 'not_configured',
    detail: 'Outgoing email delivery is currently unavailable on this server. In-app portal notifications remain active.',
    messageId: null,
    errorCode: 'EMAIL_CHANNEL_UNAVAILABLE',
  };
}

export interface SmsGatewayResult {
  status: 'submitted' | 'delivered' | 'not_configured' | 'failed';
  detail: string;
  provider: SmsProviderType | null;
  requestId?: string | null;
  httpStatus?: number;
  rawSummary?: string;
}

export async function sendSmsViaGateway(
  mobile: string,
  message: string,
  templateVars?: Record<string, string>
): Promise<SmsGatewayResult> {
  const config = await getDetailedSmsConfigStatus();
  const provider: SmsProviderType =
    config.smsProvider ||
    (config.configuredProvider !== 'auto'
      ? config.configuredProvider
      : detectSmsProvider(process.env.SMS_GATEWAY_URL || '', process.env.SMS_PROVIDER));

  if (!config.smsConfigured) {
    const missingText =
      config.missingRequirements.length > 0
        ? `Missing server configuration: ${config.missingRequirements.join(', ')}.`
        : 'SMS gateway credentials are not configured on the server.';
    return {
      status: 'not_configured',
      detail: `${missingText} Configure secrets in server environment variables to enable live SMS delivery.`,
      provider: null,
    };
  }

  const mobile10 = normalizeIndianMobile10(mobile);
  if (!mobile10) {
    return {
      status: 'failed',
      detail: 'Invalid recipient 10-digit Indian mobile number.',
      provider,
    };
  }
  const mobileWithCountryCode = `91${mobile10}`;
  const maskedMobile = `XXXXXX${mobile10.slice(-4)}`;

  const apiKey = process.env.SMS_API_KEY?.trim() || '';
  const twilioSid = process.env.TWILIO_ACCOUNT_SID?.trim() || '';
  const twilioToken = process.env.TWILIO_AUTH_TOKEN?.trim() || '';
  const twilioFrom = process.env.TWILIO_FROM_NUMBER?.trim() || '';
  const webhookSecret = process.env.SMS_WEBHOOK_SECRET?.trim() || '';
  const allSecrets = [apiKey, twilioSid, twilioToken, webhookSecret];

  const senderId = config.smsSenderId || 'KMUNIC';
  const dltEntityId = config.dltEntityId;
  const templateId = config.dltTemplateId;

  // Determine endpoint URL safely (server-side env or official provider endpoint only)
  let endpointUrl = process.env.SMS_GATEWAY_URL?.trim() || '';
  if (!endpointUrl) {
    if (provider === 'fast2sms') {
      endpointUrl = 'https://www.fast2sms.com/dev/bulkV2';
    } else if (provider === 'msg91') {
      endpointUrl = 'https://control.msg91.com/api/v5/flow/';
    } else if (provider === 'twilio') {
      endpointUrl = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilioSid)}/Messages.json`;
    }
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(endpointUrl);
  } catch {
    return {
      status: 'failed',
      detail: 'SMS_GATEWAY_URL is not a valid URL.',
      provider,
    };
  }

  const allowLocalTest = process.env.SMS_ALLOW_LOCAL_GATEWAY_TEST === 'true';
  if (parsedUrl.protocol !== 'https:' && !(allowLocalTest && parsedUrl.protocol === 'http:')) {
    return {
      status: 'failed',
      detail: 'SMS gateway endpoint must use https://.',
      provider,
    };
  }
  if (isBlockedInternalHost(parsedUrl.hostname)) {
    return {
      status: 'failed',
      detail: 'SMS gateway URL points to a blocked internal or metadata host.',
      provider,
    };
  }

  let headers: Record<string, string>;
  let requestBody: string;

  if (provider === 'fast2sms') {
    const fast2SmsRoute = config.fast2SmsRoute || 'dlt';
    headers = {
      authorization: apiKey,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };

    if (fast2SmsRoute === 'dlt') {
      const varsPipe =
        templateVars && Object.keys(templateVars).length > 0
          ? Object.values(templateVars).join('|')
          : message;
      const payload: Record<string, unknown> = {
        route: 'dlt',
        sender_id: senderId,
        message: templateId,
        variables_values: varsPipe,
        flash: 0,
        numbers: mobile10,
      };
      if (dltEntityId) {
        payload.entity_id = dltEntityId;
      }
      requestBody = JSON.stringify(payload);
    } else {
      requestBody = JSON.stringify({
        route: 'q',
        message,
        language: 'english',
        flash: 0,
        numbers: mobile10,
      });
    }
  } else if (provider === 'msg91') {
    headers = {
      authkey: apiKey,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    const recipientObj: Record<string, string> = {
      mobiles: mobileWithCountryCode,
      message,
      ...(templateVars || {}),
    };
    const payload: Record<string, unknown> = {
      template_id: templateId,
      sender: senderId,
      short_url: '0',
      recipients: [recipientObj],
    };
    if (dltEntityId) {
      payload.DLT_ENTITY_ID = dltEntityId;
    }
    requestBody = JSON.stringify(payload);
  } else if (provider === 'twilio') {
    const basicAuth = Buffer.from(`${twilioSid}:${twilioToken}`).toString('base64');
    headers = {
      Authorization: `Basic ${basicAuth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    };
    const formParams = new URLSearchParams({
      To: `+${mobileWithCountryCode}`,
      From: twilioFrom,
      Body: message,
    });
    const publicBaseUrl = (process.env.APP_URL || process.env.APP_BASE_URL || '').trim();
    if (publicBaseUrl && webhookSecret) {
      try {
        const cb = new URL('/api/public/sms/dlr', publicBaseUrl);
        formParams.set('StatusCallback', cb.toString());
      } catch {
        // ignore invalid APP_URL
      }
    }
    requestBody = formParams.toString();
  } else {
    headers = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${apiKey}`,
    };
    requestBody = JSON.stringify({
      to: mobile10,
      mobile: mobileWithCountryCode,
      senderId,
      dltEntityId: dltEntityId || undefined,
      templateId: templateId || undefined,
      variables: templateVars || undefined,
      message,
      purpose: 'municipal_queue_alert',
    });
  }

  try {
    const resp = await fetch(parsedUrl.toString(), {
      method: 'POST',
      headers,
      body: requestBody,
      signal: AbortSignal.timeout(12_000),
    });

    const rawText = await resp.text();
    let parsedJson: Record<string, unknown> | null = null;
    try {
      const candidate = JSON.parse(rawText);
      if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
        parsedJson = candidate as Record<string, unknown>;
      }
    } catch {
      parsedJson = null;
    }

    const safeRawSummary = sanitizeGatewayError(rawText || `HTTP ${resp.status}`, allSecrets);

    if (provider === 'fast2sms') {
      const confirmed = resp.ok && parsedJson?.return === true;
      const requestId =
        typeof parsedJson?.request_id === 'string' ? parsedJson.request_id : null;
      if (!confirmed) {
        const providerMsg = Array.isArray(parsedJson?.message)
          ? parsedJson.message.join(' ')
          : typeof parsedJson?.message === 'string'
            ? parsedJson.message
            : rawText || `Fast2SMS returned HTTP ${resp.status}`;
        return {
          status: 'failed',
          detail: sanitizeGatewayError(`Fast2SMS rejected SMS: ${providerMsg}`, allSecrets),
          provider,
          requestId,
          httpStatus: resp.status,
          rawSummary: safeRawSummary,
        };
      }
      return {
        status: 'submitted',
        detail: `SMS submitted to Fast2SMS for ${maskedMobile}${requestId ? ` (ref ${requestId})` : ''}. Awaiting carrier delivery confirmation.`,
        provider,
        requestId,
        httpStatus: resp.status,
        rawSummary: safeRawSummary,
      };
    }

    if (provider === 'msg91') {
      const respType = String(parsedJson?.type || '').toLowerCase();
      const confirmed = resp.ok && respType === 'success';
      const requestId =
        typeof parsedJson?.request_id === 'string'
          ? parsedJson.request_id
          : typeof parsedJson?.message === 'string' && confirmed
            ? parsedJson.message
            : null;
      if (!confirmed) {
        const providerMsg =
          typeof parsedJson?.message === 'string'
            ? parsedJson.message
            : rawText || `MSG91 returned HTTP ${resp.status}`;
        return {
          status: 'failed',
          detail: sanitizeGatewayError(`MSG91 rejected SMS: ${providerMsg}`, allSecrets),
          provider,
          requestId,
          httpStatus: resp.status,
          rawSummary: safeRawSummary,
        };
      }
      return {
        status: 'submitted',
        detail: `SMS submitted to MSG91 for ${maskedMobile}${requestId ? ` (ref ${requestId})` : ''}. Awaiting carrier delivery confirmation.`,
        provider,
        requestId,
        httpStatus: resp.status,
        rawSummary: safeRawSummary,
      };
    }

    if (provider === 'twilio') {
      const sid = typeof parsedJson?.sid === 'string' ? parsedJson.sid : null;
      const twilioStatus = String(parsedJson?.status || '').toLowerCase();
      if (!resp.ok || !sid || twilioStatus === 'failed' || twilioStatus === 'undelivered') {
        const errMsg =
          (typeof parsedJson?.message === 'string' && parsedJson.message) ||
          rawText ||
          `Twilio returned HTTP ${resp.status}`;
        return {
          status: 'failed',
          detail: sanitizeGatewayError(`Twilio rejected SMS: ${errMsg}`, allSecrets),
          provider,
          requestId: sid,
          httpStatus: resp.status,
          rawSummary: safeRawSummary,
        };
      }
      const mappedStatus = twilioStatus === 'delivered' ? 'delivered' : 'submitted';
      return {
        status: mappedStatus,
        detail:
          mappedStatus === 'delivered'
            ? `SMS delivered via Twilio to ${maskedMobile} (SID ${sid}).`
            : `SMS submitted to Twilio for ${maskedMobile} (SID ${sid}, carrier status: ${twilioStatus || 'queued'}).`,
        provider,
        requestId: sid,
        httpStatus: resp.status,
        rawSummary: safeRawSummary,
      };
    }

    // Generic HTTP SMS gateway confirmation
    const jsonIndicatesFailure =
      parsedJson !== null &&
      (parsedJson.success === false ||
        parsedJson.ok === false ||
        parsedJson.return === false ||
        String(parsedJson.type || '').toLowerCase() === 'error' ||
        String(parsedJson.status || '').toLowerCase() === 'error' ||
        String(parsedJson.status || '').toLowerCase() === 'failed');

    if (!resp.ok || jsonIndicatesFailure) {
      const errDetail =
        (typeof parsedJson?.error === 'string' && parsedJson.error) ||
        (typeof parsedJson?.message === 'string' && parsedJson.message) ||
        rawText ||
        `HTTP ${resp.status}`;
      return {
        status: 'failed',
        detail: sanitizeGatewayError(`SMS gateway error (${resp.status}): ${errDetail}`, allSecrets),
        provider,
        httpStatus: resp.status,
        rawSummary: safeRawSummary,
      };
    }

    const requestId =
      (typeof parsedJson?.request_id === 'string' && parsedJson.request_id) ||
      (typeof parsedJson?.requestId === 'string' && parsedJson.requestId) ||
      (typeof parsedJson?.messageId === 'string' && parsedJson.messageId) ||
      (typeof parsedJson?.sid === 'string' && parsedJson.sid) ||
      null;

    const explicitDelivered =
      String(parsedJson?.delivery_status || parsedJson?.status || '').toLowerCase() === 'delivered';

    return {
      status: explicitDelivered ? 'delivered' : 'submitted',
      detail: explicitDelivered
        ? `SMS delivered via gateway to ${maskedMobile}${requestId ? ` (ref ${requestId})` : ''}.`
        : `SMS submitted to gateway for ${maskedMobile}${requestId ? ` (ref ${requestId})` : ''}. Awaiting carrier delivery confirmation.`,
      provider,
      requestId,
      httpStatus: resp.status,
      rawSummary: safeRawSummary,
    };
  } catch (err: unknown) {
    const rawMsg =
      err instanceof Error
        ? err.name === 'TimeoutError'
          ? 'SMS gateway timed out after 12 seconds.'
          : err.message
        : 'SMS gateway connection failed.';
    const safeMsg = sanitizeGatewayError(rawMsg, allSecrets);
    console.error(`SMS gateway error (${provider}):`, safeMsg);
    return {
      status: 'failed',
      detail: safeMsg,
      provider,
    };
  }
}

export async function createInAppNotification(params: {
  userId: number;
  title: string;
  message: string;
  type: 'reminder' | 'queue' | 'application' | 'complaint' | 'reward' | 'system';
  dedupeKey?: string;
}) {
  if (params.dedupeKey) {
    const existing = await db
      .select()
      .from(notifications)
      .where(and(eq(notifications.userId, params.userId), eq(notifications.dedupeKey, params.dedupeKey)))
      .limit(1);
    if (existing[0]) {
      return existing[0];
    }
  }

  // Automatically format newly generated notifications in the recipient user's selected language
  let recipientLang: LangCode = 'en';
  try {
    const [recipient] = await db
      .select({ languagePref: users.languagePref })
      .from(users)
      .where(eq(users.id, params.userId))
      .limit(1);
    if (recipient?.languagePref === 'kn') {
      recipientLang = 'kn';
    }
  } catch {
    recipientLang = 'en';
  }

  const localizedTitle = localizeNotificationTitle(recipientLang, params.title);
  const localizedMessage = localizeNotificationMessage(recipientLang, params.message);

  const [inserted] = await db
    .insert(notifications)
    .values({
      userId: params.userId,
      title: localizedTitle,
      message: localizedMessage,
      type: params.type,
      channel: 'in_app',
      deliveryStatus: 'delivered',
      deliveryDetail: 'Delivered to citizen portal notification centre',
      providerName: 'portal_in_app',
      providerResponse: 'in_app:delivered',
      dedupeKey: params.dedupeKey || null,
      isRead: false,
    })
    .returning();

  emitUserNotification(params.userId, inserted);
  return inserted;
}

export async function retryNotificationDelivery(notificationId: number): Promise<{
  notification: typeof notifications.$inferSelect;
  status: string;
  detail: string;
  alreadyCompleted?: boolean;
} | null> {
  const [notif] = await db
    .select()
    .from(notifications)
    .where(eq(notifications.id, notificationId))
    .limit(1);
  if (!notif) return null;

  // Prevent duplicate delivery if already delivered or awaiting in-flight carrier DLR
  if (notif.deliveryStatus === 'delivered') {
    return {
      notification: notif,
      status: notif.deliveryStatus,
      detail: 'Notification was already confirmed delivered; duplicate retry skipped.',
      alreadyCompleted: true,
    };
  }

  const [recipient] = await db
    .select()
    .from(users)
    .where(eq(users.id, notif.userId))
    .limit(1);
  if (!recipient) return null;

  let status: string = 'delivered';
  let detail = 'Delivered to citizen portal notification centre';
  let providerName: string | null = notif.providerName || null;
  let providerMessageId: string | null = notif.providerMessageId || null;
  let recipientMobileMasked: string | null = notif.recipientMobileMasked || maskIndianMobile(recipient.mobile);
  let providerResponse = '';

  if (notif.channel === 'email') {
    const emailRes = getUnavailableEmailChannelResult();
    status = emailRes.status;
    detail = emailRes.detail;
    providerName = null;
    providerMessageId = null;
    providerResponse = `email:${emailRes.status} — ${emailRes.detail}`;
  } else if (notif.channel === 'sms') {
    const [citProf] = await db
      .select({ smsConsent: citizenProfiles.smsConsent })
      .from(citizenProfiles)
      .where(eq(citizenProfiles.userId, notif.userId))
      .limit(1);

    if (citProf && citProf.smsConsent === false) {
      status = 'opted_out';
      detail = 'Citizen has disabled SMS notifications in their portal preferences.';
      providerResponse = `sms:opted_out — ${detail}`;
    } else if (!recipient.mobile) {
      status = 'failed';
      detail = 'Citizen mobile number not registered.';
      providerResponse = `sms:failed — ${detail}`;
    } else {
      const smsRes = await sendSmsViaGateway(recipient.mobile, notif.message);
      status = smsRes.status;
      detail = smsRes.detail;
      providerName = smsRes.provider;
      providerMessageId = smsRes.requestId || null;
      recipientMobileMasked = maskIndianMobile(recipient.mobile);
      providerResponse = `sms:${smsRes.provider || 'unconfigured'}:${smsRes.status}${smsRes.requestId ? ` [ref=${smsRes.requestId}]` : ''} — ${smsRes.detail}`;
    }
  } else {
    emitUserNotification(notif.userId, notif);
    providerName = 'portal_in_app';
    providerResponse = 'in_app:delivered';
  }

  const [updated] = await db
    .update(notifications)
    .set({
      deliveryStatus: status,
      deliveryDetail: detail,
      providerName,
      providerMessageId,
      recipientMobileMasked,
      providerResponse,
      retryCount: (notif.retryCount || 0) + 1,
      lastRetryAt: new Date(),
    })
    .where(eq(notifications.id, notificationId))
    .returning();

  return { notification: updated, status, detail };
}

export async function processSmsDeliveryReport(params: {
  providerMessageId: string;
  rawStatus: string;
  provider?: string;
  detail?: string;
}): Promise<{
  updated: boolean;
  notificationId?: number;
  mappedStatus?: 'submitted' | 'delivered' | 'failed';
}> {
  const cleanId = params.providerMessageId.trim();
  if (!cleanId) return { updated: false };

  const norm = params.rawStatus.trim().toLowerCase();
  let mappedStatus: 'submitted' | 'delivered' | 'failed';
  if (['delivered', 'delivrd', 'dlvrd', 'success', 'sent_delivered'].includes(norm)) {
    mappedStatus = 'delivered';
  } else if (
    ['failed', 'undelivered', 'undeliv', 'rejected', 'rejectd', 'expired', 'error', 'dnd_rejected'].includes(norm)
  ) {
    mappedStatus = 'failed';
  } else {
    mappedStatus = 'submitted';
  }

  const [existing] = await db
    .select()
    .from(notifications)
    .where(
      and(
        eq(notifications.channel, 'sms'),
        eq(notifications.providerMessageId, cleanId)
      )
    )
    .limit(1);

  if (!existing) {
    return { updated: false };
  }

  // Once confirmed delivered, do not regress back to submitted
  if (existing.deliveryStatus === 'delivered' && mappedStatus === 'submitted') {
    return {
      updated: false,
      notificationId: existing.id,
      mappedStatus: 'delivered',
    };
  }

  const cleanDetail = params.detail
    ? params.detail.replace(/\s+/g, ' ').trim().slice(0, 220)
    : `Carrier DLR update: ${params.rawStatus.trim()}`;

  await db
    .update(notifications)
    .set({
      deliveryStatus: mappedStatus,
      deliveryDetail: cleanDetail,
      providerResponse: `${existing.providerResponse || ''} | DLR(${params.provider || existing.providerName || 'carrier'}): ${mappedStatus} — ${cleanDetail}`.slice(
        0,
        500
      ),
    })
    .where(eq(notifications.id, existing.id));

  return {
    updated: true,
    notificationId: existing.id,
    mappedStatus,
  };
}

export async function sendAdminTestSms(params: {
  adminUserId: number;
  mobile: string;
  customMessage?: string;
}): Promise<{
  status: SmsDeliveryStatus;
  detail: string;
  provider: SmsProviderType | null;
  requestId: string | null;
  httpStatus?: number;
  mobileMasked: string | null;
  message: string;
  notificationId: number;
}> {
  const mobile10 = normalizeIndianMobile10(params.mobile);
  const mobileMasked = maskIndianMobile(params.mobile);
  const testMessage =
    params.customMessage?.trim() ||
    'KA Municipal Queue: Test SMS verification message from Admin Portal. Gateway connectivity check.';

  const smsRes = !mobile10
    ? ({
        status: 'failed',
        detail: 'Enter a valid 10-digit Indian mobile number starting with 6-9.',
        provider: null,
        requestId: null,
      } as SmsGatewayResult)
    : await sendSmsViaGateway(mobile10, testMessage);

  const [logged] = await db
    .insert(notifications)
    .values({
      userId: params.adminUserId,
      title: `Admin Test SMS (${mobileMasked || 'invalid'})`,
      message: testMessage,
      type: 'system',
      channel: 'sms',
      deliveryStatus: smsRes.status,
      deliveryDetail: smsRes.detail,
      providerName: smsRes.provider,
      providerMessageId: smsRes.requestId || null,
      recipientMobileMasked: mobileMasked,
      providerResponse: `sms:${smsRes.provider || 'unconfigured'}:${smsRes.status}${smsRes.requestId ? ` [ref=${smsRes.requestId}]` : ''} — ${smsRes.detail}`,
      isRead: true,
    })
    .returning();

  return {
    status: smsRes.status,
    detail: smsRes.detail,
    provider: smsRes.provider,
    requestId: smsRes.requestId || null,
    httpStatus: smsRes.httpStatus,
    mobileMasked,
    message: testMessage,
    notificationId: logged.id,
  };
}

export async function dispatchUpcomingAppointmentReminders(): Promise<{
  checkedDate: string;
  processedCount: number;
  results: Array<{
    appointmentCode: string;
    tokenNumber: string;
    emailStatus: string;
    smsStatus: string;
  }>;
}> {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowStr = tomorrow.toISOString().slice(0, 10);

  const upcoming = await db
    .select({
      appointment: appointments,
      token: tokens,
      citizen: users,
      service: services,
      office: municipalOffices,
    })
    .from(appointments)
    .innerJoin(tokens, eq(tokens.appointmentId, appointments.id))
    .innerJoin(users, eq(users.id, appointments.citizenUserId))
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .innerJoin(municipalOffices, eq(municipalOffices.id, appointments.officeId))
    .where(
      and(
        eq(appointments.appointmentDate, tomorrowStr),
        eq(appointments.status, 'booked'),
        isNull(appointments.reminderSentAt)
      )
    );

  const results: Array<{
    appointmentCode: string;
    tokenNumber: string;
    emailStatus: string;
    smsStatus: string;
  }> = [];

  for (const row of upcoming) {
    const body = [
      `Dear ${row.citizen.fullName},`,
      `This is a reminder for your Karnataka Municipal Corporation appointment tomorrow.`,
      `Token Number: ${row.token.tokenNumber}`,
      `Service: ${row.service.nameEn}`,
      `Appointment Date: ${row.appointment.appointmentDate}`,
      `Reporting Time: ${row.appointment.reportingTime}`,
      `Municipal Office: ${row.office.nameEn}, ${row.office.address || ''}`,
      `Please carry all required original documents.`,
    ].join('\n');

    const title = `Appointment Reminder: Token ${row.token.tokenNumber}`;
    const reminderKeyBase = `reminder:${row.appointment.id}:${row.appointment.appointmentDate}`;

    // Always deliver in-app reminder (deduplicated)
    await createInAppNotification({
      userId: row.citizen.id,
      title,
      message: `Tomorrow (${row.appointment.appointmentDate} at ${row.appointment.reportingTime}): ${row.service.nameEn} at ${row.office.nameEn}. Token: ${row.token.tokenNumber}.`,
      type: 'reminder',
      dedupeKey: `${reminderKeyBase}:in_app`,
    });

    // Record unavailable email channel gracefully without blocking in-app or SMS reminders
    const emailRes = getUnavailableEmailChannelResult();
    await db.insert(notifications).values({
      userId: row.citizen.id,
      title: `${title} (Email)`,
      message: body,
      type: 'reminder',
      channel: 'email',
      deliveryStatus: emailRes.status,
      deliveryDetail: emailRes.detail,
      providerName: null,
      providerMessageId: null,
      providerResponse: `email:${emailRes.status} — ${emailRes.detail}`,
      dedupeKey: `${reminderKeyBase}:email`,
      isRead: false,
    });

    // Attempt real SMS if mobile present and citizen consented
    const [citProf] = await db
      .select({ smsConsent: citizenProfiles.smsConsent })
      .from(citizenProfiles)
      .where(eq(citizenProfiles.userId, row.citizen.id))
      .limit(1);

    let smsStatus: SmsDeliveryStatus = 'not_configured';
    let smsDetail = 'Citizen mobile number not provided';
    let smsProvider: SmsProviderType | null = null;
    let smsRequestId: string | null = null;
    const smsText = `KA Municipal Queue Reminder: ${row.citizen.fullName}, Token ${row.token.tokenNumber} for ${row.service.nameEn} on ${row.appointment.appointmentDate} at ${row.appointment.reportingTime}, ${row.office.nameEn}.`;

    if (citProf && citProf.smsConsent === false) {
      smsStatus = 'opted_out';
      smsDetail = 'Citizen has opted out of SMS notifications.';
    } else if (row.citizen.mobile) {
      const res = await sendSmsViaGateway(row.citizen.mobile, smsText);
      smsStatus = res.status;
      smsDetail = res.detail;
      smsProvider = res.provider;
      smsRequestId = res.requestId || null;
    }

    if (row.citizen.mobile) {
      await db.insert(notifications).values({
        userId: row.citizen.id,
        title: `${title} (SMS)`,
        message: smsText,
        type: 'reminder',
        channel: 'sms',
        deliveryStatus: smsStatus,
        deliveryDetail: smsDetail,
        providerName: smsProvider,
        providerMessageId: smsRequestId,
        recipientMobileMasked: maskIndianMobile(row.citizen.mobile),
        providerResponse: `sms:${smsProvider || 'unconfigured'}:${smsStatus}${smsRequestId ? ` [ref=${smsRequestId}]` : ''} — ${smsDetail}`,
        dedupeKey: `${reminderKeyBase}:sms`,
        isRead: false,
      });
    }

    const channelSummary = [
      'in_app',
      emailRes.status === 'delivered' ? 'email' : null,
      smsStatus === 'submitted' || smsStatus === 'delivered' ? 'sms' : null,
    ]
      .filter(Boolean)
      .join(',');

    await db
      .update(appointments)
      .set({ reminderSentAt: new Date(), reminderChannel: channelSummary })
      .where(eq(appointments.id, row.appointment.id));

    results.push({
      appointmentCode: row.appointment.appointmentCode,
      tokenNumber: row.token.tokenNumber,
      emailStatus: emailRes.status,
      smsStatus,
    });
  }

  return {
    checkedDate: tomorrowStr,
    processedCount: results.length,
    results,
  };
}

export async function sendCitizenSmsAndInAppNotification(params: {
  userId: number;
  mobile: string | null | undefined;
  title: string;
  inAppMessage: string;
  smsMessage: string;
  type: 'reminder' | 'queue' | 'application' | 'complaint' | 'reward' | 'system';
  dedupeKeyBase?: string;
  templateVars?: Record<string, string>;
  respectConsent?: boolean;
  respectAutoSendToggle?: boolean;
}): Promise<{
  duplicate: boolean;
  inAppNotification: typeof notifications.$inferSelect | null;
  smsNotification: typeof notifications.$inferSelect | null;
  smsStatus: SmsDeliveryStatus;
  smsDetail: string;
  smsProvider: SmsProviderType | null;
  smsRequestId: string | null;
}> {
  const inAppKey = params.dedupeKeyBase ? `${params.dedupeKeyBase}:in_app` : undefined;
  const smsKey = params.dedupeKeyBase ? `${params.dedupeKeyBase}:sms` : undefined;
  const respectConsent = params.respectConsent !== false;
  const maskedMobile = maskIndianMobile(params.mobile);

  // 1. Check existing SMS record BEFORE calling any external SMS gateway to prevent duplicate dispatches
  let existingSmsRow: typeof notifications.$inferSelect | null = null;
  if (smsKey) {
    const [foundSms] = await db
      .select()
      .from(notifications)
      .where(and(eq(notifications.userId, params.userId), eq(notifications.dedupeKey, smsKey)))
      .limit(1);
    if (foundSms) {
      existingSmsRow = foundSms;
      if (
        foundSms.deliveryStatus === 'submitted' ||
        foundSms.deliveryStatus === 'delivered' ||
        foundSms.deliveryStatus === 'pending'
      ) {
        const [existingInApp] = inAppKey
          ? await db
              .select()
              .from(notifications)
              .where(and(eq(notifications.userId, params.userId), eq(notifications.dedupeKey, inAppKey)))
              .limit(1)
          : [];
        return {
          duplicate: true,
          inAppNotification: existingInApp || null,
          smsNotification: foundSms,
          smsStatus: foundSms.deliveryStatus as SmsDeliveryStatus,
          smsDetail: 'Duplicate SMS prevented: notification for this event was already dispatched.',
          smsProvider: (foundSms.providerName as SmsProviderType | null) || null,
          smsRequestId: foundSms.providerMessageId || null,
        };
      }
    }
  }

  // Also check in-app dedupe for manual notifications where SMS wasn't previously submitted
  if (inAppKey && !existingSmsRow) {
    const [existingInApp] = await db
      .select()
      .from(notifications)
      .where(and(eq(notifications.userId, params.userId), eq(notifications.dedupeKey, inAppKey)))
      .limit(1);
    if (existingInApp && !smsKey) {
      return {
        duplicate: true,
        inAppNotification: existingInApp,
        smsNotification: null,
        smsStatus: (existingInApp.deliveryStatus as SmsDeliveryStatus) || 'delivered',
        smsDetail: 'Duplicate notification skipped.',
        smsProvider: null,
        smsRequestId: null,
      };
    }
  }

  // 2. Always deliver in-app notification (internally deduplicated by inAppKey)
  const inAppNotification = await createInAppNotification({
    userId: params.userId,
    title: params.title,
    message: params.inAppMessage,
    type: params.type,
    dedupeKey: inAppKey,
  });

  // 3. Respect admin auto-send toggle when triggered automatically from token call
  if (params.respectAutoSendToggle) {
    const cfg = await getDetailedSmsConfigStatus();
    if (!cfg.autoSendOnTokenCall) {
      const detail = 'Automatic SMS on token call is paused in Admin SMS Configuration.';
      const [smsNotification] = existingSmsRow
        ? await db
            .update(notifications)
            .set({
              deliveryStatus: 'not_configured',
              deliveryDetail: detail,
              providerResponse: `sms:disabled — ${detail}`,
              retryCount: (existingSmsRow.retryCount || 0) + 1,
              lastRetryAt: new Date(),
            })
            .where(eq(notifications.id, existingSmsRow.id))
            .returning()
        : await db
            .insert(notifications)
            .values({
              userId: params.userId,
              title: `${params.title} (SMS)`,
              message: params.smsMessage,
              type: params.type,
              channel: 'sms',
              deliveryStatus: 'not_configured',
              deliveryDetail: detail,
              recipientMobileMasked: maskedMobile,
              providerResponse: `sms:disabled — ${detail}`,
              dedupeKey: smsKey || null,
              isRead: false,
            })
            .returning();

      return {
        duplicate: false,
        inAppNotification,
        smsNotification,
        smsStatus: 'not_configured',
        smsDetail: detail,
        smsProvider: null,
        smsRequestId: null,
      };
    }
  }

  // 4. Respect citizen SMS notification consent
  if (respectConsent) {
    const [citProf] = await db
      .select({ smsConsent: citizenProfiles.smsConsent })
      .from(citizenProfiles)
      .where(eq(citizenProfiles.userId, params.userId))
      .limit(1);
    if (citProf && citProf.smsConsent === false) {
      const detail = 'Citizen has opted out of SMS notifications; in-app portal alert delivered.';
      const [smsNotification] = existingSmsRow
        ? await db
            .update(notifications)
            .set({
              deliveryStatus: 'opted_out',
              deliveryDetail: detail,
              recipientMobileMasked: maskedMobile,
              providerResponse: `sms:opted_out — ${detail}`,
              lastRetryAt: new Date(),
            })
            .where(eq(notifications.id, existingSmsRow.id))
            .returning()
        : await db
            .insert(notifications)
            .values({
              userId: params.userId,
              title: `${params.title} (SMS)`,
              message: params.smsMessage,
              type: params.type,
              channel: 'sms',
              deliveryStatus: 'opted_out',
              deliveryDetail: detail,
              recipientMobileMasked: maskedMobile,
              providerResponse: `sms:opted_out — ${detail}`,
              dedupeKey: smsKey || null,
              isRead: false,
            })
            .returning();

      return {
        duplicate: false,
        inAppNotification,
        smsNotification,
        smsStatus: 'opted_out',
        smsDetail: detail,
        smsProvider: null,
        smsRequestId: null,
      };
    }
  }

  // 5. Record a 'pending' SMS attempt row BEFORE calling external gateway (closes race window & logs every attempt)
  let smsAttemptRow: typeof notifications.$inferSelect;
  if (existingSmsRow) {
    const [updatedPending] = await db
      .update(notifications)
      .set({
        message: params.smsMessage,
        deliveryStatus: 'pending',
        deliveryDetail: 'Submitting SMS to gateway...',
        recipientMobileMasked: maskedMobile,
        retryCount: (existingSmsRow.retryCount || 0) + 1,
        lastRetryAt: new Date(),
      })
      .where(eq(notifications.id, existingSmsRow.id))
      .returning();
    smsAttemptRow = updatedPending;
  } else {
    const [insertedPending] = await db
      .insert(notifications)
      .values({
        userId: params.userId,
        title: `${params.title} (SMS)`,
        message: params.smsMessage,
        type: params.type,
        channel: 'sms',
        deliveryStatus: 'pending',
        deliveryDetail: 'Submitting SMS to gateway...',
        recipientMobileMasked: maskedMobile,
        providerResponse: 'sms:pending',
        dedupeKey: smsKey || null,
        isRead: false,
      })
      .returning();
    smsAttemptRow = insertedPending;
  }

  // 6. Attempt real SMS gateway call
  let smsRes: SmsGatewayResult;
  if (!params.mobile?.trim()) {
    smsRes = {
      status: 'failed',
      detail: 'Citizen mobile number is not registered on this account.',
      provider: null,
      requestId: null,
    };
  } else {
    smsRes = await sendSmsViaGateway(params.mobile.trim(), params.smsMessage, params.templateVars);
  }

  // 7. Persist exact real gateway outcome
  const [finalSmsNotification] = await db
    .update(notifications)
    .set({
      deliveryStatus: smsRes.status,
      deliveryDetail: smsRes.detail,
      providerName: smsRes.provider,
      providerMessageId: smsRes.requestId || null,
      recipientMobileMasked: maskedMobile,
      providerResponse: `sms:${smsRes.provider || 'unconfigured'}:${smsRes.status}${smsRes.requestId ? ` [ref=${smsRes.requestId}]` : ''} — ${smsRes.detail}`,
    })
    .where(eq(notifications.id, smsAttemptRow.id))
    .returning();

  return {
    duplicate: false,
    inAppNotification,
    smsNotification: finalSmsNotification,
    smsStatus: smsRes.status,
    smsDetail: smsRes.detail,
    smsProvider: smsRes.provider,
    smsRequestId: smsRes.requestId || null,
  };
}

// Automatically notify waiting citizens when the queue moves, when their token is approaching (pos 2-3), or when next (pos 1)
export async function notifyQueueProgression(params: {
  officeId: number;
  departmentId?: number | null;
  tokenDate: string;
  currentlyServingToken?: string | null;
}): Promise<{
  notifiedCount: number;
  events: Array<{ tokenNumber: string; event: string; smsStatus?: string }>;
}> {
  const [office] = await db
    .select()
    .from(municipalOffices)
    .where(eq(municipalOffices.id, params.officeId))
    .limit(1);

  if (!office) {
    return { notifiedCount: 0, events: [] };
  }

  const waitingConditions = [
    eq(tokens.officeId, params.officeId),
    eq(tokens.tokenDate, params.tokenDate),
    inArray(tokens.status, ['waiting', 'confirmed', 'booked']),
  ];
  if (params.departmentId) {
    waitingConditions.push(eq(tokens.departmentId, params.departmentId));
  }

  const waitingRows = await db
    .select({
      token: tokens,
      citizen: {
        id: users.id,
        fullName: users.fullName,
        mobile: users.mobile,
      },
      service: {
        nameEn: services.nameEn,
        estimatedMinutes: services.estimatedMinutes,
      },
    })
    .from(tokens)
    .innerJoin(users, eq(tokens.citizenUserId, users.id))
    .innerJoin(services, eq(tokens.serviceId, services.id))
    .where(and(...waitingConditions))
    .orderBy(desc(tokens.priorityScore), asc(tokens.queueOrder));

  const { getAdminReminderConfig, createTokenApproachingReminder } = await import('./reminderService.ts');
  const reminderConfig = await getAdminReminderConfig().catch(() => ({
    reminderLeadHours: 24,
    tokenTurnThreshold: 3,
    docDeadlineHours: 48,
    rewardExpiryDays: 7,
    enabledCategories: ['token_approaching'],
  }));
  const approachingThreshold = Math.max(3, reminderConfig.tokenTurnThreshold || 3);

  const events: Array<{ tokenNumber: string; event: string; smsStatus?: string }> = [];

  for (let idx = 0; idx < waitingRows.length; idx++) {
    const row = waitingRows[idx];
    const position = idx + 1;
    const estWaitMins = position * Math.max(5, Math.round((row.service.estimatedMinutes || 12) * 0.7));
    const servingText = params.currentlyServingToken
      ? `Currently serving: ${params.currentlyServingToken}. `
      : '';

    // 1. Notify citizen when queue starts moving (once per token per day)
    if (position > approachingThreshold) {
      const movingKey = `queue_moving:${params.officeId}:${params.tokenDate}:${row.token.id}`;
      const existingMoving = await db
        .select({ id: notifications.id })
        .from(notifications)
        .where(and(eq(notifications.userId, row.citizen.id), eq(notifications.dedupeKey, movingKey)))
        .limit(1);
      if (!existingMoving[0]) {
        await createInAppNotification({
          userId: row.citizen.id,
          title: `Queue Moving — Token ${row.token.tokenNumber}`,
          message: `The counter queue at ${office.nameEn} is now moving. ${servingText}Your position: #${position} (~${estWaitMins} mins estimated wait).`,
          type: 'queue',
          dedupeKey: movingKey,
        });
        events.push({ tokenNumber: row.token.tokenNumber, event: 'queue_moving' });
      }
      continue;
    }

    // 2. Position 1 => Token is NEXT (in-app alert + automatic SMS, deduplicated)
    if (position === 1) {
      const res = await sendCitizenSmsAndInAppNotification({
        userId: row.citizen.id,
        mobile: row.citizen.mobile,
        title: `You Are Next! Token ${row.token.tokenNumber}`,
        inAppMessage: `Alert: Your token ${row.token.tokenNumber} is NEXT in line at ${office.nameEn} (${office.address || ''}). ${servingText}Please stay near the counter with your documents ready.`,
        smsMessage: `KA Municipal Queue: Dear Citizen, your token ${row.token.tokenNumber} is NEXT in line at ${office.nameEn}. ${servingText}Service: ${row.service.nameEn}. Please stay near the counter.`,
        type: 'queue',
        dedupeKeyBase: `queue_next:${row.token.id}`,
        respectConsent: true,
        respectAutoSendToggle: true,
      });
      await createTokenApproachingReminder({
        citizenUserId: row.citizen.id,
        tokenId: row.token.id,
        tokenNumber: row.token.tokenNumber,
        officeNameEn: office.nameEn,
        officeNameKn: office.nameKn,
        serviceNameEn: row.service.nameEn,
        position: 1,
        estWaitMins,
        skipExternalChannels: true,
      }).catch(() => {});
      if (!res.duplicate) {
        events.push({ tokenNumber: row.token.tokenNumber, event: 'token_next', smsStatus: res.smsStatus });
      }
      continue;
    }

    // 3. Positions 2..approachingThreshold => Token is approaching
    if (position >= 2 && position <= approachingThreshold) {
      if (position <= 3) {
        const res = await sendCitizenSmsAndInAppNotification({
          userId: row.citizen.id,
          mobile: row.citizen.mobile,
          title: `Token Approaching — ${row.token.tokenNumber}`,
          inAppMessage: `Your token ${row.token.tokenNumber} is approaching (position #${position}, ~${estWaitMins} mins wait) at ${office.nameEn} (${office.address || ''}). ${servingText}Please arrive at the waiting hall.`,
          smsMessage: `KA Municipal Queue: Token ${row.token.tokenNumber} is approaching (#${position} in queue, ~${estWaitMins}m wait) at ${office.nameEn}. Service: ${row.service.nameEn}. Please be ready.`,
          type: 'queue',
          dedupeKeyBase: `queue_approaching:${row.token.id}`,
          respectConsent: true,
          respectAutoSendToggle: true,
        });
        if (!res.duplicate) {
          events.push({ tokenNumber: row.token.tokenNumber, event: 'token_approaching', smsStatus: res.smsStatus });
        }
      }
      await createTokenApproachingReminder({
        citizenUserId: row.citizen.id,
        tokenId: row.token.id,
        tokenNumber: row.token.tokenNumber,
        officeNameEn: office.nameEn,
        officeNameKn: office.nameKn,
        serviceNameEn: row.service.nameEn,
        position,
        estWaitMins,
        skipExternalChannels: position <= 3,
      }).catch(() => {});
    }
  }

  return { notifiedCount: events.length, events };
}
