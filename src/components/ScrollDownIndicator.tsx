import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDown } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';

/**
 * Pure scroll-state transition model for the Downward Scroll Arrow Indicator (↓).
 * Tracks scroll direction and position deterministically:
 *  1. Show only when additional content is available below the visible area.
 *  2. Hide automatically when scrolling downward.
 *  3. Show again when scrolling upward, provided more content remains below.
 *  4. Hide completely when reaching the bottom.
 *  5. Do not display when no additional content is available.
 */
export type ScrollDirection = 'up' | 'down' | 'idle';

export interface ScrollTrackState {
  visible: boolean;
  lastScrollTop: number;
  lastScrollHeight: number;
  initialized: boolean;
  direction: ScrollDirection;
  atBottom: boolean;
}

export interface ScrollMetrics {
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
}

export interface NavigationTargetInput {
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
  candidateOffsets: number[];
  configuredOffset?: number | null;
  minAdvancePx?: number;
  stepRatio?: number;
}

export interface NavigationDestination {
  targetScrollTop: number;
  mode: 'configured' | 'next-section' | 'step' | 'none';
}

export interface ScrollArrowNavigateDetail {
  id: string;
  variant: 'page' | 'section';
  mode: NavigationDestination['mode'];
  destinationY: number;
  targetSelector: string | null;
  targetElement: HTMLElement | null;
  container: HTMLElement | null;
}

export const OVERFLOW_THRESHOLD_PX = 20;
export const BOTTOM_THRESHOLD_PX = 20;
export const SCROLL_DELTA_THRESHOLD_PX = 2;
const SIGNIFICANT_HEIGHT_CHANGE_PX = 40;
const DEFAULT_MIN_ADVANCE_PX = 48;
const DEFAULT_STEP_RATIO = 0.72;
const CLICK_COOLDOWN_MS = 220;

export function createInitialScrollState(): ScrollTrackState {
  return {
    visible: false,
    lastScrollTop: 0,
    lastScrollHeight: 0,
    initialized: false,
    direction: 'idle',
    atBottom: false,
  };
}

export function computeNextScrollArrowState(
  prev: ScrollTrackState,
  metrics: ScrollMetrics
): ScrollTrackState {
  const scrollTop = Math.max(0, metrics.scrollTop);
  const scrollHeight = Math.max(0, metrics.scrollHeight);
  const clientHeight = Math.max(0, metrics.clientHeight);

  const maxScroll = Math.max(0, scrollHeight - clientHeight);
  const hasOverflow = maxScroll > OVERFLOW_THRESHOLD_PX;
  const remainingBelow = maxScroll - scrollTop;
  const atBottom = !hasOverflow || remainingBelow <= BOTTOM_THRESHOLD_PX;
  const hasMoreBelow = hasOverflow && !atBottom;

  const delta = prev.initialized ? scrollTop - prev.lastScrollTop : 0;
  const direction: ScrollDirection =
    delta > SCROLL_DELTA_THRESHOLD_PX
      ? 'down'
      : delta < -SCROLL_DELTA_THRESHOLD_PX
        ? 'up'
        : 'idle';

  // Hide completely when no overflow exists or bottom is reached
  if (!hasMoreBelow) {
    return {
      visible: false,
      lastScrollTop: scrollTop,
      lastScrollHeight: scrollHeight,
      initialized: true,
      direction,
      atBottom: true,
    };
  }

  // Initial mount / discovery with content available below
  if (!prev.initialized) {
    return {
      visible: true,
      lastScrollTop: scrollTop,
      lastScrollHeight: scrollHeight,
      initialized: true,
      direction: 'idle',
      atBottom: false,
    };
  }

  // Hide automatically when scrolling downward
  if (direction === 'down') {
    return {
      visible: false,
      lastScrollTop: scrollTop,
      lastScrollHeight: scrollHeight,
      initialized: true,
      direction: 'down',
      atBottom: false,
    };
  }

  // Show again when scrolling upward and content remains below
  if (direction === 'up') {
    return {
      visible: true,
      lastScrollTop: scrollTop,
      lastScrollHeight: scrollHeight,
      initialized: true,
      direction: 'up',
      atBottom: false,
    };
  }

  // No meaningful scroll movement: reveal if content newly became scrollable at top
  // (e.g., switching dashboard tabs or async data finishing load at scrollTop = 0)
  const prevHadOverflow = prev.lastScrollHeight - clientHeight > OVERFLOW_THRESHOLD_PX;
  const heightChangedSignificantly =
    Math.abs(scrollHeight - prev.lastScrollHeight) > SIGNIFICANT_HEIGHT_CHANGE_PX;

  if (scrollTop <= 2 && (!prevHadOverflow || heightChangedSignificantly)) {
    return {
      visible: true,
      lastScrollTop: scrollTop,
      lastScrollHeight: scrollHeight,
      initialized: true,
      direction: 'idle',
      atBottom: false,
    };
  }

  return {
    visible: prev.visible,
    lastScrollTop: prev.lastScrollTop,
    lastScrollHeight: scrollHeight,
    initialized: true,
    direction: prev.direction,
    atBottom: false,
  };
}

