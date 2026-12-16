import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import { apiFetch } from '../lib/api.ts';
import { translateError } from '../i18n/translations.ts';
import type { AuthUser, LangCode, ReferenceData, TokenCallEvent, UserRole } from '../types/index.ts';

const LANG_STORAGE_KEY = 'ka_portal_lang';

interface RegistrationResult {
  pendingApproval: boolean;
  message: string;
  adminCode?: string;
  employeeCode?: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  sessionReady: boolean;
  lang: LangCode;
  theme: 'light' | 'dark';
  referenceData: ReferenceData | null;
  referenceDataError: string | null;
  socket: Socket | null;
  socketConnected: boolean;
  lastTokenCall: TokenCallEvent | null;
  setLang: (lang: LangCode) => void;
  toggleTheme: () => void;
  loginWithCredentials: (identifier: string, password: string, expectedRole?: UserRole) => Promise<AuthUser>;
  registerCitizen: (payload: Record<string, unknown>) => Promise<AuthUser>;
  registerAdmin: (payload: Record<string, unknown>) => Promise<RegistrationResult>;
  registerEmployee: (payload: Record<string, unknown>) => Promise<RegistrationResult>;
  claimInitialAdmin: (payload: Record<string, unknown>) => Promise<{ user: AuthUser; demoAccountsCreated: boolean }>;
  refreshUser: () => Promise<void>;
  refreshReferenceData: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function readSavedLanguage(): LangCode {
  try {
    const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === 'kn' || saved === 'en') return saved;
  } catch {
    // ignore storage restrictions
  }
  return 'en';
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Security: Auth token is kept strictly in React memory (never localStorage or sessionStorage)
  // Cross-refresh persistence is handled securely via HttpOnly cookie (/api/auth/session)
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [sessionReady, setSessionReady] = useState(false);
  const [lang, setLangState] = useState<LangCode>(() => readSavedLanguage());
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [referenceData, setReferenceData] = useState<ReferenceData | null>(null);
  const [referenceDataError, setReferenceDataError] = useState<string | null>(null);
  const [socket, setSocket] = useState<Socket | null>(null);
  const [socketConnected, setSocketConnected] = useState(false);
  const [lastTokenCall, setLastTokenCall] = useState<TokenCallEvent | null>(null);
  const socketRef = useRef<Socket | null>(null);

