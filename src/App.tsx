import React, { Suspense, useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';

const LoginPage = React.lazy(() =>
  import('./pages/LoginPage.tsx').then((module) => ({ default: module.LoginPage }))
);
const AdminDashboard = React.lazy(() =>
  import('./dashboards/AdminDashboard.tsx').then((module) => ({ default: module.AdminDashboard }))
);
const CitizenDashboard = React.lazy(() =>
  import('./dashboards/CitizenDashboard.tsx').then((module) => ({ default: module.CitizenDashboard }))
);
const EmployeeDashboard = React.lazy(() =>
  import('./dashboards/EmployeeDashboard.tsx').then((module) => ({ default: module.EmployeeDashboard }))
);
const LiveDisplayBoard = React.lazy(() =>
  import('./components/LiveDisplayBoard.tsx').then((module) => ({ default: module.LiveDisplayBoard }))
);
const SelfServiceKiosk = React.lazy(() =>
  import('./components/SelfServiceKiosk.tsx').then((module) => ({ default: module.SelfServiceKiosk }))
);
const RewardQrVerificationPage = React.lazy(() =>
  import('./components/RewardQrVerificationPage.tsx').then((module) => ({
    default: module.RewardQrVerificationPage,
  }))
);
const ScrollDownIndicatorsManager = React.lazy(() =>
  import('./components/ScrollDownIndicator.tsx').then((module) => ({
    default: module.ScrollDownIndicatorsManager,
  }))
);

function readVerifyRewardRoute(): { active: boolean; token: string } {
  if (typeof window === 'undefined') return { active: false, token: '' };
  const isVerify =
    window.location.pathname === '/verify-reward' ||
    window.location.pathname.startsWith('/verify-reward/');
  if (!isVerify) return { active: false, token: '' };
  const params = new URLSearchParams(window.location.search);
  return { active: true, token: (params.get('token') || '').trim() };
}

const PortalRouter: React.FC = () => {
  const { user, sessionReady, lang } = useAuth();
  const [showLiveDisplay, setShowLiveDisplay] = useState(false);
  const [showKiosk, setShowKiosk] = useState(false);
  const [verifyRoute, setVerifyRoute] = useState<{ active: boolean; token: string }>(() =>
    readVerifyRewardRoute()
  );

  // Redirect any legacy /super-admin* browser path back to / and sync popstate for /verify-reward
  useEffect(() => {
    if (window.location.pathname.startsWith('/super-admin')) {
      window.history.replaceState({}, '', '/');
    }
    const onPopState = () => setVerifyRoute(readVerifyRewardRoute());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const overlayActive = showLiveDisplay || showKiosk;

  if (!sessionReady && !overlayActive) {
    return (
      <div className="min-h-screen bg-[#F5F7FA] dark:bg-slate-950 flex flex-col items-center justify-center p-6">
        <div className="h-1 w-40 bg-gradient-to-r from-[#FF9933] via-white to-[#138808] rounded-full mb-5" />
        <div className="w-8 h-8 border-2 border-[#0B2545] border-t-transparent dark:border-amber-400 dark:border-t-transparent rounded-full animate-spin mb-3" />
        <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
          {lang === 'kn' ? 'ಪೋರ್ಟಲ್ ಸೆಷನ್ ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ...' : 'Verifying official portal session...'}
        </p>
      </div>
    );
  }

  let baseView: React.ReactNode = null;
  if (sessionReady) {
    if (verifyRoute.active) {
      baseView = (
        <div key="verify-reward" className="portal-fade-in">
          <RewardQrVerificationPage
            initialToken={verifyRoute.token}
            onBackToPortal={() => {
              window.history.pushState({}, '', '/');
              setVerifyRoute({ active: false, token: '' });
            }}
          />
        </div>
      );
    } else if (!user) {
      baseView = (
        <div key="login" className="portal-fade-in">
          <LoginPage
            onOpenLiveDisplay={() => setShowLiveDisplay(true)}
            onOpenKiosk={() => setShowKiosk(true)}
          />
        </div>
      );
    } else if (user.role === 'admin') {
      baseView = (
        <div key="admin-dashboard" className="portal-fade-in">
          <AdminDashboard onOpenLiveDisplay={() => setShowLiveDisplay(true)} />
        </div>
      );
    } else if (user.role === 'employee') {
      baseView = (
        <div key="employee-dashboard" className="portal-fade-in">
          <EmployeeDashboard onOpenLiveDisplay={() => setShowLiveDisplay(true)} />
        </div>
      );
    } else {
      baseView = (
        <div key="citizen-dashboard" className="portal-fade-in">
          <CitizenDashboard onOpenLiveDisplay={() => setShowLiveDisplay(true)} />
        </div>
      );
    }
  }

  return (
    <>
      {baseView && (
        <div className={overlayActive ? 'hidden' : undefined} aria-hidden={overlayActive || undefined}>
          {baseView}
        </div>
      )}

      {showLiveDisplay && (
        <div key="live-display" className="portal-fade-in">
          <LiveDisplayBoard onClose={() => setShowLiveDisplay(false)} />
        </div>
      )}

      {showKiosk && !showLiveDisplay && (
        <div key="kiosk" className="portal-fade-in">
          <SelfServiceKiosk onClose={() => setShowKiosk(false)} />
        </div>
      )}
    </>
  );
};

const PortalLoadingFallback: React.FC = () => {
  const { lang } = useAuth();
  return (
    <div className="min-h-screen bg-[#F5F7FA] dark:bg-slate-950 flex flex-col items-center justify-center p-6">
      <div className="h-1 w-40 bg-gradient-to-r from-[#FF9933] via-white to-[#138808] rounded-full mb-5" />
      <div className="w-8 h-8 border-2 border-[#0B2545] border-t-transparent dark:border-amber-400 dark:border-t-transparent rounded-full animate-spin mb-3" />
      <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
        {lang === 'kn' ? 'ಅಧಿಕೃತ ಸೇವೆಗಳು ಲೋಡ್ ಆಗುತ್ತಿವೆ...' : 'Loading official services...'}
      </p>
    </div>
  );
};

const GmpQuotaBanner: React.FC<{ visible: boolean }> = ({ visible }) => {
  const { lang } = useAuth();
  if (!visible) return null;
  return (
    <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
      <span>
        {lang === 'kn' ? (
          <>
            Google Maps ಪ್ಲಾಟ್‌ಫಾರ್ಮ್ ಕೋಟಾ ಮೀರಿದೆ. ನೀವು ಆ್ಯಪ್ ಮಾಲೀಕರಾಗಿದ್ದರೆ, ನಿಮ್ಮ ಖಾತೆಯನ್ನು ನವೀಕರಿಸಲು{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              ಮ್ಯಾಪ್ಸ್ ಡೆವಲಪರ್ ಸೈಟ್
            </a>{' '}
            ಗೆ ಭೇಟಿ ನೀಡಿ.
          </>
        ) : (
          <>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </>
        )}
      </span>
    </div>
  );
};

export default function App() {
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  useEffect(() => {
    const onQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  return (
    <AuthProvider>
      <GmpQuotaBanner visible={gmpQuotaExceeded} />
      <Suspense fallback={<PortalLoadingFallback />}>
        <PortalRouter />
      </Suspense>
      <Suspense fallback={null}>
        <ScrollDownIndicatorsManager />
      </Suspense>
    </AuthProvider>
  );
}
