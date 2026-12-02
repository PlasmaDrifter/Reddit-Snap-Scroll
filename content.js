(() => {
  'use strict';

  if (window.__redditSnapScrollLoaded) return;
  window.__redditSnapScrollLoaded = true;

  const DEFAULT_SETTINGS = Object.freeze({
    enabled: true,
    scrollMode: 'native', // 'native' | 'smooth' | 'instant'
    snapDuration: 480, // ms (used in 'smooth' timed mode)
    topPadding: 2, // px gap below sticky header
    minPeekPx: 4, // minimum visible px of bottom post before snapping
    cooldownMs: 0, // optional post-snap bounce guard in ms
    skipAds: true,
    altBypass: true,
    fastScrollBypass: true
  });

  const BOUNCE_WINDOW_MS = 35;
  const FAST_SCROLL_GAP_MS = 160;
  const FAST_SCROLL_HOLD_MS = 240;
  const DEFAULT_STEP_PX = 135;
  const NATIVE_SNAP_ESTIMATE_MS = 380;

  const api = globalThis.browser ?? globalThis.chrome;
  let settings = { ...DEFAULT_SETTINGS };
  let cachedFeedEl = null;

  const snapState = {
    animating: false,
    rafId: 0,
    que: [],
    startedAt: 0,
    lastFrameAt: 0,
    lastOwnScrollAt: 0,
    lastTargetEl: null,
    cooldownUntil: 0,
    savedScrollBehavior: null
  };

  const apzSnap = {
    active: false,
    targetY: 0,
    lastTargetEl: null,
    startedAt: 0,
    until: 0
  };

  const scrollState = {
    lastDownWheelTime: 0,
    lastNativeScrollAt: 0,
    rapidTicks: 0,
    fastScrollUntil: 0,
    wasFastScrolling: false
  };

  function clampNumber(val, min, max, fallback) {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  }

  function normalizeScrollMode(mode) {
    if (mode === 'native' || mode === 'smooth' || mode === 'instant') return mode;
    return DEFAULT_SETTINGS.scrollMode;
  }

  function applySettings(raw) {
    const next = { ...DEFAULT_SETTINGS, ...(raw || {}) };
    next.enabled = Boolean(next.enabled);
    next.scrollMode = normalizeScrollMode(next.scrollMode);
    next.snapDuration = clampNumber(next.snapDuration, 60, 600, DEFAULT_SETTINGS.snapDuration);
    next.topPadding = clampNumber(next.topPadding, 0, 40, DEFAULT_SETTINGS.topPadding);
    next.minPeekPx = clampNumber(next.minPeekPx, 4, 120, DEFAULT_SETTINGS.minPeekPx);
    next.cooldownMs = clampNumber(next.cooldownMs, 0, 500, DEFAULT_SETTINGS.cooldownMs);
    next.skipAds = Boolean(next.skipAds);
    next.altBypass = Boolean(next.altBypass);
    next.fastScrollBypass = Boolean(next.fastScrollBypass);
    settings = next;

    if (!settings.enabled) {
      cancelAnimation();
      apzSnap.active = false;
    }
  }

  async function loadSettings() {
    if (!api?.storage?.local) return;
    try {
      const stored = await api.storage.local.get(DEFAULT_SETTINGS);
      applySettings(stored);
    } catch {
      // Ignore transient storage errors
    }
  }

  if (api?.storage?.onChanged) {
    api.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== 'local') return;
      const patch = {};
      for (const [key, change] of Object.entries(changes)) {
        if (key in DEFAULT_SETTINGS) {
          patch[key] = change.newValue;
        }
      }
      if (Object.keys(patch).length > 0) {
        applySettings({ ...settings, ...patch });
      }
    });
  }

  loadSettings();

  function isCommentsOrNonFeedRoute() {
    const path = window.location.pathname || '';
    if (/\/comments(\/|$)/i.test(path)) return true;
    if (/\/(submit|settings|prefs|message|chat|notifications)(\/|$)/i.test(path)) return true;
    return false;
  }

  function hasBlockingModalOpen() {
    const modals = document.querySelectorAll(
      'dialog[open], [role="dialog"][aria-modal="true"], faceplate-dialog[open], shreddit-overlay[open]'
    );
    for (const modal of modals) {
      const rect = modal.getBoundingClientRect();
      if (rect.width > 120 && rect.height > 120) {
        const style = window.getComputedStyle(modal);
        if (style.display !== 'none' && style.visibility !== 'hidden') {
          return true;
        }
      }
    }
    return false;
  }

  function getEventTargetNode(event) {
    if (typeof event.composedPath === 'function') {
      const path = event.composedPath();
      if (path && path.length > 0) return path[0];
    }
    return event.target;
  }

  function getParentCrossingShadow(node) {
    if (!node) return null;
    if (node.parentElement) return node.parentElement;
    if (node.parentNode && typeof ShadowRoot !== 'undefined' && node.parentNode instanceof ShadowRoot) {
      return node.parentNode.host;
    }
    return null;
  }

  function isInteractiveInputTarget(node) {
    let cur = node;
    while (cur && cur !== document && cur !== document.documentElement) {
      if (cur instanceof HTMLElement) {
        const tag = cur.tagName.toLowerCase();
        if (
          tag === 'input' ||
          tag === 'textarea' ||
          tag === 'select' ||
          tag === 'embed' ||
          tag === 'object' ||
          cur.isContentEditable
        ) {
          return true;
        }
      }
      cur = getParentCrossingShadow(cur);
    }
    return false;
  }

  function isInsideProtectedScrollRegion(node) {
    let cur = node;
    const rootDocEl = document.scrollingElement || document.documentElement;

    while (cur && cur !== document && cur !== rootDocEl && cur !== document.body) {
      if (cur instanceof HTMLElement) {
        const tag = cur.tagName.toLowerCase();
        const role = cur.getAttribute('role');
        if (
          tag === 'reddit-sidebar-nav' ||
          cur.id === 'left-sidebar-container' ||
          cur.id === 'left-sidebar' ||
          role === 'menu' ||
          role === 'listbox' ||
          role === 'dialog'
        ) {
          return true;
        }

        if (cur.scrollHeight > cur.clientHeight + 4) {
          const style = window.getComputedStyle(cur);
          const overflowY = style.overflowY;
          if (overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') {
            if (cur.scrollTop + cur.clientHeight < cur.scrollHeight - 1) {
              return true;
            }
          }
        }
      }
      cur = getParentCrossingShadow(cur);
    }
    return false;
  }

  function isFixedTopHeaderElement(el, minWidth) {
    const rect = el.getBoundingClientRect();
    if (rect.width < minWidth || rect.height <= 0 || rect.height > 160) return 0;
    if (rect.top > 12 || rect.bottom <= 0) return 0;

    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return 0;
    if (style.position === 'fixed' || style.position === 'sticky') {
      return rect.bottom;
    }
    return 0;
  }

  function getStickyHeaderBottom() {
    const minWidth = window.innerWidth * 0.4;
    let maxBottom = 0;

    const primaryHeaders = document.querySelectorAll('reddit-header-large, shreddit-header, #header');
    for (const el of primaryHeaders) {
      const bottom = isFixedTopHeaderElement(el, minWidth);
      if (bottom > maxBottom) {
        maxBottom = bottom;
      }
    }
    if (maxBottom > 0) return maxBottom;

    const headers = document.querySelectorAll('header');
    for (const el of headers) {
      const bottom = isFixedTopHeaderElement(el, minWidth);
      if (bottom > maxBottom) {
        maxBottom = bottom;
      }
    }
    return maxBottom;
  }

  function getShredditFeedElement() {
    if (cachedFeedEl && cachedFeedEl.isConnected) {
      return cachedFeedEl;
    }
    cachedFeedEl = document.querySelector('shreddit-feed');
    return cachedFeedEl;
  }

  function isCandidatePostElement(el, hasShredditFeed) {
    if (!(el instanceof Element)) return false;
    const tag = el.tagName.toLowerCase();

    if (hasShredditFeed) {
      if (tag === 'shreddit-post') {
        return el.getAttribute('view-context') !== 'CommentsPage';
      }
      if (!settings.skipAds && tag === 'shreddit-ad-post') {
        return true;
      }
      return false;
    }

    if (tag === 'shreddit-post') {
      return el.getAttribute('view-context') !== 'CommentsPage';
    }
    if (!settings.skipAds && tag === 'shreddit-ad-post') {
      return true;
    }
    if (el.getAttribute('data-testid') === 'search-post-unit') return true;
    if (el.getAttribute('data-testid') === 'post-container') return true;
    if (el.classList.contains('thing') && el.classList.contains('link')) {
      return !(settings.skipAds && el.classList.contains('promoted'));
    }
    return false;
  }

  function validateProjectedCandidate(el, selector, minTop, maxTop, minBottom, projectedShift) {
    if (settings.skipAds && (el.classList.contains('promoted') || el.classList.contains('promotedlink'))) {
      return null;
    }

    const rect = el.getBoundingClientRect();
    if (rect.width < 40 || rect.height < 24) return null;

    const projTop = rect.top - projectedShift;
    const projBottom = rect.bottom - projectedShift;
    if (projTop <= minTop || projTop >= maxTop || projBottom <= minBottom) return null;

    if (selector && el.parentElement && el.parentElement.closest(selector)) return null;
    if (el.closest('[hidden], [aria-hidden="true"], aside, [role="dialog"], faceplate-dialog')) return null;

    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return null;

    return { el, projTop };
  }

  function getFeedSelector(hasShredditFeed) {
    if (hasShredditFeed) {
      return settings.skipAds
        ? 'shreddit-feed shreddit-post'
        : 'shreddit-feed shreddit-post, shreddit-feed shreddit-ad-post';
    }

    const parts = [
      'shreddit-post:not([view-context="CommentsPage"])',
      'div[data-testid="search-post-unit"]',
      '#siteTable > .thing.link',
      '[data-testid="post-container"]'
    ];
    if (!settings.skipAds) {
      parts.push('shreddit-ad-post');
    }
    return parts.join(', ');
  }

  function findPartiallyHiddenBottomPost(targetTop, viewportHeight, projectedShift = 0, anchorEl = null) {
    const minTop = targetTop + 16;
    const maxTop = viewportHeight - settings.minPeekPx;
    const minBottom = viewportHeight + 2;

    if (maxTop <= minTop) return null;

    const feedEl = getShredditFeedElement();
    const hasShredditFeed = Boolean(feedEl);
    const selector = getFeedSelector(hasShredditFeed);

    // O(1) hit-test along the feed column near the bottom peek boundary (when not projecting ahead)
    if (projectedShift === 0 && hasShredditFeed && typeof document.elementsFromPoint === 'function') {
      const feedRect = feedEl.getBoundingClientRect();
      if (feedRect.width > 40) {
        const sampleX = Math.round(feedRect.left + feedRect.width * 0.5);
        const sampleY = viewportHeight - Math.max(2, Math.floor(settings.minPeekPx / 2));

        if (sampleX > 0 && sampleX < window.innerWidth && sampleY > minTop) {
          const hitStack = document.elementsFromPoint(sampleX, sampleY);
          let adHit = false;
          let matched = null;

          // Walk outermost-to-innermost within stack to prefer outer post over embedded crosspost
          for (let i = hitStack.length - 1; i >= 0; i--) {
            const el = hitStack[i];
            if (!(el instanceof Element)) continue;
            if (settings.skipAds && el.tagName.toLowerCase() === 'shreddit-ad-post') {
              adHit = true;
              continue;
            }
            if (!isCandidatePostElement(el, true)) continue;
            const valid = validateProjectedCandidate(el, selector, minTop, maxTop, minBottom, 0);
            if (valid) {
              matched = valid;
              break;
            }
          }

          if (matched || adHit) {
            return matched;
          }
          if (hitStack.includes(feedEl)) {
            return null;
          }
        }
      }
    }

    const rawElements = document.querySelectorAll(selector);
    let best = null;
    let passedAnchor = !anchorEl || !anchorEl.isConnected;

    for (const el of rawElements) {
      if (!passedAnchor) {
        if (el === anchorEl) {
          passedAnchor = true;
        }
        continue;
      }
      if (!isCandidatePostElement(el, hasShredditFeed)) continue;
      if (settings.skipAds && (el.classList.contains('promoted') || el.classList.contains('promotedlink'))) {
        continue;
      }

      const rect = el.getBoundingClientRect();
      if (rect.width < 40 || rect.height < 24) continue;

      const projTop = rect.top - projectedShift;
      if (projTop >= maxTop) {
        // Posts are ordered top-to-bottom in feed; once past the bottom fold, stop scanning
        break;
      }
      const projBottom = rect.bottom - projectedShift;
      if (projTop <= minTop || projBottom <= minBottom) continue;

      if (selector && el.parentElement && el.parentElement.closest(selector)) continue;
      if (el.closest('[hidden], [aria-hidden="true"], aside, [role="dialog"], faceplate-dialog')) continue;

      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;

      if (!best || projTop < best.projTop) {
        best = { el, projTop };
      }
    }

    return best;
  }

  function disableCssSmoothScrollIfNeeded() {
    if (snapState.savedScrollBehavior !== null) return;
    const computed = window.getComputedStyle(document.documentElement);
    if (computed && computed.scrollBehavior === 'smooth') {
      snapState.savedScrollBehavior = document.documentElement.style.scrollBehavior;
      document.documentElement.style.scrollBehavior = 'auto';
    }
  }

  function restoreScrollBehavior() {
    if (snapState.savedScrollBehavior !== null) {
      document.documentElement.style.scrollBehavior = snapState.savedScrollBehavior;
      snapState.savedScrollBehavior = null;
    }
  }

  function cancelAnimation() {
    if (snapState.rafId) {
      cancelAnimationFrame(snapState.rafId);
      snapState.rafId = 0;
    }
    snapState.que.length = 0;
    snapState.animating = false;
    snapState.lastTargetEl = null;
    restoreScrollBehavior();
  }

  function getQueuedRemainingY() {
    let remaining = 0;
    for (const item of snapState.que) {
      remaining += (item.y - item.lastY);
    }
    return remaining;
  }

  // Michael Herf's viscous fluid pulse curve: zero initial velocity spike on impulse add
  function pulseRaw(x, scale = 4) {
    const s = x * scale;
    if (s < 1) {
      return s - (1 - Math.exp(-s));
    }
    const start = Math.exp(-1);
    const expx = 1 - Math.exp(-(s - 1));
    return start + expx * (1 - start);
  }

  const PULSE_NORM = 1 / pulseRaw(1, 4);

  function easePulse(t) {
    if (t >= 1) return 1;
    if (t <= 0) return 0;
    return pulseRaw(t, 4) * PULSE_NORM;
  }

  function stopLingeringNativeScrollIfNeeded(now) {
    if (now - scrollState.lastNativeScrollAt >= 180) return;
    const y = window.scrollY || document.documentElement.scrollTop || 0;
    const x = window.scrollX || document.documentElement.scrollLeft || 0;
    snapState.lastOwnScrollAt = now;
    try {
      window.scrollTo({ top: y, left: x, behavior: 'instant' });
    } catch {
      // Fallback for test environments that only accept numeric args
    }
  }

  function pushImpulse(distanceY, durationMs, targetEl = null) {
    const rounded = Math.round(distanceY);
    if (rounded <= 4) return;

    const now = performance.now();
    const wasEmpty = snapState.que.length === 0;

    if (wasEmpty) {
      stopLingeringNativeScrollIfNeeded(now);
      disableCssSmoothScrollIfNeeded();
      snapState.startedAt = now;
      snapState.lastFrameAt = now - 10;
    }
    if (targetEl) {
      snapState.lastTargetEl = targetEl;
    }

    snapState.que.push({
      y: rounded,
      lastY: 0,
      elapsed: wasEmpty ? 10 : 0,
      duration: Math.max(60, durationMs)
    });

    if (snapState.animating) return;
    snapState.animating = true;

    function step(timestamp) {
      if (!snapState.animating || isCommentsOrNonFeedRoute()) {
        cancelAnimation();
        return;
      }

      const rawDt = timestamp - snapState.lastFrameAt;
      const dt = rawDt > 0 ? Math.min(34, rawDt) : 16;
      snapState.lastFrameAt = timestamp;

      let scrollY = 0;
      const que = snapState.que;

      for (let i = 0; i < que.length; i++) {
        const item = que[i];
        item.elapsed += dt;
        const finished = item.elapsed >= item.duration;
        const progress = finished ? 1.0 : Math.max(0, item.elapsed / item.duration);
        const eased = easePulse(progress);

        const y = Math.trunc(item.y * eased - item.lastY);
        scrollY += y;
        item.lastY += y;

        if (finished) {
          que.splice(i, 1);
          i--;
        }
      }

      if (scrollY !== 0) {
        const scrollEl = document.scrollingElement || document.documentElement;
        const vh = document.documentElement.clientHeight || window.innerHeight;
        const curY = window.scrollY || scrollEl.scrollTop || 0;
        const maxY = Math.max(0, scrollEl.scrollHeight - vh);
        const stepY = Math.min(scrollY, Math.max(0, maxY - curY));

        if (stepY > 0) {
          snapState.lastOwnScrollAt = performance.now();
          if (typeof window.scrollBy === 'function') {
            window.scrollBy(0, stepY);
          } else {
            window.scrollTo(0, curY + stepY);
          }
        } else {
          cancelAnimation();
          return;
        }
      }

      if (que.length > 0) {
        snapState.rafId = requestAnimationFrame(step);
      } else {
        snapState.rafId = 0;
        snapState.animating = false;
        snapState.lastTargetEl = null;
        restoreScrollBehavior();
        snapState.cooldownUntil = settings.cooldownMs > 0 ? performance.now() + settings.cooldownMs : 0;
      }
    }

    snapState.rafId = requestAnimationFrame(step);
  }

  function triggerNativeSmoothTo(goalY, targetEl, now) {
    apzSnap.active = true;
    apzSnap.targetY = goalY;
    apzSnap.lastTargetEl = targetEl;
    apzSnap.startedAt = now;
    apzSnap.until = now + NATIVE_SNAP_ESTIMATE_MS;
    snapState.lastOwnScrollAt = now;

    try {
      window.scrollTo({
        top: goalY,
        left: window.scrollX || 0,
        behavior: 'smooth'
      });
    } catch {
      window.scrollTo(0, goalY);
    }
  }

  function getWheelStepPx(e) {
    const lineMode = typeof WheelEvent !== 'undefined' ? WheelEvent.DOM_DELTA_LINE : 1;
    const pageMode = typeof WheelEvent !== 'undefined' ? WheelEvent.DOM_DELTA_PAGE : 2;
    let deltaY = e.deltaY;
    if (e.deltaMode === lineMode) {
      deltaY *= 45;
    } else if (e.deltaMode === pageMode) {
      deltaY *= (document.documentElement.clientHeight || window.innerHeight);
    }
    return Math.max(DEFAULT_STEP_PX, Math.round(deltaY));
  }

  function resetFastScrollState() {
    scrollState.rapidTicks = 0;
    scrollState.fastScrollUntil = 0;
    scrollState.wasFastScrolling = false;
    scrollState.lastDownWheelTime = 0;
  }

  function handleActiveNativeSnapTick(e, now, currentY, maxY, vh) {
    if (now >= apzSnap.until || currentY >= apzSnap.targetY - 10) {
      apzSnap.active = false;
      return false;
    }

    if (now - apzSnap.startedAt < BOUNCE_WINDOW_MS) {
      e.preventDefault();
      return true;
    }

    if (settings.fastScrollBypass && scrollState.rapidTicks >= 2) {
      apzSnap.active = false;
      return false;
    }

    const remaining = Math.max(0, apzSnap.targetY - currentY);
    if (remaining > 16) {
      const targetTop = getStickyHeaderBottom() + settings.topPadding;
      const nextCandidate = findPartiallyHiddenBottomPost(
        targetTop,
        vh,
        remaining,
        apzSnap.lastTargetEl
      );
      if (nextCandidate) {
        const nextGoalY = Math.min(
          maxY,
          Math.round(currentY + remaining + (nextCandidate.projTop - targetTop))
        );
        if (nextGoalY > apzSnap.targetY + 4) {
          e.preventDefault();
          triggerNativeSmoothTo(nextGoalY, nextCandidate.el, now);
          return true;
        }
      }
    }

    apzSnap.active = false;
    return false;
  }

  function onWheel(e) {
    if (!settings.enabled) return;

    if (e.ctrlKey || e.shiftKey || e.metaKey || (settings.altBypass && e.altKey)) {
      return;
    }

    if (e.deltaY < 0) {
      resetFastScrollState();
      apzSnap.active = false;
      if (snapState.animating) {
        cancelAnimation();
      }
      return;
    }

    if (e.deltaY <= 0 || Math.abs(e.deltaY) < Math.abs(e.deltaX)) {
      return;
    }

    const now = performance.now();
    const prevDownTime = scrollState.lastDownWheelTime;
    const gap = now - prevDownTime;
    scrollState.lastDownWheelTime = now;

    if (prevDownTime > 0 && gap >= 0 && gap <= FAST_SCROLL_GAP_MS) {
      scrollState.rapidTicks += 1;
    } else {
      scrollState.rapidTicks = 0;
    }

    if (settings.fastScrollBypass && scrollState.rapidTicks >= 2) {
      scrollState.fastScrollUntil = now + FAST_SCROLL_HOLD_MS;
      scrollState.wasFastScrolling = true;
    }

    // Active JS timed animation path
    if (snapState.animating) {
      e.preventDefault();
      if (now - snapState.startedAt < BOUNCE_WINDOW_MS) {
        return;
      }

      if (isCommentsOrNonFeedRoute()) {
        cancelAnimation();
        return;
      }

      const scrollEl = document.scrollingElement || document.documentElement;
      const vh = document.documentElement.clientHeight || window.innerHeight;
      const curY = window.scrollY || scrollEl.scrollTop || 0;
      const maxY = Math.max(0, scrollEl.scrollHeight - vh);
      const queuedRemaining = getQueuedRemainingY();
      const roomLeft = maxY - (curY + queuedRemaining);

      if (roomLeft <= 4) {
        return;
      }

      const baseStep = getWheelStepPx(e);

      if (settings.fastScrollBypass && scrollState.rapidTicks >= 2) {
        const fastStep = Math.min(roomLeft, Math.round(baseStep * 1.35));
        pushImpulse(fastStep, Math.min(240, settings.snapDuration));
        return;
      }

      const targetTop = getStickyHeaderBottom() + settings.topPadding;
      const nextCandidate = findPartiallyHiddenBottomPost(
        targetTop,
        vh,
        queuedRemaining,
        snapState.lastTargetEl
      );
      if (nextCandidate) {
        const nextDelta = Math.min(roomLeft, Math.round(nextCandidate.projTop - targetTop));
        if (nextDelta > 4) {
          pushImpulse(nextDelta, settings.snapDuration, nextCandidate.el);
          return;
        }
      }

      pushImpulse(Math.min(roomLeft, baseStep), Math.min(220, settings.snapDuration));
      return;
    }

    const scrollEl = document.scrollingElement || document.documentElement;
    const viewportHeight = document.documentElement.clientHeight || window.innerHeight;
    const currentY = window.scrollY || scrollEl.scrollTop || 0;
    const maxY = Math.max(0, scrollEl.scrollHeight - viewportHeight);

    // Active native compositor snap path
    if (settings.scrollMode === 'native' && apzSnap.active) {
      if (handleActiveNativeSnapTick(e, now, currentY, maxY, viewportHeight)) {
        return;
      }
    }

    if (settings.fastScrollBypass) {
      if (now < scrollState.fastScrollUntil ||
          (scrollState.wasFastScrolling && now - scrollState.lastNativeScrollAt < 100)) {
        return;
      }
      scrollState.wasFastScrolling = false;
    }

    if (now < snapState.cooldownUntil) {
      e.preventDefault();
      return;
    }

    if (isCommentsOrNonFeedRoute()) {
      return;
    }

    if (maxY - currentY <= 4) {
      return;
    }

    const headerBottom = getStickyHeaderBottom();
    const targetTop = headerBottom + settings.topPadding;
    const candidate = findPartiallyHiddenBottomPost(targetTop, viewportHeight, 0, null);
    if (!candidate) {
      return;
    }

    if (hasBlockingModalOpen()) {
      return;
    }

    const targetNode = getEventTargetNode(e);
    if (isInteractiveInputTarget(targetNode) || isInsideProtectedScrollRegion(targetNode)) {
      return;
    }

    const deltaToTop = candidate.projTop - targetTop;
    if (deltaToTop <= 4) {
      return;
    }

    const goalDelta = Math.min(maxY - currentY, Math.round(deltaToTop));
    if (goalDelta <= 4) {
      return;
    }

    e.preventDefault();

    if (settings.scrollMode === 'native') {
      triggerNativeSmoothTo(currentY + goalDelta, candidate.el, now);
      return;
    }

    if (settings.scrollMode === 'instant' || settings.snapDuration <= 0) {
      disableCssSmoothScrollIfNeeded();
      snapState.lastOwnScrollAt = now;
      if (typeof window.scrollBy === 'function') {
        window.scrollBy(0, goalDelta);
      } else {
        window.scrollTo(0, currentY + goalDelta);
      }
      restoreScrollBehavior();
      snapState.cooldownUntil = now + (settings.cooldownMs > 0 ? settings.cooldownMs : BOUNCE_WINDOW_MS);
      return;
    }

    pushImpulse(goalDelta, settings.snapDuration, candidate.el);
  }

  const SCROLL_KEYS = new Set([
    'ArrowUp',
    'ArrowDown',
    'PageUp',
    'PageDown',
    'Home',
    'End',
    ' '
  ]);

  window.addEventListener('wheel', onWheel, { passive: false, capture: true });

  window.addEventListener('scroll', () => {
    const now = performance.now();
    if (!snapState.animating && !apzSnap.active && now - snapState.lastOwnScrollAt > 50) {
      scrollState.lastNativeScrollAt = now;
    }
  }, { passive: true });

  window.addEventListener('mousedown', () => {
    resetFastScrollState();
    apzSnap.active = false;
    if (snapState.animating) cancelAnimation();
  }, { passive: true, capture: true });

  window.addEventListener('touchstart', () => {
    resetFastScrollState();
    apzSnap.active = false;
    if (snapState.animating) cancelAnimation();
  }, { passive: true, capture: true });

  window.addEventListener('keydown', (e) => {
    if (SCROLL_KEYS.has(e.key)) {
      apzSnap.active = false;
      if (snapState.animating) {
        cancelAnimation();
      }
    }
  }, { passive: true, capture: true });

  window.addEventListener('popstate', () => {
    cachedFeedEl = null;
    resetFastScrollState();
    apzSnap.active = false;
    cancelAnimation();
    snapState.cooldownUntil = 0;
  });
})();
