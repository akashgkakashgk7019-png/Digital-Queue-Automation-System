import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Briefcase,
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  Landmark,
  Loader2,
  Lock,
  LogIn,
  Mail,
  Monitor,
  Shield,
  Trash2,
  Upload,
  User,
  UserPlus,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { localizedName, t, tr, translateError, translateServerMessage, translateStatus } from '../i18n/translations.ts';
import { ApiError, apiFetch, uploadFormDataWithProgress } from '../lib/api.ts';
import { evaluatePasswordStrength, validateEmailAddress } from '../lib/passwordPolicy.ts';
import { PasswordStrengthMeter } from '../components/PasswordStrengthMeter.tsx';
import { PortalPublicHeader, type PublicModalKind } from '../components/PortalPublicHeader.tsx';
import { PortalPublicFooter } from '../components/PortalPublicFooter.tsx';
import { PortalInfoModal } from '../components/PortalInfoModal.tsx';
import { PortalBackButton } from '../components/PortalBackButton.tsx';
import {
  SearchableLocationSelect,
  buildLocationSearchText,
} from '../components/SearchableLocationSelect.tsx';
import type { UserRole } from '../types/index.ts';
import vidhanaSoudhaHeroImg from '../assets/images/vidhana_soudha_hero_1796813470348.jpg';

const REMEMBER_ID_KEY = 'ka_portal_remember_id';
const CONFIGURED_HELPLINE = '1800-425-0000';

type AuthMode = 'login' | 'register' | 'reset' | 'bootstrap';

