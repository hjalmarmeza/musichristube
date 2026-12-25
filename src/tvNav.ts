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
  '.tv-radio-card',
  '.tv-media-card',
  '.tv-explore-banner',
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

function clearIframeTvFocus() {
  const iframe = document.querySelector<HTMLIFrameElement>('iframe[title="GeoRadio"]');
  if (!iframe) return;
  try {
    iframe.contentDocument
      ?.querySelectorAll('.mct-tv-focus')
      .forEach((n) => n.classList.remove('mct-tv-focus'));
  } catch {}
}

function clearParentTvFocus() {
  document.querySelectorAll('.tv-focus').forEach((n) => n.classList.remove('tv-focus'));
}

function canLeaveTextInput(el: HTMLElement, dir: 'left' | 'right'): boolean {
  if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return true;
  if (el instanceof HTMLInputElement && (el.type === 'range' || el.type === 'button' || el.type === 'checkbox' || el.type === 'radio')) {
    return el.type !== 'range';
  }
  const len = el.value.length;
  if (len === 0) return true;
  try {
    const start = el.selectionStart;
    const end = el.selectionEnd;
    if (start === null || end === null) return true;
    if (dir === 'left') return start === 0 && end === 0;
    return start === len && end === len;
  } catch {
    return true;
  }
}

