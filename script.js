/* ==========================================================================
   WINDOWS XP–INSPIRED PORTFOLIO — script.js
   ---------------------------------------------------------------------
   Responsibilities:
     1.  App registry helpers & icon cloning (titlebars / start menu)
     2.  Window manager: open, close, minimize, maximize, focus, z-order
     3.  Drag (pointer events) + keyboard-friendly resize grip
     4.  Taskbar: running-app buttons, active states
     5.  Start menu: open/close, app launching, extras
     6.  System tray clock
     7.  Responsive mode (stacked panels on small screens)
     8.  Keyboard & accessibility wiring
   ========================================================================== */

(function () {
  'use strict';

  /* ---------- 1. Registry & helpers ------------------------------------ */

  const desktop   = document.getElementById('desktop');
  const taskbarEl = document.getElementById('task-buttons');
  const startBtn  = document.getElementById('taskbar-start');
  const startMenu = document.getElementById('start-menu');
  const clockEl   = document.getElementById('tray-clock');
  const windows   = Array.from(document.querySelectorAll('.window'));
  const icons     = Array.from(document.querySelectorAll('.desktop-icon'));

  const Z_BASE = 10;        // first window z-index
  let zTop     = Z_BASE;    // running counter — focus brings a window here
  let cascade  = 0;         // offset counter so new windows don't stack perfectly

  const $ = (sel, root = document) => root.querySelector(sel);
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

  /** Human-readable window title (from the window's <h2>). */
  const titleOf = (win) => {
    const t = $('.titlebar-title', win);
    return t ? t.textContent.trim() : 'Window';
  };

  /** Is the viewport in small-screen (stacked) mode? Kept in sync with CSS. */
  const isMobile = () => window.matchMedia('(max-width: 760px)').matches;

  /* Clone each desktop icon's SVG into its window titlebar + start menu */
  const iconSvgCache = {};
  icons.forEach((btn) => {
    const app = btn.dataset.app;
    const svg = $('svg', btn);
    if (svg) iconSvgCache[app] = svg.outerHTML;

    const win = windows.find((w) => w.dataset.app === app);
    if (win) {
      const slot = $('.titlebar-icon', win);
      if (slot && svg) slot.innerHTML = svg.outerHTML;
    }
  });

  /* Open an app from links/buttons inside another window (e.g. About → CV). */
  desktop.addEventListener('click', (e) => {
    const launcher = e.target.closest('[data-open-app]');
    if (launcher) openWindow(launcher.dataset.openApp);
  });

  /* Build the Start-menu program list from the desktop icons */
  const startPrograms = document.getElementById('start-programs');
  if (startPrograms) {
    icons.forEach((btn) => {
      const app = btn.dataset.app;
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'start-program';
      b.dataset.app = app;
      b.setAttribute('role', 'menuitem');
      b.innerHTML =
        `<span class="sp-icon" aria-hidden="true">${iconSvgCache[app] || ''}</span>` +
        `<span>${titleOfApp(app)}</span>`;
      li.appendChild(b);
      startPrograms.appendChild(li);
    });
  }

  /** Title lookup from the desktop icon label (used by the start menu). */
  function titleOfApp(app) {
    const icon = icons.find((i) => i.dataset.app === app);
    return icon ? $('.icon-label', icon).textContent.trim() : app;
  }

  /* ---------- 2. Window manager ---------------------------------------- */

  /** Record of per-window restore geometry (for maximize). */
  const restoreRect = new WeakMap();

  function taskButtonFor(app) {
    return taskbarEl.querySelector(`.task-button[data-app="${app}"]`);
  }

  /** Create (once) the taskbar button for an app. */
  function ensureTaskButton(app) {
    let btn = taskButtonFor(app);
    if (btn) return btn;

    btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'task-button';
    btn.dataset.app = app;
    btn.setAttribute('aria-label', `Show ${titleOfApp(app)} window`);
    btn.innerHTML =
      `<span class="sp-icon" aria-hidden="true">${iconSvgCache[app] || ''}</span>` +
      `<span class="label">${titleOfApp(app)}</span>`;
    btn.addEventListener('click', onTaskButtonClick);
    taskbarEl.appendChild(btn);
    return btn;
  }

  /** Give `win` the top z-index and update focus styling + taskbar. */
  function focusWindow(win) {
    if (!win || win.hidden) return;

    if (isMobile()) {
      // stacked mode: only one window visible at a time
      windows.forEach((w) => {
        if (w !== win && !w.hidden) minimizeWindow(w, false);
      });
    }

    zTop += 1;
    win.style.zIndex = String(zTop);

    windows.forEach((w) => w.classList.toggle('is-focused', w === win));
    taskbarEl.querySelectorAll('.task-button').forEach((b) => {
      const isActive = b.dataset.app === win.dataset.app;
      b.classList.toggle('is-active', isActive);
      b.setAttribute('aria-pressed', String(isActive));
    });
  }

  /** Open (or restore) a window by app id. */
  function openWindow(app, opts = {}) {
    const win = windows.find((w) => w.dataset.app === app);
    if (!win) return;

    if (win.hidden) {
      win.hidden = false;
      win.classList.remove('is-closing', 'is-minimizing');
      win.classList.add('is-opening');
      window.setTimeout(() => win.classList.remove('is-opening'), 260);

      positionIfFirst(win);
      ensureTaskButton(app);
      focusWindow(win);

      // move focus into the window for keyboard users
      if (opts.focusContent !== false) {
        const focusable = $('.window-body a, .window-body button, .window-body [tabindex]', win)
          || $('.tb-close', win);
        if (focusable) focusable.focus({ preventScroll: true });
      }

      // stacked layout: bring the freshly opened panel into view
      if (isMobile() && opts.scrollIntoView !== false) {
        win.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    } else {
      focusWindow(win);
    }
  }

  /** Cascade placement for a window that has never been positioned. */
  function positionIfFirst(win) {
    if (win.dataset.placed === '1' || isMobile()) return;

    const dw = desktop.clientWidth;
    const dh = desktop.clientHeight;
    const wh = win.offsetHeight || 320;
    const ww = win.offsetWidth || 480;

    // start near the middle, then cascade down-right for each extra window
    const baseLeft = clamp((dw - ww) / 2 + cascade * 26, 8, Math.max(8, dw - ww - 8));
    const baseTop  = clamp(36 + cascade * 24, 4, Math.max(4, dh - 70));

    win.style.left = Math.round(baseLeft) + 'px';
    win.style.top  = Math.round(baseTop) + 'px';
    win.style.transform = 'none';       // kill the initial centering translate

    // cap very tall windows so the taskbar stays reachable (body scrolls)
    const avail = dh - baseTop - 12;
    if (wh > avail) win.style.height = Math.max(240, avail) + 'px';

    win.dataset.placed = '1';
    cascade = (cascade + 1) % 6;
  }

  /** Close a window (with animation) and remove its taskbar button. */
  function closeWindow(win) {
    const finish = () => {
      win.hidden = true;
      win.classList.remove('is-closing', 'is-maximized', 'is-focused');
      const btn = taskButtonFor(win.dataset.app);
      if (btn) btn.remove();

      // focus the next visible window, if any
      const next = windows
        .filter((w) => !w.hidden)
        .sort((a, b) => (+b.style.zIndex || 0) - (+a.style.zIndex || 0))[0];
      if (next) focusWindow(next);
      else {
        const fallback = icons.find((i) => !i.classList.contains('is-selected')) || icons[0];
        if (fallback && !isMobile()) fallback.focus({ preventScroll: true });
      }
    };

    win.classList.remove('is-minimizing');
    win.classList.add('is-closing');
    window.setTimeout(finish, 170);
  }

  /** Minimize a window to the taskbar (keeps its taskbar button). */
  function minimizeWindow(win, animate = true) {
    if (win.hidden) return;
    const finish = () => {
      win.hidden = true;
      win.classList.remove('is-minimizing', 'is-focused');
      const btn = taskButtonFor(win.dataset.app);
      if (btn) btn.classList.remove('is-active');
    };

    if (animate) {
      win.classList.add('is-minimizing');
      window.setTimeout(finish, 190);
    } else {
      finish();
    }
  }

  /** Toggle maximize / restore (double-click titlebar or □ button). */
  function toggleMaximize(win) {
    if (isMobile()) return;                 // stacked layout has no maximize

    if (win.classList.contains('is-maximized')) {
      const r = restoreRect.get(win);
      win.classList.remove('is-maximized');
      if (r) Object.assign(win.style, r);
    } else {
      restoreRect.set(win, {
        left: win.style.left,
        top: win.style.top,
        width: win.style.width,
        height: win.style.height,
        transform: win.style.transform,
      });
      win.classList.add('is-maximized');
      win.style.transform = 'none';
    }
    focusWindow(win);
  }

  /* Wire each window's controls */
  windows.forEach((win) => {
    const app = win.dataset.app;

    $('.tb-min',  win).addEventListener('click', () => minimizeWindow(win));
    $('.tb-max',  win).addEventListener('click', () => toggleMaximize(win));
    $('.tb-close', win).addEventListener('click', () => closeWindow(win));

    // clicking anywhere on the window brings it to the front
    win.addEventListener('pointerdown', () => {
      if (!win.classList.contains('is-focused')) focusWindow(win);
    }, true);

    // double-click titlebar maximizes (classic desktop behaviour)
    $('.titlebar', win).addEventListener('dblclick', (e) => {
      if (!e.target.closest('.tb-btn')) toggleMaximize(win);
    });

    // keyboard: titlebar controls are real <button>s, so they are tabbable.
    // Escape inside a window minimizes it (desktop metaphor).
    win.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !win.hidden) {
        closeWindow(win);
        e.stopPropagation();
      }
    });

    makeDraggable(win);
    makeResizable(win);

    // keep windows on-screen if the viewport changes
    win.addEventListener('transitionend', () => clampIntoDesktop(win));
  });

  /* Desktop icons open their window */
  icons.forEach((btn) => {
    btn.addEventListener('click', () => {
      icons.forEach((i) => i.classList.toggle('is-selected', i === btn));
      openWindow(btn.dataset.app);
    });
    // Enter/Space already trigger <button>; arrow keys move between icons
    btn.addEventListener('keydown', (e) => {
      const idx = icons.indexOf(btn);
      const cols = Math.max(1, Math.floor(
        document.querySelector('.desktop-icons').clientWidth / 88));
      let next = null;
      if (e.key === 'ArrowDown') next = icons[idx + cols];
      if (e.key === 'ArrowUp')   next = icons[idx - cols];
      if (e.key === 'ArrowRight')next = icons[idx + 1];
      if (e.key === 'ArrowLeft') next = icons[idx - 1];
      if (next) { e.preventDefault(); next.focus(); }
    });
  });

  /** Taskbar button behaviour: show focused window, otherwise minimize it. */
  function onTaskButtonClick(e) {
    const app = e.currentTarget.dataset.app;
    const win = windows.find((w) => w.dataset.app === app);
    if (!win) return;
    if (win.hidden) openWindow(app, { focusContent: false });
    else if (win.classList.contains('is-focused')) minimizeWindow(win);
    else focusWindow(win);
  }

  /* ---------- 3. Drag & resize ------------------------------------------ */

  /** Drag a window by its titlebar (pointer events → mouse + touch). */
  function makeDraggable(win) {
    const bar = $('.titlebar', win);
    bar.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;                 // primary button only
      if (e.target.closest('.tb-btn')) return;     // ignore control buttons
      if (isMobile() || win.classList.contains('is-maximized')) return;

      e.preventDefault();
      focusWindow(win);

      const deskRect = desktop.getBoundingClientRect();
      const winRect  = win.getBoundingClientRect();

      // normalise: switch from centred transform to explicit left/top
      win.style.left = (winRect.left - deskRect.left) + 'px';
      win.style.top  = (winRect.top  - deskRect.top)  + 'px';
      win.style.transform = 'none';
      win.dataset.placed = '1';

      const offsetX = e.clientX - winRect.left;
      const offsetY = e.clientY - winRect.top;
      const width   = winRect.width;

      win.classList.add('is-dragging');
      try { bar.setPointerCapture(e.pointerId); } catch (_) { /* synthetic events */ }

      const onMove = (ev) => {
        const maxX = Math.max(0, desktop.clientWidth - 60);
        const maxY = Math.max(0, desktop.clientHeight - 34);
        const x = clamp(ev.clientX - deskRect.left - offsetX, -width + 90, maxX);
        const y = clamp(ev.clientY - deskRect.top  - offsetY, 0, maxY);
        win.style.left = Math.round(x) + 'px';
        win.style.top  = Math.round(y) + 'px';
      };

      const onUp = (ev) => {
        win.classList.remove('is-dragging');
        try { bar.releasePointerCapture(ev.pointerId); } catch (_) { /* noop */ }
        bar.removeEventListener('pointermove', onMove);
        bar.removeEventListener('pointerup', onUp);
        bar.removeEventListener('pointercancel', onUp);
      };

      bar.addEventListener('pointermove', onMove);
      bar.addEventListener('pointerup', onUp);
      bar.addEventListener('pointercancel', onUp);
    });
  }

  /** Resize from the bottom-right grip. Also keyboard-operable:
   *  the grip is focusable and arrow keys resize the window. */
  function makeResizable(win) {
    const grip = $('.resize-grip', win);
    if (!grip) return;
    grip.tabIndex = 0;

    /* focusable separators expose their size via aria-valuenow/min/max */
    const syncAria = () => {
      grip.setAttribute('aria-valuenow', String(Math.round(win.offsetWidth)));
      grip.setAttribute('aria-valuemin', '300');
      grip.setAttribute('aria-valuemax', String(Math.max(300, desktop.clientWidth)));
    };
    syncAria();

    grip.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || isMobile() || win.classList.contains('is-maximized')) return;
      e.preventDefault();
      e.stopPropagation();
      focusWindow(win);

      const startW = win.offsetWidth;
      const startH = win.offsetHeight;
      const startX = e.clientX;
      const startY = e.clientY;
      const deskRect = desktop.getBoundingClientRect();
      const minW = Math.min(320, desktop.clientWidth - 8);
      const minH = 180;

      win.classList.add('is-resizing');
      try { grip.setPointerCapture(e.pointerId); } catch (_) { /* synthetic events */ }

      const onMove = (ev) => {
        const w = clamp(startW + (ev.clientX - startX), minW, desktop.clientWidth);
        const h = clamp(startH + (ev.clientY - startY), minH, desktop.clientHeight);
        win.style.width = Math.round(w) + 'px';
        win.style.height = Math.round(h) + 'px';
        win.dataset.placed = '1';
        syncAria();
      };
      const onUp = (ev) => {
        win.classList.remove('is-resizing');
        try { grip.releasePointerCapture(ev.pointerId); } catch (_) { /* noop */ }
        grip.removeEventListener('pointermove', onMove);
        grip.removeEventListener('pointerup', onUp);
        grip.removeEventListener('pointercancel', onUp);
        void deskRect;
      };

      grip.addEventListener('pointermove', onMove);
      grip.addEventListener('pointerup', onUp);
      grip.addEventListener('pointercancel', onUp);
    });

    grip.addEventListener('keydown', (e) => {
      if (isMobile() || win.classList.contains('is-maximized')) return;
      const step = e.shiftKey ? 32 : 12;
      let w = win.offsetWidth, h = win.offsetHeight, handled = true;
      switch (e.key) {
        case 'ArrowRight': w += step; break;
        case 'ArrowLeft':  w -= step; break;
        case 'ArrowDown':  h += step; break;
        case 'ArrowUp':    h -= step; break;
        default: handled = false;
      }
      if (!handled) return;
      e.preventDefault();
      win.style.width  = Math.max(300, w) + 'px';
      win.style.height = Math.max(180, h) + 'px';
      win.dataset.placed = '1';
      syncAria();
    });
  }

  /** Keep a window's titlebar reachable after viewport changes. */
  function clampIntoDesktop(win) {
    if (isMobile() || win.hidden || win.classList.contains('is-maximized')) return;
    const deskRect = desktop.getBoundingClientRect();
    const rect = win.getBoundingClientRect();
    let x = rect.left - deskRect.left;
    let y = rect.top - deskRect.top;
    x = clamp(x, -rect.width + 90, Math.max(0, desktop.clientWidth - 60));
    y = clamp(y, 0, Math.max(0, desktop.clientHeight - 34));
    win.style.left = Math.round(x) + 'px';
    win.style.top = Math.round(y) + 'px';
  }

  /* ---------- 4. Start menu --------------------------------------------- */

  function setStartMenu(open) {
    startMenu.hidden = !open;
    startBtn.setAttribute('aria-expanded', String(open));
    if (open) {
      const first = startMenu.querySelector('.start-program');
      if (first) first.focus();
    }
  }

  startBtn.addEventListener('click', () => setStartMenu(startMenu.hidden));

  // any app entry inside the start menu opens its window and closes the menu
  startMenu.addEventListener('click', (e) => {
    const app = e.target.closest('[data-app]');
    if (app) {
      openWindow(app.dataset.app);
      setStartMenu(false);
      return;
    }
    if (e.target.closest('#start-toggle-theme')) {
      document.body.classList.toggle('alt-bg');
      setStartMenu(false);
    }
    if (e.target.closest('#start-log-off')) {
      // playful "Turn Off Computer": close everything and show a note
      setStartMenu(false);
      windows.forEach((w) => { if (!w.hidden) closeWindow(w); });
      showToast('This computer never sleeps — but your windows are tidy now.');
    }
  });

  // click outside closes the menu
  document.addEventListener('pointerdown', (e) => {
    if (startMenu.hidden) return;
    if (startMenu.contains(e.target) || startBtn.contains(e.target)) return;
    setStartMenu(false);
  });

  // Escape closes the menu (and returns focus to the Start button)
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !startMenu.hidden) {
      setStartMenu(false);
      startBtn.focus();
    }
  });

  // clicking bare desktop deselects icons
  desktop.addEventListener('pointerdown', (e) => {
    if (e.target === desktop || e.target.classList.contains('desktop-icons')) {
      icons.forEach((i) => i.classList.remove('is-selected'));
    }
  });

  /** Small toast (reuses the mobile-hint element). */
  const toastEl = document.getElementById('mobile-hint');
  let toastTimer = null;
  function showToast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => { toastEl.hidden = true; }, 4200);
  }
  if (toastEl) {
    // click (or click the ×) to dismiss
    toastEl.addEventListener('click', () => { toastEl.hidden = true; });
  }

  /* ---------- 5. System tray clock -------------------------------------- */

  function tickClock() {
    const now = new Date();
    let h = now.getHours();
    const m = String(now.getMinutes()).padStart(2, '0');
    const ampm = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    clockEl.textContent = `${h}:${m} ${ampm}`;
    clockEl.setAttribute('datetime', now.toISOString());
    clockEl.title = now.toLocaleString();
  }
  tickClock();
  window.setInterval(tickClock, 15000);

  /* ---------- 6. Responsive mode ---------------------------------------- */

  const mqMobile = window.matchMedia('(max-width: 760px)');

  function applyMode() {
    const mobile = mqMobile.matches;
    document.body.classList.toggle('is-mobile', mobile);

    if (mobile) {
      // stacked layout: ensure the most recently opened window is visible
      const visible = windows.filter((w) => !w.hidden);
      visible.forEach((w, i) => {
        if (i < visible.length - 1) minimizeWindow(w, false);
      });
      const top = visible[visible.length - 1];
      if (top) focusWindow(top);
      showToast('Tap an icon to open an app. Use the taskbar to switch.');
    } else {
      // restore any windows hidden only because of mobile mode
      windows.forEach((w) => {
        if (taskButtonFor(w.dataset.app) && w.hidden) {
          w.hidden = false;
          w.classList.remove('is-minimizing');
        }
      });
      const first = windows.find((w) => !w.hidden);
      if (first) focusWindow(first);
    }
  }

  mqMobile.addEventListener
    ? mqMobile.addEventListener('change', applyMode)
    : mqMobile.addListener(applyMode);

  window.addEventListener('resize', () => {
    windows.forEach(clampIntoDesktop);
  });

  /* ---------- 7. Boot ---------------------------------------------------- */

  applyMode();

  // Open About Me on first load — on desktop it cascades in as a window;
  // on small screens it appears as the first stacked panel under the icons.
  openWindow('about', { focusContent: false, scrollIntoView: false });
  const aboutIcon = icons.find((i) => i.dataset.app === 'about');
  if (aboutIcon) aboutIcon.classList.add('is-selected');
})();
