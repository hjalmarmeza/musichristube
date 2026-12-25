const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  'a[href]',
  'input:not([disabled])',
  '.card-editorial',
  '.card-square',
  '.genre-card',
  '.recent-grid-card',
  '.pinned-card',
  '.library-menu-row',
  '.playlist-row',
  '.track-row',
  '.menu-item',
  '.menu-quick-btn',
  '.modal-btn',
  '.mini-player',
].join(',');

const OVERLAY_SELECTORS = [
  '.modal-overlay',
  '.menu-overlay',
  '.full-player',
];

function isTvEnvironment(): boolean {
  try {
    if (new URLSearchParams(window.location.search).get('tv') === '1') {
      sessionStorage.setItem('mct_tv_mode', '1');
      return true;
    }
    if (sessionStorage.getItem('mct_tv_mode') === '1') return true;
  } catch {}
  return /Tizen|SMART-TV|SmartTV|Web0S|AFT|Android TV|GoogleTV/i.test(
    navigator.userAgent
  );
}

function getActiveScope(): HTMLElement {
  // Prefer the top-most open overlay so remote stays trapped inside dialogs/player
  for (const sel of OVERLAY_SELECTORS) {
    const matches = document.querySelectorAll<HTMLElement>(sel);
    for (let i = matches.length - 1; i >= 0; i--) {
      const el = matches[i];
      const style = window.getComputedStyle(el);
      if (style.display !== 'none' && style.visibility !== 'hidden') {
        return el;
      }
    }
  }
  return document.body;
}

function isVisible(el: HTMLElement): boolean {
  if (el.offsetParent === null) {
    const pos = window.getComputedStyle(el).position;
    if (pos !== 'fixed' && pos !== 'sticky') return false;
  }
  const rect = el.getBoundingClientRect();
  if (rect.width < 8 || rect.height < 8) return false;
  const style = window.getComputedStyle(el);
  return style.visibility !== 'hidden' && style.opacity !== '0' && style.display !== 'none';
}

