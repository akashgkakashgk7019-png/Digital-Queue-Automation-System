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
const IDLE_OLED_LABELS = new Set(['', 'NO ACTIVE TOKEN', 'READY', 'WAIT', '--', '—']);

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

  // Prevent duplicate speaker announcements when HTTP response + Socket.IO fire together
  const dedupeKey = `${cleanToken.toUpperCase()}|${cleanCounter.toUpperCase()}|${mode}`;
  const now = Date.now();
  if (dedupeKey === lastSpokenKey && now - lastSpokenAt < 3000) {
    return;
  }
  lastSpokenKey = dedupeKey;
  lastSpokenAt = now;

  playTokenChime();
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

  try {
    window.speechSynthesis.cancel();
    const spokenToken = cleanToken.replace(/-/g, ' ');
    const voices = window.speechSynthesis.getVoices();

    const speak = (text: string, langPref: string) => {
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = langPref;
      utter.rate = 0.94;
      const match = voices.find((v) => v.lang.toLowerCase().startsWith(langPref.slice(0, 2)));
      if (match) utter.voice = match;
      window.speechSynthesis.speak(utter);
    };

    if (mode === 'both' || mode === 'kn') {
      speak(`ಟೋಕನ್ ಸಂಖ್ಯೆ ${spokenToken}, ದಯವಿಟ್ಟು ${cleanCounter} ಗೆ ಬನ್ನಿ`, 'kn-IN');
    }
    if (mode === 'both' || mode === 'en') {
      speak(`Token number ${spokenToken}, please proceed to ${cleanCounter}.`, 'en-IN');
    }
  } catch {
    // Browser speech synthesis unavailable
  }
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
