import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useMap,
} from '@vis.gl/react-google-maps';
import { AlertTriangle, CheckCircle2, ExternalLink, Globe, MapPin as MapPinIcon, Navigation } from 'lucide-react';
import {
  buildGoogleMapsLinks,
  hasValidCoordinates,
  parseCoordinate,
  sanitizeHttpUrl,
} from '../lib/officeLocator.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { tr } from '../i18n/translations.ts';

export interface MapPin {
  id: string | number;
  lat: number;
  lng: number;
  title: string;
  officeType?: string;
  subtitle?: string;
  locationLabel?: string;
  address?: string;
  details?: string;
  verificationStatus?: string;
  locationVerificationStatus?: string;
  sourceUrl?: string | null;
  locationSourceUrl?: string | null;
  services?: string[];
  verified?: boolean;
  color?: 'navy' | 'green' | 'amber' | 'red' | 'blue';
}

export interface RegionFocusTarget {
  lat: number;
  lng: number;
  zoom?: number;
  key: string;
}

export interface GoogleOfficeMapProps {
  pins: MapPin[];
  center?: [number, number];
  zoom?: number;
  onSelectLocation?: (lat: number, lng: number) => void;
  onPinClick?: (pin: MapPin) => void;
  selectedPinId?: string | number | null;
  userLocation?: [number, number] | null;
  userLocationLabel?: string;
  focusLocation?: [number, number] | null;
  focusNonce?: number;
  regionFocus?: RegionFocusTarget | null;
  fitToPins?: boolean;
  height?: number;
}

const PIN_PALETTE: Record<
  NonNullable<MapPin['color']>,
  { background: string; borderColor: string; selectedBg: string }
> = {
  navy: { background: '#0B2D6B', borderColor: '#ffffff', selectedBg: '#1557B0' },
  green: { background: '#15803D', borderColor: '#ffffff', selectedBg: '#16A34A' },
  amber: { background: '#B45309', borderColor: '#ffffff', selectedBg: '#D97706' },
  red: { background: '#DC2626', borderColor: '#ffffff', selectedBg: '#EF4444' },
  blue: { background: '#1D4ED8', borderColor: '#ffffff', selectedBg: '#2563EB' },
};

function isValidCoordinate(lat: unknown, lng: unknown): boolean {
  return hasValidCoordinates(lat, lng);
}

interface OfficeMarkerItemProps {
  pin: MapPin;
  userLocation: [number, number] | null;
  isSelected: boolean;
  isInfoOpen: boolean;
  onMarkerClick: (pin: MapPin) => void;
  onCloseInfo: () => void;
}

