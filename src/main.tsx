import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Google Maps Platform runtime auth & quota failure listener (Tier 1)
(window as unknown as { gm_authFailure?: () => void }).gm_authFailure = () => {
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  window.dispatchEvent(
    new CustomEvent('gmp-map-load-error', {
      detail: { reason: 'Google Maps authentication or billing check failed.' },
    })
  );
};

const origConsoleError = console.error;
console.error = (...args: unknown[]) => {
  origConsoleError.apply(console, args);
  const msg = args.map((a) => String(a)).join(' ');
  if (msg.includes('OverQuotaMapError') || msg.includes('QuotaExceededError')) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    window.dispatchEvent(
      new CustomEvent('gmp-map-load-error', {
        detail: { reason: 'Google Maps quota limit reached.' },
      })
    );
  } else if (
    msg.includes('InvalidKeyMapError') ||
    msg.includes('RefererNotAllowedMapError') ||
    msg.includes('ApiNotActivatedMapError') ||
    msg.includes('BillingNotEnabledMapError')
  ) {
    window.dispatchEvent(
      new CustomEvent('gmp-map-load-error', {
        detail: { reason: 'Google Maps API key or referrer restriction error.' },
      })
    );
  }
};

createRoot(document.getElementById('root')!).render(<App />);