function getCandidates(scope: HTMLElement): HTMLElement[] {
  const nodes = Array.from(scope.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
  const result: HTMLElement[] = [];
  for (const el of nodes) {
    // Skip elements inside hidden overlays when scope is body
    if (scope === document.body && el.closest('.entry-screen')) continue;
    // Skip disabled range input
    if (el instanceof HTMLInputElement && el.disabled) continue;
    if (!isVisible(el)) continue;
    if (!el.hasAttribute('tabindex') && el.tagName !== 'BUTTON' && el.tagName !== 'INPUT' && el.tagName !== 'A') {
      el.setAttribute('tabindex', '0');
    }
    result.push(el);
  }
  return result;
}

function setTvFocus(el: HTMLElement) {
  document.querySelectorAll('.tv-focus').forEach((n) => n.classList.remove('tv-focus'));
  el.classList.add('tv-focus');
  try {
    el.focus({ preventScroll: true });
  } catch {
    el.focus();
  }
  try {
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  } catch {
    el.scrollIntoView(false);
  }
}

function findNext(
  current: HTMLElement,
  candidates: HTMLElement[],
  dir: 'up' | 'down' | 'left' | 'right'
): HTMLElement | null {
  // Keep Left/Right strictly inside the floating bottom dock so it never jumps behind onto a list row
  const bottomNav = current.closest<HTMLElement>('.bottom-nav');
  if (bottomNav && (dir === 'left' || dir === 'right')) {
    const navBtns = Array.from(bottomNav.querySelectorAll<HTMLElement>('button:not([disabled])'));
    const curIdx = navBtns.indexOf(current);
    if (curIdx >= 0) {
      const targetIdx = dir === 'right' ? curIdx + 1 : curIdx - 1;
      return navBtns[targetIdx] || current;
    }
  }

  // Keep Left/Right inside the floating mini-player bar
  const miniBar = current.closest<HTMLElement>('.mini-player');
  if (miniBar && (dir === 'left' || dir === 'right')) {
    const miniItems = [
      miniBar,
      ...Array.from(miniBar.querySelectorAll<HTMLElement>('button:not([disabled])')),
    ];
    const curIdx = miniItems.indexOf(current);
    if (curIdx >= 0) {
      const targetIdx = dir === 'right' ? curIdx + 1 : curIdx - 1;
      return miniItems[targetIdx] || current;
    }
  }

  // Make stepping into and out of track-row action buttons (Pin / Heart / +) instant & predictable
  if (dir === 'right' && current.classList.contains('track-row')) {
    const innerBtns = candidates.filter(
      (el) => el !== current && current.contains(el) && el.tagName === 'BUTTON'
    );
    if (innerBtns.length > 0) {
      innerBtns.sort(
        (a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left
      );
      return innerBtns[0];
    }
  }
  if (dir === 'left' && current.tagName === 'BUTTON') {
    const parentRow = current.closest<HTMLElement>('.track-row');
    if (parentRow && candidates.includes(parentRow)) {
      const siblingLeft = candidates.filter(
        (el) =>
          el !== current &&
          parentRow.contains(el) &&
          el.tagName === 'BUTTON' &&
          el.getBoundingClientRect().left < current.getBoundingClientRect().left - 2
      );
      if (siblingLeft.length > 0) {
        siblingLeft.sort(
          (a, b) => b.getBoundingClientRect().left - a.getBoundingClientRect().left
        );
        return siblingLeft[0];
      }
      return parentRow;
    }
  }

  const from = current.getBoundingClientRect();
  const fx = from.left + from.width / 2;
  const fy = from.top + from.height / 2;

  let best: HTMLElement | null = null;
  let bestScore = Infinity;

  for (const el of candidates) {
    if (el === current) continue;
    // Don't jump between a parent container and its own child button on Up/Down
    if ((dir === 'up' || dir === 'down') && (current.contains(el) || el.contains(current))) {
      continue;
    }
    const r = el.getBoundingClientRect();
    const tx = r.left + r.width / 2;
    const ty = r.top + r.height / 2;
    const dx = tx - fx;
    const dy = ty - fy;

    // Require strict direction match
    let primary = 0;
    let perp = 0;
    if (dir === 'right') {
      if (dx <= 6) continue;
      // Avoid jumping from inside a row directly to a far-away element if sibling button is inside
      primary = dx;
      perp = Math.abs(dy);
    } else if (dir === 'left') {
      if (dx >= -6) continue;
      primary = -dx;
      perp = Math.abs(dy);
    } else if (dir === 'down') {
      if (dy <= 6) continue;
      primary = dy;
      perp = Math.abs(dx);
    } else if (dir === 'up') {
      if (dy >= -6) continue;
      primary = -dy;
      perp = Math.abs(dx);
    }

    // Prefer aligned items heavily on the perpendicular axis
    const score = primary + perp * (dir === 'left' || dir === 'right' ? 2.8 : 1.9);
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }

  return best;
}

function clickFirstMatching(selectors: string[]): boolean {
  for (const sel of selectors) {
    const el = document.querySelector<HTMLElement>(sel);
    if (el && isVisible(el)) {
      el.click();
      return true;
    }
  }
  return false;
}

const GEORADIO_SELECTOR = [
  'button:not([disabled])',
  'a[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  '.station-card',
  '.dial-station-card',
  '.genre-chip',
  '.genre-tile',
  '.chip-pop-country',
  '#btn-close-sleep',
].join(',');

const boundIframes = new WeakSet<HTMLIFrameElement>();

function attachGeoRadioIframeNav() {
  const iframe = document.querySelector<HTMLIFrameElement>('iframe[title="GeoRadio"]');
  if (!iframe || boundIframes.has(iframe)) return;
  boundIframes.add(iframe);

  const wire = () => {
    let win: Window | null = null;
    let doc: Document | null = null;
    try {
      win = iframe.contentWindow;
      doc = iframe.contentDocument;
      if (!win || !doc || !doc.body) return;
      // Access check (same-origin on GitHub Pages)
      void doc.location.href;
    } catch {
      return;
    }

    if ((win as unknown as { __mctTvBound?: boolean }).__mctTvBound) return;
    (win as unknown as { __mctTvBound?: boolean }).__mctTvBound = true;

    // On TV, skip GeoRadio's redundant "Comenzar" welcome portal immediately
    try {
      const w = win as unknown as { dismissWelcomePortal?: () => void };
      if (typeof w.dismissWelcomePortal === 'function') {
        w.dismissWelcomePortal();
      }
      const portal = doc.getElementById('welcome-portal');
      if (portal) portal.style.display = 'none';
    } catch {}

    // Inject TV focus ring + lightweight GPU overrides inside GeoRadio (never alters GeoRadio repo or mobile)
    if (!doc.getElementById('mct-tv-focus-style')) {
      const style = doc.createElement('style');
      style.id = 'mct-tv-focus-style';
      style.textContent = `
        .ambient-orb { display: none !important; }
        .glass-panel,
        .glass-effect,
        .spatial-pill-nav,
        .player-bar,
        .mobile-nav {
          backdrop-filter: none !important;
          -webkit-backdrop-filter: none !important;
        }
        html, body, * {
          scroll-behavior: auto !important;
        }
        .mct-tv-focus {
          outline: 3px solid #ff4d6d !important;
          outline-offset: 2px !important;
          box-shadow: 0 0 0 4px rgba(250, 36, 60, 0.28) !important;
          border-radius: 10px;
        }
        select.mct-tv-focus {
          background-color: rgba(250, 36, 60, 0.16) !important;
        }
      `;
      doc.head.appendChild(style);
    }

    const isVis = (el: HTMLElement, allowZeroOpacity = false): boolean => {
      if (el.offsetParent === null) {
        const pos = win!.getComputedStyle(el).position;
        if (pos !== 'fixed' && pos !== 'sticky') return false;
      }
      const r = el.getBoundingClientRect();
      if (r.width < 8 || r.height < 8) return false;
      const st = win!.getComputedStyle(el);
      if (st.visibility === 'hidden' || st.display === 'none') return false;
      if (!allowZeroOpacity && st.opacity === '0') return false;
      return true;
    };

    const getWelcomeBtn = (): HTMLElement | null => {
      const btn = doc!.querySelector<HTMLElement>('#btn-enter-app, .btn-welcome-enter');
      if (!btn) return null;
      const portal = btn.closest<HTMLElement>('#welcome-portal, .welcome-overlay, .welcome-portal');
      if (portal) {
        const pst = win!.getComputedStyle(portal);
        if (pst.display === 'none' || pst.visibility === 'hidden' || portal.classList.contains('hidden')) {
          return null;
        }
      }
      return isVis(btn, true) ? btn : null;
    };

    const getGeoScope = (): HTMLElement => {
      const sleepModal = doc!.getElementById('modal-sleep');
      if (sleepModal && !sleepModal.classList.contains('hidden') && isVis(sleepModal)) {
        return sleepModal;
      }
      const filtersPanel = doc!.getElementById('filters-panel');
      if (filtersPanel && filtersPanel.classList.contains('active') && isVis(filtersPanel)) {
        return filtersPanel;
      }
      return doc!.body;
    };

    const getItems = (scope: HTMLElement = getGeoScope()): HTMLElement[] => {
      const nodes = Array.from(scope.querySelectorAll<HTMLElement>(GEORADIO_SELECTOR));
      const out: HTMLElement[] = [];
      for (const el of nodes) {
        // Ignore hidden welcome portal children
        if (el.closest('#welcome-portal')) {
          const portal = el.closest<HTMLElement>('#welcome-portal');
          if (!portal || win!.getComputedStyle(portal).display === 'none') continue;
        }
        if (!isVis(el)) continue;
        if (
          !el.hasAttribute('tabindex') &&
          el.tagName !== 'BUTTON' &&
          el.tagName !== 'INPUT' &&
          el.tagName !== 'SELECT' &&
          el.tagName !== 'A'
        ) {
          el.setAttribute('tabindex', '0');
        }
        out.push(el);
      }
      return out;
    };

    const focusItem = (el: HTMLElement) => {
      doc!.querySelectorAll('.mct-tv-focus').forEach((n) => n.classList.remove('mct-tv-focus'));
      el.classList.add('mct-tv-focus');
      try {
        el.focus({ preventScroll: true });
      } catch {
        el.focus();
      }
      try {
        el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      } catch {
        el.scrollIntoView(false);
      }
    };

    const findGeoNext = (
      current: HTMLElement,
      items: HTMLElement[],
      dir: 'up' | 'down' | 'left' | 'right'
    ): HTMLElement | null => {
      // Lock Left/Right strictly inside GeoRadio pill header, bottom nav, and player bar
      if (dir === 'left' || dir === 'right') {
        const bar = current.closest<HTMLElement>('.spatial-pill-nav, .mobile-nav, #player-bar');
        if (bar) {
          const barItems = items.filter((el) => bar.contains(el));
          const idx = barItems.indexOf(current);
          if (idx >= 0) {
            const targetIdx = dir === 'right' ? idx + 1 : idx - 1;
            return barItems[targetIdx] || current;
          }
        }
      }

      // Predictable step into/out of station-card action buttons (heart/share)
      if (dir === 'right' && (current.classList.contains('station-card') || current.classList.contains('dial-station-card'))) {
        const innerBtns = items.filter(
          (el) => el !== current && current.contains(el) && el.tagName === 'BUTTON'
        );
        if (innerBtns.length > 0) {
          innerBtns.sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
          return innerBtns[0];
        }
      }
      if (dir === 'left' && current.tagName === 'BUTTON') {
        const card = current.closest<HTMLElement>('.station-card, .dial-station-card');
        if (card && items.includes(card)) {
          const leftSiblings = items.filter(
            (el) =>
              el !== current &&
              card.contains(el) &&
              el.tagName === 'BUTTON' &&
              el.getBoundingClientRect().left < current.getBoundingClientRect().left - 2
          );
          if (leftSiblings.length > 0) {
            leftSiblings.sort((a, b) => b.getBoundingClientRect().left - a.getBoundingClientRect().left);
            return leftSiblings[0];
          }
          return card;
        }
      }

      return findNext(current, items, dir);
    };

    const returnToMusiChris = () => {
      const backBtn = document.querySelector<HTMLElement>('.georadio-overlay .back-btn, .back-btn');
      if (backBtn) {
        backBtn.click();
      }
    };

    win.addEventListener(
      'keydown',
      (e: KeyboardEvent) => {
        const code = e.keyCode;
        const key = e.key;

        // Hardware Play/Pause/Next/Prev
        if (code === 415 || code === 19 || code === 10252) {
          e.preventDefault();
          const playBtn = doc!.querySelector<HTMLElement>('#btn-play-toggle, .btn-play-large, .btn-spotlight-play');
          playBtn?.click();
          return;
        }
        if (code === 417 || code === 10233) {
          e.preventDefault();
          doc!.querySelector<HTMLElement>('.btn-next')?.click();
          return;
        }
        if (code === 412 || code === 10232) {
          e.preventDefault();
          doc!.querySelector<HTMLElement>('.btn-prev')?.click();
          return;
        }

        // Return / Back / Escape -> close active GeoRadio modal or return straight to MusiChris
        if (code === 10009 || key === 'Escape') {
          e.preventDefault();
          const sleepModal = doc!.getElementById('modal-sleep');
          if (sleepModal && !sleepModal.classList.contains('hidden')) {
            doc!.getElementById('btn-close-sleep')?.click();
            window.setTimeout(() => {
              const items = getItems();
              if (items.length > 0) focusItem(items[0]);
            }, 100);
            return;
          }
          const filtersPanel = doc!.getElementById('filters-panel');
          if (filtersPanel && filtersPanel.classList.contains('active')) {
            doc!.getElementById('btn-close-filters')?.click();
            window.setTimeout(() => {
              const items = getItems();
              if (items.length > 0) focusItem(items[0]);
            }, 100);
            return;
          }
          returnToMusiChris();
          return;
        }

        let dir: 'up' | 'down' | 'left' | 'right' | null = null;
        if (key === 'ArrowUp' || code === 38) dir = 'up';
        else if (key === 'ArrowDown' || code === 40) dir = 'down';
        else if (key === 'ArrowLeft' || code === 37) dir = 'left';
        else if (key === 'ArrowRight' || code === 39) dir = 'right';

        const active = doc!.activeElement as HTMLElement | null;
        const inTextInput =
          active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA');
        const inSelect = active && active.tagName === 'SELECT';

        if (dir) {
          if (inTextInput && (dir === 'left' || dir === 'right')) return;
          e.preventDefault();
          const scope = getGeoScope();
          const items = getItems(scope);
          if (items.length === 0) return;

          if (!active || active === doc!.body || !items.includes(active)) {
            const preferred =
              scope.querySelector<HTMLElement>('#country-select, #city-select, .btn-spotlight-play, .station-card') ||
              items[0];
            focusItem(isVis(preferred) ? preferred : items[0]);
            return;
          }

          const next = findGeoNext(active, items, dir);
          if (next) {
            focusItem(next);
          } else if (dir === 'up' && scope === doc!.body) {
            // At the very top of GeoRadio, ArrowUp jumps to the "Volver a MusiChris" bar
            const backBtn = document.querySelector<HTMLElement>('.georadio-overlay .back-btn');
            if (backBtn) {
              doc!.querySelectorAll('.mct-tv-focus').forEach((n) => n.classList.remove('mct-tv-focus'));
              setTvFocus(backBtn);
            }
          }
          return;
        }

        if ((key === 'Enter' || code === 13) && active && active !== doc!.body) {
          // Let native TV <select> picker & text inputs handle Enter directly
          if (inTextInput || inSelect) return;
          e.preventDefault();
          e.stopPropagation();
          active.click();
          return;
        }
      },
      true
    );

    const focusGeoEntry = () => {
      try {
        iframe.focus();
      } catch {}
      const welcome = getWelcomeBtn();
      if (welcome) {
        focusItem(welcome);
        return true;
      }
      const countrySel = doc!.getElementById('country-select');
      if (countrySel && isVis(countrySel)) {
        focusItem(countrySel);
        return true;
      }
      const items = getItems();
      if (items.length > 0) {
        focusItem(items[0]);
        return true;
      }
      return false;
    };

    // Retry focusing Country selector / first visible station across initial load
    [250, 750, 1400].forEach((ms) => {
      window.setTimeout(() => {
        const cur = doc!.activeElement as HTMLElement | null;
        if (!cur || cur === doc!.body) {
          focusGeoEntry();
        }
      }, ms);
    });
  };

  iframe.addEventListener('load', wire);
  wire();
}

export function initTvNavigation() {
  const isTv = isTvEnvironment();
  if (isTv) {
    document.documentElement.classList.add('tv-mode');
    // Same-origin sessionStorage flag lets GeoRadio open straight to stations (no "Comenzar" screen on TV)
    try {
      sessionStorage.setItem('georadio_portal_dismissed', '1');
    } catch {}
    try {
      const tizenObj = (
        window as unknown as {
          tizen?: {
            tvinputdevice?: { registerKey?: (key: string) => void };
          };
        }
      ).tizen;
      const reg = tizenObj?.tvinputdevice?.registerKey;
      if (typeof reg === 'function') {
        ['MediaPlayPause', 'MediaPlay', 'MediaPause', 'MediaFastForward', 'MediaRewind', 'MediaTrackNext', 'MediaTrackPrevious'].forEach(
          (k) => {
            try {
              reg(k);
            } catch {}
          }
        );
      }
    } catch {}
  }

  let lastScope: HTMLElement | null = null;
  const ensureInitialFocus = () => {
    if (!document.documentElement.classList.contains('tv-mode')) return;
    // Never steal focus back from the GeoRadio iframe while user navigates inside it
    const active = document.activeElement as HTMLElement | null;
    if (active && active.tagName === 'IFRAME') return;
    const scope = getActiveScope();
    if (scope === lastScope && active && scope.contains(active) && active !== document.body && isVisible(active)) {
      active.classList.add('tv-focus');
      return;
    }
    const candidates = getCandidates(scope);
    if (candidates.length > 0) {
      lastScope = scope;
      // Prefer play button inside full player, otherwise first meaningful item
      const preferred =
        scope.querySelector<HTMLElement>('.play-btn-lg, .btn-play-pill, .modal-btn.confirm, .nav-item.active') ||
        candidates[0];
      if (preferred && isVisible(preferred)) {
        setTvFocus(preferred);
      } else {
        setTvFocus(candidates[0]);
      }
    }
  };

  if (isTv) {
    window.setTimeout(ensureInitialFocus, 2800);
    let mutTimer: number | null = null;
    const observer = new MutationObserver(() => {
      if (mutTimer !== null) return;
      mutTimer = window.setTimeout(() => {
        mutTimer = null;
        attachGeoRadioIframeNav();
        const scope = getActiveScope();
        if (scope !== lastScope) {
          ensureInitialFocus();
        }
      }, 180);
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  window.addEventListener(
    'keydown',
    (e: KeyboardEvent) => {
      const code = e.keyCode;
      const key = e.key;

      // Samsung TV hardware media keys
      if (code === 415 || code === 19 || code === 10252) {
        e.preventDefault();
        clickFirstMatching(['.full-player .play-btn-lg', '.mini-player [aria-label="Reproducir o pausar"]']);
        return;
      }
      if (code === 417 || code === 10233) {
        e.preventDefault();
        clickFirstMatching(['.full-player [aria-label="Siguiente"]', '.mini-player [aria-label="Siguiente"]']);
        return;
      }
      if (code === 412 || code === 10232) {
        e.preventDefault();
        clickFirstMatching(['.full-player [aria-label="Anterior"]']);
        return;
      }

      // Samsung TV Return / Back key (10009)
      if (code === 10009) {
        e.preventDefault();
        const scope = getActiveScope();
        if (scope !== document.body) {
          const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true });
          window.dispatchEvent(esc);
          window.setTimeout(ensureInitialFocus, 100);
          return;
        }
        if (clickFirstMatching(['.back-btn'])) {
          window.setTimeout(ensureInitialFocus, 100);
          return;
        }
        // Fallback: exit Tizen app cleanly if already at root
        try {
          const tizenObj = (window as unknown as { tizen?: { application?: { getCurrentApplication?: () => { exit?: () => void } } } }).tizen;
          tizenObj?.application?.getCurrentApplication?.().exit?.();
        } catch {}
        return;
      }

      // Spatial arrow navigation
      let dir: 'up' | 'down' | 'left' | 'right' | null = null;
      if (key === 'ArrowUp' || code === 38) dir = 'up';
      else if (key === 'ArrowDown' || code === 40) dir = 'down';
      else if (key === 'ArrowLeft' || code === 37) dir = 'left';
      else if (key === 'ArrowRight' || code === 39) dir = 'right';

      const active = document.activeElement as HTMLElement | null;
      const inTextInput =
        active &&
        (active.tagName === 'TEXTAREA' ||
          (active.tagName === 'INPUT' &&
            (active as HTMLInputElement).type !== 'range' &&
            (active as HTMLInputElement).type !== 'button'));

      if (dir) {
        // Don't hijack Left/Right inside a text input or range progress bar
        if (inTextInput && (dir === 'left' || dir === 'right')) return;
        if (active instanceof HTMLInputElement && active.type === 'range' && (dir === 'left' || dir === 'right')) {
          return;
        }
        if (!document.documentElement.classList.contains('tv-mode')) {
          document.documentElement.classList.add('tv-mode');
        }
        e.preventDefault();
        const scope = getActiveScope();
        const candidates = getCandidates(scope);
        if (candidates.length === 0) return;

        if (!active || active === document.body || !scope.contains(active)) {
          setTvFocus(candidates[0]);
          return;
        }
        if (dir === 'down' && active?.closest('.georadio-overlay')) {
          const iframe = document.querySelector<HTMLIFrameElement>('iframe[title="GeoRadio"]');
          if (iframe) {
            try {
              const idoc = iframe.contentDocument;
              const iwin = iframe.contentWindow;
              if (idoc && iwin) {
                const welcome = idoc.querySelector<HTMLElement>('#btn-enter-app, .btn-welcome-enter');
                const target =
                  welcome && iwin.getComputedStyle(welcome).display !== 'none' && !welcome.closest('.hidden')
                    ? welcome
                    : Array.from(idoc.querySelectorAll<HTMLElement>(GEORADIO_SELECTOR)).find((el) => {
                        const r = el.getBoundingClientRect();
                        const st = iwin.getComputedStyle(el);
                        return r.width >= 8 && r.height >= 8 && st.display !== 'none' && st.visibility !== 'hidden';
                      });
                if (target) {
                  document.querySelectorAll('.tv-focus').forEach((n) => n.classList.remove('tv-focus'));
                  iframe.focus();
                  idoc.querySelectorAll('.mct-tv-focus').forEach((n) => n.classList.remove('mct-tv-focus'));
                  target.classList.add('mct-tv-focus');
                  target.focus();
                  return;
                }
              }
            } catch {}
          }
        }
        const next = findNext(active, candidates, dir);
        if (next) {
          setTvFocus(next);
        }
        return;
      }

      // Ensure GeoRadio iframe is bound even if user opens Radio quickly
      if (document.querySelector('iframe[title="GeoRadio"]')) {
        attachGeoRadioIframeNav();
      }

      // Remote OK / Enter triggers focused card, row, or icon button reliably on Tizen
      if ((key === 'Enter' || code === 13) && active && active !== document.body) {
        if (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA') {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        active.click();
        window.setTimeout(ensureInitialFocus, 100);
        return;
      }
    },
    true
  );

  // Clear visual focus ring when user taps with mouse/touch
  window.addEventListener('pointerdown', () => {
    document.querySelectorAll('.tv-focus').forEach((n) => n.classList.remove('tv-focus'));
  });
}