export const LoginPage: React.FC<{
  onOpenLiveDisplay: () => void;
  onOpenKiosk?: () => void;
}> = ({ onOpenLiveDisplay, onOpenKiosk }) => {
  const {
    lang,
    setLang,
    referenceData,
    referenceDataError,
    refreshReferenceData,
    loginWithCredentials,
    registerCitizen,
    registerEmployee,
    registerAdmin,
    claimInitialAdmin,
  } = useAuth();

  const [mode, setMode] = useState<AuthMode>('login');
  const [loginRole, setLoginRole] = useState<UserRole>('citizen');
  const [registerRole, setRegisterRole] = useState<UserRole>('citizen');
  const [needsBootstrap, setNeedsBootstrap] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  // Header/Hero modal state (no extra sections cluttering the single webpage)
  const [activeModal, setActiveModal] = useState<PublicModalKind>(null);
  const [modalDeptId, setModalDeptId] = useState<number | null>(null);

  const identifierInputRef = useRef<HTMLInputElement | null>(null);

  // Login state
  const [identifier, setIdentifier] = useState(() => {
    try {
      return window.localStorage.getItem(REMEMBER_ID_KEY) || '';
    } catch {
      return '';
    }
  });
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberEmail, setRememberEmail] = useState(() => {
    try {
      return Boolean(window.localStorage.getItem(REMEMBER_ID_KEY));
    } catch {
      return false;
    }
  });

  // Citizen Registration state
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regMobile, setRegMobile] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [regDistrictId, setRegDistrictId] = useState<string>('');
  const [regTalukId, setRegTalukId] = useState<string>('');
  const [regAddress, setRegAddress] = useState('');
  const [regWard, setRegWard] = useState('');
  const [regPhotoDoc, setRegPhotoDoc] = useState<{
    uploadToken: string;
    originalName: string;
    imageWidth: number | null;
    imageHeight: number | null;
    verificationStatus: string;
    verificationReason: string | null;
    fileSha256Short: string;
  } | null>(null);
  const [regPhotoStatus, setRegPhotoStatus] = useState<'idle' | 'pending' | 'verified' | 'rejected' | 'duplicate_detected'>('idle');
  const [regPhotoMessage, setRegPhotoMessage] = useState<string | null>(null);
  const [regPhotoUploading, setRegPhotoUploading] = useState(false);
  const regPhotoInFlightRef = useRef(false);

  // Municipal Officer Registration state
  const [empName, setEmpName] = useState('');
  const [empCode, setEmpCode] = useState('');
  const [empEmail, setEmpEmail] = useState('');
  const [empMobile, setEmpMobile] = useState('');
  const [empDeptId, setEmpDeptId] = useState<string>('');
  const [empOfficeId, setEmpOfficeId] = useState<string>('');
  const [empCounter, setEmpCounter] = useState('Counter 1');
  const [empDesignation, setEmpDesignation] = useState('');
  const [empPassword, setEmpPassword] = useState('');
  const [empConfirmPassword, setEmpConfirmPassword] = useState('');

  // Administrator Registration state (manages all departments in assigned Municipal Office)
  const [admName, setAdmName] = useState('');
  const [admCode, setAdmCode] = useState('');
  const [admEmail, setAdmEmail] = useState('');
  const [admMobile, setAdmMobile] = useState('');
  const [admOfficeId, setAdmOfficeId] = useState<string>('');
  const [admPassword, setAdmPassword] = useState('');
  const [admConfirmPassword, setAdmConfirmPassword] = useState('');

  const [showRegPassword, setShowRegPassword] = useState(false);

  // First-Run Bootstrap Admin state
  const [bootName, setBootName] = useState('State Municipal Administrator');
  const [bootEmail, setBootEmail] = useState('');
  const [bootMobile, setBootMobile] = useState('');
  const [bootPassword, setBootPassword] = useState('');
  const [createDemos, setCreateDemos] = useState(false);

  // Password Reset state
  const [resetIdentifier, setResetIdentifier] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetConfirmPassword, setResetConfirmPassword] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [resetStep, setResetStep] = useState<'request' | 'confirm'>('request');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ needsAdminBootstrap: boolean }>('/api/auth/bootstrap-status')
      .then((res) => {
        setNeedsBootstrap(res.needsAdminBootstrap);
      })
      .catch(() => {});
  }, []);

  const filteredTaluks = useMemo(() => {
    if (!referenceData || !regDistrictId) return [];
    return referenceData.taluks.filter((tk) => tk.districtId === Number(regDistrictId));
  }, [referenceData, regDistrictId]);

  const verifiedSupportEmail = useMemo(() => {
    const firstOfficeEmail = referenceData?.offices?.find((o) => o.contactEmail)?.contactEmail;
    return firstOfficeEmail || 'helpdesk-dvg@karnataka-municipal.example';
  }, [referenceData]);

  const clearFeedback = () => {
    setError(null);
    setInfo(null);
  };

  const focusSignIn = (role?: UserRole) => {
    clearFeedback();
    setMode('login');
    if (role) setLoginRole(role);
    setTimeout(() => {
      identifierInputRef.current?.focus();
    }, 60);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    setLoading(true);
    try {
      try {
        if (rememberEmail && identifier.trim()) {
          window.localStorage.setItem(REMEMBER_ID_KEY, identifier.trim());
        } else {
          window.localStorage.removeItem(REMEMBER_ID_KEY);
        }
      } catch {
        // ignore storage errors
      }
      await loginWithCredentials(identifier.trim(), password, loginRole);
    } catch (err: unknown) {
      setError(translateError(lang, err, 'Sign-in failed.', 'ಲಾಗಿನ್ ವಿಫಲವಾಗಿದೆ.'));
    } finally {
      setLoading(false);
    }
  };

  const normalizeMobileInput = (raw: string) => {
    const digits = raw.replace(/[\s\-()+]/g, '');
    if (/^91[6-9]\d{9}$/.test(digits)) return digits.slice(2);
    if (/^0[6-9]\d{9}$/.test(digits)) return digits.slice(1);
    return digits;
  };

  const handleRegisterCitizen = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();

    const emailCheck = validateEmailAddress(regEmail, lang);
    if (!emailCheck.valid) {
      setError(emailCheck.error);
      return;
    }

    const strength = evaluatePasswordStrength(regPassword, lang);
    if (!strength.valid) {
      setError(strength.error);
      return;
    }

    if (regPassword !== regConfirmPassword) {
      setError(
        tr(
          lang,
          'Password and confirm password do not match.',
          'ಪಾಸ್‌ವರ್ಡ್ ಮತ್ತು ದೃಢೀಕರಣ ಪಾಸ್‌ವರ್ಡ್ ಹೊಂದಿಕೆಯಾಗುತ್ತಿಲ್ಲ.'
        )
      );
      return;
    }

    let cleanMobile: string | undefined = undefined;
    if (regMobile.trim()) {
      const normalized = normalizeMobileInput(regMobile);
      if (!/^[6-9]\d{9}$/.test(normalized)) {
        setError(
          tr(
            lang,
            'Enter a valid 10-digit Indian mobile number.',
            'ಮಾನ್ಯವಾದ 10-ಅಂಕಿಯ ಭಾರತೀಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯನ್ನು ನಮೂದಿಸಿ.'
          )
        );
        return;
      }
      cleanMobile = normalized;
    }

    if (regPhotoUploading || regPhotoStatus === 'pending') {
      setError(
        tr(
          lang,
          'Please wait until your citizen identity photo verification completes before registering.',
          'ನೋಂದಣಿ ಮಾಡುವ ಮೊದಲು ನಿಮ್ಮ ನಾಗರಿಕ ಗುರುತಿನ ಫೋಟೋ ಪರಿಶೀಲನೆ ಪೂರ್ಣಗೊಳ್ಳುವವರೆಗೆ ದಯವಿಟ್ಟು ಕಾಯಿರಿ.'
        )
      );
      return;
    }

    if (!regPhotoDoc || regPhotoStatus !== 'verified') {
      setError(
        regPhotoMessage ||
          tr(
            lang,
            'Please upload and verify a valid citizen identity photo (JPG, PNG, or WebP) before registering.',
            'ನೋಂದಣಿ ಮಾಡುವ ಮೊದಲು ಮಾನ್ಯವಾದ ನಾಗರಿಕ ಗುರುತಿನ ಫೋಟೋ (JPG, PNG, ಅಥವಾ WebP) ಅಪ್‌ಲೋಡ್ ಮಾಡಿ ಪರಿಶೀಲಿಸಿ.'
          )
      );
      return;
    }

    setLoading(true);
    try {
      await registerCitizen({
        fullName: regName.trim(),
        email: emailCheck.normalized,
        mobile: cleanMobile,
        password: regPassword,
        confirmPassword: regConfirmPassword,
        districtId: regDistrictId ? Number(regDistrictId) : undefined,
        talukId: regTalukId ? Number(regTalukId) : undefined,
        address: regAddress.trim() || undefined,
        wardNumber: regWard.trim() || undefined,
        languagePref: lang,
        registrationPhotoToken: regPhotoDoc.uploadToken,
        requireRegistrationPhoto: true,
      });
    } catch (err: unknown) {
      setError(translateError(lang, err, 'Registration failed.', 'ನೋಂದಣಿ ವಿಫಲವಾಗಿದೆ.'));
    } finally {
      setLoading(false);
    }
  };

  const handleUploadRegPhoto = async (file: File) => {
    if (regPhotoInFlightRef.current || regPhotoUploading) return;
    regPhotoInFlightRef.current = true;
    setRegPhotoUploading(true);
    setRegPhotoStatus('pending');
    setRegPhotoMessage(
      tr(lang, 'Verifying photo readability, format, and duplicate checks...', 'ಫೋಟೋ ಗುಣಮಟ್ಟ, ಫಾರ್ಮ್ಯಾಟ್ ಮತ್ತು ನಕಲಿ ಪರಿಶೀಲನೆ ನಡೆಯುತ್ತಿದೆ...')
    );
    setError(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await uploadFormDataWithProgress<{
        verificationStatus: string;
        document: {
          uploadToken: string;
          originalName: string;
          imageWidth: number | null;
          imageHeight: number | null;
          verificationStatus: string;
          verificationReason: string | null;
          fileSha256Short: string;
        };
      }>('/api/auth/register/verify-photo', fd, null);

      // If citizen had a previous verified unlinked photo, remove the old one safely after the new one succeeded
      if (regPhotoDoc?.uploadToken && regPhotoDoc.uploadToken !== res.document.uploadToken) {
        apiFetch(`/api/auth/register/verify-photo/${encodeURIComponent(regPhotoDoc.uploadToken)}`, {
          method: 'DELETE',
        }).catch(() => {});
      }

      setRegPhotoDoc(res.document);
      setRegPhotoStatus('verified');
      setRegPhotoMessage(
        res.document.verificationReason ||
          tr(lang, 'Identity photo verified and ready for registration.', 'ಗುರುತಿನ ಫೋಟೋ ಪರಿಶೀಲಿಸಲಾಗಿದೆ ಮತ್ತು ನೋಂದಣಿಗೆ ಸಿದ್ಧವಾಗಿದೆ.')
      );
    } catch (err: unknown) {
      const apiErr = err instanceof ApiError ? err : null;
      const serverStatus =
        apiErr?.data && typeof apiErr.data.verificationStatus === 'string'
          ? apiErr.data.verificationStatus
          : apiErr?.status === 409
            ? 'duplicate_detected'
            : 'rejected';
      const msg = translateError(
        lang,
        err,
        'Photo verification failed.',
        'ಫೋಟೋ ಪರಿಶೀಲನೆ ವಿಫಲವಾಗಿದೆ.'
      );
      setRegPhotoStatus(serverStatus === 'duplicate_detected' ? 'duplicate_detected' : 'rejected');
      setRegPhotoMessage(msg);
      setError(msg);
    } finally {
      regPhotoInFlightRef.current = false;
      setRegPhotoUploading(false);
    }
  };

  const handleRemoveRegPhoto = async () => {
    if (!regPhotoDoc?.uploadToken || regPhotoUploading) return;
    const oldToken = regPhotoDoc.uploadToken;
    setRegPhotoDoc(null);
    setRegPhotoStatus('idle');
    setRegPhotoMessage(null);
    try {
      await apiFetch(`/api/auth/register/verify-photo/${encodeURIComponent(oldToken)}`, {
        method: 'DELETE',
      });
    } catch {
      // Ignore cleanup errors
    }
  };

  const handleRegisterEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    if (empPassword !== empConfirmPassword) {
      setError(
        tr(
          lang,
          'Password and confirm password do not match.',
          'ಪಾಸ್‌ವರ್ಡ್ ಮತ್ತು ದೃಢೀಕರಣ ಪಾಸ್‌ವರ್ಡ್ ಹೊಂದಿಕೆಯಾಗುತ್ತಿಲ್ಲ.'
        )
      );
      return;
    }
    const cleanMobile = normalizeMobileInput(empMobile);
    if (!/^[6-9]\d{9}$/.test(cleanMobile)) {
      setError(
        tr(
          lang,
          'Enter a valid 10-digit Indian mobile number.',
          'ಮಾನ್ಯವಾದ 10-ಅಂಕಿಯ ಭಾರತೀಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯನ್ನು ನಮೂದಿಸಿ.'
        )
      );
      return;
    }
    setLoading(true);
    try {
      const res = await registerEmployee({
        fullName: empName.trim(),
        employeeCode: empCode.trim(),
        email: empEmail.trim(),
        mobile: cleanMobile,
        password: empPassword,
        confirmPassword: empConfirmPassword,
        departmentId: Number(empDeptId),
        officeId: Number(empOfficeId),
        counterNumber: empCounter.trim(),
        designation: empDesignation.trim(),
        languagePref: lang,
      });
      setInfo(translateServerMessage(lang, res.message));
      setEmpName('');
      setEmpCode('');
      setEmpEmail('');
      setEmpMobile('');
      setEmpDesignation('');
      setEmpPassword('');
      setEmpConfirmPassword('');
    } catch (err: unknown) {
      setError(
        translateError(
          lang,
          err,
          'Municipal Officer registration failed.',
          'ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ ನೋಂದಣಿ ವಿಫಲವಾಗಿದೆ.'
        )
      );
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    if (admPassword !== admConfirmPassword) {
      setError(
        tr(
          lang,
          'Password and confirm password do not match.',
          'ಪಾಸ್‌ವರ್ಡ್ ಮತ್ತು ದೃಢೀಕರಣ ಪಾಸ್‌ವರ್ಡ್ ಹೊಂದಿಕೆಯಾಗುತ್ತಿಲ್ಲ.'
        )
      );
      return;
    }
    const cleanMobile = normalizeMobileInput(admMobile);
    if (!/^[6-9]\d{9}$/.test(cleanMobile)) {
      setError(
        tr(
          lang,
          'Enter a valid 10-digit Indian mobile number.',
          'ಮಾನ್ಯವಾದ 10-ಅಂಕಿಯ ಭಾರತೀಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯನ್ನು ನಮೂದಿಸಿ.'
        )
      );
      return;
    }
    setLoading(true);
    try {
      const res = await registerAdmin({
        fullName: admName.trim(),
        adminCode: admCode.trim(),
        email: admEmail.trim(),
        mobile: cleanMobile,
        password: admPassword,
        confirmPassword: admConfirmPassword,
        officeId: Number(admOfficeId),
        languagePref: lang,
      });
      setInfo(translateServerMessage(lang, res.message));
      setAdmName('');
      setAdmCode('');
      setAdmEmail('');
      setAdmMobile('');
      setAdmPassword('');
      setAdmConfirmPassword('');
    } catch (err: unknown) {
      setError(
        translateError(lang, err, 'Admin registration failed.', 'ಆಡಳಿತಾಧಿಕಾರಿ ನೋಂದಣಿ ವಿಫಲವಾಗಿದೆ.')
      );
    } finally {
      setLoading(false);
    }
  };

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    setLoading(true);
    try {
      await claimInitialAdmin({
        fullName: bootName,
        email: bootEmail,
        mobile: bootMobile,
        password: bootPassword,
        createDemoAccounts: createDemos,
      });
    } catch (err: unknown) {
      setError(
        translateError(
          lang,
          err,
          'Administrator setup failed.',
          'ಆಡಳಿತಾಧಿಕಾರಿ ಸೆಟಪ್ ವಿಫಲವಾಗಿದೆ.'
        )
      );
    } finally {
      setLoading(false);
    }
  };

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    setLoading(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: { identifier: resetIdentifier },
      });
      setInfo(translateServerMessage(lang, res.message));
      setResetStep('confirm');
    } catch (err: unknown) {
      setError(
        translateError(
          lang,
          err,
          'Could not process password reset.',
          'ಪಾಸ್‌ವರ್ಡ್ ಮರುಹೊಂದಿಸುವಿಕೆಯನ್ನು ಪ್ರಕ್ರಿಯೆಗೊಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'
        )
      );
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    const strength = evaluatePasswordStrength(resetNewPassword, lang);
    if (!strength.valid) {
      setError(strength.error);
      return;
    }
    if (resetNewPassword !== resetConfirmPassword) {
      setError(
        tr(
          lang,
          'New password and confirm password do not match.',
          'ಹೊಸ ಪಾಸ್‌ವರ್ಡ್ ಮತ್ತು ದೃಢೀಕರಣ ಪಾಸ್‌ವರ್ಡ್ ಹೊಂದಿಕೆಯಾಗುತ್ತಿಲ್ಲ.'
        )
      );
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: {
          identifier: resetIdentifier,
          resetCode,
          newPassword: resetNewPassword,
          confirmPassword: resetConfirmPassword,
        },
      });
      setInfo(translateServerMessage(lang, res.message));
      setResetCode('');
      setResetNewPassword('');
      setResetConfirmPassword('');
      setMode('login');
      setIdentifier(resetIdentifier);
    } catch (err: unknown) {
      setError(translateError(lang, err, 'Reset failed.', 'ಪಾಸ್‌ವರ್ಡ್ ಮರುಹೊಂದಿಸುವಿಕೆ ವಿಫಲವಾಗಿದೆ.'));
    } finally {
      setLoading(false);
    }
  };

  const loginIdentifierPlaceholder =
    loginRole === 'admin'
      ? tr(lang, 'Email Address or Admin ID', 'ಇಮೇಲ್ ವಿಳಾಸ ಅಥವಾ ಆಡಳಿತಾಧಿಕಾರಿ ಐಡಿ')
      : loginRole === 'employee'
        ? tr(lang, 'Email Address or Officer ID', 'ಇಮೇಲ್ ವಿಳಾಸ ಅಥವಾ ಅಧಿಕಾರಿ ಐಡಿ')
        : tr(lang, 'Email Address', 'ಇಮೇಲ್ ವಿಳಾಸ');

  const roleOptions: ReadonlyArray<{
    id: UserRole;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'citizen', label: tr(lang, 'Citizen', 'ನಾಗರಿಕರು'), icon: User },
    { id: 'employee', label: tr(lang, 'Municipal Officer', 'ನಗರ ಪಾಲಿಕೆ ಅಧಿಕಾರಿ'), icon: Landmark },
    { id: 'admin', label: tr(lang, 'Administrator', 'ಆಡಳಿತಾಧಿಕಾರಿ'), icon: Shield },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#06265B] text-slate-900">
      {/* 1. PREMIUM KARNATAKA GOVERNMENT HEADER */}
      <PortalPublicHeader
        lang={lang}
        onChangeLang={setLang}
        referenceData={referenceData}
        activeSection={activeModal || 'home'}
        onSelectHome={() => {
          setActiveModal(null);
          setModalDeptId(null);
        }}
        onOpenModal={(kind, deptId) => {
          setModalDeptId(deptId ?? null);
          setActiveModal(kind);
        }}
        onOpenLiveDisplay={onOpenLiveDisplay}
      />

      {/* 2. SINGLE-PAGE HERO + OFFICIAL PORTAL SIGN IN */}
      <main className="relative flex-1 flex flex-col justify-between bg-gradient-to-b from-[#7EC4F8] via-[#A9DAFC] to-[#87C9F6] overflow-hidden">
        {/* Realistic Vidhana Soudha, Bengaluru Hero Photograph — crisp and unobstructed */}
        {!heroImgFailed ? (
          <img
            src={vidhanaSoudhaHeroImg}
            alt={tr(
              lang,
              'Vidhana Soudha, Bengaluru — Government of Karnataka',
              'ವಿಧಾನ ಸೌಧ, ಬೆಂಗಳೂರು — ಕರ್ನಾಟಕ ಸರ್ಕಾರ'
            )}
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-[58%_46%] contrast-[1.04] saturate-[1.06] select-none pointer-events-none"
          />
        ) : (
          <div
            className="absolute inset-0 bg-gradient-to-br from-[#62B5F4] via-[#B4DFFB] to-[#168B50]/35"
            aria-hidden="true"
          />
        )}

        {/* Hero Two-Column Content Grid: Left Identity + Right Official Portal Sign In */}
        <div className="relative z-10 flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 pt-8 pb-20 lg:pt-10 lg:pb-24 flex items-center">
          <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-6 items-center">
            {/* LEFT SIDE: Vidhana Soudha Civic Identity & Hero Copy */}
            <section className="lg:col-span-7 xl:col-span-7 space-y-5 max-w-[530px]">
              {/* Clean City... Green Karnataka... Calligraphic Civic Emblem */}
              <div className="inline-block">
                <p
                  className="text-[25px] sm:text-[29px] font-bold italic leading-[1.12] text-[#041E4A] tracking-tight [text-shadow:0_1px_12px_rgba(255,255,255,0.95),0_0_4px_rgba(255,255,255,0.92)]"
                  style={{ fontFamily: 'Georgia, "Times New Roman", serif' }}
                >
                  {tr(lang, 'Clean City...', 'ಸ್ವಚ್ಛ ನಗರ...')}
                  <span className="block pl-2">
                    {tr(lang, 'Green Karnataka...', 'ಹಸಿರು ಕರ್ನಾಟಕ...')}
                  </span>
                </p>
                <svg
                  viewBox="0 0 220 26"
                  className="w-44 sm:w-52 h-6 -mt-0.5 ml-3"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M6 21 C 52 5, 132 1, 208 6 C 144 9, 82 15, 32 23 C 20 24, 10 23, 6 21 Z"
                    fill="url(#kaGreenLeaf)"
                  />
                  <defs>
                    <linearGradient id="kaGreenLeaf" x1="6" y1="21" x2="208" y2="6" gradientUnits="userSpaceOnUse">
                      <stop stopColor="#168B50" />
                      <stop offset="0.6" stopColor="#2FB35D" />
                      <stop offset="1" stopColor="#72D064" />
                    </linearGradient>
                  </defs>
                </svg>
              </div>

              {/* Hero Display Headline */}
              <h1
                className="font-extrabold tracking-tight leading-[1.04] text-balance [text-shadow:0_2px_14px_rgba(255,255,255,0.96),0_1px_3px_rgba(255,255,255,0.98)]"
                style={{ fontSize: 'clamp(2.45rem, 4.25vw, 3.8rem)' }}
              >
                <span className="block text-[#041E4A]">
                  {tr(lang, 'Digital Queue', 'ಡಿಜಿಟಲ್ ಸರತಿ')}
                </span>
                <span className="block text-[#0047CC]">
                  {tr(lang, 'Automation System', 'ಸ್ವಯಂಚಾಲಿತ ವ್ಯವಸ್ಥೆ')}
                </span>
              </h1>

              {/* Karnataka Gold Subtitle Ribbon */}
              <div className="inline-block rounded-2xl bg-gradient-to-r from-[#FFDF2B] via-[#FFE655] to-[#FFF08C]/95 px-5 py-3 shadow-[0_8px_22px_rgba(4,30,74,0.18)] border border-[#FFD028]/60">
                <p className="text-[15.5px] sm:text-[17.5px] font-extrabold text-[#041E4A] leading-snug tracking-[-0.01em]">
                  {tr(
                    lang,
                    'Smart Municipal Corporation Citizen Service & Civic Redressal Portal',
                    'ಸ್ಮಾರ್ಟ್ ನಗರ ಪಾಲಿಕೆ ನಾಗರಿಕ ಸೇವೆ ಮತ್ತು ದೂರು ಪರಿಹಾರ ಪೋರ್ಟಲ್'
                  )}
                </p>
              </div>

              {/* Description */}
              <p className="text-[16px] sm:text-[17.5px] font-extrabold text-[#041E4A] leading-[1.45] tracking-[-0.01em] max-w-[465px] [text-shadow:0_0_14px_rgba(255,255,255,1),0_1px_6px_rgba(255,255,255,0.98),0_0_2px_rgba(255,255,255,1)]">
                {tr(
                  lang,
                  'Book your token online, verify documents, track your queue in real-time and raise civic complaints easily.',
                  'ನಿಮ್ಮ ಟೋಕನ್ ಅನ್ನು ಆನ್‌ಲೈನ್‌ನಲ್ಲಿ ಕಾಯ್ದಿರಿಸಿ, ದಾಖಲೆಗಳನ್ನು ಪರಿಶೀಲಿಸಿ, ನಿಮ್ಮ ಸರತಿಯನ್ನು ನೇರವಾಗಿ ಟ್ರ್ಯಾಕ್ ಮಾಡಿ ಮತ್ತು ನಾಗರಿಕ ದೂರುಗಳನ್ನು ಸುಲಭವಾಗಿ ಸಲ್ಲಿಸಿ.'
                )}
              </p>

              {/* Explore Services Primary CTA */}
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setModalDeptId(null);
                    setActiveModal('services');
                  }}
                  className="inline-flex items-center gap-3 px-7 py-3.5 rounded-full bg-gradient-to-r from-[#041E4A] via-[#093A8A] to-[#041E4A] hover:from-[#0756C8] hover:to-[#041E4A] text-white text-[15.5px] font-extrabold tracking-wide border border-sky-200/45 shadow-[0_12px_28px_rgba(4,30,74,0.38)] transition-all duration-150 hover:-translate-y-0.5 cursor-pointer"
                >
                  <span>{tr(lang, 'Explore Services', 'ಸೇವೆಗಳನ್ನು ವೀಕ್ಷಿಸಿ')}</span>
                  <ArrowRight className="w-4 h-4 shrink-0 stroke-[2.5]" />
                </button>
              </div>
            </section>

            {/* RIGHT SIDE: TRANSPARENT OFFICIAL PORTAL SIGN IN OVER VIDHANA SOUDHA */}
            <section className="lg:col-span-5 xl:col-span-5 flex justify-center lg:justify-end">
              <div className="relative w-full max-w-[442px] pt-9">
                <div
                  className={
                    mode === 'login'
                      ? 'relative bg-gradient-to-b from-[#66B2F7]/50 via-white/45 to-white/62 backdrop-blur-[10px] rounded-[24px] border border-white/80 shadow-[0_18px_46px_rgba(4,30,74,0.28)] overflow-visible'
                      : 'relative bg-white/95 backdrop-blur-md rounded-[26px] shadow-[0_24px_58px_rgba(6,38,91,0.28)] border border-white/90 overflow-visible pt-4'
                  }
                >
                  {/* Subtle Top Karnataka Gold Edge Accent on Transparent Login Panel */}
                  {mode === 'login' && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute top-0 inset-x-6 h-[2.5px] rounded-full bg-gradient-to-r from-transparent via-[#FFD028] to-transparent"
                    />
                  )}

                  {/* Centered Overlapping Deep Navy Emblem Circle */}
                  <div className={`relative z-10 flex justify-center ${mode === 'login' ? '-mt-9 mb-2.5' : 'mb-3'}`}>
                    <div className="w-[74px] h-[74px] rounded-full bg-gradient-to-b from-[#0A47B5] to-[#041E4A] text-white flex items-center justify-center shadow-[0_10px_24px_rgba(4,30,74,0.4)] ring-[3px] ring-white">
                      <Users className="w-9 h-9" />
                    </div>
                  </div>

                  {/* Card Inner Content */}
                  <div className={mode === 'login' ? 'px-5 sm:px-6 pb-5 pt-0.5' : 'px-6 sm:px-7 pb-6 pt-1'}>
                    {needsBootstrap && mode !== 'bootstrap' && (
                      <div className="mb-4 p-3 rounded-xl bg-amber-50/95 backdrop-blur-sm border border-amber-200 flex items-center justify-between gap-2 shadow-sm">
                        <p className="text-xs font-bold text-amber-900">
                          {tr(lang, 'Initial Administrator setup required.', 'ಪ್ರಾರಂಭಿಕ ಆಡಳಿತಾಧಿಕಾರಿ ಸೆಟಪ್ ಅಗತ್ಯವಿದೆ.')}
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            clearFeedback();
                            setMode('bootstrap');
                          }}
                          className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shrink-0 cursor-pointer"
                        >
                          {tr(lang, 'Setup', 'ಸೆಟಪ್')}
                        </button>
                      </div>
                    )}

                    {error && (
                      <div
                        role="alert"
                        className="mb-4 p-3 rounded-xl bg-red-50/95 backdrop-blur-sm border border-red-200 text-xs font-semibold text-red-700 shadow-sm"
                      >
                        {error}
                      </div>
                    )}
                    {info && (
                      <div className="mb-4 p-3 rounded-xl bg-emerald-50/95 backdrop-blur-sm border border-emerald-200 text-xs font-semibold text-emerald-800 shadow-sm">
                        {info}
                      </div>
                    )}

                    {/* MODE 1: OFFICIAL PORTAL SIGN IN (DEFAULT VIEW) */}
                    {mode === 'login' && (
                      <form onSubmit={handleLogin} className="space-y-3.5">
                        <div className="text-center">
                          <h2 className="text-[26px] sm:text-[29px] font-extrabold text-[#041E4A] tracking-tight [text-shadow:0_1px_10px_rgba(255,255,255,0.92),0_0_2px_rgba(255,255,255,0.9)]">
                            {tr(lang, 'Official Portal Sign In', 'ಅಧಿಕೃತ ಪೋರ್ಟಲ್ ಲಾಗಿನ್')}
                          </h2>
                          <p className="mt-1 text-[15px] font-extrabold text-[#041E4A] leading-snug max-w-[360px] mx-auto [text-shadow:0_1px_8px_rgba(255,255,255,0.96),0_0_2px_rgba(255,255,255,0.92)]">
                            {tr(
                              lang,
                              'Select your account role to sign in securely to your authorized municipal dashboard.',
                              'ನಿಮ್ಮ ಅಧಿಕೃತ ನಗರ ಪಾಲಿಕೆ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್‌ಗೆ ಸುರಕ್ಷಿತವಾಗಿ ಲಾಗಿನ್ ಆಗಲು ನಿಮ್ಮ ಖಾತೆಯ ಪಾತ್ರವನ್ನು ಆಯ್ಕೆಮಾಡಿ.'
                            )}
                          </p>
                        </div>

                        {/* 3-Role Selector Buttons */}
                        <div className="grid grid-cols-3 gap-2.5 pt-0.5">
                          {roleOptions.map((r) => {
                            const Icon = r.icon;
                            const active = loginRole === r.id;
                            return (
                              <button
                                key={r.id}
                                type="button"
                                onClick={() => {
                                  clearFeedback();
                                  setLoginRole(r.id);
                                }}
                                aria-pressed={active}
                                className={`flex flex-col items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl text-[14px] font-extrabold transition-all duration-150 cursor-pointer ${
                                  active
                                    ? 'bg-gradient-to-b from-[#0756C8] to-[#041E4A] text-white border-2 border-[#FFD028] shadow-[0_8px_20px_rgba(4,30,74,0.36)]'
                                    : 'bg-white/95 text-[#041E4A] border border-white shadow-[0_6px_16px_rgba(4,30,74,0.16)] hover:bg-white'
                                }`}
                              >
                                <Icon className={`w-4 h-4 shrink-0 stroke-[2.25] ${active ? 'text-white' : 'text-[#041E4A]'}`} />
                                <span className="leading-tight text-center truncate max-w-full">
                                  {r.label}
                                </span>
                              </button>
                            );
                          })}
                        </div>

                        {/* Email Address / Official ID Input */}
                        <div className="relative">
                          <label htmlFor="portal-login-identifier" className="sr-only">
                            {loginIdentifierPlaceholder}
                          </label>
                          <Mail className="w-4 h-4 text-[#041E4A] stroke-[2.25] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none z-10" />
                          <input
                            ref={identifierInputRef}
                            id="portal-login-identifier"
                            type="text"
                            required
                            autoComplete="username"
                            value={identifier}
                            onChange={(e) => setIdentifier(e.target.value)}
                            placeholder={loginIdentifierPlaceholder}
                            className="w-full pl-11 pr-4 py-2.5 text-[14.5px] rounded-full border border-slate-200/95 bg-white/95 text-[#041E4A] font-bold placeholder:text-[#041E4A]/80 placeholder:font-bold shadow-[0_4px_14px_rgba(4,30,74,0.12)] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0756C8] focus:border-[#0756C8] transition-all"
                          />
                        </div>

                        {/* Password Input with Show / Hide Toggle */}
                        <div className="relative">
                          <label htmlFor="portal-login-password" className="sr-only">
                            {tr(lang, 'Password', 'ಪಾಸ್‌ವರ್ಡ್')}
                          </label>
                          <Lock className="w-4 h-4 text-[#041E4A] stroke-[2.25] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none z-10" />
                          <input
                            id="portal-login-password"
                            type={showPassword ? 'text' : 'password'}
                            required
                            autoComplete="current-password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder={tr(lang, 'Password', 'ಪಾಸ್‌ವರ್ಡ್')}
                            className="w-full pl-11 pr-11 py-2.5 text-[14.5px] rounded-full border border-slate-200/95 bg-white/95 text-[#041E4A] font-bold placeholder:text-[#041E4A]/80 placeholder:font-bold shadow-[0_4px_14px_rgba(4,30,74,0.12)] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0756C8] focus:border-[#0756C8] transition-all"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((v) => !v)}
                            className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1 text-[#041E4A] hover:text-[#0047CC] cursor-pointer z-10"
                            aria-label={
                              showPassword
                                ? tr(lang, 'Hide password', 'ಪಾಸ್‌ವರ್ಡ್ ಮರೆಮಾಡಿ')
                                : tr(lang, 'Show password', 'ಪಾಸ್‌ವರ್ಡ್ ತೋರಿಸಿ')
                            }
                          >
                            {showPassword ? <EyeOff className="w-4 h-4 stroke-[2.25]" /> : <Eye className="w-4 h-4 stroke-[2.25]" />}
                          </button>
                        </div>

                        {/* Remember My ID / Email + Forgot Password? */}
                        <div className="flex items-center justify-between gap-2 text-[14.5px] px-0.5">
                          <label className="inline-flex items-center gap-2 text-[#041E4A] font-extrabold cursor-pointer select-none [text-shadow:0_1px_8px_rgba(255,255,255,0.98),0_0_2px_rgba(255,255,255,0.98)]">
                            <input
                              type="checkbox"
                              checked={rememberEmail}
                              onChange={(e) => setRememberEmail(e.target.checked)}
                              className="w-4 h-4 rounded border-[#041E4A]/40 accent-[#0047CC] text-[#0047CC] focus:ring-[#0756C8] shadow-xs"
                            />
                            <span>{tr(lang, 'Remember my ID / email', 'ನನ್ನ ಐಡಿ / ಇಮೇಲ್ ನೆನಪಿಡಿ')}</span>
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              clearFeedback();
                              setMode('reset');
                              setResetStep('request');
                              setResetIdentifier(identifier);
                            }}
                            className="font-extrabold text-[#0047CC] hover:text-[#041E4A] underline decoration-[#0047CC]/80 underline-offset-2 whitespace-nowrap cursor-pointer [text-shadow:0_1px_8px_rgba(255,255,255,0.98),0_0_2px_rgba(255,255,255,0.98)]"
                          >
                            {tr(lang, 'Forgot Password?', 'ಪಾಸ್‌ವರ್ಡ್ ಮರೆತಿರಾ?')}
                          </button>
                        </div>

                        {/* Sign In Button */}
                        <button
                          type="submit"
                          disabled={loading}
                          className="w-full py-3 px-4 rounded-full bg-gradient-to-r from-[#041E4A] via-[#0845A8] to-[#041E4A] hover:from-[#0756C8] hover:to-[#041E4A] text-white text-[17px] font-extrabold tracking-wide border border-sky-200/55 shadow-[0_10px_24px_rgba(4,30,74,0.4)] flex items-center justify-center gap-2 transition-all duration-150 disabled:opacity-60 cursor-pointer"
                        >
                          <LogIn className="w-4 h-4 shrink-0 stroke-[2.5]" />
                          <span>
                            {loading
                              ? tr(lang, 'Signing In...', 'ಲಾಗಿನ್ ಆಗುತ್ತಿದೆ...')
                              : tr(lang, 'Sign In', 'ಲಾಗಿನ್ ಆಗಿ')}
                          </span>
                        </button>

                        {/* Or Divider */}
                        <div className="flex items-center gap-3 px-1">
                          <span className="flex-1 h-px bg-[#041E4A]/35" aria-hidden="true" />
                          <span className="text-[14px] font-black text-[#041E4A] [text-shadow:0_1px_8px_rgba(255,255,255,0.98),0_0_2px_rgba(255,255,255,0.98)]">
                            {tr(lang, 'Or', 'ಅಥವಾ')}
                          </span>
                          <span className="flex-1 h-px bg-[#041E4A]/35" aria-hidden="true" />
                        </div>

                        {/* Open Live Queue Screen & Optional Walk-In Self-Service Kiosk */}
                        <div className={onOpenKiosk ? 'grid grid-cols-1 sm:grid-cols-2 gap-2' : ''}>
                          <button
                            type="button"
                            onClick={onOpenLiveDisplay}
                            className="w-full py-2.5 px-3.5 rounded-full border-[1.5px] border-[#0756C8]/80 bg-white/95 hover:bg-white text-[#041E4A] text-[15px] font-extrabold shadow-[0_6px_18px_rgba(4,30,74,0.16)] flex items-center justify-center gap-2 transition-all cursor-pointer"
                          >
                            <Monitor className="w-4 h-4 shrink-0 stroke-[2.25] text-[#041E4A]" />
                            <span>{tr(lang, 'Live Queue Screen', 'ಲೈವ್ ಸರತಿ ಪರದೆ')}</span>
                          </button>
                          {onOpenKiosk && (
                            <button
                              type="button"
                              onClick={onOpenKiosk}
                              className="w-full py-2.5 px-3.5 rounded-full border-[1.5px] border-[#041E4A]/70 bg-[#FFF8DB]/95 hover:bg-[#FFF2BA] text-[#041E4A] text-[15px] font-extrabold shadow-[0_6px_18px_rgba(4,30,74,0.16)] flex items-center justify-center gap-2 transition-all cursor-pointer"
                            >
                              <Landmark className="w-4 h-4 shrink-0 stroke-[2.25] text-[#041E4A]" />
                              <span>{tr(lang, 'Get Token at Office', 'ಕಚೇರಿಯಲ್ಲಿ ಟೋಕನ್ ಪಡೆಯಿರಿ')}</span>
                            </button>
                          )}
                        </div>

                        {/* Registration Link (keeps existing 3-role registration seamlessly accessible) */}
                        <div className="pt-0.5 text-center text-[15px] font-extrabold text-[#041E4A] [text-shadow:0_1px_8px_rgba(255,255,255,0.98),0_0_2px_rgba(255,255,255,0.98)]">
                          <span>{tr(lang, 'New to KA Municipal Queue?', 'ಹೊಸ ಬಳಕೆದಾರರೇ?')}{' '}</span>
                          <button
                            type="button"
                            onClick={() => {
                              clearFeedback();
                              setRegisterRole(loginRole);
                              setMode('register');
                            }}
                            className="font-black text-[#0047CC] hover:text-[#041E4A] underline decoration-[#0047CC]/80 underline-offset-2 cursor-pointer"
                          >
                            {tr(lang, 'Register Account', 'ಖಾತೆ ನೋಂದಾಯಿಸಿ')}
                          </button>
                        </div>
                      </form>
                    )}

                    {/* MODE 2: 3-ROLE REGISTRATION (CITIZEN / MUNICIPAL OFFICER / ADMINISTRATOR) */}
                    {mode === 'register' && (
                      <div className="space-y-3.5 max-h-[540px] overflow-y-auto pr-1">
                        <div className="flex items-center justify-between gap-2">
                          <PortalBackButton
                            lang={lang}
                            variant="subtle"
                            label={tr(lang, 'Back to Sign In', 'ಲಾಗಿನ್‌ಗೆ ಹಿಂತಿರುಗಿ')}
                            onClick={() => {
                              clearFeedback();
                              setMode('login');
                            }}
                          />
                          <span className="text-xs font-bold text-[#06265B]">
                            {tr(lang, 'New Account Registration', 'ಹೊಸ ಖಾತೆ ನೋಂದಣಿ')}
                          </span>
                        </div>

                        <div className="grid grid-cols-3 gap-2">
                          {roleOptions.map((r) => {
                            const Icon = r.icon;
                            const active = registerRole === r.id;
                            return (
                              <button
                                key={r.id}
                                type="button"
                                onClick={() => {
                                  clearFeedback();
                                  setRegisterRole(r.id);
                                }}
                                className={`flex flex-col items-center justify-center gap-1 py-2 px-1.5 rounded-xl text-[11px] font-bold transition-all cursor-pointer ${
                                  active
                                    ? 'bg-gradient-to-b from-[#0756C8] to-[#06265B] text-white border-2 border-[#FFC928]'
                                    : 'bg-[#EAF3FF] text-[#06265B] border border-[#D4E6FA] hover:bg-[#DCEBFE]'
                                }`}
                              >
                                <Icon className="w-3.5 h-3.5" />
                                <span className="truncate max-w-full">{r.label}</span>
                              </button>
                            );
                          })}
                        </div>

                        {referenceDataError && !referenceData && (
                          <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-2 text-xs text-amber-900">
                            <span>
                              {tr(lang, 'Could not load offices and districts.', 'ಕಚೇರಿ ಮತ್ತು ಜಿಲ್ಲೆಗಳನ್ನು ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.')}
                            </span>
                            <button
                              type="button"
                              onClick={refreshReferenceData}
                              className="px-2.5 py-1 rounded-lg bg-amber-700 text-white font-semibold shrink-0 cursor-pointer"
                            >
                              {tr(lang, 'Retry', 'ಮರುಪ್ರಯತ್ನಿಸಿ')}
                            </button>
                          </div>
                        )}

                        {/* CITIZEN REGISTRATION */}
                        {registerRole === 'citizen' && (
                          <form onSubmit={handleRegisterCitizen} className="space-y-2.5">
                            <div>
                              <label className="block text-[11.5px] font-semibold text-slate-700 mb-1">
                                {t(lang, 'fullName')} *
                              </label>
                              <input
                                type="text"
                                required
                                value={regName}
                                onChange={(e) => setRegName(e.target.value)}
                                placeholder={tr(lang, 'Enter full name', 'ಪೂರ್ಣ ಹೆಸರನ್ನು ನಮೂದಿಸಿ')}
                                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0756C8]"
                              />
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <div>
                                <label className="block text-[11.5px] font-semibold text-slate-700 mb-1">
                                  {tr(lang, 'Email Address *', 'ಇಮೇಲ್ ವಿಳಾಸ *')}
                                </label>
                                <input
                                  type="email"
                                  required
                                  value={regEmail}
                                  onChange={(e) => setRegEmail(e.target.value)}
                                  placeholder="name@example.com"
                                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0756C8]"
                                />
                              </div>
                              <div>
                                <label className="block text-[11.5px] font-semibold text-slate-700 mb-1">
                                  {tr(lang, 'Mobile (Optional)', 'ಮೊಬೈಲ್ (ಐಚ್ಛಿಕ)')}
                                </label>
                                <input
                                  type="tel"
                                  value={regMobile}
                                  onChange={(e) => setRegMobile(e.target.value)}
                                  placeholder={tr(lang, '10-digit mobile', '10 ಅಂಕಿಯ ಮೊಬೈಲ್')}
                                  className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0756C8]"
                                />
                              </div>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <div>
                                <label className="block text-[11.5px] font-semibold text-slate-700 mb-1">
                                  {t(lang, 'district')}
                                </label>
                                <SearchableLocationSelect
                                  kind="district"
                                  lang={lang}
                                  value={regDistrictId}
                                  onChange={(nextVal) => {
                                    setRegDistrictId(nextVal);
                                    setRegTalukId('');
                                  }}
                                  emptyOption={{ value: '', label: t(lang, 'selectDistrict') }}
                                  options={(referenceData?.districts || []).map((d) => ({
                                    value: String(d.id),
                                    label: localizedName(lang, d),
                                    searchText: buildLocationSearchText(d),
                                  }))}
                                  ariaLabel={t(lang, 'district')}
                                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white text-slate-900"
                                />
                              </div>
                              <div>
                                <label className="block text-[11.5px] font-semibold text-slate-700 mb-1">
                                  {t(lang, 'taluk')}
                                </label>
                                <SearchableLocationSelect
                                  kind="taluk"
                                  lang={lang}
                                  value={regTalukId}
                                  onChange={(nextVal) => setRegTalukId(nextVal)}
                                  disabled={!regDistrictId}
                                  emptyOption={{ value: '', label: t(lang, 'selectTaluk') }}
                                  options={filteredTaluks.map((tk) => ({
                                    value: String(tk.id),
                                    label: localizedName(lang, tk),
                                    searchText: buildLocationSearchText(tk),
                                  }))}
                                  ariaLabel={t(lang, 'taluk')}
                                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white text-slate-900 disabled:opacity-50"
                                />
                              </div>
                            </div>
                            <div className="grid grid-cols-3 gap-2.5">
                              <div className="col-span-2">
                                <label className="block text-[11.5px] font-semibold text-slate-700 mb-1">
                                  {t(lang, 'residentialAddress')}
                                </label>
                                <input
                                  type="text"
                                  value={regAddress}
                                  onChange={(e) => setRegAddress(e.target.value)}
                                  placeholder={tr(lang, 'Street / Locality', 'ಬೀದಿ / ಬಡಾವಣೆ')}
                                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                                />
                              </div>
                              <div>
                                <label className="block text-[11.5px] font-semibold text-slate-700 mb-1">
                                  {t(lang, 'wardNo')}
                                </label>
                                <input
                                  type="text"
                                  value={regWard}
                                  onChange={(e) => setRegWard(e.target.value)}
                                  placeholder={tr(lang, 'Ward', 'ವಾರ್ಡ್')}
                                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                                />
                              </div>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <div>
                                <label className="block text-[11.5px] font-semibold text-slate-700 mb-1">
                                  {tr(lang, 'Strong Password *', 'ಬಲವಾದ ಪಾಸ್‌ವರ್ಡ್ *')}
                                </label>
                                <div className="relative">
                                  <input
                                    type={showRegPassword ? 'text' : 'password'}
                                    required
                                    minLength={12}
                                    value={regPassword}
                                    onChange={(e) => setRegPassword(e.target.value)}
                                    placeholder={tr(lang, 'Min 12 chars (Aa1!)', 'ಕನಿಷ್ಠ 12 ಅಕ್ಷರಗಳು')}
                                    className="w-full px-3 py-2 pr-8 text-xs rounded-xl border border-slate-300 bg-white"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setShowRegPassword((v) => !v)}
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                                    aria-label={tr(lang, 'Toggle password visibility', 'ಪಾಸ್‌ವರ್ಡ್ ತೋರಿಸಿ/ಮರೆಮಾಡಿ')}
                                  >
                                    {showRegPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                                  </button>
                                </div>
                              </div>
                              <div>
                                <label className="block text-[11.5px] font-semibold text-slate-700 mb-1">
                                  {t(lang, 'confirmPassword')} *
                                </label>
                                <input
                                  type={showRegPassword ? 'text' : 'password'}
                                  required
                                  minLength={12}
                                  value={regConfirmPassword}
                                  onChange={(e) => setRegConfirmPassword(e.target.value)}
                                  placeholder={tr(lang, 'Re-enter password', 'ಪಾಸ್‌ವರ್ಡ್ ಮರು ನಮೂದಿಸಿ')}
                                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                                />
                              </div>
                            </div>
                            <PasswordStrengthMeter
                              password={regPassword}
                              confirmPassword={regConfirmPassword}
                              lang={lang}
                            />

                            {/* Citizen Identity Photo Verification & Duplicate Protection */}
                            <div className="rounded-xl border border-slate-200 bg-slate-50/90 p-3 space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <label className="text-[11.5px] font-bold text-[#06265B] flex items-center gap-1.5">
                                  <Camera className="w-3.5 h-3.5 text-[#0756C8]" />
                                  <span>
                                    {tr(lang, 'Citizen Identity Photo *', 'ನಾಗರಿಕ ಗುರುತಿನ ಫೋಟೋ *')}
                                  </span>
                                </label>
                                {regPhotoStatus !== 'idle' && (
                                  <span
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide ${
                                      regPhotoStatus === 'verified'
                                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                        : regPhotoStatus === 'pending'
                                          ? 'bg-amber-100 text-amber-800 border border-amber-300'
                                          : 'bg-red-100 text-red-800 border border-red-300'
                                    }`}
                                  >
                                    {regPhotoStatus === 'pending' && <Loader2 className="w-3 h-3 animate-spin" />}
                                    {regPhotoStatus === 'verified' && <CheckCircle2 className="w-3 h-3" />}
                                    {(regPhotoStatus === 'rejected' || regPhotoStatus === 'duplicate_detected') && (
                                      <AlertCircle className="w-3 h-3" />
                                    )}
                                    <span>{translateStatus(lang, regPhotoStatus)}</span>
                                  </span>
                                )}
                              </div>

                              <p className="text-[11px] text-slate-600">
                                {tr(
                                  lang,
                                  'Upload a clear passport-style photo (JPG, PNG, or WebP, max 5 MB). Verified automatically against duplicates.',
                                  'ಸ್ಪಷ್ಟ ಪಾಸ್‌ಪೋರ್ಟ್ ಫೋಟೋ (JPG, PNG, ಅಥವಾ WebP, ಗರಿಷ್ಠ 5 MB) ಅಪ್‌ಲೋಡ್ ಮಾಡಿ. ನಕಲಿ ಫೋಟೋಗಳನ್ನು ಸ್ವಯಂಚಾಲಿತವಾಗಿ ತಡೆಯಲಾಗುತ್ತದೆ.'
                                )}
                              </p>

                              {regPhotoDoc && regPhotoStatus === 'verified' && (
                                <div className="flex items-center justify-between gap-2 rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 text-[11px] text-emerald-900">
                                  <div className="min-w-0">
                                    <p className="font-semibold truncate">{regPhotoDoc.originalName}</p>
                                    <p className="text-[10px] text-emerald-700 font-mono">
                                      {regPhotoDoc.imageWidth && regPhotoDoc.imageHeight
                                        ? `${regPhotoDoc.imageWidth}×${regPhotoDoc.imageHeight}px · `
                                        : ''}
                                      SHA-256: {regPhotoDoc.fileSha256Short}…
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={handleRemoveRegPhoto}
                                    className="p-1 text-red-600 hover:text-red-800 rounded hover:bg-red-50 cursor-pointer shrink-0"
                                    aria-label={tr(lang, 'Remove photo', 'ಫೋಟೋ ತೆಗೆದುಹಾಕಿ')}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}

                              {regPhotoMessage && (regPhotoStatus === 'rejected' || regPhotoStatus === 'duplicate_detected') && (
                                <div className="rounded-lg bg-red-50 border border-red-200 px-2.5 py-2 text-[11px] text-red-800 flex items-start gap-1.5">
                                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-red-600" />
                                  <span className="font-medium">{regPhotoMessage}</span>
                                </div>
                              )}

                              <div className="flex items-center justify-between gap-2">
                                <label
                                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${
                                    regPhotoUploading
                                      ? 'bg-slate-300 text-slate-600 cursor-not-allowed'
                                      : 'bg-[#0756C8] hover:bg-[#06265B] text-white cursor-pointer'
                                  }`}
                                >
                                  <Upload className="w-3.5 h-3.5" />
                                  <span>
                                    {regPhotoUploading
                                      ? tr(lang, 'Verifying Photo...', 'ಫೋಟೋ ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ...')
                                      : regPhotoStatus === 'rejected' || regPhotoStatus === 'duplicate_detected'
                                        ? tr(lang, 'Upload Different Valid Photo', 'ಬೇರೆ ಮಾನ್ಯ ಫೋಟೋ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ')
                                        : regPhotoDoc
                                          ? tr(lang, 'Replace Photo', 'ಫೋಟೋ ಬದಲಿಸಿ')
                                          : tr(lang, 'Upload & Verify Photo', 'ಫೋಟೋ ಅಪ್‌ಲೋಡ್ ಮತ್ತು ಪರಿಶೀಲನೆ')}
                                  </span>
                                  <input
                                    type="file"
                                    accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                                    disabled={regPhotoUploading}
                                    className="hidden"
                                    onChange={(e) => {
                                      const f = e.target.files?.[0];
                                      if (f) handleUploadRegPhoto(f);
                                      e.target.value = '';
                                    }}
                                  />
                                </label>
                                <span className="text-[10px] text-slate-500">JPG / PNG / WebP</span>
                              </div>
                            </div>

                            <button
                              type="submit"
                              disabled={loading || regPhotoUploading || regPhotoStatus !== 'verified' || !regPhotoDoc}
                              className="w-full py-2.5 px-4 rounded-xl bg-[#168B50] hover:bg-[#127342] text-white text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                            >
                              <UserPlus className="w-4 h-4" />
                              <span>
                                {loading
                                  ? tr(lang, 'Creating Account...', 'ಖಾತೆ ರಚಿಸಲಾಗುತ್ತಿದೆ...')
                                  : t(lang, 'createCitizenAccount')}
                              </span>
                            </button>
                          </form>
                        )}

                        {/* MUNICIPAL OFFICER REGISTRATION */}
                        {registerRole === 'employee' && (
                          <form onSubmit={handleRegisterEmployee} className="space-y-2.5">
                            <p className="text-[11px] text-amber-800 p-2 rounded-xl bg-amber-50 border border-amber-200">
                              {t(lang, 'approvalNoticeEmployee')}
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <div>
                                <label className="block text-[11.5px] font-semibold text-slate-700 mb-1">
                                  {t(lang, 'fullName')} *
                                </label>
                                <input
                                  type="text"
                                  required
                                  value={empName}
                                  onChange={(e) => setEmpName(e.target.value)}
                                  placeholder={tr(lang, 'Officer full name', 'ಅಧಿಕಾರಿಯ ಪೂರ್ಣ ಹೆಸರು')}
                                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                                />
                              </div>
                              <div>
                                <label className="block text-[11.5px] font-semibold text-slate-700 mb-1">
                                  {t(lang, 'employeeId')} *
                                </label>
                                <input
                                  type="text"
                                  required
                                  value={empCode}
                                  onChange={(e) => setEmpCode(e.target.value.toUpperCase())}
                                  placeholder="KA-EMP-XXXX"
                                  className="w-full px-3 py-2 text-xs font-mono uppercase rounded-xl border border-slate-300 bg-white"
                                />
                              </div>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <div>
                                <label className="block text-[11.5px] font-semibold text-slate-700 mb-1">
                                  {t(lang, 'officialEmail')} *
                                </label>
                                <input
                                  type="email"
                                  required
                                  value={empEmail}
                                  onChange={(e) => setEmpEmail(e.target.value)}
                                  placeholder="officer@domain.gov.in"
                                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                                />
                              </div>
                              <div>
                                <label className="block text-[11.5px] font-semibold text-slate-700 mb-1">
                                  {t(lang, 'mobileNumber')} *
                                </label>
                                <input
                                  type="tel"
                                  required
                                  value={empMobile}
                                  onChange={(e) => setEmpMobile(e.target.value)}
                                  placeholder={tr(lang, '10-digit mobile', '10 ಅಂಕಿಯ ಮೊಬೈಲ್')}
                                  className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-300 bg-white"
                                />
                              </div>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <div>
                                <label className="block text-[11.5px] font-semibold text-slate-700 mb-1">
                                  {t(lang, 'department')} *
                                </label>
                                <select
                                  required
                                  value={empDeptId}
                                  onChange={(e) => setEmpDeptId(e.target.value)}
                                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                                >
                                  <option value="">{t(lang, 'selectDepartment')}</option>
                                  {(referenceData?.departments || []).map((d) => (
                                    <option key={d.id} value={d.id}>
                                      {localizedName(lang, d)}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label className="block text-[11.5px] font-semibold text-slate-700 mb-1">
                                  {t(lang, 'municipalOffice')} *
                                </label>
                                <select
                                  required
                                  value={empOfficeId}
                                  onChange={(e) => setEmpOfficeId(e.target.value)}
                                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                                >
                                  <option value="">{t(lang, 'selectOffice')}</option>
                                  {(referenceData?.offices || []).map((o) => (
                                    <option key={o.id} value={o.id}>
                                      {localizedName(lang, o)}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <div>
                                <label className="block text-[11.5px] font-semibold text-slate-700 mb-1">
                                  {t(lang, 'assignedCounter')} *
                                </label>
                                <input
                                  type="text"
                                  required
                                  value={empCounter}
                                  onChange={(e) => setEmpCounter(e.target.value)}
                                  placeholder={tr(lang, 'Counter 1', 'ಕೌಂಟರ್ 1')}
                                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                                />
                              </div>
                              <div>
                                <label className="block text-[11.5px] font-semibold text-slate-700 mb-1">
                                  {t(lang, 'designation')} *
                                </label>
                                <input
                                  type="text"
                                  required
                                  value={empDesignation}
                                  onChange={(e) => setEmpDesignation(e.target.value)}
                                  placeholder={tr(lang, 'Revenue Officer', 'ಕಂದಾಯ ಅಧಿಕಾರಿ')}
                                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                                />
                              </div>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <div>
                                <label className="block text-[11.5px] font-semibold text-slate-700 mb-1">
                                  {t(lang, 'password')} *
                                </label>
                                <input
                                  type={showRegPassword ? 'text' : 'password'}
                                  required
                                  minLength={8}
                                  value={empPassword}
                                  onChange={(e) => setEmpPassword(e.target.value)}
                                  placeholder={tr(lang, 'Min 8 chars', 'ಕನಿಷ್ಠ 8 ಅಕ್ಷರಗಳು')}
                                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                                />
                              </div>
                              <div>
                                <label className="block text-[11.5px] font-semibold text-slate-700 mb-1">
                                  {t(lang, 'confirmPassword')} *
                                </label>
                                <input
                                  type={showRegPassword ? 'text' : 'password'}
                                  required
                                  minLength={8}
                                  value={empConfirmPassword}
                                  onChange={(e) => setEmpConfirmPassword(e.target.value)}
                                  placeholder={tr(lang, 'Re-enter password', 'ಪಾಸ್‌ವರ್ಡ್ ಮರು ನಮೂದಿಸಿ')}
                                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                                />
                              </div>
                            </div>
                            <button
                              type="submit"
                              disabled={loading}
                              className="w-full py-2.5 px-4 rounded-xl bg-[#06265B] hover:bg-[#0756C8] text-white text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                            >
                              <Briefcase className="w-4 h-4" />
                              <span>
                                {loading
                                  ? tr(lang, 'Submitting...', 'ಸಲ್ಲಿಸಲಾಗುತ್ತಿದೆ...')
                                  : t(lang, 'submitEmployeeReg')}
                              </span>
                            </button>
                          </form>
                        )}

                        {/* ADMINISTRATOR REGISTRATION (ALL DEPARTMENTS IN ASSIGNED OFFICE) */}
                        {registerRole === 'admin' && (
                          <form onSubmit={handleRegisterAdmin} className="space-y-2.5">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <div>
                                <label className="block text-[11.5px] font-semibold text-slate-700 mb-1">
                                  {t(lang, 'fullName')} *
                                </label>
                                <input
                                  type="text"
                                  required
                                  value={admName}
                                  onChange={(e) => setAdmName(e.target.value)}
                                  placeholder={tr(lang, 'Administrator full name', 'ಆಡಳಿತಾಧಿಕಾರಿಯ ಹೆಸರು')}
                                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                                />
                              </div>
                              <div>
                                <label className="block text-[11.5px] font-semibold text-slate-700 mb-1">
                                  {t(lang, 'adminId')} *
                                </label>
                                <input
                                  type="text"
                                  required
                                  value={admCode}
                                  onChange={(e) => setAdmCode(e.target.value.toUpperCase())}
                                  placeholder="KA-ADM-XXXX"
                                  className="w-full px-3 py-2 text-xs font-mono uppercase rounded-xl border border-slate-300 bg-white"
                                />
                              </div>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <div>
                                <label className="block text-[11.5px] font-semibold text-slate-700 mb-1">
                                  {t(lang, 'officialEmail')} *
                                </label>
                                <input
                                  type="email"
                                  required
                                  value={admEmail}
                                  onChange={(e) => setAdmEmail(e.target.value)}
                                  placeholder="admin@domain.gov.in"
                                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                                />
                              </div>
                              <div>
                                <label className="block text-[11.5px] font-semibold text-slate-700 mb-1">
                                  {t(lang, 'mobileNumber')} *
                                </label>
                                <input
                                  type="tel"
                                  required
                                  value={admMobile}
                                  onChange={(e) => setAdmMobile(e.target.value)}
                                  placeholder={tr(lang, '10-digit mobile', '10 ಅಂಕಿಯ ಮೊಬೈಲ್')}
                                  className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-300 bg-white"
                                />
                              </div>
                            </div>
                            <div>
                              <label className="block text-[11.5px] font-semibold text-slate-700 mb-1">
                                {t(lang, 'municipalOffice')} *
                              </label>
                              <select
                                required
                                value={admOfficeId}
                                onChange={(e) => setAdmOfficeId(e.target.value)}
                                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                              >
                                <option value="">{t(lang, 'selectOffice')}</option>
                                {(referenceData?.offices || []).map((o) => (
                                  <option key={o.id} value={o.id}>
                                    {localizedName(lang, o)}
                                  </option>
                                ))}
                              </select>
                              <p className="text-[10.5px] text-slate-500 mt-1">
                                {tr(
                                  lang,
                                  'Administrators manage all departments within their assigned Municipal Office.',
                                  'ಆಡಳಿತಾಧಿಕಾರಿಗಳು ತಮ್ಮ ನಿಯೋಜಿತ ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿಯ ಎಲ್ಲಾ ಇಲಾಖೆಗಳನ್ನು ನಿರ್ವಹಿಸುತ್ತಾರೆ.'
                                )}
                              </p>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <div>
                                <label className="block text-[11.5px] font-semibold text-slate-700 mb-1">
                                  {t(lang, 'password')} *
                                </label>
                                <input
                                  type={showRegPassword ? 'text' : 'password'}
                                  required
                                  minLength={8}
                                  value={admPassword}
                                  onChange={(e) => setAdmPassword(e.target.value)}
                                  placeholder={tr(lang, 'Min 8 chars', 'ಕನಿಷ್ಠ 8 ಅಕ್ಷರಗಳು')}
                                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                                />
                              </div>
                              <div>
                                <label className="block text-[11.5px] font-semibold text-slate-700 mb-1">
                                  {t(lang, 'confirmPassword')} *
                                </label>
                                <input
                                  type={showRegPassword ? 'text' : 'password'}
                                  required
                                  minLength={8}
                                  value={admConfirmPassword}
                                  onChange={(e) => setAdmConfirmPassword(e.target.value)}
                                  placeholder={tr(lang, 'Re-enter password', 'ಪಾಸ್‌ವರ್ಡ್ ಮರು ನಮೂದಿಸಿ')}
                                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                                />
                              </div>
                            </div>
                            <button
                              type="submit"
                              disabled={loading}
                              className="w-full py-2.5 px-4 rounded-xl bg-[#06265B] hover:bg-[#0756C8] text-white text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                            >
                              <Shield className="w-4 h-4" />
                              <span>
                                {loading
                                  ? tr(lang, 'Registering...', 'ನೋಂದಾಯಿಸಲಾಗುತ್ತಿದೆ...')
                                  : t(lang, 'submitAdminReg')}
                              </span>
                            </button>
                          </form>
                        )}
                      </div>
                    )}

                    {/* MODE 3: FORGOT PASSWORD / RESET FLOW */}
                    {mode === 'reset' && (
                      <div className="space-y-3.5">
                        <div className="flex items-center justify-between gap-2">
                          <PortalBackButton
                            lang={lang}
                            variant="subtle"
                            label={
                              resetStep === 'confirm'
                                ? tr(lang, 'Back to Step 1', 'ಹಂತ 1 ಕ್ಕೆ ಹಿಂತಿರುಗಿ')
                                : tr(lang, 'Back to Sign In', 'ಲಾಗಿನ್‌ಗೆ ಹಿಂತಿರುಗಿ')
                            }
                            onClick={() => {
                              clearFeedback();
                              if (resetStep === 'confirm') {
                                setResetStep('request');
                              } else {
                                setMode('login');
                              }
                            }}
                          />
                          <span className="text-xs font-bold text-[#06265B]">
                            {t(lang, 'resetPassword')}
                          </span>
                        </div>

                        <p className="text-xs text-slate-600">
                          {tr(
                            lang,
                            'Enter your registered email, mobile number, Officer ID, or Admin ID to receive a reset verification code.',
                            'ಮರುಹೊಂದಿಕೆ ಕೋಡ್ ಪಡೆಯಲು ನಿಮ್ಮ ನೋಂದಾಯಿತ ಇಮೇಲ್, ಮೊಬೈಲ್, ಅಧಿಕಾರಿ ಐಡಿ ಅಥವಾ ಆಡಳಿತಾಧಿಕಾರಿ ಐಡಿ ನಮೂದಿಸಿ.'
                          )}
                        </p>

                        {resetStep === 'request' ? (
                          <form onSubmit={handleRequestReset} className="space-y-3">
                            <input
                              type="text"
                              required
                              value={resetIdentifier}
                              onChange={(e) => setResetIdentifier(e.target.value)}
                              placeholder={tr(lang, 'Registered Email, Mobile, or Official ID', 'ನೋಂದಾಯಿತ ಇಮೇಲ್ ಅಥವಾ ಐಡಿ')}
                              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#0756C8]"
                            />
                            <button
                              type="submit"
                              disabled={loading}
                              className="w-full py-2.5 px-4 rounded-xl bg-[#06265B] hover:bg-[#0756C8] text-white text-sm font-bold disabled:opacity-50 cursor-pointer"
                            >
                              {loading
                                ? tr(lang, 'Sending...', 'ಕಳುಹಿಸಲಾಗುತ್ತಿದೆ...')
                                : tr(lang, 'Request Reset Code', 'ಮರುಹೊಂದಿಕೆ ಕೋಡ್ ವಿನಂತಿಸಿ')}
                            </button>
                          </form>
                        ) : (
                          <form onSubmit={handleConfirmReset} className="space-y-3">
                            <input
                              type="text"
                              required
                              value={resetCode}
                              onChange={(e) => setResetCode(e.target.value)}
                              placeholder={tr(lang, '8-character verification code', '8-ಅಕ್ಷರಗಳ ಪರಿಶೀಲನಾ ಕೋಡ್')}
                              className="w-full px-3.5 py-2 text-sm font-mono uppercase rounded-xl border border-slate-300 bg-white"
                            />
                            <div className="relative">
                              <input
                                type={showResetPassword ? 'text' : 'password'}
                                required
                                minLength={12}
                                value={resetNewPassword}
                                onChange={(e) => setResetNewPassword(e.target.value)}
                                placeholder={tr(lang, 'New strong password (min 12 chars)', 'ಹೊಸ ಬಲವಾದ ಪಾಸ್‌ವರ್ಡ್')}
                                className="w-full px-3.5 py-2 pr-10 text-sm rounded-xl border border-slate-300 bg-white"
                              />
                              <button
                                type="button"
                                onClick={() => setShowResetPassword((v) => !v)}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                                aria-label={tr(lang, 'Toggle password visibility', 'ಪಾಸ್‌ವರ್ಡ್ ತೋರಿಸಿ/ಮರೆಮಾಡಿ')}
                              >
                                {showResetPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                              </button>
                            </div>
                            <input
                              type={showResetPassword ? 'text' : 'password'}
                              required
                              minLength={12}
                              value={resetConfirmPassword}
                              onChange={(e) => setResetConfirmPassword(e.target.value)}
                              placeholder={tr(lang, 'Confirm new password', 'ಹೊಸ ಪಾಸ್‌ವರ್ಡ್ ದೃಢೀಕರಿಸಿ')}
                              className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 bg-white"
                            />
                            <PasswordStrengthMeter
                              password={resetNewPassword}
                              confirmPassword={resetConfirmPassword}
                              lang={lang}
                            />
                            <button
                              type="submit"
                              disabled={loading}
                              className="w-full py-2.5 px-4 rounded-xl bg-[#06265B] hover:bg-[#0756C8] text-white text-sm font-bold disabled:opacity-50 cursor-pointer"
                            >
                              {loading
                                ? tr(lang, 'Updating...', 'ನವೀಕರಿಸಲಾಗುತ್ತಿದೆ...')
                                : tr(lang, 'Update Password', 'ಪಾಸ್‌ವರ್ಡ್ ನವೀಕರಿಸಿ')}
                            </button>
                          </form>
                        )}
                      </div>
                    )}

                    {/* MODE 4: FIRST-RUN INITIAL ADMIN CLAIM (ONLY WHEN NEEDED) */}
                    {mode === 'bootstrap' && (
                      <form onSubmit={handleBootstrap} className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <PortalBackButton
                            lang={lang}
                            variant="subtle"
                            label={tr(lang, 'Back', 'ಹಿಂದೆ')}
                            onClick={() => {
                              clearFeedback();
                              setMode('login');
                            }}
                          />
                          <span className="text-xs font-bold text-[#06265B]">
                            {tr(lang, 'Initial Administrator Setup', 'ಪ್ರಾರಂಭಿಕ ಆಡಳಿತಾಧಿಕಾರಿ ಸೆಟಪ್')}
                          </span>
                        </div>
                        <input
                          type="text"
                          required
                          value={bootName}
                          onChange={(e) => setBootName(e.target.value)}
                          placeholder={tr(lang, 'Administrator Full Name', 'ಆಡಳಿತಾಧಿಕಾರಿ ಹೆಸರು')}
                          className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                        />
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <input
                            type="email"
                            required
                            value={bootEmail}
                            onChange={(e) => setBootEmail(e.target.value)}
                            placeholder={tr(lang, 'Admin Email', 'ಆಡಳಿತಾಧಿಕಾರಿ ಇಮೇಲ್')}
                            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                          />
                          <input
                            type="tel"
                            value={bootMobile}
                            onChange={(e) => setBootMobile(e.target.value)}
                            placeholder={tr(lang, 'Mobile Number', 'ಮೊಬೈಲ್ ಸಂಖ್ಯೆ')}
                            className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-300 bg-white"
                          />
                        </div>
                        <input
                          type="password"
                          required
                          minLength={8}
                          value={bootPassword}
                          onChange={(e) => setBootPassword(e.target.value)}
                          placeholder={tr(lang, 'Choose strong password (min 8 chars)', 'ಬಲವಾದ ಪಾಸ್‌ವರ್ಡ್ ನಮೂದಿಸಿ')}
                          className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                        />
                        <label className="flex items-center gap-2 text-[11px] text-slate-600 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={createDemos}
                            onChange={(e) => setCreateDemos(e.target.checked)}
                            className="rounded"
                          />
                          <span>
                            {tr(lang, 'Create initial officer & citizen profiles', 'ಪ್ರಾರಂಭಿಕ ಅಧಿಕಾರಿ ಮತ್ತು ನಾಗರಿಕ ಪ್ರೊಫೈಲ್‌ಗಳನ್ನು ರಚಿಸಿ')}
                          </span>
                        </label>
                        <button
                          type="submit"
                          disabled={loading}
                          className="w-full py-2.5 px-4 rounded-xl bg-[#06265B] hover:bg-[#0756C8] text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                        >
                          {loading
                            ? tr(lang, 'Initializing...', 'ಪ್ರಾರಂಭಿಸಲಾಗುತ್ತಿದೆ...')
                            : tr(lang, 'Complete Initial Setup', 'ಸೆಟಪ್ ಪೂರ್ಣಗೊಳಿಸಿ')}
                        </button>
                      </form>
                    )}
                  </div>
                </div>
              </div>
            </section>
          </div>
        </div>

        {/* Layered Karnataka Gold & Navy Decorative Wave Transition into Footer */}
        <svg
          viewBox="0 0 1440 124"
          preserveAspectRatio="none"
          className="pointer-events-none absolute bottom-0 left-0 w-full h-[64px] sm:h-[88px] lg:h-[112px] z-[5]"
          aria-hidden="true"
        >
          {/* Gold Ribbon */}
          <path
            d="M0 24 C 240 62, 420 108, 690 88 C 960 68, 1210 18, 1440 34 L 1440 124 L 0 124 Z"
            fill="#FFC928"
          />
          {/* Royal Blue Wave */}
          <path
            d="M0 54 C 260 40, 470 116, 750 86 C 1020 56, 1240 28, 1440 50 L 1440 124 L 0 124 Z"
            fill="#0756C8"
            fillOpacity="0.92"
          />
          {/* Deep Navy Foundation Seamlessly Meeting Footer */}
          <path
            d="M0 84 C 300 72, 540 118, 860 90 C 1110 68, 1290 66, 1440 78 L 1440 124 L 0 124 Z"
            fill="#06265B"
          />
        </svg>
      </main>

      {/* 3. PREMIUM DARK NAVY KARNATAKA GOVERNMENT FOOTER */}
      <PortalPublicFooter
        lang={lang}
        supportEmail={verifiedSupportEmail}
        helplineNumber={CONFIGURED_HELPLINE}
        onOpenContact={() => {
          setModalDeptId(null);
          setActiveModal('contact');
        }}
      />

      {/* Interactive Modal for Services / Civic Complaints / About / Contact */}
      {activeModal && (
        <PortalInfoModal
          kind={activeModal}
          initialDeptId={modalDeptId}
          lang={lang}
          referenceData={referenceData}
          helplineNumber={CONFIGURED_HELPLINE}
          supportEmail={verifiedSupportEmail}
          onClose={() => {
            setActiveModal(null);
            setModalDeptId(null);
          }}
          onProceedCitizenSignIn={() => focusSignIn('citizen')}
          onOpenLiveDisplay={onOpenLiveDisplay}
          onOpenKiosk={onOpenKiosk}
        />
      )}
    </div>
  );
};
