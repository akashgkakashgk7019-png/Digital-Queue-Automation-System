import React from 'react';
import { Check, X } from 'lucide-react';
import { evaluatePasswordStrength } from '../lib/passwordPolicy.ts';
import { tr } from '../i18n/translations.ts';
import type { LangCode } from '../types/index.ts';

interface PasswordStrengthMeterProps {
  password: string;
  confirmPassword?: string;
  lang: LangCode;
}

export const PasswordStrengthMeter: React.FC<PasswordStrengthMeterProps> = ({
  password,
  confirmPassword,
  lang,
}) => {
  if (!password) return null;

  const result = evaluatePasswordStrength(password);
  const barColors: Record<typeof result.label, string> = {
    Weak: 'bg-red-500',
    Fair: 'bg-amber-500',
    Good: 'bg-sky-500',
    Strong: 'bg-emerald-600',
  };
  const textColors: Record<typeof result.label, string> = {
    Weak: 'text-red-600 dark:text-red-400',
    Fair: 'text-amber-700 dark:text-amber-400',
    Good: 'text-sky-700 dark:text-sky-400',
    Strong: 'text-emerald-700 dark:text-emerald-400',
  };

  const labelKn: Record<typeof result.label, string> = {
    Weak: 'ದುರ್ಬಲ',
    Fair: 'ಸಾಧಾರಣ',
    Good: 'ಉತ್ತಮ',
    Strong: 'ಬಲವಾದ',
  };

  const rules = [
    {
      ok: result.checks.minLength,
      label: tr(lang, '12+ characters', 'ಕನಿಷ್ಠ 12 ಅಕ್ಷರಗಳು'),
    },
    {
      ok: result.checks.uppercase,
      label: tr(lang, 'Uppercase (A-Z)', 'ದೊಡ್ಡ ಅಕ್ಷರ (A-Z)'),
    },
    {
      ok: result.checks.lowercase,
      label: tr(lang, 'Lowercase (a-z)', 'ಸಣ್ಣ ಅಕ್ಷರ (a-z)'),
    },
    {
      ok: result.checks.number,
      label: tr(lang, 'Number (0-9)', 'ಸಂಖ್ಯೆ (0-9)'),
    },
    {
      ok: result.checks.special,
      label: tr(lang, 'Special (!@#$...)', 'ವಿಶೇಷ ಚಿಹ್ನೆ (!@#$...)'),
    },
  ];

  const showMatchCheck = typeof confirmPassword === 'string' && confirmPassword.length > 0;
  const passwordsMatch = password === confirmPassword;

  return (
    <div className="mt-2 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
      <div className="flex items-center justify-between text-[11px]">
        <span className="font-medium text-slate-600 dark:text-slate-300">
          {tr(lang, 'Password Strength', 'ಪಾಸ್‌ವರ್ಡ್ ಬಲ')}
        </span>
        <span className={`font-semibold ${textColors[result.label]}`}>
          {lang === 'kn' ? labelKn[result.label] : result.label} ({result.score}/5)
        </span>
      </div>

      <div className="grid grid-cols-5 gap-1">
        {[1, 2, 3, 4, 5].map((step) => (
          <div
            key={step}
            className={`h-1.5 rounded-full transition-colors ${
              step <= result.score ? barColors[result.label] : 'bg-slate-200 dark:bg-slate-700'
            }`}
          />
        ))}
      </div>

      <div className="grid grid-cols-2 gap-x-2 gap-y-1">
        {rules.map((rule) => (
          <div
            key={rule.label}
            className={`flex items-center gap-1 text-[11px] ${
              rule.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {rule.ok ? <Check className="w-3 h-3 shrink-0" /> : <X className="w-3 h-3 shrink-0 text-slate-400" />}
            <span>{rule.label}</span>
          </div>
        ))}
      </div>

      {showMatchCheck && (
        <div
          className={`pt-1.5 border-t border-slate-200 dark:border-slate-700 flex items-center gap-1.5 text-[11px] font-medium ${
            passwordsMatch ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
          }`}
        >
          {passwordsMatch ? <Check className="w-3.5 h-3.5 shrink-0" /> : <X className="w-3.5 h-3.5 shrink-0" />}
          <span>
            {passwordsMatch
              ? tr(lang, 'Passwords match', 'ಪಾಸ್‌ವರ್ಡ್‌ಗಳು ಹೊಂದಿಕೆಯಾಗುತ್ತವೆ')
              : tr(lang, 'Passwords do not match', 'ಪಾಸ್‌ವರ್ಡ್‌ಗಳು ಹೊಂದಿಕೆಯಾಗುತ್ತಿಲ್ಲ')}
          </span>
        </div>
      )}
    </div>
  );
};