function setTvFocus(el: HTMLElement) {
  clearIframeTvFocus();
  clearParentTvFocus();
  el.classList.add('tv-focus');
  try {
    el.focus({ preventScroll: true });
  } catch {
    el.focus();
  }
  // When focusing any top-of-page hero/header/category control, always reveal the FULL top of the page (y = 0)
  // so page titles and top halves of cinematic hero banners never stay clipped above the viewport!
  if (
    el.closest('.tv-home-hero, .tv-radio-hero, .tv-explore-banner, .tv-radio-header, .tv-lib-tiles')
  ) {
    window.scrollTo(0, 0);
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
    return;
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
  // Lock Left/Right cleanly across the top header bar of native TV Radio
  const tvRadioHeader = current.closest<HTMLElement>('.tv-radio-header');
  if (tvRadioHeader && (dir === 'left' || dir === 'right')) {
    const hdrItems = Array.from(
      tvRadioHeader.querySelectorAll<HTMLElement>('button:not([disabled])')
    ).sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
    const curIdx = hdrItems.indexOf(current);
    if (curIdx >= 0) {
      const targetIdx = dir === 'right' ? curIdx + 1 : curIdx - 1;
      return hdrItems[targetIdx] || current;
    }
  }

  // From TV Radio header, ArrowDown lands predictably on the Hero "Escuchar" button
  if (tvRadioHeader && dir === 'down') {
    const heroPlay = document.querySelector<HTMLElement>('.tv-radio-hero-play');
    if (heroPlay && isVisible(heroPlay)) return heroPlay;
  }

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

  // Predictable step into and out of tv-radio-card Heart button on L/R
  if (dir === 'right' && current.classList.contains('tv-radio-card')) {
    const heart = current.querySelector<HTMLElement>('.tv-radio-card-fav');
    if (heart && candidates.includes(heart)) return heart;
  }
  if (dir === 'left' && current.classList.contains('tv-radio-card-fav')) {
    const parentCard = current.closest<HTMLElement>('.tv-radio-card');
    if (parentCard && candidates.includes(parentCard)) return parentCard;
  }

  // Keep Up/Down clean across 4-column tv-radio-grid (skip inner heart buttons and floating mini-player)
  const inTvRadioGrid = Boolean(current.closest('.tv-radio-grid'));
  const navPool =
    dir === 'up' || dir === 'down'
      ? candidates.filter((el) => {
          if (el === current) return true;
          if (el.classList.contains('tv-radio-card-fav')) return false;
          if (inTvRadioGrid && el.closest('.mini-player')) return false;
          return true;
        })
      : candidates;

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

  for (const el of navPool) {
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
        /* TV Performance Shield: eliminate GPU-heavy blurs, infinite animations & canvas on Smart TVs */
        .spatial-ambient-canvas,
        .ambient-orb,
        .spotlight-blur-bg,
        #visualizer-canvas {
          display: none !important;
        }
        /* Hide desktop-only legacy buttons unused on TV (power & sparkles) */
        #btn-theme-toggle,
        #btn-logout {
          display: none !important;
        }
        html, body {
          background: #090910 !important;
        }
        *, *::before, *::after {
          backdrop-filter: none !important;
          -webkit-backdrop-filter: none !important;
          scroll-behavior: auto !important;
        }
        .spatial-pill-nav,
        .dynamic-island,
        .player-bar,
        #filters-panel,
        .mobile-nav {
          background: rgba(16, 18, 28, 0.96) !important;
          box-shadow: 0 8px 24px rgba(0, 0, 0, 0.55) !important;
        }
        .spotlight-card {
          background: linear-gradient(135deg, rgba(22, 26, 40, 0.96), rgba(16, 18, 28, 0.96)) !important;
          box-shadow: none !important;
          transition: none !important;
        }
        .station-card,
        .dial-station-card {
          background: #141622 !important;
          box-shadow: none !important;
          transition: none !important;
          will-change: auto !important;
          contain: layout style paint;
        }
        .station-card {
          content-visibility: auto;
          contain-intrinsic-size: 230px;
        }
        .station-card:hover,
        .dial-station-card:hover,
        .genre-chip:hover {
          transform: none !important;
          box-shadow: none !important;
        }
        .card-play-overlay,
        .btn-card-action,
        .genre-chip,
        .btn-tuner-toggle,
        .spatial-view-btn {
          box-shadow: none !important;
          transition: none !important;
        }
        .pulse,
        .dot-live,
        .card-mini-eq span,
        .d-eq-bar,
        .status-indicator .pulse {
          animation: none !important;
        }
        .mct-tv-focus {
          outline: 3px solid #ff4d6d !important;
          outline-offset: 2px !important;
          box-shadow: 0 0 0 4px rgba(250, 36, 60, 0.32) !important;
          border-radius: 12px;
          scroll-margin: 92px 24px 120px 24px;
        }
        select.mct-tv-focus {
          background-color: rgba(250, 36, 60, 0.16) !important;
        }
        #filters-panel {
          width: 340px !important;
        }
        #filters-panel .pop-chips-grid {
          display: grid !important;
          grid-template-columns: repeat(2, 1fr) !important;
          gap: 8px !important;
          margin-top: 8px !important;
        }
        #filters-panel .chip-pop-country {
          display: flex !important;
          align-items: center !important;
          gap: 6px !important;
          background: rgba(255, 255, 255, 0.08) !important;
          border: 1px solid rgba(255, 255, 255, 0.14) !important;
          color: #ffffff !important;
          padding: 9px 10px !important;
          border-radius: 12px !important;
          font-size: 0.78rem !important;
          font-weight: 600 !important;
          cursor: pointer !important;
          text-align: left !important;
        }
        #filters-panel .chip-pop-country.mct-tv-focus {
          background: rgba(250, 36, 60, 0.24) !important;
          border-color: #ff4d6d !important;
        }
        #filters-panel #btn-close-filters {
          background: rgba(255, 255, 255, 0.08) !important;
          border: 1px solid rgba(255, 255, 255, 0.14) !important;
          color: #ffffff !important;
          width: 32px !important;
          height: 32px !important;
          border-radius: 50% !important;
          display: inline-flex !important;
          align-items: center !important;
          justify-content: center !important;
        }
        #filters-panel #btn-fav-country,
        #filters-panel #btn-fav-city {
          color: rgba(255, 255, 255, 0.85) !important;
        }
      `;
      doc.head.appendChild(style);
    }

    // Remove the 60fps visualizer canvas on TV to free GPU memory (GeoRadio guards missing canvas cleanly)
    try {
      const vc = doc.getElementById('visualizer-canvas');
      if (vc) {
        vc.setAttribute('width', '0');
        vc.setAttribute('height', '0');
        vc.remove();
      }
    } catch {}

    const isVis = (el: HTMLElement, allowZeroOpacity = false): boolean => {
      const r = el.getBoundingClientRect();
      if (r.width < 8 || r.height < 8) return false;
      const st = win!.getComputedStyle(el);
      if (st.visibility === 'hidden' || st.display === 'none') return false;
      if (!allowZeroOpacity && (st.opacity === '0' || st.pointerEvents === 'none')) return false;

      // Reject elements hidden inside collapsed/invisible ancestors (e.g. #apple-genre-tiles.collapsed).
      // Note: Do NOT check ast.pointerEvents === 'none' on ancestors because .spatial-header sets
      // pointer-events: none while .spatial-pill-nav resets pointer-events: auto (inherited into el).
      let anc: HTMLElement | null = el.parentElement;
      while (anc && anc !== doc!.body && anc !== doc!.documentElement) {
        if (anc.classList.contains('hidden') || anc.classList.contains('collapsed')) {
          return false;
        }
        const ast = win!.getComputedStyle(anc);
        if (ast.display === 'none' || ast.visibility === 'hidden') return false;
        if (!allowZeroOpacity && ast.opacity === '0') {
          return false;
        }
        const ar = anc.getBoundingClientRect();
        if (
          (ast.overflow === 'hidden' || ast.overflowY === 'hidden' || ast.overflow === 'clip') &&
          (ar.height < 4 || ar.width < 4)
        ) {
          return false;
        }
        anc = anc.parentElement;
      }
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
      // Never leave a dual focus ring on the parent MusiChris bar while inside GeoRadio
      clearParentTvFocus();
      doc!.querySelectorAll('.mct-tv-focus').forEach((n) => n.classList.remove('mct-tv-focus'));
      el.classList.add('mct-tv-focus');
      try {
        el.focus({ preventScroll: true });
      } catch {
        el.focus();
      }
      try {
        if (el.closest('.dial-horizontal-shelf, .genre-compact-strip')) {
          el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        } else {
          el.scrollIntoView({ block: 'nearest' });
        }
      } catch {
        el.scrollIntoView(false);
      }
    };

    const sortByVisualX = (list: HTMLElement[]): HTMLElement[] =>
      list.slice().sort((a, b) => {
        const ra = a.getBoundingClientRect();
        const rb = b.getBoundingClientRect();
        if (Math.abs(ra.left - rb.left) > 4) return ra.left - rb.left;
        return ra.top - rb.top;
      });

    const getSpotlightBtns = (items: HTMLElement[]): HTMLElement[] => {
      const box = doc!.getElementById('station-spotlight');
      if (!box) return [];
      return sortByVisualX(
        items.filter((el) => box.contains(el) && el.tagName === 'BUTTON')
      );
    };

    const findGeoNext = (
      current: HTMLElement,
      items: HTMLElement[],
      dir: 'up' | 'down' | 'left' | 'right'
    ): HTMLElement | null => {
      // Lock Left/Right strictly inside GeoRadio header bar, shelves, bottom nav, and player bar
      if (dir === 'left' || dir === 'right') {
        const bar = current.closest<HTMLElement>(
          '.spatial-pill-nav, .mobile-nav, #player-bar, .dial-horizontal-shelf, .genre-compact-strip, .spotlight-action-wrap'
        );
        if (bar) {
          // For shelves containing cards with inner buttons, keep L/R strictly on top-level cards/controls
          const rawBarItems = items.filter((el) => {
            if (!bar.contains(el)) return false;
            if (
              bar.classList.contains('dial-horizontal-shelf') &&
              el.tagName === 'BUTTON' &&
              el.closest('.dial-station-card')
            ) {
              return false;
            }
            return true;
          });
          const barItems = sortByVisualX(rawBarItems);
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

      // On vertical navigation, step cleanly card-to-card (skip tiny child heart buttons inside cards)
      // and jump predictably from top header into the spotlight hero button when visible.
      if (dir === 'down' || dir === 'up') {
        const inHeaderBar = Boolean(current.closest('.spatial-pill-nav'));
        if (dir === 'down' && inHeaderBar) {
          const spotlightBtns = getSpotlightBtns(items);
          const playSpotlight =
            spotlightBtns.find((b) => b.id === 'btn-spotlight-play') || spotlightBtns[0];
          if (
            playSpotlight &&
            playSpotlight.getBoundingClientRect().top > current.getBoundingClientRect().bottom - 4
          ) {
            return playSpotlight;
          }
        }
        // Step cleanly from #country-select -> #city-select -> quick chips inside #filters-panel
        const filtersPanel = doc!.getElementById('filters-panel');
        if (filtersPanel && filtersPanel.contains(current)) {
          if (current.id === 'country-select') {
            if (dir === 'down') {
              const city = doc!.getElementById('city-select');
              if (city && items.includes(city)) return city;
            } else {
              const favC = doc!.getElementById('btn-fav-country');
              if (favC && items.includes(favC)) return favC;
            }
          } else if (current.id === 'city-select') {
            if (dir === 'up') {
              const favCity = doc!.getElementById('btn-fav-city');
              const country = doc!.getElementById('country-select');
              if (favCity && items.includes(favCity)) return favCity;
              if (country && items.includes(country)) return country;
            } else {
              const firstChip = items.find((el) => el.classList.contains('chip-pop-country'));
              if (firstChip) return firstChip;
            }
          }
        }

        const inPlayerBar = Boolean(current.closest('#player-bar, .dynamic-island-wrapper'));
        const verticalItems = items.filter((el) => {
          if (el === current) return true;
          // Never bounce into the sticky bottom floating player dock while scrolling rows of stations
          if (!inPlayerBar && el.closest('#player-bar, .dynamic-island-wrapper')) {
            return false;
          }
          if (el.tagName === 'BUTTON') {
            const parentCard = el.closest<HTMLElement>('.station-card, .dial-station-card');
            if (parentCard && items.includes(parentCard)) return false;
          }
          return true;
        });

        // If currently on a card's inner heart button and moving up/down, navigate relative to its parent card
        const anchorCard =
          current.tagName === 'BUTTON'
            ? current.closest<HTMLElement>('.station-card, .dial-station-card')
            : null;
        const anchor = anchorCard && verticalItems.includes(anchorCard) ? anchorCard : current;

        return findNext(anchor, verticalItems, dir);
      }

      return findNext(current, items, dir);
    };

    const focusRadioTabAfterReturn = () => {
      const findRadioTab = (): HTMLElement | null => {
        const navBtns = Array.from(
          document.querySelectorAll<HTMLElement>('.bottom-nav button:not([disabled])')
        );
        return (
          navBtns.find((b) => (b.textContent || '').toLowerCase().includes('radio')) ||
          document.querySelector<HTMLElement>('.bottom-nav button.active') ||
          navBtns[0] ||
          null
        );
      };
      [80, 220].forEach((ms) => {
        window.setTimeout(() => {
          if (document.querySelector('.georadio-overlay')) return;
          const radioBtn = findRadioTab();
          if (radioBtn && isVisible(radioBtn)) {
            setTvFocus(radioBtn);
          }
        }, ms);
      });
    };

    const returnToMusiChris = () => {
      doc!.querySelectorAll('.mct-tv-focus').forEach((n) => n.classList.remove('mct-tv-focus'));
      const backBtn = document.querySelector<HTMLElement>('.georadio-overlay .back-btn, .back-btn');
      if (backBtn) {
        backBtn.click();
      }
      focusRadioTabAfterReturn();
    };

    // Guard against double-toggle on buttons when BOTH our keydown handler (.click())
    // and the browser's native Enter/OK activation fire back-to-back on the same button.
    let lastSyntheticClickEl: HTMLElement | null = null;
    let lastSyntheticClickAt = 0;
    doc.addEventListener(
      'click',
      (ev: MouseEvent) => {
        if (!lastSyntheticClickEl) return;
        const now = Date.now();
        if (now - lastSyntheticClickAt > 300) {
          lastSyntheticClickEl = null;
          return;
        }
        const clicked = ev.target as HTMLElement | null;
        if (
          clicked &&
          (clicked === lastSyntheticClickEl || lastSyntheticClickEl.contains(clicked))
        ) {
          ev.preventDefault();
          ev.stopImmediatePropagation();
          lastSyntheticClickEl = null;
        }
      },
      true
    );

    const triggerSafeClick = (el: HTMLElement) => {
      // Clear guard first so this synthetic click itself passes cleanly
      lastSyntheticClickEl = null;
      el.click();
      // Then block any duplicate native Enter-to-click firing within 300ms
      lastSyntheticClickEl = el;
      lastSyntheticClickAt = Date.now();
    };

    // Track #filters-panel ("Sintonizador Mundial") opening/closing so remote lands straight on #country-select
    let lastTriggerBeforeFilters: HTMLElement | null = null;
    const filtersPanelEl = doc.getElementById('filters-panel');
    if (filtersPanelEl) {
      let wasActive = filtersPanelEl.classList.contains('active');
      const panelObserver = new MutationObserver(() => {
        const isActive = filtersPanelEl.classList.contains('active');
        if (isActive && !wasActive) {
          wasActive = true;
          const cur = doc!.activeElement as HTMLElement | null;
          if (cur && cur !== doc!.body && !filtersPanelEl.contains(cur)) {
            lastTriggerBeforeFilters = cur;
          } else {
            lastTriggerBeforeFilters = doc!.getElementById('btn-tuner-toggle');
          }
          window.setTimeout(() => {
            if (!filtersPanelEl.classList.contains('active')) return;
            const target =
              doc!.getElementById('country-select') ||
              doc!.getElementById('city-select') ||
              filtersPanelEl.querySelector<HTMLElement>('.chip-pop-country') ||
              doc!.getElementById('btn-close-filters');
            if (target && isVis(target)) focusItem(target);
          }, 80);
        } else if (!isActive && wasActive) {
          wasActive = false;
          window.setTimeout(() => {
            const tunerBtn = doc!.getElementById('btn-tuner-toggle');
            if (lastTriggerBeforeFilters && isVis(lastTriggerBeforeFilters)) {
              focusItem(lastTriggerBeforeFilters);
            } else if (tunerBtn && isVis(tunerBtn)) {
              focusItem(tunerBtn);
            } else {
              const items = getItems();
              if (items.length > 0) focusItem(items[0]);
            }
          }, 120);
        }
      });
      panelObserver.observe(filtersPanelEl, { attributes: true, attributeFilter: ['class'] });
    }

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
            // panelObserver handles restoring focus cleanly back to #btn-tuner-toggle
            doc!.getElementById('btn-close-filters')?.click();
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

        if (dir) {
          // Only let Left/Right stay inside a text input while moving through typed text;
          // when empty (or at cursor edge), let remote step seamlessly to neighboring header controls!
          if (inTextInput && (dir === 'left' || dir === 'right') && active && !canLeaveTextInput(active, dir)) {
            return;
          }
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

          // From ANY control in the top header bar, ArrowUp returns cleanly to "Volver a MusiChris"
          if (dir === 'up' && scope === doc!.body && active.closest('.spatial-pill-nav')) {
            const backBtn = document.querySelector<HTMLElement>('.georadio-overlay .back-btn');
            if (backBtn) {
              setTvFocus(backBtn);
              return;
            }
          }

          const next = findGeoNext(active, items, dir);
          if (next) {
            focusItem(next);
          } else if (dir === 'up' && scope === doc!.body) {
            // At the very top of GeoRadio, ArrowUp jumps to the "Volver a MusiChris" bar
            const backBtn = document.querySelector<HTMLElement>('.georadio-overlay .back-btn');
            if (backBtn) {
              setTvFocus(backBtn);
            }
          }
          return;
        }

        if (
          (key === 'Enter' || e.code === 'Enter' || e.code === 'NumpadEnter' || code === 13) &&
          !e.repeat
        ) {
          const target =
            active && active !== doc!.body
              ? active
              : doc!.querySelector<HTMLElement>('.mct-tv-focus');
          if (target && target !== doc!.body) {
            const tInText = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA';
            const tInSelect = target.tagName === 'SELECT';
            // Let native TV <select> picker & text inputs handle Enter directly
            if (tInText || tInSelect) return;
            e.preventDefault();
            e.stopPropagation();
            triggerSafeClick(target);
            return;
          }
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
      const headerActive = doc!.querySelector<HTMLElement>(
        '.spatial-pill-nav .spatial-view-btn.active, .spatial-pill-nav .spatial-view-btn, #btn-tuner-toggle'
      );
      if (headerActive && isVis(headerActive)) {
        focusItem(headerActive);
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
    if (active && active.tagName === 'IFRAME') {
      clearParentTvFocus();
      return;
    }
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
        scope.querySelector<HTMLElement>(
          '.tv-radio-picker-btn.is-quick, .play-btn-lg, .btn-play-pill, .modal-btn.confirm, .tv-radio-hero-play, .nav-item.active'
        ) || candidates[0];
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

  // Guard against double-toggle on parent buttons (Heart, Pin, Guardar, Play/Pause, etc.)
  // when both our keydown handler (.click()) and the browser's native Enter-to-click fire back-to-back.
  let lastParentSyntheticClickEl: HTMLElement | null = null;
  let lastParentSyntheticClickAt = 0;
  document.addEventListener(
    'click',
    (ev: MouseEvent) => {
      if (!lastParentSyntheticClickEl) return;
      const now = Date.now();
      if (now - lastParentSyntheticClickAt > 300) {
        lastParentSyntheticClickEl = null;
        return;
      }
      const clicked = ev.target as HTMLElement | null;
      if (
        clicked &&
        (clicked === lastParentSyntheticClickEl || lastParentSyntheticClickEl.contains(clicked))
      ) {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        lastParentSyntheticClickEl = null;
      }
    },
    true
  );

  const triggerParentSafeClick = (el: HTMLElement) => {
    lastParentSyntheticClickEl = null;
    el.click();
    lastParentSyntheticClickEl = el;
    lastParentSyntheticClickAt = Date.now();
  };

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

      // Samsung TV Return / Back key (10009) or Escape while GeoRadio overlay is open
      if (code === 10009 || (key === 'Escape' && document.querySelector('.georadio-overlay'))) {
        e.preventDefault();
        const scope = getActiveScope();
        if (scope !== document.body) {
          const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true });
          window.dispatchEvent(esc);
          window.setTimeout(ensureInitialFocus, 100);
          return;
        }
        const hadGeo = Boolean(document.querySelector('.georadio-overlay'));
        if (clickFirstMatching(['.back-btn'])) {
          clearIframeTvFocus();
          if (hadGeo) {
            [80, 220].forEach((ms) => {
              window.setTimeout(() => {
                if (document.querySelector('.georadio-overlay')) return;
                const navBtns = Array.from(
                  document.querySelectorAll<HTMLElement>('.bottom-nav button:not([disabled])')
                );
                const radioBtn =
                  navBtns.find((b) => (b.textContent || '').toLowerCase().includes('radio')) ||
                  document.querySelector<HTMLElement>('.bottom-nav button.active') ||
                  navBtns[0];
                if (radioBtn && isVisible(radioBtn)) setTvFocus(radioBtn);
              }, ms);
            });
          } else {
            window.setTimeout(ensureInitialFocus, 100);
          }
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
        // Never hijack Arrow keys from the GeoRadio iframe on the parent window
        if (active && active.tagName === 'IFRAME') return;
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
          attachGeoRadioIframeNav();
          const iframe = document.querySelector<HTMLIFrameElement>('iframe[title="GeoRadio"]');
          if (iframe) {
            try {
              const idoc = iframe.contentDocument;
              const iwin = iframe.contentWindow;
              if (idoc && iwin) {
                const welcome = idoc.querySelector<HTMLElement>('#btn-enter-app, .btn-welcome-enter');
                const welcomePortal = welcome?.closest<HTMLElement>('#welcome-portal, .welcome-overlay, .welcome-portal');
                const welcomeVisible = Boolean(
                  welcome &&
                    (!welcomePortal ||
                      (iwin.getComputedStyle(welcomePortal).display !== 'none' &&
                        iwin.getComputedStyle(welcomePortal).visibility !== 'hidden' &&
                        !welcomePortal.classList.contains('hidden') &&
                        !welcomePortal.classList.contains('portal-dismiss'))) &&
                    iwin.getComputedStyle(welcome).display !== 'none' &&
                    welcome.getBoundingClientRect().height >= 8
                );
                const filtersPanel = idoc.getElementById('filters-panel');
                const target = welcomeVisible
                  ? welcome
                  : filtersPanel && filtersPanel.classList.contains('active')
                    ? idoc.getElementById('country-select') || idoc.getElementById('city-select')
                    : idoc.querySelector<HTMLElement>('.spatial-pill-nav .spatial-view-btn.active') ||
                      idoc.querySelector<HTMLElement>('#btn-tuner-toggle') ||
                      Array.from(idoc.querySelectorAll<HTMLElement>('.spatial-pill-nav button, ' + GEORADIO_SELECTOR)).find(
                        (el) => {
                          if (el.closest('.hidden, .collapsed, #welcome-portal')) return false;
                          const r = el.getBoundingClientRect();
                          const st = iwin.getComputedStyle(el);
                          return (
                            r.width >= 8 &&
                            r.height >= 8 &&
                            st.display !== 'none' &&
                            st.visibility !== 'hidden' &&
                            st.opacity !== '0' &&
                            st.pointerEvents !== 'none'
                          );
                        }
                      );
                if (target) {
                  clearParentTvFocus();
                  try { iframe.focus(); } catch {}
                  try { iwin.focus(); } catch {}
                  idoc.querySelectorAll('.mct-tv-focus').forEach((n) => n.classList.remove('mct-tv-focus'));
                  target.classList.add('mct-tv-focus');
                  try { target.focus({ preventScroll: true }); } catch { target.focus(); }
                  return;
                }
              }
            } catch {}
          }
          return;
        }
        const next = findNext(active, candidates, dir);
        if (next) {
          setTvFocus(next);
        } else if (dir === 'up') {
          // At the very top focusable control of any view, always scroll cleanly back to y = 0
          window.scrollTo(0, 0);
          document.documentElement.scrollTop = 0;
          document.body.scrollTop = 0;
        }
        return;
      }

      // Ensure GeoRadio iframe is bound even if user opens Radio quickly
      if (document.querySelector('iframe[title="GeoRadio"]')) {
        attachGeoRadioIframeNav();
      }

      // Never hijack Enter or Arrows on the parent window while focus is inside the GeoRadio iframe
      if (active && active.tagName === 'IFRAME') {
        const isEnter =
          key === 'Enter' || e.code === 'Enter' || e.code === 'NumpadEnter' || code === 13;
        if (isEnter && !e.repeat) {
          try {
            const iframe = active as HTMLIFrameElement;
            const idoc = iframe.contentDocument;
            if (idoc) {
              const target =
                (idoc.activeElement && idoc.activeElement !== idoc.body
                  ? (idoc.activeElement as HTMLElement)
                  : null) || idoc.querySelector<HTMLElement>('.mct-tv-focus');
              if (target) {
                if (
                  target.tagName === 'INPUT' ||
                  target.tagName === 'TEXTAREA' ||
                  target.tagName === 'SELECT'
                ) {
                  return;
                }
                e.preventDefault();
                e.stopPropagation();
                target.click();
                return;
              }
            }
          } catch {}
        }
        if (dir) return;
        return;
      }

      // Remote OK / Enter triggers focused card, row, or icon button reliably on Tizen
      if (
        (key === 'Enter' || e.code === 'Enter' || e.code === 'NumpadEnter' || code === 13) &&
        !e.repeat &&
        active &&
        active !== document.body
      ) {
        if (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA') {
          return;
        }
        const closingGeo = Boolean(
          active.classList.contains('back-btn') && active.closest('.georadio-overlay')
        );
        e.preventDefault();
        e.stopPropagation();
        triggerParentSafeClick(active);
        if (closingGeo) {
          clearIframeTvFocus();
          [80, 220].forEach((ms) => {
            window.setTimeout(() => {
              if (document.querySelector('.georadio-overlay')) return;
              const navBtns = Array.from(
                document.querySelectorAll<HTMLElement>('.bottom-nav button:not([disabled])')
              );
              const radioBtn =
                navBtns.find((b) => (b.textContent || '').toLowerCase().includes('radio')) ||
                document.querySelector<HTMLElement>('.bottom-nav button.active') ||
                navBtns[0];
              if (radioBtn && isVisible(radioBtn)) setTvFocus(radioBtn);
            }, ms);
          });
        } else {
          window.setTimeout(ensureInitialFocus, 100);
        }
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