/**
 * Pure deterministic navigation target solver for the Downward Scroll Arrow Indicator.
 * Resolves in priority order:
 *  1. Explicit configured target offset (when configured via data-scroll-nav-target)
 *  2. Next logical section below current reading position (without skipping content)
 *  3. Readable viewport step fallback
 */
export function computeNavigationDestinationY(
  input: NavigationTargetInput
): NavigationDestination {
  const scrollTop = Math.max(0, input.scrollTop);
  const scrollHeight = Math.max(0, input.scrollHeight);
  const clientHeight = Math.max(0, input.clientHeight);
  const minAdvancePx = input.minAdvancePx ?? DEFAULT_MIN_ADVANCE_PX;
  const stepRatio = input.stepRatio ?? DEFAULT_STEP_RATIO;

  const maxScroll = Math.max(0, scrollHeight - clientHeight);
  const remaining = maxScroll - scrollTop;

  if (maxScroll <= OVERFLOW_THRESHOLD_PX || remaining <= BOTTOM_THRESHOLD_PX) {
    return { targetScrollTop: scrollTop, mode: 'none' };
  }

  // 1. Explicitly configured destination takes precedence
  if (
    typeof input.configuredOffset === 'number' &&
    Number.isFinite(input.configuredOffset)
  ) {
    const clamped = Math.max(0, Math.min(maxScroll, Math.round(input.configuredOffset)));
    if (Math.abs(clamped - scrollTop) > SCROLL_DELTA_THRESHOLD_PX) {
      return { targetScrollTop: clamped, mode: 'configured' };
    }
  }

  const fallbackStep = Math.max(120, Math.round(clientHeight * stepRatio));
  const maxSectionJump = Math.max(fallbackStep, Math.round(clientHeight * 0.95));

  // 2. Next logical section strictly below current scroll position
  const sortedOffsets = [...input.candidateOffsets]
    .filter((y) => Number.isFinite(y))
    .map((y) => Math.max(0, Math.min(maxScroll, Math.round(y))))
    .sort((a, b) => a - b);

  for (const offset of sortedOffsets) {
    if (offset >= scrollTop + minAdvancePx) {
      // If the next section is within a single viewport jump, navigate directly to it;
      // if it is farther away inside a very tall section, advance one readable step so content is never skipped.
      if (offset <= scrollTop + maxSectionJump) {
        return { targetScrollTop: offset, mode: 'next-section' };
      }
      break;
    }
  }

  // 3. Readable viewport step fallback
  const nextStepY = Math.min(maxScroll, Math.round(scrollTop + fallbackStep));
  if (nextStepY <= scrollTop + SCROLL_DELTA_THRESHOLD_PX) {
    return { targetScrollTop: scrollTop, mode: 'none' };
  }

  return { targetScrollTop: nextStepY, mode: 'step' };
}

interface ActiveIndicator {
  id: string;
  x: number;
  y: number;
  variant: 'page' | 'section';
  onDarkSurface: boolean;
}

const EXCLUDED_TAGS = new Set([
  'TEXTAREA',
  'SELECT',
  'INPUT',
  'IFRAME',
  'PRE',
  'CODE',
  'SVG',
  'CANVAS',
  'VIDEO',
]);

