export interface PasswordStrengthResult {
  valid: boolean;
  score: number; // 0..5
  label: 'Weak' | 'Fair' | 'Good' | 'Strong';
  checks: {
    minLength: boolean;
    uppercase: boolean;
    lowercase: boolean;
    number: boolean;
    special: boolean;
  };
  error: string | null;
}

export const STRONG_PASSWORD_MIN_LENGTH = 12;

export function evaluatePasswordStrength(
  password: string,
  lang: 'en' | 'kn' = 'en'
): PasswordStrengthResult {
  const value = password || '';
  const checks = {
    minLength: value.length >= STRONG_PASSWORD_MIN_LENGTH,
    uppercase: /[A-Z]/.test(value),
    lowercase: /[a-z]/.test(value),
    number: /[0-9]/.test(value),
    special: /[^A-Za-z0-9\s]/.test(value),
  };

  const score = Object.values(checks).filter(Boolean).length;
  const valid = score === 5;

  let label: PasswordStrengthResult['label'] = 'Weak';
  if (score === 5) label = 'Strong';
  else if (score === 4) label = 'Good';
  else if (score >= 2) label = 'Fair';

  let error: string | null = null;
  if (!valid) {
    if (lang === 'kn') {
      const missingKn: string[] = [];
      if (!checks.minLength) missingKn.push(`ಕನಿಷ್ಠ ${STRONG_PASSWORD_MIN_LENGTH} ಅಕ್ಷರಗಳು`);
      if (!checks.uppercase) missingKn.push('ಒಂದು ದೊಡ್ಡ ಅಕ್ಷರ (A-Z)');
      if (!checks.lowercase) missingKn.push('ಒಂದು ಸಣ್ಣ ಅಕ್ಷರ (a-z)');
      if (!checks.number) missingKn.push('ಒಂದು ಸಂಖ್ಯೆ (0-9)');
      if (!checks.special) missingKn.push('ಒಂದು ವಿಶೇಷ ಚಿಹ್ನೆ (!@#$%^&*...)');
      error = `ಪಾಸ್‌ವರ್ಡ್ ಇವುಗಳನ್ನು ಹೊಂದಿರಬೇಕು: ${missingKn.join(', ')}.`;
    } else {
      const missing: string[] = [];
      if (!checks.minLength) missing.push(`at least ${STRONG_PASSWORD_MIN_LENGTH} characters`);
      if (!checks.uppercase) missing.push('one uppercase letter (A-Z)');
      if (!checks.lowercase) missing.push('one lowercase letter (a-z)');
      if (!checks.number) missing.push('one number (0-9)');
      if (!checks.special) missing.push('one special character (!@#$%^&*...)');
      error = `Password must contain ${missing.join(', ')}.`;
    }
  }

  return { valid, score, label, checks, error };
}

export function validateEmailAddress(
  rawEmail: string,
  lang: 'en' | 'kn' = 'en'
): {
  valid: boolean;
  normalized: string;
  error: string | null;
} {
  const normalized = (rawEmail || '').trim().toLowerCase();
  if (!normalized) {
    return {
      valid: false,
      normalized: '',
      error: lang === 'kn' ? 'ದಯವಿಟ್ಟು ನಿಮ್ಮ ಇಮೇಲ್ ವಿಳಾಸವನ್ನು ನಮೂದಿಸಿ.' : 'Please enter your email address.',
    };
  }
  if (normalized.length > 254 || /\s/.test(normalized)) {
    return {
      valid: false,
      normalized,
      error:
        lang === 'kn'
          ? 'ಖಾಲಿ ಜಾಗವಿಲ್ಲದೆ ಮಾನ್ಯವಾದ ಇಮೇಲ್ ವಿಳಾಸವನ್ನು ನಮೂದಿಸಿ.'
          : 'Enter a valid email address without spaces.',
    };
  }
  const parts = normalized.split('@');
  if (parts.length !== 2) {
    return {
      valid: false,
      normalized,
      error:
        lang === 'kn'
          ? 'ಮಾನ್ಯವಾದ ಇಮೇಲ್ ವಿಳಾಸವನ್ನು ನಮೂದಿಸಿ (ಉದಾ., name@example.com).'
          : 'Enter a valid email address (e.g., name@example.com).',
    };
  }
  const [local, domain] = parts;
  if (
    !local ||
    local.length > 64 ||
    local.startsWith('.') ||
    local.endsWith('.') ||
    local.includes('..') ||
    !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(local)
  ) {
    return {
      valid: false,
      normalized,
      error:
        lang === 'kn'
          ? 'ಮಾನ್ಯವಾದ ಇಮೇಲ್ ವಿಳಾಸವನ್ನು ನಮೂದಿಸಿ (ಉದಾ., name@example.com).'
          : 'Enter a valid email address (e.g., name@example.com).',
    };
  }
  if (
    !domain ||
    domain.length > 253 ||
    !domain.includes('.') ||
    domain.startsWith('.') ||
    domain.endsWith('.') ||
    domain.includes('..') ||
    !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain)
  ) {
    return {
      valid: false,
      normalized,
      error:
        lang === 'kn'
          ? 'ಮಾನ್ಯವಾದ ಇಮೇಲ್ ಡೊಮೇನ್ ನಮೂದಿಸಿ (ಉದಾ., name@example.com).'
          : 'Enter a valid email domain (e.g., name@example.com).',
    };
  }
  const tld = domain.split('.').pop() || '';
  if (tld.length < 2 || !/^[a-z]{2,}$/.test(tld)) {
    return {
      valid: false,
      normalized,
      error:
        lang === 'kn'
          ? 'ಮಾನ್ಯವಾದ ಡೊಮೇನ್ ವಿಸ್ತರಣೆಯೊಂದಿಗೆ ಇಮೇಲ್ ವಿಳಾಸವನ್ನು ನಮೂದಿಸಿ.'
          : 'Enter a valid email address with a valid domain extension.',
    };
  }
  return { valid: true, normalized, error: null };
}

export function isSyntheticMobilePlaceholderEmail(email: string | null | undefined): boolean {
  if (!email) return true;
  return email.toLowerCase().endsWith('@mobile.karnataka-municipal.local');
}