  // Sync Tailwind v4 dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  // Sync HTML lang attribute, title, and persisted language preference
  useEffect(() => {
    document.documentElement.lang = lang;
    document.title =
      lang === 'kn'
        ? 'ಡಿಜಿಟಲ್ ಕ್ಯೂ ಆಟೋಮೇಷನ್ ವ್ಯವಸ್ಥೆ · ಕರ್ನಾಟಕ ಸರ್ಕಾರ'
        : 'Digital Queue Automation System · Government of Karnataka';
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // ignore storage restrictions
    }
  }, [lang]);

  // Restore active session from HttpOnly cookie on initial mount / page refresh
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch<{ authenticated: boolean; token: string | null; user: AuthUser | null }>(
          '/api/auth/session',
          { retries: 0 }
        );
        if (!cancelled && res.authenticated && res.token && res.user) {
          setToken(res.token);
          setUser(res.user);
          // Respect user's locally selected language if already set, otherwise sync from profile
          const savedLocal = window.localStorage.getItem(LANG_STORAGE_KEY);
          if (!savedLocal && (res.user.languagePref === 'kn' || res.user.languagePref === 'en')) {
            setLangState(res.user.languagePref);
          }
        }
      } catch {
        // Unauthenticated visitor
      } finally {
        if (!cancelled) setSessionReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const refreshReferenceData = useCallback(async () => {
    try {
      const data = await apiFetch<ReferenceData>('/api/public/reference-data');
      setReferenceData(data);
      setReferenceDataError(null);
    } catch (err) {
      const activeLang: LangCode =
        typeof window !== 'undefined' && window.localStorage.getItem(LANG_STORAGE_KEY) === 'kn' ? 'kn' : 'en';
      const msg = translateError(
        activeLang,
        err,
        'Unable to load Karnataka municipal reference data.',
        'ಕರ್ನಾಟಕ ನಗರ ಪಾಲಿಕೆ ಮಾಹಿತಿ ಡೇಟಾ ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'
      );
      setReferenceDataError(msg);
      console.warn('Reference data temporarily unavailable:', msg);
    }
  }, []);

  useEffect(() => {
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let active = true;
    let attempt = 0;
    const maxRecoveryAttempts = 4;

    const loadReference = async () => {
      try {
        const data = await apiFetch<ReferenceData>('/api/public/reference-data');
        if (active) {
          setReferenceData(data);
          setReferenceDataError(null);
        }
      } catch (err) {
        if (!active) return;
        attempt += 1;
        if (attempt <= maxRecoveryAttempts) {
          retryTimer = setTimeout(() => {
            if (active) loadReference();
          }, 1500 * attempt);
          return;
        }
        const activeLang: LangCode =
          typeof window !== 'undefined' && window.localStorage.getItem(LANG_STORAGE_KEY) === 'kn' ? 'kn' : 'en';
        const msg = translateError(
          activeLang,
          err,
          'Unable to load Karnataka municipal reference data.',
          'ಕರ್ನಾಟಕ ನಗರ ಪಾಲಿಕೆ ಮಾಹಿತಿ ಡೇಟಾ ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'
        );
        setReferenceDataError(msg);
        console.warn('Reference data unavailable after retries:', msg);
      }
    };

    loadReference();
    return () => {
      active = false;
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, []);

  // Connect Socket.IO once authenticated (or for live display)
  useEffect(() => {
    let active = true;
    let currentSocket: Socket | null = null;

    void import('socket.io-client')
      .then(({ io }) => {
        if (!active) return;
        const socketUrl = (import.meta.env?.VITE_SOCKET_URL || '').trim() || window.location.origin;
        const s = io(socketUrl, {
          transports: ['websocket', 'polling'],
          withCredentials: true,
          auth: token ? { token } : undefined,
          reconnection: true,
          reconnectionAttempts: Infinity,
          reconnectionDelay: 1000,
          reconnectionDelayMax: 5000,
        });
        currentSocket = s;
        socketRef.current = s;
        setSocket(s);

        s.on('connect', () => {
          setSocketConnected(true);
          if (user) {
            s.emit('join:user', user.id);
            if (user.role === 'admin') s.emit('join:admin');
            if (user.employeeProfile?.officeId) {
              s.emit('join:office', user.employeeProfile.officeId);
            }
          }
        });

        s.on('disconnect', () => setSocketConnected(false));

        s.on('token:called', (payload: TokenCallEvent) => {
          setLastTokenCall(payload);
        });

        s.on('iot:display_update', (payload: TokenCallEvent) => {
          setLastTokenCall(payload);
        });

        s.on('holidays:updated', () => {
          void refreshReferenceData();
        });
      })
      .catch((error: unknown) => {
        if (active) console.error('Unable to initialize the live update connection:', error);
      });

    return () => {
      active = false;
      currentSocket?.disconnect();
      socketRef.current = null;
      setSocket(null);
      setSocketConnected(false);
    };
  }, [user, token, refreshReferenceData]);

  const setLang = useCallback(
    (nextLang: LangCode) => {
      setLangState(nextLang);
      if (token) {
        apiFetch('/api/auth/language', {
          method: 'PATCH',
          token,
          body: { languagePref: nextLang },
        }).catch(() => {});
      }
    },
    [token]
  );

  const loginWithCredentials = useCallback(
    async (identifier: string, password: string, expectedRole?: UserRole) => {
      const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: { identifier, password, expectedRole },
      });
      setToken(res.token);
      setUser(res.user);
      let savedLocal: string | null = null;
      try {
        savedLocal = window.localStorage.getItem(LANG_STORAGE_KEY);
      } catch {
        // ignore storage restrictions
      }
      if (savedLocal === 'kn' || savedLocal === 'en') {
        setLangState(savedLocal);
        if (res.user.languagePref !== savedLocal) {
          apiFetch('/api/auth/language', {
            method: 'PATCH',
            token: res.token,
            body: { languagePref: savedLocal },
          }).catch(() => {});
        }
      } else if (res.user.languagePref === 'kn' || res.user.languagePref === 'en') {
        setLangState(res.user.languagePref);
      }
      return res.user;
    },
    []
  );

  const registerCitizen = useCallback(
    async (payload: Record<string, unknown>) => {
      const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/register', {
        method: 'POST',
        body: { ...payload, languagePref: lang },
        retries: 0,
      });
      setToken(res.token);
      setUser(res.user);
      return res.user;
    },
    [lang]
  );

  const registerAdmin = useCallback(
    async (payload: Record<string, unknown>) => {
      const res = await apiFetch<RegistrationResult & { token?: string; user?: AuthUser }>('/api/auth/register-admin', {
        method: 'POST',
        body: { ...payload, languagePref: lang },
        retries: 0,
      });
      if (res.token && res.user) {
        setToken(res.token);
        setUser(res.user);
      }
      return res;
    },
    [lang]
  );

  const registerEmployee = useCallback(
    async (payload: Record<string, unknown>) => {
      return apiFetch<RegistrationResult>('/api/auth/register-employee', {
        method: 'POST',
        body: { ...payload, languagePref: lang },
      });
    },
    [lang]
  );

  const claimInitialAdmin = useCallback(async (payload: Record<string, unknown>) => {
    const res = await apiFetch<{ token: string; user: AuthUser; demoAccountsCreated: boolean }>(
      '/api/auth/bootstrap',
      {
        method: 'POST',
        body: payload,
      }
    );
    setToken(res.token);
    setUser(res.user);
    return { user: res.user, demoAccountsCreated: res.demoAccountsCreated };
  }, []);

  const refreshUser = useCallback(async () => {
    if (!token) return;
    try {
      const res = await apiFetch<{ user: AuthUser }>('/api/auth/me', { token });
      setUser(res.user);
    } catch {
      setToken(null);
      setUser(null);
    }
  }, [token]);

  const logout = useCallback(async () => {
    const activeToken = token;
    setToken(null);
    setUser(null);
    try {
      await apiFetch('/api/auth/logout', { method: 'POST', token: activeToken, retries: 0 });
    } catch {
      // ignore
    }
  }, [token]);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        sessionReady,
        lang,
        theme,
        referenceData,
        referenceDataError,
        socket,
        socketConnected,
        lastTokenCall,
        setLang,
        toggleTheme,
        loginWithCredentials,
        registerCitizen,
        registerAdmin,
        registerEmployee,
        claimInitialAdmin,
        refreshUser,
        refreshReferenceData,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
