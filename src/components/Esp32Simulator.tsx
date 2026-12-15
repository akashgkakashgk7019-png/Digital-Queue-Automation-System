import React, { useState } from 'react';
import { Cpu, Radio, Volume2, Wifi } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { tr, translateStatus } from '../i18n/translations.ts';
import { announceTokenVoice } from '../lib/speech.ts';
import type { IotDeviceInfo, TokenCallEvent } from '../types/index.ts';

interface Esp32SimulatorProps {
  devices: IotDeviceInfo[];
  lastCall: TokenCallEvent | null;
  onTriggerTest?: (deviceId: number, tokenNumber: string, counterNumber: string) => Promise<void>;
  onToggleMode?: (deviceId: number, mode: 'simulation' | 'hardware') => Promise<void>;
}

export const Esp32Simulator: React.FC<Esp32SimulatorProps> = ({
  devices,
  lastCall,
  onTriggerTest,
  onToggleMode,
}) => {
  const { lang } = useAuth();
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [testToken, setTestToken] = useState('DVG-1127-001');
  const [testCounter, setTestCounter] = useState('Counter 1');
  const [sending, setSending] = useState(false);

  const activeDevice = devices[selectedIdx] || devices[0] || null;
  const rawDisplayedToken =
    lastCall?.active === false
      ? 'No Active Token'
      : lastCall?.tokenNumber || activeDevice?.lastTokenDisplayed || 'No Active Token';
  const isIdleDisplay =
    lastCall?.active === false ||
    ['', 'NO ACTIVE TOKEN', 'READY', 'WAIT', '--'].includes(rawDisplayedToken.trim().toUpperCase());
  const displayedToken = isIdleDisplay
    ? tr(lang, 'No Active Token', 'ಸಕ್ರಿಯ ಟೋಕನ್ ಇಲ್ಲ')
    : rawDisplayedToken;
  const displayedCounter = isIdleDisplay
    ? '--'
    : lastCall?.counterNumber || activeDevice?.lastCounterDisplayed || 'HALL-1';
  const announcementText = isIdleDisplay
    ? tr(
        lang,
        'No active token — speaker silent and waiting for next token.',
        'ಸಕ್ರಿಯ ಟೋಕನ್ ಇಲ್ಲ — ಮುಂದಿನ ಟೋಕನ್‌ಗಾಗಿ ಕಾಯಲಾಗುತ್ತಿದೆ.'
      )
    : (lang === 'kn' ? lastCall?.announcementKn : lastCall?.announcementEn) ||
      activeDevice?.lastAnnouncementText ||
      tr(
        lang,
        'Waiting for counter officer to call next token',
        'ಮುಂದಿನ ಟೋಕನ್ ಕರೆಯಲು ಕೌಂಟರ್ ಅಧಿಕಾರಿಗಾಗಿ ಕಾಯಲಾಗುತ್ತಿದೆ'
      );

  const handleTest = async () => {
    if (!activeDevice || !onTriggerTest) return;
    setSending(true);
    try {
      await onTriggerTest(activeDevice.id, testToken, testCounter);
      announceTokenVoice(testToken, testCounter, lang);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
      {/* Physical ESP32 + 0.96" OLED Hardware Mockup */}
      <div className="portal-card lg:col-span-7 bg-slate-900 text-slate-100 rounded-xl border border-slate-700 p-6 flex flex-col justify-between">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <Cpu className="w-5 h-5 text-amber-400 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-white">
                {activeDevice ? activeDevice.name : tr(lang, 'ESP32-WROOM-32 Token Unit', 'ESP32-WROOM-32 ಟೋಕನ್ ಘಟಕ')}
              </p>
              <p className="text-xs text-slate-400 font-mono tabular-nums">
                {activeDevice?.deviceCode || 'ESP32-SIM'} · {tr(lang, 'Firmware', 'ಫರ್ಮ್‌ವೇರ್')}{' '}
                {activeDevice?.firmwareVersion || '1.2.0-esp32'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs font-mono text-emerald-400">
            <Wifi className="w-4 h-4" />
            <span>
              {activeDevice?.mode === 'hardware'
                ? translateStatus(lang, activeDevice.status)
                : tr(lang, 'SIMULATION ACTIVE', 'ಸಿಮ್ಯುಲೇಷನ್ ಸಕ್ರಿಯ')}
            </span>
          </div>
        </div>

        {/* SSD1306 128x64 Dual-Zone Yellow/Cyan OLED Simulation */}
        <div className="my-5 bg-black rounded-lg border-4 border-slate-800 p-5 shadow-inner">
          <div className="flex items-center justify-between text-[11px] font-mono text-amber-300 border-b border-amber-400/30 pb-2 mb-4">
            <span>{tr(lang, 'KA MUNICIPAL CORP · OLED 128×64', 'ಕರ್ನಾಟಕ ನಗರ ಪಾಲಿಕೆ · OLED 128×64')}</span>
            <span className="tabular-nums">I2C 0x3C · Wi-Fi OK</span>
          </div>
          <div className="text-center py-3">
            <p className="text-xs font-mono text-sky-300/80 tracking-wider">
              {tr(lang, 'NOW SERVING TOKEN', 'ಈಗ ಸೇವೆಯಲ್ಲಿರುವ ಟೋಕನ್')}
            </p>
            <p className="text-4xl sm:text-5xl font-mono font-bold tracking-widest text-sky-300 mt-1 tabular-nums">
              {displayedToken}
            </p>
            <p className="text-base font-mono text-amber-300 mt-3">
              {tr(lang, 'PROCEED TO:', 'ಕೌಂಟರ್‌ಗೆ ತೆರಳಿ:')} {displayedCounter.toUpperCase()}
            </p>
          </div>
        </div>

        {/* Speaker Output Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-800">
          <div className="flex items-center gap-2.5 text-xs text-slate-300 min-w-0">
            <Radio className="w-4 h-4 text-sky-400 shrink-0" />
            <span className="truncate">{announcementText}</span>
          </div>
          <button
            type="button"
            disabled={isIdleDisplay}
            onClick={() => !isIdleDisplay && announceTokenVoice(displayedToken, displayedCounter, lang)}
            className="portal-btn inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-white rounded-md border border-slate-700 transition-colors whitespace-nowrap shrink-0 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <Volume2 className="w-4 h-4" />
            <span>{tr(lang, 'Play Speaker Announcement', 'ಧ್ವನಿ ಪ್ರಕಟಣೆ ಪ್ಲೇ ಮಾಡಿ')}</span>
          </button>
        </div>
      </div>

      {/* Hardware Controls & Device Selector */}
      <div className="portal-card lg:col-span-5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 flex flex-col justify-between gap-4">
        <div>
          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {tr(lang, 'Connected ESP32 Display Units', 'ಸಂಪರ್ಕಿತ ESP32 ಪ್ರದರ್ಶನ ಘಟಕಗಳು')}
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {tr(
              lang,
              'Operates seamlessly in live Simulation Mode without physical hardware, or connects to real ESP32 devices over authenticated REST API.',
              'ಭೌತಿಕ ಹಾರ್ಡ್‌ವೇರ್ ಇಲ್ಲದೆಯೇ ನೇರ ಸಿಮ್ಯುಲೇಷನ್ ಮೋಡ್‌ನಲ್ಲಿ ಕಾರ್ಯನಿರ್ವಹಿಸುತ್ತದೆ ಅಥವಾ ದೃಢೀಕೃತ REST API ಮೂಲಕ ನೈಜ ESP32 ಸಾಧನಗಳಿಗೆ ಸಂಪರ್ಕಗೊಳ್ಳುತ್ತದೆ.'
            )}
          </p>

          <div className="mt-4 space-y-2 max-h-40 overflow-y-auto">
            {devices.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">
                {tr(lang, 'No ESP32 units registered for this office yet.', 'ಈ ಕಚೇರಿಗೆ ಇನ್ನೂ ಯಾವುದೇ ESP32 ಘಟಕಗಳನ್ನು ನೋಂದಾಯಿಸಲಾಗಿಲ್ಲ.')}
              </p>
            ) : (
              devices.map((dev, idx) => (
                <button
                  key={dev.id}
                  type="button"
                  onClick={() => setSelectedIdx(idx)}
                  className={`w-full text-left px-3 py-2.5 rounded-lg border text-xs transition-colors cursor-pointer ${
                    idx === selectedIdx
                      ? 'border-slate-900 dark:border-slate-300 bg-slate-50 dark:bg-slate-800'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {dev.deviceCode}
                    </span>
                    <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                      {dev.mode === 'simulation'
                        ? translateStatus(lang, 'simulated')
                        : translateStatus(lang, dev.status)}
                    </span>
                  </div>
                  <p className="text-slate-500 dark:text-slate-400 truncate mt-0.5">{dev.name}</p>
                </button>
              ))
            )}
          </div>
        </div>

        {activeDevice && onToggleMode && (
          <div className="flex items-center justify-between pt-3 border-t border-slate-200 dark:border-slate-800 text-xs">
            <span className="text-slate-600 dark:text-slate-400">
              {tr(lang, 'Operating Mode', 'ಕಾರ್ಯಾಚರಣೆಯ ಮೋಡ್')}
            </span>
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md">
              <button
                type="button"
                onClick={() => onToggleMode(activeDevice.id, 'simulation')}
                className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer ${
                  activeDevice.mode === 'simulation'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {tr(lang, 'Simulation', 'ಸಿಮ್ಯುಲೇಷನ್')}
              </button>
              <button
                type="button"
                onClick={() => onToggleMode(activeDevice.id, 'hardware')}
                className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer ${
                  activeDevice.mode === 'hardware'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {tr(lang, 'Hardware', 'ಹಾರ್ಡ್‌ವೇರ್')}
              </button>
            </div>
          </div>
        )}

        {activeDevice && onTriggerTest && (
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
              {tr(lang, 'Send Live Test Broadcast to OLED & Speaker', 'OLED ಮತ್ತು ಸ್ಪೀಕರ್‌ಗೆ ನೇರ ಪರೀಕ್ಷಾ ಪ್ರಸಾರ ಕಳುಹಿಸಿ')}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={testToken}
                onChange={(e) => setTestToken(e.target.value)}
                placeholder={tr(lang, 'Token No.', 'ಟೋಕನ್ ಸಂಖ್ಯೆ')}
                className="portal-input px-3 py-2 text-xs font-mono rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
              <input
                type="text"
                value={testCounter}
                onChange={(e) => setTestCounter(e.target.value)}
                placeholder={tr(lang, 'Counter', 'ಕೌಂಟರ್')}
                className="portal-input px-3 py-2 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
            <button
              type="button"
              onClick={handleTest}
              disabled={sending}
              className="portal-btn w-full py-2 px-4 text-xs font-semibold rounded-md bg-[#0B2545] hover:bg-[#13315C] text-white transition-colors disabled:opacity-50 cursor-pointer"
            >
              {sending
                ? tr(lang, 'Broadcasting...', 'ಪ್ರಸಾರವಾಗುತ್ತಿದೆ...')
                : tr(lang, 'Push Test Token to ESP32', 'ESP32 ಗೆ ಪರೀಕ್ಷಾ ಟೋಕನ್ ಕಳುಹಿಸಿ')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