const MIN_SECTION_HEIGHT_PX = 110;
const MIN_SECTION_WIDTH_PX = 140;
const MIN_INDICATOR_SPACING_PX = 48;

function isElementVisible(el: HTMLElement, style: CSSStyleDeclaration): boolean {
  if (style.display === 'none' || style.visibility === 'hidden') return false;
  if (parseFloat(style.opacity || '1') <= 0.1) return false;
  if (el.closest('[aria-hidden="true"]')) return false;
  if (el.closest('[data-scroll-indicator-root="true"]')) return false;
  if (el.closest('[data-no-scroll-indicator="true"]')) return false;
  if (style.position !== 'fixed' && el.offsetParent === null) return false;
  return true;
}

function isDarkBackground(color: string): boolean {
  const match = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
  if (!match) return false;
  const r = Number(match[1]);
  const g = Number(match[2]);
  const b = Number(match[3]);
  const a = match[4] !== undefined ? Number(match[4]) : 1;
  if (a < 0.25) return false;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance < 0.42;
}

function detectDarkSurface(el: HTMLElement | null): boolean {
  let curr: HTMLElement | null = el;
  let steps = 0;
  while (curr && steps < 5) {
    const bg = window.getComputedStyle(curr).backgroundColor;
    if (bg && bg !== 'transparent' && bg !== 'rgba(0, 0, 0, 0)') {
      return isDarkBackground(bg);
    }
    curr = curr.parentElement;
    steps += 1;
  }
  return document.documentElement.classList.contains('dark');
}

function findTopmostFullscreenOverlay(): HTMLElement | null {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const candidates = document.querySelectorAll<HTMLElement>('.fixed');
  let bestEl: HTMLElement | null = null;
  let bestZ = -1;

  for (const el of Array.from(candidates)) {
    if (el.hasAttribute('data-scroll-indicator-root')) continue;
    const style = window.getComputedStyle(el);
    if (!isElementVisible(el, style)) continue;
    if (style.position !== 'fixed') continue;

    const rect = el.getBoundingClientRect();
    if (rect.width < vw * 0.85 || rect.height < vh * 0.85) continue;

    const z = parseInt(style.zIndex || '0', 10) || 0;
    if (z < 30) continue;

    // Confirm this fixed container is an actual modal/drawer wrapper containing content
    if (el.childElementCount === 0) continue;

    if (!bestEl || z >= bestZ) {
      bestEl = el;
      bestZ = z;
    }
  }

  return bestEl;
}

function isScrollableY(style: CSSStyleDeclaration): boolean {
  return style.overflowY === 'auto' || style.overflowY === 'scroll';
}

function isWithinVisibleScrollAncestors(el: HTMLElement, rect: DOMRect): boolean {
  let parent = el.parentElement;
  while (parent && parent !== document.body && parent !== document.documentElement) {
    const pStyle = window.getComputedStyle(parent);
    if (
      pStyle.overflowY === 'hidden' ||
      pStyle.overflowY === 'clip' ||
      pStyle.overflowY === 'auto' ||
      pStyle.overflowY === 'scroll'
    ) {
      const pRect = parent.getBoundingClientRect();
      if (rect.bottom > pRect.bottom + 6) return false;
      if (rect.top < pRect.top - rect.height + 64) return false;
    }
    parent = parent.parentElement;
  }
  return true;
}

function getMainContentCenterX(): number {
  const vw = window.innerWidth;
  const main = document.querySelector<HTMLElement>('main');
  if (main) {
    const style = window.getComputedStyle(main);
    if (isElementVisible(main, style)) {
      const rect = main.getBoundingClientRect();
      if (rect.width >= 260 && rect.left >= 0 && rect.right <= vw + 8) {
        return Math.round(rect.left + rect.width / 2);
      }
    }
  }
  return Math.round(vw / 2);
}

