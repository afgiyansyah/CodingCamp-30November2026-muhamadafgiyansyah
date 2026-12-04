/* To-Do List Life Dashboard — single classic script.
 *
 * Structure (implemented in later tasks):
 *   1. Storage layer  — safe Local Storage wrapper
 *   2. Logic layer    — pure functions, exposed as window.DashLogic
 *   3. UI layer       — widget controllers (Greeting, Timer, Todo, Links, Theme)
 *
 * Exposed globally: window.DashLogic ONLY (for the dev test harness).
 */
(function () {
  'use strict';

  /** Pure logic core (populated in Task 3). */
  var DashLogic = {};

  /* ------------------------------------------------------------------
   * 1. Storage layer — safe Local Storage wrapper (Requirements 10.x)
   * ------------------------------------------------------------------ */

  /** Stable storage keys for all persisted state. */
  var KEYS = {
    name: 'dash.userName',
    theme: 'dash.theme',
    duration: 'dash.timerDuration',
    tasks: 'dash.tasks',
    links: 'dash.links',
    sort: 'dash.taskSort',
    timer: 'dash.timerState'
  };

  /** In-memory fallback map used when Local Storage is unavailable
   *  or when a QuotaExceededError occurs (Requirement 10.4). */
  var memoryStore = Object.create(null);

  /** True once we have raised the one-time unavailability notice. */
  var noticeShown = false;

  /** Show the storage-unavailable notice banner once, ever. */
  function showStorageNotice() {
    if (noticeShown) { return; }
    noticeShown = true;
    var banner = document.getElementById('storage-notice');
    if (banner) {
      banner.hidden = false;
      banner.setAttribute('role', 'alert');
    }
  }

  /** True when a thrown value indicates Local Storage access was
   *  denied (security restrictions) or quota was exceeded. */
  function isStorageFailure(err) {
    return !!err && (err.name === 'QuotaExceededError' ||
                     err.name === 'SecurityError' ||
                     err.code === 22 || err.code === 18 ||
                     /quota|security/i.test(String(err.name || err.message || err)));
  }

  /** Feature-detect Local Storage once at startup via a probe
   *  write + read + remove cycle (Requirement 10.1). */
  var storageAvailable = (function () {
    try {
      var probe = 'dash.__probe';
      window.localStorage.setItem(probe, '1');
      var ok = window.localStorage.getItem(probe) === '1';
      window.localStorage.removeItem(probe);
      return ok;
    } catch (err) {
      return false;
    }
  }());

  /** JSON.parse that never throws: returns fallback for any invalid
   *  or missing input, so corrupt data degrades gracefully (Req 10.3). */
  function safeParse(raw, fallback) {
    if (raw === null || raw === undefined) { return fallback; }
    try {
      var parsed = JSON.parse(raw);
      return parsed === null || parsed === undefined ? fallback : parsed;
    } catch (err) {
      return fallback;
    }
  }

  /** Storage facade shared by all widget controllers. */
  var Storage = {

    /** Probe result of Local Storage availability. */
    available: function () {
      return storageAvailable;
    },

    /** Read a structured value by key; returns fallback when the
     *  key is missing, the JSON is corrupt, or storage is
     *  unavailable (Requirement 10.3). */
    get: function (key, fallback) {
      if (fallback === undefined) { fallback = null; }
      if (!storageAvailable) {
        return Object.prototype.hasOwnProperty.call(memoryStore, key)
          ? memoryStore[key]
          : fallback;
      }
      try {
        var raw = window.localStorage.getItem(key);
        if (raw === null || raw === undefined) {
          // Fall through to the memory map in case quota errors
          // already pushed the value there.
          if (Object.prototype.hasOwnProperty.call(memoryStore, key)) {
            return memoryStore[key];
          }
          return fallback;
        }
        return safeParse(raw, fallback);
      } catch (err) {
        return Object.prototype.hasOwnProperty.call(memoryStore, key)
          ? memoryStore[key]
          : fallback;
      }
    },

    /** Persist a structured value by key (JSON-stringified). On
     *  QuotaExceededError or a security error, switches to the
     *  in-memory fallback and raises the notice (Requirement 10.4). */
    set: function (key, value) {
      var serialized;
      try {
        serialized = JSON.stringify(value);
      } catch (err) {
        // Non-serializable value: keep it in memory only.
        memoryStore[key] = value;
        return false;
      }
      if (storageAvailable) {
        try {
          window.localStorage.setItem(key, serialized);
          delete memoryStore[key];
          return true;
        } catch (err) {
          if (isStorageFailure(err)) {
            memoryStore[key] = value;
            showStorageNotice();
            return false;
          }
          throw err;
        }
      }
      memoryStore[key] = value;
      return false;
    },

    /** Remove a key from both backing stores. */
    remove: function (key) {
      delete memoryStore[key];
      if (storageAvailable) {
        try {
          window.localStorage.removeItem(key);
        } catch (err) {
          /* best effort */
        }
      }
    },

    /** Expose safeParse for the logic layer / tests. */
    safeParse: safeParse,

    /** Expose the stable keys for widget controllers. */
    KEYS: KEYS
  };

  // If the probe failed at startup, the notice will be shown as
  // the very first action inside runInits, before any widget inits.

  /* ------------------------------------------------------------------
   * 2. Logic layer — pure functions (Requirements 1.x, 3.1)
   * ------------------------------------------------------------------ */

  /** Two-digit zero-pad helper. */
  function pad2(n) {
    return (n < 10 ? '0' : '') + n;
  }

  /** Minute-of-day greeting (Requirement 1.1).
   *  04:00–09:59 pagi, 10:00–14:59 siang,
   *  15:00–17:59 sore, 18:00–03:59 malam. */
  function greetingFor(date) {
    var m = date.getHours() * 60 + date.getMinutes();
    if (m >= 240 && m < 600) { return 'Selamat pagi'; }
    if (m >= 600 && m < 900) { return 'Selamat siang'; }
    if (m >= 900 && m < 1080) { return 'Selamat sore'; }
    return 'Selamat malam';
  }

  /** HH:MM 24-hour zero-padded (Requirement 1.2). */
  function formatTime(date) {
    return pad2(date.getHours()) + ':' + pad2(date.getMinutes());
  }

  /** Long Indonesian date, e.g. "Senin, 30 November 2026" (Req 1.3). */
  var dateFmt = null;
  function formatDate(date) {
    if (!dateFmt) {
      dateFmt = new Intl.DateTimeFormat('id-ID', {
        weekday: 'long', day: 'numeric',
        month: 'long', year: 'numeric'
      });
    }
    return dateFmt.format(date);
  }

  /** MM:SS countdown, clamped to [0, 5999] seconds (Req 3.1). */
  function formatCountdown(seconds) {
    if (!isFinite(seconds)) { seconds = 0; }
    seconds = Math.floor(Math.max(0, Math.min(5999, seconds)));
    return pad2(Math.floor(seconds / 60)) + ':' + pad2(seconds % 60);
  }

  /* Timer duration presets in minutes (Requirement 3.6). */
  var DURATION_PRESETS = [5, 15, 25, 45, 60];
  var DEFAULT_DURATION_MIN = 25;
  var MAX_NAME_LEN = 30;

  /** Remaining seconds of a running timer, clamped to
   *  [0, durationSec] (Requirement 3.6).
   *
   *  startedAt: epoch-ms when the timer started, or null when the
   *  timer is not running (then the full duration is returned).
   *  durationSec: total timer length in seconds.
   *  now: current epoch-ms.
   *
   *  Any invalid input (non-finite numbers, negative duration)
   *  degrades to 0 so the UI never shows a bogus countdown. */
  function computeRemaining(startedAt, durationSec, now) {
    durationSec = Number(durationSec);
    if (!isFinite(durationSec) || durationSec <= 0) { return 0; }
    if (startedAt === null || startedAt === undefined) {
      return durationSec;
    }
    startedAt = Number(startedAt);
    now = Number(now);
    if (!isFinite(startedAt) || !isFinite(now)) { return 0; }
    var elapsedSec = (now - startedAt) / 1000;
    if (elapsedSec >= durationSec) { return 0; }
    if (elapsedSec < 0) { return durationSec; }
    return durationSec - elapsedSec;
  }

  /** Normalize a user-entered display name: trimmed and at most
   *  30 characters (Requirements 2.2, 2.4). Non-string input and
   *  whitespace-only strings collapse to ''. */
  function normalizeName(s) {
    if (typeof s !== 'string') { return ''; }
    var t = s.trim();
    return t.length > MAX_NAME_LEN ? t.slice(0, MAX_NAME_LEN) : t;
  }

  /** Snap an arbitrary duration (minutes) to the nearest valid
   *  preset of [5, 15, 25, 45, 60], defaulting to 25 (Req 4.3).
   *
   *  Tie-break: an exact midpoint (e.g. 30 between 25 and 45)
   *  snaps to the LOWER preset. Any invalid or non-numeric input
   *  returns the default 25. */
  function nextValidDuration(d) {
    d = Number(d);
    if (!isFinite(d)) { return DEFAULT_DURATION_MIN; }
    var best = DEFAULT_DURATION_MIN;
    var bestDist = Infinity;
    for (var i = 0; i < DURATION_PRESETS.length; i++) {
      var p = DURATION_PRESETS[i];
      var dist = Math.abs(d - p);
      // Strict '<' makes ties keep the earlier (lower) preset.
      if (dist < bestDist) {
        bestDist = dist;
        best = p;
      }
    }
    return best;
  }

  /* ------------------------------------------------------------------
   * 2c. Task logic — text normalization, duplicates, sorting,
   *     counting (Requirements 5.5, 5.7, 6.1, 6.2, 7.1)
   * ------------------------------------------------------------------ */

  /** Normalize a task text: trimmed; null when the input is empty
   *  or whitespace-only (Requirement 5.5). Non-string input
   *  also yields null so the widget can reject it. */
  function normalizeTaskText(s) {
    if (typeof s !== 'string') { return null; }
    var t = s.trim();
    return t.length === 0 ? null : t;
  }

  /** Casefolded, trimmed form of a task text for comparisons. */
  function taskKey(s) {
    return (typeof s === 'string' ? s : '').trim().toLowerCase();
  }

  /** True iff some NOT-DONE task (done === false) has the same
   *  trimmed, case-insensitive text (Requirements 6.1, 6.2).
   *  Done tasks never trigger duplicates. */
  function isDuplicate(text, tasks) {
    if (!tasks || !tasks.length) { return false; }
    var key = taskKey(text);
    if (key === '') { return false; }
    for (var i = 0; i < tasks.length; i++) {
      var t = tasks[i];
      if (!t || t.done !== false) { continue; }
      if (taskKey(t.text) === key) { return true; }
    }
    return false;
  }

  /** Sort a copy of the task list (Requirements 7.1, 7.2).
   *  mode 'alpha'  — A–Z, casefolded, stable within equal keys.
   *  mode 'status' — not-done tasks first, stable within groups.
   *  The input array is never mutated; a new array is returned. */
  function sortTasks(tasks, mode) {
    if (!tasks || !tasks.length) { return []; }
    var decorated = [];
    for (var i = 0; i < tasks.length; i++) {
      decorated.push({ item: tasks[i], idx: i });
    }
    if (mode === 'alpha') {
      decorated.sort(function (a, b) {
        var ka = taskKey(a.item && a.item.text);
        var kb = taskKey(b.item && b.item.text);
        if (ka < kb) { return -1; }
        if (ka > kb) { return 1; }
        return a.idx - b.idx;
      });
    } else {
      // 'status' (and any unknown mode): not-done first, stable
      // within each group by original insertion order.
      decorated.sort(function (a, b) {
        var da = a.item && a.item.done === true ? 1 : 0;
        var db = b.item && b.item.done === true ? 1 : 0;
        if (da !== db) { return da - db; }
        return a.idx - b.idx;
      });
    }
    var result = [];
    for (var j = 0; j < decorated.length; j++) {
      result.push(decorated[j].item);
    }
    return result;
  }

  /** Counter data for "3/7 selesai" (Requirement 5.7): count of
   *  done === true tasks and the total number of tasks. */
  function countDone(tasks) {
    if (!tasks || !tasks.length) { return { done: 0, total: 0 }; }
    var done = 0;
    for (var i = 0; i < tasks.length; i++) {
      if (tasks[i] && tasks[i].done === true) { done++; }
    }
    return { done: done, total: tasks.length };
  }

  /* Valid themes (Requirement 9.3). */
  var THEMES = ['light', 'dark'];

  /** True iff s is a string that parses as an absolute http(s)
   *  URL (Requirement 8.4). Anything else — non-strings, other
   *  schemes (ftp:, javascript:, data:), and non-parsing
   *  strings — is rejected. */
  function isValidUrl(s) {
    if (typeof s !== 'string') { return false; }
    var t = s.trim();
    if (t === '') { return false; }
    var u;
    try {
      u = new URL(t);
    } catch (err) {
      return false;
    }
    return u.protocol === 'http:' || u.protocol === 'https:';
  }

  /** Resolve the active theme (Requirements 9.3, 10.3).
   *  stored:     value previously persisted under dash.theme
   *              (may be missing/corrupt — anything not exactly
   *              'light' or 'dark' is ignored).
   *  prefersDark: truthy when the OS reports a dark
   *              prefers-color-scheme.
   *  Returns 'dark' for a valid stored 'dark', otherwise the
   *  OS preference, defaulting to 'light'. */
  function resolveTheme(stored, prefersDark) {
    if (stored === 'light' || stored === 'dark') { return stored; }
    return prefersDark ? 'dark' : 'light';
  }

  DashLogic.greetingFor = greetingFor;
  DashLogic.formatTime = formatTime;
  DashLogic.formatDate = formatDate;
  DashLogic.formatCountdown = formatCountdown;
  DashLogic.computeRemaining = computeRemaining;
  DashLogic.normalizeName = normalizeName;
  DashLogic.nextValidDuration = nextValidDuration;
  DashLogic.normalizeTaskText = normalizeTaskText;
  DashLogic.isDuplicate = isDuplicate;
  DashLogic.sortTasks = sortTasks;
  DashLogic.countDone = countDone;
  DashLogic.isValidUrl = isValidUrl;
  DashLogic.resolveTheme = resolveTheme;

  /* ------------------------------------------------------------------
   * 3. UI layer — widget controllers (Tasks 5+)
   * ------------------------------------------------------------------ */

  /** Shared DOM-ready startup registry. Each widget registers its
   *  init() here; later tasks (Timer, Todo, Links, Theme) add
   *  their own inits to the same path. */
  var widgetInits = [];

  /** Register a widget init to run once the DOM is ready. */
  function registerInit(fn) {
    widgetInits.push(fn);
  }

  /* ------------------------------------------------------------------
   * 3a. GreetingWidget controller (Requirements 1.x, 2.x)
   *
   *  - 1-second self-correcting tick: every tick re-reads
   *    new Date(), so no drift accumulates even if a tick is
   *    delayed by the event loop (Requirement 1.1).
   *  - Anonymous state: inline name input is shown and the
   *    greeting stays nameless (Requirement 2.1).
   *  - Named state: "Selamat <bucket>, <name>" plus an
   *    "ubah" affordance (Requirements 2.2, 2.4).
   *  - "ubah" clears the stored name and returns to the
   *    anonymous state (Requirement 2.3).
   * ------------------------------------------------------------------ */

  var GreetingWidget = (function () {
    var els = {};
    var userName = '';
    var tickId = null;
    var inited = false;

    /** One clock tick: reads the wall clock fresh so the
     *  display self-corrects instead of accumulating drift. */
    function tick() {
      var now = new Date();
      var time = DashLogic.formatTime(now);
      if (els.time) {
        els.time.textContent = time;
        els.time.setAttribute('datetime', time);
      }
      if (els.date) {
        els.date.textContent = DashLogic.formatDate(now);
      }
      render();
    }

    /** Re-render the greeting message and the named/anonymous
     *  affordances. Only the greeting widget's subtree changes. */
    function render() {
      var now = new Date();
      var greeting = DashLogic.greetingFor(now);
      if (els.message) {
        els.message.textContent = userName
          ? greeting + ', ' + userName
          : greeting;
      }
      var named = userName !== '';
      if (els.form) { els.form.hidden = named; }
      if (els.edit) { els.edit.hidden = !named; }
    }

    /** Submit handler: normalize, persist, and re-render (Req 2.2). */
    function onNameSubmit(event) {
      if (event && typeof event.preventDefault === 'function') {
        event.preventDefault();
      }
      var name = DashLogic.normalizeName(els.input ? els.input.value : '');
      if (name === '') {
        // Empty/whitespace-only: stay anonymous, keep the input.
        if (els.input && typeof els.input.focus === 'function') {
          els.input.focus();
        }
        return;
      }
      userName = name;
      Storage.set(KEYS.name, name);
      render();
    }

    /** "ubah" handler: clear the stored name and return to the
     *  anonymous state with the input shown (Requirement 2.3). */
    function onEditName() {
      Storage.remove(KEYS.name);
      userName = '';
      if (els.input) { els.input.value = ''; }
      render();
      if (els.form && els.form.hidden === false &&
          typeof els.input.focus === 'function') {
        els.input.focus();
      }
    }

    /** Bind DOM, load persisted state, first render, start the
     *  self-correcting 1-second clock. */
    function init() {
      if (inited) { return; }
      els.time = document.getElementById('greeting-time');
      els.date = document.getElementById('greeting-date');
      els.message = document.getElementById('greeting-message');
      els.form = document.getElementById('name-form');
      els.input = document.getElementById('name-input');
      els.edit = document.getElementById('name-edit');

      if (!els.form || !els.input || !els.message) {
        return; // markup missing: nothing to control
      }
      inited = true;

      // Load the stored name (corrupt/missing values degrade
      // to the empty string via normalizeName, Req 10.3).
      var stored = Storage.get(KEYS.name, '');
      userName = DashLogic.normalizeName(
        typeof stored === 'string' ? stored : '');

      els.form.addEventListener('submit', onNameSubmit);
      els.edit.addEventListener('click', onEditName);

      tick();
      tickId = setInterval(tick, 1000);
    }

    /** Stop the clock (used by tests / teardown). */
    function destroy() {
      if (tickId !== null) {
        clearInterval(tickId);
        tickId = null;
      }
      inited = false;
    }

    return {
      init: init,
      destroy: destroy,
      /* Test/inspection accessors. */
      getName: function () { return userName; },
      isAnonymous: function () { return userName === ''; },
      submitName: onNameSubmit,
      editName: onEditName,
      tick: tick
    };
  }());

  /* ------------------------------------------------------------------
   * 3b. TimerWidget controller (Requirements 3.x)
   *
   *  - State: {durationMin, remainingSec, running, startedAt}
   *    (startedAt is epoch-ms, null while paused/stopped).
   *  - Mulai (start) / Jeda (pause) / Reset buttons.
   *  - Per-second countdown rendered as MM:SS via
   *    DashLogic.formatCountdown; every tick recomputes the
   *    remaining time from the wall clock (Date.now()) against
   *    startedAt, so ticks never accumulate drift (Req 3.2).
   *  - Pause keeps the remaining time displayed (Req 3.3);
   *    Reset restores the configured duration and stops (Req 3.4).
   *  - On 00:00 the timer stops, shows "Waktu fokus selesai! 🎉",
   *    plays a best-effort AudioContext beep (autoplay policy is
   *    absorbed by try/catch) and always runs a visual flash
   *    fallback on the display (Req 3.5).
   *  - startedAt is persisted under dash.timerState; on load the
   *    widget resumes via DashLogic.computeRemaining, and when the
   *    elapsed time exceeded the duration it resets to the full
   *    duration display (Req 3.6).
   * ------------------------------------------------------------------ */

  var TimerWidget = (function () {
    var els = {};
    var durationBtns = [];
    var inited = false;
    var tickId = null;

    /** Total countdown length of the currently active (or last
     *  started) run, in seconds. While running, this is the
     *  authoritative duration; the duration presets stop a
     *  running countdown before changing it (Req 4.2). */
    var activeDurSec = DEFAULT_DURATION_MIN * 60;

    var state = {
      durationMin: DEFAULT_DURATION_MIN, // configured duration (Req 4.3)
      remainingSec: DEFAULT_DURATION_MIN * 60,
      running: false,
      startedAt: null // epoch-ms, or null when not counting down
    };

    /** Configured duration in seconds. */
    function durationSec() {
      return state.durationMin * 60;
    }

    /** Write the MM:SS countdown into the display element. */
    function display(sec) {
      if (els.display) {
        els.display.textContent = DashLogic.formatCountdown(sec);
      }
    }

    /** Show or clear the status message (Req 3.5). */
    function showMessage(text) {
      if (!els.message) { return; }
      if (text) {
        els.message.textContent = text;
        els.message.hidden = false;
      } else {
        els.message.textContent = '';
        els.message.hidden = true;
      }
    }

    /** Short AudioContext beep, best-effort. Returns true when the
     *  beep was scheduled, false when audio is unavailable or the
     *  autoplay policy blocked it (Req 3.5). */
    function beep() {
      try {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) { return false; }
        var ctx = new AC();
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.frequency.value = 880;
        osc.type = 'sine';
        gain.gain.setValueAtTime(0.25, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(
          0.001, ctx.currentTime + 0.6);
        osc.start();
        osc.stop(ctx.currentTime + 0.6);
        setTimeout(function () {
          try { ctx.close(); } catch (err) { /* best effort */ }
        }, 900);
        return true;
      } catch (err) {
        return false;
      }
    }

    /** Visual flash fallback on the display element. Harmless
     *  when the class is unsupported by the shim/CSS. */
    function flash() {
      if (els.display && els.display.classList) {
        try {
          els.display.classList.add('timer-flash');
          setTimeout(function () {
            try { els.display.classList.remove('timer-flash'); }
            catch (err) { /* best effort */ }
          }, 900);
        } catch (err) { /* best effort */ }
      }
    }

    /** Persist the running-timer state under dash.timerState
     *  (Requirement 3.6). */
    function persistRunning() {
      Storage.set(KEYS.timer, {
        startedAt: state.startedAt,
        durationSec: activeDurSec,
        remainingSec: state.remainingSec
      });
    }

    /** Persist the "not counting down" state: startedAt null means
     *  a reload shows the full duration (Requirement 3.6). */
    function persistStopped() {
      Storage.set(KEYS.timer, {
        startedAt: null,
        durationSec: activeDurSec,
        remainingSec: state.remainingSec
      });
    }

    /** Re-render the countdown and the button disabled states.
     *  While running, the remaining seconds are recomputed from
     *  the wall clock and ceiling-rounded so the display steps
     *  down exactly once per second. */
    function render() {
      var sec;
      if (state.running) {
        var rem = DashLogic.computeRemaining(
          state.startedAt, activeDurSec, Date.now());
        sec = Math.max(0, Math.min(activeDurSec, Math.ceil(rem)));
        state.remainingSec = sec;
      } else {
        sec = state.remainingSec;
      }
      display(sec);
      if (els.start) { els.start.disabled = state.running; }
      if (els.pause) { els.pause.disabled = !state.running; }
    }

    /** One interval tick (Req 3.2): recomputes the remaining time
     *  from Date.now(); when the countdown reaches 00:00 the timer
     *  completes (Req 3.5). */
    function tick() {
      if (!state.running) { return; }
      var rem = DashLogic.computeRemaining(
        state.startedAt, activeDurSec, Date.now());
      if (rem <= 0) {
        complete();
        return;
      }
      render();
    }

    /** Countdown finished: stop, message, beep + flash (Req 3.5). */
    function complete() {
      state.running = false;
      state.startedAt = null;
      state.remainingSec = 0;
      display(0);
      persistStopped();
      showMessage('Waktu fokus selesai! 🎉');
      beep();          // best-effort; autoplay policy absorbed
      flash();         // visual fallback, always runs
      if (els.start) { els.start.disabled = false; }
      if (els.pause) { els.pause.disabled = true; }
    }

    /** Mulai (Req 3.2): resume from remainingSec, or start the
     *  full duration again after a completion. */
    function start() {
      if (state.running) { return; }
      if (state.remainingSec <= 0) {
        state.remainingSec = durationSec();
      }
      activeDurSec = durationSec();
      // Anchor startedAt so the countdown resumes from the
      // currently displayed remaining time.
      state.startedAt = Date.now() -
        (activeDurSec - state.remainingSec) * 1000;
      state.running = true;
      showMessage(null);
      persistRunning();
      render();
    }

    /** Jeda (Req 3.3): freeze at the current remaining time. */
    function pause() {
      if (!state.running) { return; }
      var rem = DashLogic.computeRemaining(
        state.startedAt, activeDurSec, Date.now());
      state.remainingSec = Math.max(0,
        Math.min(activeDurSec, Math.ceil(rem)));
      state.running = false;
      state.startedAt = null;
      persistStopped();
      render();
    }

    /** Reset (Req 3.4): restore the configured duration and stop. */
    function reset() {
      state.running = false;
      state.startedAt = null;
      activeDurSec = durationSec();
      state.remainingSec = activeDurSec;
      persistStopped();
      showMessage(null);
      render();
    }

    /** Apply a new duration preset (Requirements 4.1–4.3): stop
     *  any running countdown, persist the duration, and show the
     *  new full duration. */
    function setDuration(minutes) {
      var m = DashLogic.nextValidDuration(minutes);
      state.durationMin = m;
      state.running = false;
      state.startedAt = null;
      activeDurSec = m * 60;
      state.remainingSec = activeDurSec;
      Storage.set(KEYS.duration, m);
      persistStopped();
      showMessage(null);
      renderDurationBtns();
      render();
    }

    /** Reflect the active preset on the duration buttons. */
    function renderDurationBtns() {
      for (var i = 0; i < durationBtns.length; i++) {
        var btn = durationBtns[i];
        var val = Number(btn.getAttribute('data-minutes'));
        btn.setAttribute('aria-pressed',
          String(val === state.durationMin));
      }
    }

    /** DOM-ready init: bind controls, load the configured
     *  duration, and resume a persisted running countdown. */
    function init() {
      if (inited) { return; }
      els.display = document.getElementById('timer-display');
      els.start = document.getElementById('timer-start');
      els.pause = document.getElementById('timer-pause');
      els.reset = document.getElementById('timer-reset');
      els.message = document.getElementById('timer-message');

      if (!els.display || !els.start || !els.pause || !els.reset) {
        return; // markup missing: nothing to control
      }
      inited = true;

      // Configured duration: persisted or default 25 (Req 4.3),
      // snapped to a valid preset when the stored value is odd.
      var storedDur = Storage.get(KEYS.duration, DEFAULT_DURATION_MIN);
      state.durationMin = DashLogic.nextValidDuration(storedDur);
      activeDurSec = durationSec();
      state.remainingSec = activeDurSec;

      // Resume a running countdown (Requirement 3.6).
      var ts = Storage.get(KEYS.timer, null);
      var durFromState = (ts && typeof ts === 'object' &&
        isFinite(Number(ts.durationSec)) &&
        Number(ts.durationSec) > 0) ? Number(ts.durationSec) : null;
      var startedAt = (ts && typeof ts === 'object' &&
        isFinite(Number(ts.startedAt))) ? Number(ts.startedAt) : null;

      if (startedAt !== null) {
        var sec = durFromState || activeDurSec;
        var rem = DashLogic.computeRemaining(
          startedAt, sec, Date.now());
        if (rem > 0) {
          // Still within the duration: keep counting down.
          activeDurSec = sec;
          state.running = true;
          state.startedAt = startedAt;
          state.remainingSec = Math.min(sec, Math.ceil(rem));
        } else {
          // Elapsed exceeded the duration: back to full duration.
          state.running = false;
          state.startedAt = null;
          state.remainingSec = activeDurSec;
          persistStopped();
        }
      }
      // startedAt null (or missing): full duration display, stopped.

      els.start.addEventListener('click', start);
      els.pause.addEventListener('click', pause);
      els.reset.addEventListener('click', reset);

      // Duration preset buttons (Requirement 4.1).
      durationBtns = [];
      if (typeof document.querySelectorAll === 'function') {
        try {
          durationBtns = Array.prototype.slice.call(
            document.querySelectorAll('.duration-btn'));
        } catch (err) {
          durationBtns = [];
        }
      }
      for (var i = 0; i < durationBtns.length; i++) {
        (function (btn) {
          btn.addEventListener('click', function () {
            setDuration(btn.getAttribute('data-minutes'));
          });
        }(durationBtns[i]));
      }

      renderDurationBtns();
      render();
      tickId = setInterval(tick, 1000);
    }

    /** Stop the interval (used by tests / teardown). */
    function destroy() {
      if (tickId !== null) {
        clearInterval(tickId);
        tickId = null;
      }
      inited = false;
    }

    return {
      init: init,
      destroy: destroy,
      /* Test/inspection accessors and direct control. */
      tick: tick,
      start: start,
      pause: pause,
      reset: reset,
      setDuration: setDuration,
      isRunning: function () { return state.running; },
      getState: function () {
        return {
          durationMin: state.durationMin,
          remainingSec: state.remainingSec,
          running: state.running,
          startedAt: state.startedAt
        };
      }
    };
  }());

  /* ------------------------------------------------------------------
   * 3c. TodoWidget controller (Requirements 5.x, 6.x, 7.x)
   *
   *  - Task data model: {id: string, text: string, done: boolean,
   *    createdAt: number}
   *  - Add: input row, normalize via normalizeTaskText, check
   *    duplicates via isDuplicate, generate id via
   *    crypto.randomUUID() with Date.now() fallback
   *  - Toggle done: click checkbox toggles done, persists
   *  - Delete: click delete button removes task, persists
   *  - Render as <ul id="todo-list"> with <li> per task
   *  - Persist full array under dash.tasks; on load degrade
   *    corrupt values via Storage.safeParse(…, [])
   * ------------------------------------------------------------------ */

  var TodoWidget = (function () {
    var els = {};
    var tasks = [];
    var currentSort = 'status'; // default: not-done first
    var inited = false;
    var messageTimeout = null;

    /** Generate a unique ID for a task. */
    function generateId() {
      if (typeof crypto !== 'undefined' &&
          typeof crypto.randomUUID === 'function') {
        try {
          return crypto.randomUUID();
        } catch (err) {
          // Fall through to timestamp fallback
        }
      }
      return 'task-' + Date.now() + '-' + Math.random().toString(36).slice(2, 9);
    }

    /** Show a temporary message in the feedback area. */
    function showMessage(text, duration) {
      if (!els.message) { return; }
      if (messageTimeout !== null) {
        clearTimeout(messageTimeout);
        messageTimeout = null;
      }
      els.message.textContent = text;
      els.message.hidden = false;
      if (duration === undefined) { duration = 3000; }
      if (duration > 0) {
        messageTimeout = setTimeout(function () {
          if (els.message) {
            els.message.textContent = '';
            els.message.hidden = true;
          }
          messageTimeout = null;
        }, duration);
      }
    }

    /** Clear the feedback message. */
    function clearMessage() {
      if (messageTimeout !== null) {
        clearTimeout(messageTimeout);
        messageTimeout = null;
      }
      if (els.message) {
        els.message.textContent = '';
        els.message.hidden = true;
      }
    }

    /** Persist the current tasks array. */
    function persist() {
      Storage.set(KEYS.tasks, tasks);
    }

    /** Re-render the task list and counter. */
    function render() {
      if (!els.list) { return; }

      // Sort tasks according to current mode
      var sorted = DashLogic.sortTasks(tasks, currentSort);

      // Clear and rebuild the list
      els.list.innerHTML = '';

      for (var i = 0; i < sorted.length; i++) {
        var task = sorted[i];
        var li = document.createElement('li');
        li.className = 'todo-item' + (task.done ? ' done' : '');
        li.setAttribute('data-id', task.id);

        var label = document.createElement('label');
        label.className = 'todo-label';

        var checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.checked = task.done;
        checkbox.className = 'todo-checkbox';
        checkbox.setAttribute('aria-label', 'Tandai ' + task.text + ' sebagai ' + (task.done ? 'belum selesai' : 'selesai'));
        checkbox.addEventListener('change', (function (taskId) {
          return function () {
            toggleDone(taskId);
          };
        }(task.id)));

        var textSpan = document.createElement('span');
        textSpan.className = 'todo-text';
        textSpan.textContent = task.text;

        label.appendChild(checkbox);
        label.appendChild(textSpan);

        var deleteBtn = document.createElement('button');
        deleteBtn.type = 'button';
        deleteBtn.className = 'todo-delete';
        deleteBtn.textContent = 'Hapus';
        deleteBtn.setAttribute('aria-label', 'Hapus tugas ' + task.text);
        deleteBtn.addEventListener('click', (function (taskId) {
          return function () {
            deleteTask(taskId);
          };
        }(task.id)));

        li.appendChild(label);
        li.appendChild(deleteBtn);
        els.list.appendChild(li);
      }

      // Update counter
      var counts = DashLogic.countDone(tasks);
      if (els.counter) {
        els.counter.textContent = counts.done + '/' + counts.total + ' selesai';
      }
    }

    /** Add a new task. */
    function addTask(text) {
      var normalized = DashLogic.normalizeTaskText(text);

      // Reject empty/whitespace-only text
      if (normalized === null) {
        showMessage('Tugas tidak boleh kosong');
        // Brief flash on input border
        if (els.input && els.input.classList) {
          try {
            els.input.classList.add('input-error');
            setTimeout(function () {
              try { els.input.classList.remove('input-error'); }
              catch (err) { /* best effort */ }
            }, 600);
          } catch (err) { /* best effort */ }
        }
        return;
      }

      // Check for duplicates (case-insensitive against not-done tasks)
      if (DashLogic.isDuplicate(normalized, tasks)) {
        showMessage('Tugas sudah ada');
        // Brief flash on input border
        if (els.input && els.input.classList) {
          try {
            els.input.classList.add('input-error');
            setTimeout(function () {
              try { els.input.classList.remove('input-error'); }
              catch (err) { /* best effort */ }
            }, 600);
          } catch (err) { /* best effort */ }
        }
        return;
      }

      // Create new task
      var task = {
        id: generateId(),
        text: normalized,
        done: false,
        createdAt: Date.now()
      };

      tasks.push(task);
      persist();
      render();

      // Clear input
      if (els.input) {
        els.input.value = '';
      }
      clearMessage();
    }

    /** Toggle the done status of a task. */
    function toggleDone(taskId) {
      for (var i = 0; i < tasks.length; i++) {
        if (tasks[i].id === taskId) {
          tasks[i].done = !tasks[i].done;
          persist();
          render();
          return;
        }
      }
    }

    /** Delete a task. */
    function deleteTask(taskId) {
      var newTasks = [];
      for (var i = 0; i < tasks.length; i++) {
        if (tasks[i].id !== taskId) {
          newTasks.push(tasks[i]);
        }
      }
      tasks = newTasks;
      persist();
      render();
    }

    /** Handle form submission. */
    function onSubmit(event) {
      if (event && typeof event.preventDefault === 'function') {
        event.preventDefault();
      }
      var text = els.input ? els.input.value : '';
      addTask(text);
    }

    /** Handle sort selection change. */
    function onSortChange() {
      if (!els.sort) { return; }
      var mode = els.sort.value;
      currentSort = mode;
      Storage.set(KEYS.sort, mode);
      render();
    }

    /** DOM-ready init: bind controls, load persisted state, first render. */
    function init() {
      if (inited) { return; }
      els.form = document.getElementById('todo-form');
      els.input = document.getElementById('todo-input');
      els.message = document.getElementById('todo-message');
      els.list = document.getElementById('todo-list');
      els.counter = document.getElementById('todo-counter');
      els.sort = document.getElementById('todo-sort');

      if (!els.form || !els.input || !els.list) {
        return; // markup missing: nothing to control
      }
      inited = true;

      // Load persisted tasks (corrupt/missing values degrade to [])
      var stored = Storage.get(KEYS.tasks, []);
      tasks = Array.isArray(stored) ? stored : [];

      // Load persisted sort mode
      var storedSort = Storage.get(KEYS.sort, 'status');
      currentSort = (storedSort === 'alpha' || storedSort === 'status')
        ? storedSort : 'status';
      if (els.sort) {
        els.sort.value = currentSort;
      }

      // Bind events
      els.form.addEventListener('submit', onSubmit);
      if (els.sort) {
        els.sort.addEventListener('change', onSortChange);
      }

      render();
    }

    /** Teardown for tests. */
    function destroy() {
      if (messageTimeout !== null) {
        clearTimeout(messageTimeout);
        messageTimeout = null;
      }
      inited = false;
    }

    return {
      init: init,
      destroy: destroy,
      /* Test/inspection accessors. */
      getTasks: function () { return tasks.slice(); },
      addTask: addTask,
      toggleDone: toggleDone,
      deleteTask: deleteTask,
      getSort: function () { return currentSort; }
    };
  }());

  /* ------------------------------------------------------------------
   * 3d. LinksWidget controller (Requirements 8.x)
   *
   *  - Link data model: {id: string, name: string, url: string}
   *  - Add: form with name + URL fields; name required (trimmed);
   *    URL validated via DashLogic.isValidUrl (must be http/https);
   *    invalid URL shows feedback "URL tidak valid"; on success
   *    generates id, pushes to array, persists, re-renders.
   *  - Delete: a delete button per link removes it, persists.
   *  - Renders a list of <a href="…" target="_blank"
   *    rel="noopener noreferrer"> links.
   *  - Empty-state span "Tambahkan tautan pertamamu ⬇" shown when
   *    the list is empty (Requirement 8.3).
   *  - Persist full array under dash.links; on load degrade
   *    corrupt values to [] (Requirement 8.5).
   * ------------------------------------------------------------------ */

  var LinksWidget = (function () {
    var els = {};
    var links = [];
    var inited = false;
    var messageTimeout = null;

    /** Generate a unique ID for a link. */
    function generateId() {
      if (typeof crypto !== 'undefined' &&
          typeof crypto.randomUUID === 'function') {
        try {
          return crypto.randomUUID();
        } catch (err) {
          // Fall through to timestamp fallback
        }
      }
      return 'link-' + Date.now() + '-' + Math.random().toString(36).slice(2, 9);
    }

    /** Show a feedback message in the status area. */
    function showMessage(text, duration) {
      if (!els.message) { return; }
      if (messageTimeout !== null) {
        clearTimeout(messageTimeout);
        messageTimeout = null;
      }
      els.message.textContent = text;
      els.message.hidden = false;
      if (duration === undefined) { duration = 3000; }
      if (duration > 0) {
        messageTimeout = setTimeout(function () {
          if (els.message) {
            els.message.textContent = '';
            els.message.hidden = true;
          }
          messageTimeout = null;
        }, duration);
      }
    }

    /** Clear the feedback message immediately. */
    function clearMessage() {
      if (messageTimeout !== null) {
        clearTimeout(messageTimeout);
        messageTimeout = null;
      }
      if (els.message) {
        els.message.textContent = '';
        els.message.hidden = true;
      }
    }

    /** Persist the current links array under dash.links. */
    function persist() {
      Storage.set(KEYS.links, links);
    }

    /** Re-render the links list and toggle the empty-state. */
    function render() {
      if (!els.list) { return; }

      els.list.innerHTML = '';

      for (var i = 0; i < links.length; i++) {
        var link = links[i];
        var li = document.createElement('li');
        li.className = 'link-item';
        li.setAttribute('data-id', link.id);

        var anchor = document.createElement('a');
        anchor.href = link.url;
        anchor.target = '_blank';
        anchor.rel = 'noopener noreferrer';
        anchor.textContent = link.name;
        anchor.className = 'link-anchor';

        var deleteBtn = document.createElement('button');
        deleteBtn.type = 'button';
        deleteBtn.className = 'link-delete';
        deleteBtn.textContent = 'Hapus';
        deleteBtn.setAttribute('aria-label', 'Hapus tautan ' + link.name);
        deleteBtn.addEventListener('click', (function (linkId) {
          return function () {
            deleteLink(linkId);
          };
        }(link.id)));

        li.appendChild(anchor);
        li.appendChild(deleteBtn);
        els.list.appendChild(li);
      }

      // Toggle empty state
      if (els.empty) {
        els.empty.hidden = links.length > 0;
      }
    }

    /** Add a new link. */
    function addLink(name, url) {
      // Normalize name: trim, reject empty
      var trimmedName = typeof name === 'string' ? name.trim() : '';
      if (trimmedName === '') {
        showMessage('Nama tautan tidak boleh kosong');
        if (els.nameInput && els.nameInput.classList) {
          try {
            els.nameInput.classList.add('input-error');
            setTimeout(function () {
              try { els.nameInput.classList.remove('input-error'); }
              catch (err) { /* best effort */ }
            }, 600);
          } catch (err) { /* best effort */ }
        }
        return false;
      }

      // Validate URL via DashLogic.isValidUrl (Requirement 8.4)
      if (!DashLogic.isValidUrl(url)) {
        showMessage('URL tidak valid');
        if (els.urlInput && els.urlInput.classList) {
          try {
            els.urlInput.classList.add('input-error');
            setTimeout(function () {
              try { els.urlInput.classList.remove('input-error'); }
              catch (err) { /* best effort */ }
            }, 600);
          } catch (err) { /* best effort */ }
        }
        return false;
      }

      var link = {
        id: generateId(),
        name: trimmedName,
        url: typeof url === 'string' ? url.trim() : url
      };

      links.push(link);
      persist();
      render();

      // Clear inputs
      if (els.nameInput) { els.nameInput.value = ''; }
      if (els.urlInput) { els.urlInput.value = ''; }
      clearMessage();
      return true;
    }

    /** Delete a link by ID. */
    function deleteLink(linkId) {
      var newLinks = [];
      for (var i = 0; i < links.length; i++) {
        if (links[i].id !== linkId) {
          newLinks.push(links[i]);
        }
      }
      links = newLinks;
      persist();
      render();
    }

    /** Handle form submission. */
    function onSubmit(event) {
      if (event && typeof event.preventDefault === 'function') {
        event.preventDefault();
      }
      var name = els.nameInput ? els.nameInput.value : '';
      var url = els.urlInput ? els.urlInput.value : '';
      addLink(name, url);
    }

    /** DOM-ready init: bind controls, load persisted state, first render. */
    function init() {
      if (inited) { return; }
      els.form = document.getElementById('link-form');
      els.nameInput = document.getElementById('link-name');
      els.urlInput = document.getElementById('link-url');
      els.message = document.getElementById('link-message');
      els.list = document.getElementById('links-list');
      els.empty = document.getElementById('links-empty');

      if (!els.form || !els.nameInput || !els.urlInput || !els.list) {
        return; // markup missing: nothing to control
      }
      inited = true;

      // Load persisted links; corrupt/missing values degrade to []
      // (Requirement 8.5)
      var stored = Storage.get(KEYS.links, []);
      links = Array.isArray(stored) ? stored : [];

      // Bind events
      els.form.addEventListener('submit', onSubmit);

      render();
    }

    /** Teardown for tests. */
    function destroy() {
      if (messageTimeout !== null) {
        clearTimeout(messageTimeout);
        messageTimeout = null;
      }
      inited = false;
    }

    return {
      init: init,
      destroy: destroy,
      /* Test/inspection accessors. */
      getLinks: function () { return links.slice(); },
      addLink: addLink,
      deleteLink: deleteLink
    };
  }());

  /* ------------------------------------------------------------------
   * 3e. ThemeWidget controller (Requirements 9.1, 9.2, 9.3)
   *
   *  - On init: resolve the active theme via
   *    DashLogic.resolveTheme(storedTheme, prefersDark) and apply
   *    it by writing data-theme="light"|"dark" on <html> (Req 9.3).
   *  - Persist the resolved / toggled theme under dash.theme.
   *  - Toggle button (#theme-toggle): click cycles light↔dark,
   *    persists the choice, and re-applies the attribute (Req 9.1).
   *  - Listens to window.matchMedia prefers-color-scheme changes;
   *    updates the theme only when no manual preference is stored
   *    (Req 9.2).
   * ------------------------------------------------------------------ */

  var ThemeWidget = (function () {
    var inited = false;
    var currentTheme = 'light';
    /** True once the user has made a manual choice. */
    var manuallySet = false;
    var mql = null; // MediaQueryList reference kept for cleanup

    /** Write data-theme on <html> and update the ARIA label on the
     *  toggle button to reflect the current theme. */
    function applyTheme(theme) {
      currentTheme = theme;
      document.documentElement.setAttribute('data-theme', theme);
      var btn = document.getElementById('theme-toggle');
      if (btn) {
        btn.setAttribute(
          'aria-label',
          theme === 'dark'
            ? 'Ganti ke tema terang'
            : 'Ganti ke tema gelap'
        );
      }
    }

    /** Persist and apply a theme. */
    function setTheme(theme) {
      applyTheme(theme);
      Storage.set(KEYS.theme, theme);
    }

    /** Toggle handler: flip light↔dark, mark as manually chosen,
     *  persist, and apply (Requirement 9.1). */
    function onToggle() {
      var next = currentTheme === 'dark' ? 'light' : 'dark';
      manuallySet = true;
      setTheme(next);
    }

    /** matchMedia change handler: re-resolve only when the user
     *  has NOT made a manual choice (Requirement 9.2). */
    function onMediaChange(event) {
      if (manuallySet) { return; }
      var resolved = DashLogic.resolveTheme(null, event.matches);
      applyTheme(resolved);
      // Not persisted: a manual pref was not set.
    }

    /** DOM-ready init: resolve, apply, wire the button and the
     *  system-preference listener. */
    function init() {
      if (inited) { return; }
      inited = true;

      // Resolve the initial theme (Requirement 9.3).
      var stored = Storage.get(KEYS.theme, null);
      manuallySet = (stored === 'light' || stored === 'dark');

      mql = window.matchMedia
        ? window.matchMedia('(prefers-color-scheme: dark)')
        : null;
      var prefersDark = mql ? mql.matches : false;

      var resolved = DashLogic.resolveTheme(stored, prefersDark);
      applyTheme(resolved);
      if (manuallySet) {
        Storage.set(KEYS.theme, resolved);
      }

      // Wire the toggle button.
      var btn = document.getElementById('theme-toggle');
      if (btn) {
        btn.addEventListener('click', onToggle);
      }

      // Listen for OS preference changes (Requirement 9.2).
      if (mql && typeof mql.addEventListener === 'function') {
        mql.addEventListener('change', onMediaChange);
      } else if (mql && typeof mql.addListener === 'function') {
        // Legacy Safari fallback.
        mql.addListener(onMediaChange);
      }
    }

    /** Teardown for tests. */
    function destroy() {
      if (mql) {
        if (typeof mql.removeEventListener === 'function') {
          mql.removeEventListener('change', onMediaChange);
        } else if (typeof mql.removeListener === 'function') {
          mql.removeListener(onMediaChange);
        }
        mql = null;
      }
      var btn = document.getElementById('theme-toggle');
      if (btn) { btn.removeEventListener('click', onToggle); }
      inited = false;
      manuallySet = false;
      currentTheme = 'light';
    }

    return {
      init: init,
      destroy: destroy,
      /* Test/inspection accessors. */
      getTheme: function () { return currentTheme; },
      isManual: function () { return manuallySet; },
      toggle: onToggle,
      simulateMediaChange: onMediaChange
    };
  }());

  // Register all widget inits — ThemeWidget first to apply data-theme before paint.
  registerInit(ThemeWidget.init);
  registerInit(GreetingWidget.init);
  registerInit(TimerWidget.init);
  registerInit(TodoWidget.init);
  registerInit(LinksWidget.init);

  /** Run all registered widget inits once the DOM is ready. The
   *  runner sits at the end of the IIFE so every widget has
   *  registered before it fires. */
  function runInits() {
    // Show the storage-unavailable banner before any widget inits
    // so the user sees it immediately (Requirement 10.4).
    if (!storageAvailable) {
      showStorageNotice();
    }
    for (var i = 0; i < widgetInits.length; i++) {
      try {
        widgetInits[i]();
      } catch (err) {
        /* A broken widget must never block the others. */
        if (window.console && window.console.error) {
          window.console.error('widget init failed', err);
        }
      }
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', runInits);
  } else {
    runInits();
  }

  // Single global exposure point for tests. The Storage facade is
  // attached for test-harness verification of Requirements 10.x;
  // the GreetingWidget controller likewise, for Requirements 1.x/2.x;
  // widget controllers use the closure variables directly.
  window.DashLogic = DashLogic;
  DashLogic.Storage = Storage;
  DashLogic.GreetingWidget = GreetingWidget;
  DashLogic.TimerWidget = TimerWidget;
  DashLogic.TodoWidget = TodoWidget;
  DashLogic.LinksWidget = LinksWidget;
  DashLogic.ThemeWidget = ThemeWidget;
})();
