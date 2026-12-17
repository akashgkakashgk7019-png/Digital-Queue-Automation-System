export function playTokenChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [659.25, 880]; // E5 -> A5 civic bell chime
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime + idx * 0.16);
      gain.gain.setValueAtTime(0.001, ctx.currentTime + idx * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + idx * 0.16 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + idx * 0.16 + 0.42);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + idx * 0.16);
      osc.stop(ctx.currentTime + idx * 0.16 + 0.45);
    });
  } catch {
    // Ignore audio context autoplay restrictions silently
  }
}

let lastSpokenKey = '';
let lastSpokenAt = 0;
let announcementId = 0;
const IDLE_OLED_LABELS = new Set(['', 'NO ACTIVE TOKEN', 'READY', 'WAIT', '--', '—']);
const DIGIT_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

function getVoicesWhenReady(): Promise<SpeechSynthesisVoice[]> {
  const synthesis = window.speechSynthesis;
  const loadedVoices = synthesis.getVoices();
  if (loadedVoices.length > 0) return Promise.resolve(loadedVoices);

  return new Promise((resolve) => {
    const finish = () => {
      window.clearTimeout(timeoutId);
      synthesis.removeEventListener('voiceschanged', handleVoicesChanged);
      resolve(synthesis.getVoices());
    };
    const handleVoicesChanged = () => {
      if (synthesis.getVoices().length > 0) finish();
    };
    const timeoutId = window.setTimeout(finish, 1200);
    synthesis.addEventListener('voiceschanged', handleVoicesChanged);
  });
}

function formatTokenForSpeech(token: string): string {
  return token
    .toUpperCase()
    .split(/[-\s]+/)
    .map((part) =>
      Array.from(part)
        .map((character) => (/\d/.test(character) ? DIGIT_WORDS[Number(character)] : character))
        .join(' ')
    )
    .join(', ');
}

function formatCounterForSpeech(counter: string): string {
  return counter.replace(/\d/g, (digit) => DIGIT_WORDS[Number(digit)]);
}

export function announceTokenVoice(
  tokenNumber: string,
  counterNumber: string,
  mode: 'both' | 'en' | 'kn' = 'both'
): void {
  const cleanToken = String(tokenNumber || '').trim();
  const cleanCounter = String(counterNumber || '').trim();
  if (IDLE_OLED_LABELS.has(cleanToken.toUpperCase())) {
    return;
  }

  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

  // Prevent duplicate speaker announcements when HTTP response + Socket.IO fire together
  const dedupeKey = `${cleanToken.toUpperCase()}|${cleanCounter.toUpperCase()}|${mode}`;
  const now = Date.now();
  if (dedupeKey === lastSpokenKey && now - lastSpokenAt < 3000) {
    return;
  }
  lastSpokenKey = dedupeKey;
  lastSpokenAt = now;

  const currentAnnouncementId = ++announcementId;
  const synthesis = window.speechSynthesis;
  synthesis.cancel();
  playTokenChime();
  void getVoicesWhenReady().then((voices) => {
    if (currentAnnouncementId !== announcementId) return;

    const findVoice = (language: string) =>
      voices.find((voice) => voice.lang.toLowerCase() === language.toLowerCase()) ||
      voices.find((voice) => voice.lang.toLowerCase().startsWith(language.slice(0, 2).toLowerCase()));
    const englishVoice = findVoice('en-IN') || findVoice('en-US') || findVoice('en');
    const kannadaVoice = findVoice('kn-IN') || findVoice('kn');
    const spokenToken = formatTokenForSpeech(cleanToken);
    const spokenCounter = formatCounterForSpeech(cleanCounter);
    const announcements: Array<{ text: string; language: string; voice?: SpeechSynthesisVoice }> = [];

    if ((mode === 'both' || mode === 'en') && englishVoice) {
      announcements.push({
        text: `Token number ${spokenToken}, please proceed to ${spokenCounter}.`,
        language: englishVoice.lang,
        voice: englishVoice,
      });
    } else if (mode === 'en' || mode === 'both') {
      announcements.push({
        text: `Token number ${spokenToken}, please proceed to ${spokenCounter}.`,
        language: 'en-IN',
      });
    }

    if ((mode === 'both' || mode === 'kn') && kannadaVoice) {
      announcements.push({
        text: `ಟೋಕನ್ ಸಂಖ್ಯೆ ${spokenToken}, ದಯವಿಟ್ಟು ${spokenCounter} ಗೆ ಬನ್ನಿ`,
        language: kannadaVoice.lang,
        voice: kannadaVoice,
      });
    } else if (mode === 'both' || mode === 'kn') {
      announcements.push({
        text: `ಟೋಕನ್ ಸಂಖ್ಯೆ ${spokenToken}, ದಯವಿಟ್ಟು ${spokenCounter} ಗೆ ಬನ್ನಿ`,
        language: 'kn-IN',
      });
    }

    for (const announcement of announcements) {
      const utterance = new SpeechSynthesisUtterance(announcement.text);
      utterance.lang = announcement.language;
      utterance.rate = 0.9;
      utterance.volume = 1;
      utterance.voice = announcement.voice || null;
      utterance.onerror = (event) => {
        if (event.error !== 'canceled' && event.error !== 'interrupted') {
          console.warn('Token voice announcement failed:', event.error);
        }
      };
      synthesis.speak(utterance);
    }
  }).catch((error: unknown) => {
    console.warn('Unable to load voices for token announcement:', error);
  });
}

// Haversine distance calculation in km between two lat/lng coordinates
export function calculateDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}