function getStickyHeaderOffsetPx(): number {
  const header = document.querySelector<HTMLElement>('header');
  if (!header) return 16;
  const style = window.getComputedStyle(header);
  if (!isElementVisible(header, style)) return 16;
  if (style.position === 'sticky' || style.position === 'fixed') {
    const rect = header.getBoundingClientRect();
    if (rect.top <= 4 && rect.height > 0 && rect.height < 180) {
      return Math.round(rect.bottom + 14);
    }
  }
  return 16;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function resolveConfiguredTarget(
  scope: HTMLElement | null
): { selector: string | null; element: HTMLElement | null } {
  const selector =
    scope?.dataset.scrollNavTarget?.trim() ||
    document.querySelector<HTMLElement>('main')?.dataset.scrollNavTarget?.trim() ||
    null;

  if (!selector) {
    return { selector: null, element: null };
  }

  try {
    const found =
      (scope ? scope.querySelector<HTMLElement>(selector) : null) ||
      document.querySelector<HTMLElement>(selector);
    if (found && isElementVisible(found, window.getComputedStyle(found))) {
      return { selector, element: found };
    }
  } catch {
    // Ignore invalid CSS selector cleanly without throwing
  }

  return { selector, element: null };
}

function collectPageSectionOffsets(headerOffsetPx: number): number[] {
  const root = document.querySelector<HTMLElement>('main') || document.body;
  const currentScrollY =
    window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0;

  const nodes = root.querySelectorAll<HTMLElement>(
    '[data-scroll-section], section, article, [role="region"], h2, h3'
  );

  const offsets: number[] = [];
  for (const node of Array.from(nodes)) {
    const style = window.getComputedStyle(node);
    if (!isElementVisible(node, style)) continue;
    const rect = node.getBoundingClientRect();
    if (rect.height < 24 || rect.width < 120) continue;
    const docTop = Math.max(0, Math.round(rect.top + currentScrollY - headerOffsetPx));
    offsets.push(docTop);
  }
  return offsets;
}

function collectContainerSectionOffsets(container: HTMLElement): number[] {
  const containerRect = container.getBoundingClientRect();
  const baseScrollTop = container.scrollTop;
  const offsets: number[] = [];

  const semanticNodes = container.querySelectorAll<HTMLElement>(
    '[data-scroll-section], section, article, tr, li'
  );
  const candidates =
    semanticNodes.length > 0
      ? Array.from(semanticNodes)
      : Array.from(container.children).filter((c): c is HTMLElement => c instanceof HTMLElement);

  for (const node of candidates) {
    const style = window.getComputedStyle(node);
    if (!isElementVisible(node, style)) continue;
    const rect = node.getBoundingClientRect();
    if (rect.height < 20) continue;
    const relTop = Math.max(0, Math.round(rect.top - containerRect.top + baseScrollTop - 8));
    offsets.push(relTop);
  }
  return offsets;
}

function getWindowScrollMetrics(): ScrollMetrics {
  const docEl = document.documentElement;
  const body = document.body;
  const scrollTop = window.scrollY || docEl.scrollTop || body.scrollTop || 0;
  const scrollHeight = Math.max(docEl.scrollHeight, body.scrollHeight);
  const clientHeight = window.innerHeight || docEl.clientHeight;
  return { scrollTop, scrollHeight, clientHeight };
}

/**
 * Upgraded Downward Scroll Arrow Indicator Manager.
 * Integrates three coordinated capabilities across Administrator, Municipal Officer,
 * and Citizen Dashboards while keeping existing manual scrolling (mouse wheel, touch,
 * trackpad, keyboard) 100% unchanged:
 *  1. Click Event: Controlled, cooldown-guarded click interaction on the arrow button.
 *  2. Navigation Action: Navigates cleanly to the configured target or next section below.
 *  3. Scroll Event: Single-registration passive scroll listener tracking direction, position, and visibility.
 */
export const ScrollDownIndicatorsManager: React.FC = () => {
  const { lang } = useAuth();
  const [indicators, setIndicators] = useState<ActiveIndicator[]>([]);

  const pageStateRef = useRef<ScrollTrackState>(createInitialScrollState());
  const sectionStatesRef = useRef<WeakMap<HTMLElement, ScrollTrackState>>(new WeakMap());
  const elementIdMapRef = useRef<WeakMap<HTMLElement, string>>(new WeakMap());
  const idToElementRef = useRef<Map<string, HTMLElement>>(new Map());
  const lastClickAtRef = useRef<Map<string, number>>(new Map());
  const nextIdRef = useRef<number>(1);
  const rafRef = useRef<number | null>(null);
  const lastSignatureRef = useRef<string>('');
  const listenersBoundRef = useRef<boolean>(false);

  useEffect(() => {
    // Guard against duplicate listener registration
    if (listenersBoundRef.current) return;
    listenersBoundRef.current = true;

    const getElementId = (el: HTMLElement): string => {
      let id = elementIdMapRef.current.get(el);
      if (!id) {
        id = `sec-${nextIdRef.current++}`;
        elementIdMapRef.current.set(el, id);
      }
      return id;
    };

    const evaluateAll = (scrolledTarget?: EventTarget | null) => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const topOverlay = findTopmostFullscreenOverlay();

      const nextIndicators: ActiveIndicator[] = [];
      const activeElements = new Map<string, HTMLElement>();

      const isTooClose = (x: number, y: number): boolean =>
        nextIndicators.some(
          (item) => Math.hypot(item.x - x, item.y - y) < MIN_INDICATOR_SPACING_PX
        );

      // 1. Evaluate inner scrollable sections (scoped to topmost modal/drawer if open)
      const searchRoot: ParentNode = topOverlay ?? document;
      const candidateElements: HTMLElement[] = [];

      if (topOverlay) {
        candidateElements.push(topOverlay);
      }

      const nodes = searchRoot.querySelectorAll<HTMLElement>(
        '[class*="overflow-y-auto"], [class*="overflow-auto"], [class*="overflow-y-scroll"], [class*="overflow-scroll"]'
      );
      for (const node of Array.from(nodes)) {
        if (node !== topOverlay) {
          candidateElements.push(node);
        }
      }

      for (const el of candidateElements) {
        if (EXCLUDED_TAGS.has(el.tagName)) continue;

        const style = window.getComputedStyle(el);
        if (!isScrollableY(style)) continue;
        if (!isElementVisible(el, style)) continue;

        const rect = el.getBoundingClientRect();
        if (
          !topOverlay &&
          style.position === 'fixed' &&
          rect.width >= vw * 0.9 &&
          rect.height >= vh * 0.9
        ) {
          continue;
        }

        if (el.clientHeight < MIN_SECTION_HEIGHT_PX || el.clientWidth < MIN_SECTION_WIDTH_PX) {
          continue;
        }

        const prevState = sectionStatesRef.current.get(el) ?? createInitialScrollState();
        const nextState = computeNextScrollArrowState(prevState, {
          scrollTop: el.scrollTop,
          scrollHeight: el.scrollHeight,
          clientHeight: el.clientHeight,
        });
        sectionStatesRef.current.set(el, nextState);

        if (!nextState.visible) continue;

        const visibleTop = Math.max(0, rect.top);
        const visibleBottom = Math.min(vh, rect.bottom);
        if (visibleBottom - visibleTop < 72) continue;
        if (rect.bottom > vh + 8 || rect.bottom < 72) continue;
        if (!isWithinVisibleScrollAncestors(el, rect)) continue;

        const centerX = Math.round(rect.left + rect.width / 2);
        const bottomY = Math.round(Math.min(rect.bottom, vh) - 18);

        if (centerX < 24 || centerX > vw - 24 || bottomY < 40 || bottomY > vh - 8) continue;
        if (isTooClose(centerX, bottomY)) continue;

        const id = getElementId(el);
        activeElements.set(id, el);
        nextIndicators.push({
          id,
          x: centerX,
          y: bottomY,
          variant: 'section',
          onDarkSurface: detectDarkSurface(el),
        });
      }

      // 2. Evaluate main window / document page scroll (suppressed while a full-screen overlay is open)
      const windowMetrics = getWindowScrollMetrics();
      if (scrolledTarget === window || scrolledTarget === document || !topOverlay) {
        pageStateRef.current = computeNextScrollArrowState(pageStateRef.current, windowMetrics);
      }

      if (!topOverlay && pageStateRef.current.visible) {
        const pageX = getMainContentCenterX();
        const pageY = Math.round(vh - 22);
        if (!isTooClose(pageX, pageY)) {
          nextIndicators.push({
            id: 'main-page',
            x: pageX,
            y: pageY,
            variant: 'page',
            onDarkSurface: document.documentElement.classList.contains('dark'),
          });
        }
      }

      idToElementRef.current = activeElements;

      const signature = nextIndicators
        .map((i) => `${i.id}:${i.x}:${i.y}:${i.variant}:${i.onDarkSurface ? 1 : 0}`)
        .join('|');

      if (signature !== lastSignatureRef.current) {
        lastSignatureRef.current = signature;
        setIndicators(nextIndicators);
      }
    };

    const scheduleEvaluation = (scrolledTarget?: EventTarget | null) => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null;
        evaluateAll(scrolledTarget);
      });
    };

    // Single capture-phase listener for inner scrollable elements only (never duplicates window scroll)
    const handleInnerScroll = (event: Event) => {
      const target = event.target;
      if (target === document || target === window) return;
      if (target instanceof HTMLElement) {
        scheduleEvaluation(target);
      }
    };

    // Single passive listener for main window scroll
    const handleWindowScroll = () => {
      scheduleEvaluation(window);
    };

    // Single passive listener for viewport resize / device orientation change
    const handleResize = () => {
      scheduleEvaluation(null);
    };

    document.addEventListener('scroll', handleInnerScroll, { capture: true, passive: true });
    window.addEventListener('scroll', handleWindowScroll, { passive: true });
    window.addEventListener('resize', handleResize, { passive: true });

    const mutationObserver = new MutationObserver((mutations) => {
      for (const m of mutations) {
        const target = m.target as HTMLElement | null;
        if (target?.closest?.('[data-scroll-indicator-root="true"]')) {
          continue;
        }
        scheduleEvaluation(null);
        return;
      }
    });

    mutationObserver.observe(document.body, {
      childList: true,
      subtree: true,
    });

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        scheduleEvaluation(null);
      });
      resizeObserver.observe(document.documentElement);
      resizeObserver.observe(document.body);
    }

    scheduleEvaluation(null);
    const settleTimer = window.setTimeout(() => scheduleEvaluation(null), 260);

    return () => {
      listenersBoundRef.current = false;
      window.clearTimeout(settleTimer);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
      document.removeEventListener('scroll', handleInnerScroll, { capture: true });
      window.removeEventListener('scroll', handleWindowScroll);
      window.removeEventListener('resize', handleResize);
      mutationObserver.disconnect();
      resizeObserver?.disconnect();
    };
  }, []);

  /**
   * Controlled Click Event + Navigation Action handler.
   * Executes only when the user explicitly clicks/taps the arrow button,
   * never interferes with manual scrolling, and guards against duplicate clicks.
   */
  const handleIndicatorClick = useCallback(
    (event: React.MouseEvent<HTMLButtonElement>, item: ActiveIndicator) => {
      event.stopPropagation();

      const now = Date.now();
      const prevClickAt = lastClickAtRef.current.get(item.id) ?? 0;
      if (now - prevClickAt < CLICK_COOLDOWN_MS) {
        return;
      }
      lastClickAtRef.current.set(item.id, now);

      const behavior: ScrollBehavior = prefersReducedMotion() ? 'auto' : 'smooth';

      if (item.variant === 'page') {
        const metrics = getWindowScrollMetrics();
        const headerOffsetPx = getStickyHeaderOffsetPx();
        const configured = resolveConfiguredTarget(null);

        let configuredOffset: number | null = null;
        if (configured.element) {
          const rect = configured.element.getBoundingClientRect();
          configuredOffset = Math.max(0, Math.round(rect.top + metrics.scrollTop - headerOffsetPx));
        }

        const candidateOffsets = collectPageSectionOffsets(headerOffsetPx);
        const destination = computeNavigationDestinationY({
          scrollTop: metrics.scrollTop,
          scrollHeight: metrics.scrollHeight,
          clientHeight: metrics.clientHeight,
          candidateOffsets,
          configuredOffset,
        });

        const navDetail: ScrollArrowNavigateDetail = {
          id: item.id,
          variant: 'page',
          mode: destination.mode,
          destinationY: destination.targetScrollTop,
          targetSelector: configured.selector,
          targetElement: configured.element,
          container: null,
        };

        const navEvent = new CustomEvent<ScrollArrowNavigateDetail>('ka-scroll-arrow-navigate', {
          cancelable: true,
          detail: navDetail,
        });
        const shouldRunDefault = window.dispatchEvent(navEvent);

        if (shouldRunDefault && destination.mode !== 'none') {
          window.scrollTo({
            top: destination.targetScrollTop,
            behavior,
          });
        }
        return;
      }

      // Inner scrollable section click + navigation action
      const container = idToElementRef.current.get(item.id) ?? null;
      if (!container || !container.isConnected) return;

      const configured = resolveConfiguredTarget(container);
      let configuredOffset: number | null = null;
      if (configured.element && container.contains(configured.element)) {
        const cRect = container.getBoundingClientRect();
        const tRect = configured.element.getBoundingClientRect();
        configuredOffset = Math.max(
          0,
          Math.round(tRect.top - cRect.top + container.scrollTop - 8)
        );
      }

      const candidateOffsets = collectContainerSectionOffsets(container);
      const destination = computeNavigationDestinationY({
        scrollTop: container.scrollTop,
        scrollHeight: container.scrollHeight,
        clientHeight: container.clientHeight,
        candidateOffsets,
        configuredOffset,
      });

      const navDetail: ScrollArrowNavigateDetail = {
        id: item.id,
        variant: 'section',
        mode: destination.mode,
        destinationY: destination.targetScrollTop,
        targetSelector: configured.selector,
        targetElement: configured.element,
        container,
      };

      const navEvent = new CustomEvent<ScrollArrowNavigateDetail>('ka-scroll-arrow-navigate', {
        cancelable: true,
        detail: navDetail,
      });
      const shouldRunDefault = window.dispatchEvent(navEvent);

      if (shouldRunDefault && destination.mode !== 'none') {
        container.scrollTo({
          top: destination.targetScrollTop,
          behavior,
        });
      }
    },
    []
  );

  if (typeof document === 'undefined' || indicators.length === 0) {
    return null;
  }

  const labelText =
    lang === 'kn' ? 'ಮುಂದಿನ ವಿಭಾಗಕ್ಕೆ ಕೆಳಗೆ ತೆರಳಿ' : 'Navigate to next section below';

  return createPortal(
    <div
      data-scroll-indicator-root="true"
      className="fixed inset-0 z-[80] pointer-events-none select-none overflow-hidden no-print"
      style={{ pointerEvents: 'none', userSelect: 'none' }}
    >
      {indicators.map((item) => {
        const isPage = item.variant === 'page';
        const sizeClass = isPage ? 'w-8 h-8' : 'w-6 h-6';
        const iconSizeClass = isPage ? 'w-4 h-4' : 'w-3.5 h-3.5';
        const surfaceClass = item.onDarkSurface
          ? 'bg-[#FFC928]/90 text-[#082B60] border-[#082B60]/35 shadow-[0_3px_10px_rgba(0,0,0,0.35)] hover:bg-[#FFC928]'
          : 'bg-[#082B60]/85 text-[#FFC928] border-white/40 shadow-[0_3px_10px_rgba(8,43,96,0.28)] hover:bg-[#082B60]';

        return (
          <button
            key={item.id}
            type="button"
            data-scroll-arrow-id={item.id}
            data-scroll-arrow-variant={item.variant}
            aria-label={labelText}
            title={labelText}
            onClick={(e) => handleIndicatorClick(e, item)}
            className={`fixed -translate-x-1/2 -translate-y-1/2 rounded-full border flex items-center justify-center pointer-events-auto cursor-pointer select-none transition-transform duration-150 hover:scale-105 active:scale-95 focus-visible:outline-2 focus-visible:outline-[#FFC928] focus-visible:outline-offset-2 ka-scroll-down-indicator ${sizeClass} ${surfaceClass}`}
            style={{
              left: `${item.x}px`,
              top: `${item.y}px`,
              touchAction: 'manipulation',
            }}
          >
            <ArrowDown className={iconSizeClass} strokeWidth={2.6} aria-hidden="true" />
          </button>
        );
      })}
    </div>,
    document.body
  );
};