const OfficeMarkerItem: React.FC<OfficeMarkerItemProps> = ({
  pin,
  userLocation,
  isSelected,
  isInfoOpen,
  onMarkerClick,
  onCloseInfo,
}) => {
  const { lang } = useAuth();
  const [markerRef, marker] = useAdvancedMarkerRef();
  const palette = PIN_PALETTE[pin.color || 'navy'] || PIN_PALETTE.navy;
  const lat = parseCoordinate(pin.lat);
  const lng = parseCoordinate(pin.lng);
  const navLinks = buildGoogleMapsLinks({
    verified: pin.verified !== false,
    locationVerified: pin.verified !== false,
    lat,
    lng,
    title: pin.title,
    address: pin.address || pin.subtitle,
    originCoords: userLocation,
  });

  const safeSourceUrl = sanitizeHttpUrl(pin.sourceUrl);
  const safeLocationSourceUrl = sanitizeHttpUrl(pin.locationSourceUrl);

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat, lng }}
        title={pin.title}
        zIndex={isSelected ? 500 : 100}
        onClick={() => onMarkerClick({ ...pin, lat, lng })}
      >
        <Pin
          background={isSelected ? palette.selectedBg : palette.background}
          borderColor={isSelected ? '#D4AF37' : palette.borderColor}
          glyphColor="#ffffff"
          scale={isSelected ? 1.25 : 1.0}
        />
      </AdvancedMarker>

      {isInfoOpen && marker && (
        <InfoWindow anchor={marker} maxWidth={330} onCloseClick={onCloseInfo}>
          <div className="p-1 text-slate-900 space-y-2 max-w-[300px]">
            <div>
              <p className="text-sm font-bold text-[#0B2D6B] leading-snug">{pin.title}</p>
              {pin.officeType && (
                <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#1557B0]">
                  {pin.officeType}
                </p>
              )}
              {pin.locationLabel && (
                <p className="mt-0.5 text-[11px] font-medium text-slate-600">
                  {pin.locationLabel}
                </p>
              )}
              {pin.verificationStatus && (
                <p className="mt-0.5 text-[11px] font-semibold text-emerald-700 flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                  <span>{pin.verificationStatus}</span>
                </p>
              )}
              {pin.locationVerificationStatus && (
                <p className="mt-0.5 text-[11px] font-semibold text-[#1557B0] flex items-center gap-1">
                  <MapPinIcon className="w-3 h-3 shrink-0" />
                  <span>{pin.locationVerificationStatus}</span>
                </p>
              )}
            </div>

            {(pin.address || pin.subtitle) && (
              <p className="text-xs text-slate-700 leading-relaxed">{pin.address || pin.subtitle}</p>
            )}

            {pin.details && (
              <p className="text-[11px] text-slate-600 leading-snug">{pin.details}</p>
            )}

            {safeSourceUrl && pin.verified !== false && (
              <p className="text-[11px] text-slate-600">
                <a
                  href={safeSourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#1557B0] px-2.5 py-1.5 text-[11px] font-semibold text-[#1557B0] hover:bg-blue-50"
                >
                  <Globe className="w-3 h-3" />
                  <span>{tr(lang, 'Open Official Website', 'ಅಧಿಕೃತ ವೆಬ್‌ಸೈಟ್ ತೆರೆಯಿರಿ')}</span>
                </a>
              </p>
            )}

            {safeLocationSourceUrl && safeLocationSourceUrl !== safeSourceUrl && (
              <p className="text-[11px] text-slate-600">
                <span className="font-semibold text-slate-700">
                  {tr(lang, 'GPS Evidence:', 'GPS ಪುರಾವೆ:')}{' '}
                </span>
                <a
                  href={safeLocationSourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#1557B0] hover:underline break-all"
                >
                  {safeLocationSourceUrl.replace(/^https?:\/\//, '').replace(/\/$/, '')}
                </a>
              </p>
            )}

            {pin.services && pin.services.length > 0 && (
              <div className="pt-1 border-t border-slate-200">
                <p className="text-[11px] font-semibold text-slate-800">
                  {tr(lang, 'Available Services:', 'ಲಭ್ಯವಿರುವ ಸೇವೆಗಳು:')}
                </p>
                <p className="text-[11px] text-slate-600 leading-snug mt-0.5">
                  {pin.services.slice(0, 6).join(' · ')}
                  {pin.services.length > 6
                    ? ` (+${pin.services.length - 6} ${tr(lang, 'more', 'ಇನ್ನಷ್ಟು')})`
                    : ''}
                </p>
              </div>
            )}

            <p className="text-[10px] font-mono text-slate-500 tabular-nums">
              {lat.toFixed(4)}, {lng.toFixed(4)}
            </p>

            {navLinks.canNavigate && navLinks.openUrl && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-200">
                <a
                  href={navLinks.openUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-slate-100 hover:bg-slate-200 text-[#0B2D6B] text-[11px] font-semibold no-underline"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>
                    {navLinks.destinationType === 'search_only'
                      ? tr(lang, 'Search in Google Maps', 'Google Maps ನಲ್ಲಿ ಹುಡುಕಿ')
                      : tr(lang, 'Open in Google Maps', 'Google Maps ನಲ್ಲಿ ತೆರೆಯಿರಿ')}
                  </span>
                </a>
                {navLinks.directionsUrl && (
                  <a
                    href={navLinks.directionsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#1557B0] hover:bg-[#0B2D6B] text-white text-[11px] font-semibold no-underline"
                  >
                    <Navigation className="w-3 h-3" />
                    <span>{tr(lang, 'Get Directions', 'ಮಾರ್ಗಸೂಚಿ ಪಡೆಯಿರಿ')}</span>
                  </a>
                )}
              </div>
            )}
          </div>
        </InfoWindow>
      )}
    </>
  );
};

interface CameraControllerProps {
  pins: MapPin[];
  focusLocation: [number, number] | null;
  focusNonce: number;
  regionFocus: RegionFocusTarget | null;
  userLocation: [number, number] | null;
  fitToPins: boolean;
}

const MapCameraController: React.FC<CameraControllerProps> = ({
  pins,
  focusLocation,
  focusNonce,
  regionFocus,
  userLocation,
  fitToPins,
}) => {
  const map = useMap();
  const lastFitKeyRef = useRef<string>('');
  const lastFocusKeyRef = useRef<string>('');
  const lastRegionKeyRef = useRef<string>('');

  const pinsKey = pins
    .map((p) => `${p.id}:${parseCoordinate(p.lat).toFixed(4)},${parseCoordinate(p.lng).toFixed(4)}`)
    .join('|');
  const focusKey =
    focusLocation && isValidCoordinate(focusLocation[0], focusLocation[1])
      ? `${parseCoordinate(focusLocation[0]).toFixed(5)},${parseCoordinate(focusLocation[1]).toFixed(5)}#${focusNonce}`
      : '';
  const userKey =
    userLocation && isValidCoordinate(userLocation[0], userLocation[1])
      ? `${parseCoordinate(userLocation[0]).toFixed(5)},${parseCoordinate(userLocation[1]).toFixed(5)}`
      : '';
  const regionKey =
    regionFocus && isValidCoordinate(regionFocus.lat, regionFocus.lng)
      ? `${regionFocus.key}:${parseCoordinate(regionFocus.lat).toFixed(4)},${parseCoordinate(regionFocus.lng).toFixed(4)}@${regionFocus.zoom ?? 10}`
      : '';

  // Fit bounds when pin set changes and caller requests fitToPins
  useEffect(() => {
    if (!map) return;
    if (!fitToPins || !pinsKey) {
      lastFitKeyRef.current = '';
      return;
    }
    const nextFitKey = `${pinsKey}|${userKey}`;
    if (lastFitKeyRef.current === nextFitKey) return;

    const coords: Array<{ lat: number; lng: number }> = pins.map((p) => ({
      lat: parseCoordinate(p.lat),
      lng: parseCoordinate(p.lng),
    }));
    if (userLocation && isValidCoordinate(userLocation[0], userLocation[1])) {
      coords.push({
        lat: parseCoordinate(userLocation[0]),
        lng: parseCoordinate(userLocation[1]),
      });
    }

    if (coords.length === 1) {
      map.panTo(coords[0]);
      map.setZoom(15);
      lastFitKeyRef.current = nextFitKey;
    } else if (coords.length > 1) {
      let north = -90;
      let south = 90;
      let east = -180;
      let west = 180;
      for (const c of coords) {
        if (c.lat > north) north = c.lat;
        if (c.lat < south) south = c.lat;
        if (c.lng > east) east = c.lng;
        if (c.lng < west) west = c.lng;
      }
      map.fitBounds({ north, south, east, west }, 56);
      lastFitKeyRef.current = nextFitKey;
    }
  }, [map, fitToPins, pinsKey, userKey]);

  // Smoothly pan to selected Karnataka district/region when no verified GPS pins exist in the current filter
  useEffect(() => {
    if (!map) return;
    if (pins.length > 0 || focusKey || !regionKey || !regionFocus) {
      lastRegionKeyRef.current = '';
      return;
    }
    if (lastRegionKeyRef.current === regionKey) return;
    map.panTo({
      lat: parseCoordinate(regionFocus.lat),
      lng: parseCoordinate(regionFocus.lng),
    });
    map.setZoom(regionFocus.zoom ?? 10);
    lastRegionKeyRef.current = regionKey;
  }, [map, pins.length, focusKey, regionKey]);

  // Smoothly focus when a specific office or GPS point is selected
  useEffect(() => {
    if (!map) return;
    if (!focusKey || !focusLocation) {
      lastFocusKeyRef.current = '';
      return;
    }
    if (lastFocusKeyRef.current === focusKey) return;
    map.panTo({
      lat: parseCoordinate(focusLocation[0]),
      lng: parseCoordinate(focusLocation[1]),
    });
    const currentZoom = map.getZoom() ?? 7;
    if (currentZoom < 14) {
      map.setZoom(15);
    }
    lastFocusKeyRef.current = focusKey;
  }, [map, focusKey]);

  return null;
};

export const GoogleOfficeMap: React.FC<GoogleOfficeMapProps> = ({
  pins,
  center = [14.6, 75.7], // Karnataka geographic center
  zoom = 7,
  onSelectLocation,
  onPinClick,
  selectedPinId = null,
  userLocation = null,
  userLocationLabel = 'Your Selected / Current Location',
  focusLocation = null,
  focusNonce = 0,
  regionFocus = null,
  fitToPins = false,
  height = 420,
}) => {
  const { lang } = useAuth();
  const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
  const [mapLoadError, setMapLoadError] = useState<string | null>(null);
  const [openInfoPinId, setOpenInfoPinId] = useState<string | number | null>(selectedPinId);

  // Sync InfoWindow open state when parent selects an office card
  useEffect(() => {
    setOpenInfoPinId(selectedPinId);
  }, [selectedPinId]);

  // Listen for runtime Google Maps auth / quota / key restriction failures
  useEffect(() => {
    const handleLoadError = (ev: Event) => {
      const detail = (ev as CustomEvent<{ reason?: string }>).detail;
      setMapLoadError(
        detail?.reason ||
          tr(
            lang,
            'Google Maps could not be loaded. Please check API key and billing configuration.',
            'Google Maps ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು API ಕೀ ಮತ್ತು ಬಿಲ್ಲಿಂಗ್ ಸೆಟ್ಟಿಂಗ್ ಪರಿಶೀಲಿಸಿ.'
          )
      );
    };
    window.addEventListener('gmp-map-load-error', handleLoadError);
    return () => window.removeEventListener('gmp-map-load-error', handleLoadError);
  }, [lang]);

  // Only plot records with verified non-zero coordinates
  const validPins = useMemo(
    () =>
      pins.filter(
        (p) => p.verified !== false && isValidCoordinate(p.lat, p.lng)
      ),
    [pins]
  );

  const selectedPin = useMemo(
    () => validPins.find((p) => selectedPinId !== null && String(p.id) === String(selectedPinId)) || null,
    [validPins, selectedPinId]
  );

  // Fallback panel (missing API key OR Google Maps load failure) — NEVER uses OpenStreetMap tiles
  if (!apiKey || mapLoadError) {
    const fallbackLocations = selectedPin ? [selectedPin] : validPins.slice(0, 6);
    const isMissingKey = !apiKey;

    return (
      <div
        style={{ minHeight: `${height}px` }}
        className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/90 p-5 sm:p-6 flex flex-col justify-between gap-4"
        role="region"
        aria-label={tr(lang, 'Map temporarily unavailable', 'ನಕ್ಷೆ ತಾತ್ಕಾಲಿಕವಾಗಿ ಲಭ್ಯವಿಲ್ಲ')}
      >
        <div className="space-y-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-bold text-[#0B2D6B] dark:text-white">
                {isMissingKey
                  ? tr(lang, 'Google Maps API Configuration Required', 'Google Maps API ಸಂರಚನೆ ಅಗತ್ಯವಿದೆ')
                  : tr(lang, 'Map temporarily unavailable', 'ನಕ್ಷೆ ತಾತ್ಕಾಲಿಕವಾಗಿ ಲಭ್ಯವಿಲ್ಲ')}
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {isMissingKey
                  ? tr(
                      lang,
                      'Configure a valid VITE_GOOGLE_MAPS_API_KEY environment variable with Maps JavaScript API enabled, HTTP referrer restrictions applied, and active Google Cloud billing to display the interactive map.',
                      'ಸಂವಾದಾತ್ಮಕ ನಕ್ಷೆಯನ್ನು ತೋರಿಸಲು ಮಾನ್ಯವಾದ VITE_GOOGLE_MAPS_API_KEY ಅನ್ನು ಸಕ್ರಿಯ Maps JavaScript API ನೊಂದಿಗೆ ಸಂರಚಿಸಿ.'
                    )
                  : tr(
                      lang,
                      `${mapLoadError} Verified office addresses and external Google Maps directions remain available below.`,
                      'ನಕ್ಷೆ ಲೋಡ್ ಆಗಲಿಲ್ಲ. ಪರಿಶೀಲಿತ ಕಚೇರಿ ವಿಳಾಸಗಳು ಮತ್ತು ಬಾಹ್ಯ Google Maps ಮಾರ್ಗಸೂಚಿಗಳು ಕೆಳಗೆ ಲಭ್ಯವಿವೆ.'
                    )}
              </p>
            </div>
          </div>

          {fallbackLocations.length > 0 && (
            <div className="space-y-2 pt-2">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {tr(
                  lang,
                  `Verified Office Locations (${validPins.length} total):`,
                  `ಪರಿಶೀಲಿತ ಕಚೇರಿ ಸ್ಥಳಗಳು (ಒಟ್ಟು ${validPins.length}):`
                )}
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {fallbackLocations.map((loc) => {
                  const navLinks = buildGoogleMapsLinks({
                    verified: loc.verified !== false,
                    lat: loc.lat,
                    lng: loc.lng,
                    title: loc.title,
                    address: loc.address || loc.subtitle,
                    originCoords: userLocation,
                  });
                  return (
                    <div
                      key={loc.id}
                      className="rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 flex flex-col justify-between gap-2"
                    >
                      <div>
                        <p className="text-xs font-bold text-[#0B2D6B] dark:text-white">{loc.title}</p>
                        {loc.locationLabel && (
                          <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 mt-0.5">
                            {loc.locationLabel}
                          </p>
                        )}
                        <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                          {loc.address || loc.subtitle}
                        </p>
                        {loc.verificationStatus && (
                          <p className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 mt-1">
                            {loc.verificationStatus}
                          </p>
                        )}
                      </div>
                      {navLinks.canNavigate && navLinks.openUrl && navLinks.directionsUrl && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          <a
                            href={navLinks.openUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 text-[11px] font-semibold text-[#0B2D6B] dark:text-sky-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>{tr(lang, 'Open in Google Maps', 'Google Maps ನಲ್ಲಿ ತೆರೆಯಿರಿ')}</span>
                          </a>
                          <a
                            href={navLinks.directionsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#1557B0] hover:bg-[#0B2D6B] text-white text-[11px] font-semibold"
                          >
                            <Navigation className="w-3 h-3" />
                            <span>{tr(lang, 'Get Directions', 'ಮಾರ್ಗಸೂಚಿ ಪಡೆಯಿರಿ')}</span>
                          </a>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
          <MapPinIcon className="w-3.5 h-3.5 shrink-0" />
          <span>
            {tr(
              lang,
              'External Google Maps links use verified office latitude & longitude from the Karnataka portal database.',
              'ಬಾಹ್ಯ Google Maps ಲಿಂಕ್‌ಗಳು ಕರ್ನಾಟಕ ಪೋರ್ಟಲ್ ಡೇಟಾಬೇಸ್‌ನ ಪರಿಶೀಲಿತ ಕಚೇರಿ ಅಕ್ಷಾಂಶ ಮತ್ತು ರೇಖಾಂಶವನ್ನು ಬಳಸುತ್ತವೆ.'
            )}
          </span>
        </p>
      </div>
    );
  }

  return (
    <div
      style={{ height: `${height}px` }}
      className="w-full rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden relative bg-slate-100 dark:bg-slate-900"
    >
      <APIProvider
        apiKey={apiKey}
        libraries={['marker']}
        region="IN"
        language={lang}
        onError={() => {
          setMapLoadError(
            tr(
              lang,
              'Unable to connect to the Google Maps JavaScript API. Please check your network or API key settings.',
              'Google Maps JavaScript API ಗೆ ಸಂಪರ್ಕಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ನಿಮ್ಮ ನೆಟ್‌ವರ್ಕ್ ಅಥವಾ API ಕೀ ಪರಿಶೀಲಿಸಿ.'
            )
          );
        }}
      >
        <GoogleMap
          mapId="DEMO_MAP_ID"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          defaultCenter={{ lat: center[0], lng: center[1] }}
          defaultZoom={zoom}
          gestureHandling="greedy"
          mapTypeControl={true}
          streetViewControl={false}
          fullscreenControl={true}
          style={{ width: '100%', height: '100%' }}
          onClick={(ev) => {
            const latLng = ev.detail?.latLng;
            if (latLng && onSelectLocation) {
              onSelectLocation(Number(latLng.lat.toFixed(6)), Number(latLng.lng.toFixed(6)));
            }
          }}
        >
          <MapCameraController
            pins={validPins}
            focusLocation={focusLocation}
            focusNonce={focusNonce}
            regionFocus={regionFocus}
            userLocation={userLocation}
            fitToPins={fitToPins}
          />

          {validPins.map((pin) => {
            const isSelected = selectedPinId !== null && String(pin.id) === String(selectedPinId);
            const isInfoOpen = openInfoPinId !== null && String(pin.id) === String(openInfoPinId);
            return (
              <OfficeMarkerItem
                key={String(pin.id)}
                pin={pin}
                userLocation={userLocation}
                isSelected={isSelected}
                isInfoOpen={isInfoOpen}
                onMarkerClick={(clickedPin) => {
                  setOpenInfoPinId(clickedPin.id);
                  if (onPinClick) onPinClick(clickedPin);
                }}
                onCloseInfo={() => setOpenInfoPinId(null)}
              />
            );
          })}

          {userLocation && isValidCoordinate(userLocation[0], userLocation[1]) && (
            <AdvancedMarker
              position={{
                lat: parseCoordinate(userLocation[0]),
                lng: parseCoordinate(userLocation[1]),
              }}
              title={userLocationLabel}
              zIndex={450}
            >
              <div className="relative w-6 h-6 flex items-center justify-center">
                <span className="absolute inset-0 rounded-full bg-blue-500/25 border-2 border-blue-600/60" />
                <span className="w-3 h-3 rounded-full bg-blue-600 border-2 border-white shadow-sm" />
              </div>
            </AdvancedMarker>
          )}
        </GoogleMap>
      </APIProvider>
    </div>
  );
};
