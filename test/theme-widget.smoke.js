/* Smoke test for the ThemeWidget controller (Task 9.1).
 * Runs in plain Node with a minimal DOM shim — no framework.
 * Usage: node test/theme-widget.smoke.js
 *
 * Tests:
 *   1. No stored theme + prefersDark=false → 'light' applied
 *   2. No stored theme + prefersDark=true  → 'dark' applied
 *   3. Stored 'dark' (any OS pref)         → 'dark' applied
 *   4. Toggle cycles light↔dark and persists
 *   5. matchMedia change updates theme only when no manual pref stored
 */
'use strict';

var fs   = require('fs');
var path = require('path');
var vm   = require('vm');

/* ------------------------------------------------------------------ */
/* Minimal DOM / Local Storage shims                                   */
/* ------------------------------------------------------------------ */

function makeStorage() {
  var map = Object.create(null);
  return {
    getItem:    function (k)    { return Object.prototype.hasOwnProperty.call(map, k) ? map[k] : null; },
    setItem:    function (k, v) { map[k] = String(v); },
    removeItem: function (k)    { delete map[k]; },
    clear:      function ()     { map = Object.create(null); },
    _raw:       function ()     { return map; }
  };
}

function makeElement(id) {
  return {
    id: id,
    textContent: '',
    value: '',
    hidden: false,
    attrs: Object.create(null),
    handlers: Object.create(null),
    setAttribute:    function (k, v) { this.attrs[k] = v; },
    removeAttribute: function (k)    { delete this.attrs[k]; },
    addEventListener:    function (type, fn) {
      (this.handlers[type] = this.handlers[type] || []).push(fn);
    },
    removeEventListener: function (type, fn) {
      var list = this.handlers[type] || [];
      this.handlers[type] = list.filter(function (f) { return f !== fn; });
    },
    dispatch: function (type, event) {
      var list = this.handlers[type] || [];
      for (var i = 0; i < list.length; i++) { list[i](event || {}); }
    }
  };
}

/* ------------------------------------------------------------------ */
/* Helpers for rebuilding the whole environment for each scenario      */
/* ------------------------------------------------------------------ */

var appPath = path.join(__dirname, '..', 'js', 'app.js');
var appSrc  = fs.readFileSync(appPath, 'utf8');

var assert = function (cond, msg) {
  if (!cond) {
    console.error('FAIL: ' + msg);
    process.exitCode = 1;
  } else {
    console.log('ok  - ' + msg);
  }
};

/**
 * Run the app in a fresh context.
 *
 * @param {Object} opts
 *   opts.storedTheme  — 'light' | 'dark' | null  (pre-seeded in localStorage)
 *   opts.prefersDark  — boolean  (what matchMedia returns)
 *
 * @returns {{ DashLogic, htmlEl, toggleBtn, mqlHandlers, storage }}
 */
function makeContext(opts) {
  opts = opts || {};
  var storedTheme = opts.storedTheme || null;
  var prefersDark = !!opts.prefersDark;

  var storage    = makeStorage();
  var htmlEl     = makeElement('html');  // stands in for document.documentElement
  var toggleBtn  = makeElement('theme-toggle');

  // Pre-seed the stored theme when requested.
  if (storedTheme) {
    storage.setItem('dash.theme', JSON.stringify(storedTheme));
  }

  /* mqlHandlers collects every 'change' listener the widget adds so
   * the test can fire fake OS-pref-change events. */
  var mqlHandlers = [];
  var mql = {
    matches: prefersDark,
    addEventListener: function (type, fn) {
      if (type === 'change') { mqlHandlers.push(fn); }
    },
    removeEventListener: function (type, fn) {
      mqlHandlers = mqlHandlers.filter(function (f) { return f !== fn; });
    },
    addListener:    function (fn) { mqlHandlers.push(fn); },
    removeListener: function (fn) {
      mqlHandlers = mqlHandlers.filter(function (f) { return f !== fn; });
    }
  };

  /* Minimal global environment. */
  var ctx = {
    window: null,  // filled in below
    localStorage: storage,
    document: {
      readyState: 'complete',
      documentElement: htmlEl,
      getElementById: function (id) {
        if (id === 'theme-toggle') { return toggleBtn; }
        return makeElement(id);  // other widget elements: inert stubs
      },
      addEventListener:    function () {},
      createElement:       function (tag) {
        var el = makeElement(tag);
        el.className = '';
        el.type = '';
        el.checked = false;
        el.disabled = false;
        el.href = '';
        el.target = '';
        el.rel = '';
        el.appendChild  = function () {};
        el.innerHTML = '';
        el.classList = {
          add:    function () {},
          remove: function () {}
        };
        el.querySelectorAll = function () { return []; };
        return el;
      },
      querySelectorAll: function () { return []; }
    },
    console: { error: console.error, log: console.log },
    setTimeout:  function (fn) { /* no-op */ },
    clearTimeout: function () {},
    setInterval:  function () { return 0; },
    clearInterval: function () {},
    AudioContext:       undefined,
    webkitAudioContext: undefined,
    crypto: { randomUUID: function () { return 'x-' + Math.random(); } },
    Intl: Intl,
    URL: URL,
    JSON: JSON,
    Math: Math,
    Date: Date,
    Array: Array,
    Object: Object,
    String: String,
    Number: Number,
    Boolean: Boolean,
    isFinite: isFinite,
    parseFloat: parseFloat,
    parseInt: parseInt
  };
  ctx.window = ctx;
  ctx.window.matchMedia = function (query) { return mql; };

  vm.runInNewContext(appSrc, ctx, { filename: appPath });

  return {
    DashLogic:   ctx.DashLogic,
    htmlEl:      htmlEl,
    toggleBtn:   toggleBtn,
    mqlHandlers: mqlHandlers,
    storage:     storage
  };
}

/* ------------------------------------------------------------------ */
/* Scenario 1 — no stored theme, prefersDark = false → 'light'        */
/* ------------------------------------------------------------------ */
console.log('\n--- Scenario 1: no stored theme, prefersDark=false ---');
(function () {
  var r = makeContext({ storedTheme: null, prefersDark: false });
  var W = r.DashLogic.ThemeWidget;

  assert(W.getTheme() === 'light',
    'ThemeWidget.getTheme() === "light" when no stored pref and system is light');
  assert(r.htmlEl.attrs['data-theme'] === 'light',
    'data-theme="light" written on html element');
  assert(W.isManual() === false,
    'isManual() is false when only the OS default was used');
}());

/* ------------------------------------------------------------------ */
/* Scenario 2 — no stored theme, prefersDark = true → 'dark'         */
/* ------------------------------------------------------------------ */
console.log('\n--- Scenario 2: no stored theme, prefersDark=true ---');
(function () {
  var r = makeContext({ storedTheme: null, prefersDark: true });
  var W = r.DashLogic.ThemeWidget;

  assert(W.getTheme() === 'dark',
    'ThemeWidget.getTheme() === "dark" when no stored pref and system is dark');
  assert(r.htmlEl.attrs['data-theme'] === 'dark',
    'data-theme="dark" written on html element');
  assert(W.isManual() === false,
    'isManual() is false when only the OS default was used');
}());

/* ------------------------------------------------------------------ */
/* Scenario 3 — stored 'dark' (OS is light) → 'dark'                 */
/* ------------------------------------------------------------------ */
console.log('\n--- Scenario 3: stored "dark", prefersDark=false ---');
(function () {
  var r = makeContext({ storedTheme: 'dark', prefersDark: false });
  var W = r.DashLogic.ThemeWidget;

  assert(W.getTheme() === 'dark',
    'stored "dark" wins over system-light → theme is "dark"');
  assert(r.htmlEl.attrs['data-theme'] === 'dark',
    'data-theme="dark" written on html element');
  assert(W.isManual() === true,
    'isManual() is true when a stored preference was found');
}());

/* ------------------------------------------------------------------ */
/* Scenario 4 — toggle cycles light↔dark and persists               */
/* ------------------------------------------------------------------ */
console.log('\n--- Scenario 4: toggle cycles and persists ---');
(function () {
  var r = makeContext({ storedTheme: null, prefersDark: false });
  var W = r.DashLogic.ThemeWidget;

  // Start is 'light' (Scenario 1 precondition)
  assert(W.getTheme() === 'light', 'initial theme is "light" before toggle');

  // First toggle: light → dark
  r.toggleBtn.dispatch('click', {});
  assert(W.getTheme() === 'dark',  'after first toggle theme is "dark"');
  assert(r.htmlEl.attrs['data-theme'] === 'dark',
    'data-theme="dark" after first toggle');
  assert(r.storage.getItem('dash.theme') === '"dark"',
    'dark theme persisted under dash.theme');
  assert(W.isManual() === true,
    'isManual() is true after the user toggled once');

  // Second toggle: dark → light
  r.toggleBtn.dispatch('click', {});
  assert(W.getTheme() === 'light', 'after second toggle theme is "light"');
  assert(r.htmlEl.attrs['data-theme'] === 'light',
    'data-theme="light" after second toggle');
  assert(r.storage.getItem('dash.theme') === '"light"',
    'light theme persisted under dash.theme after second toggle');
}());

/* ------------------------------------------------------------------ */
/* Scenario 5a — matchMedia change updates theme when no manual pref  */
/* ------------------------------------------------------------------ */
console.log('\n--- Scenario 5a: OS change updates theme when no manual pref ---');
(function () {
  var r = makeContext({ storedTheme: null, prefersDark: false });
  var W = r.DashLogic.ThemeWidget;

  assert(W.getTheme() === 'light', 'starts at "light"');
  assert(r.mqlHandlers.length > 0, 'at least one matchMedia listener registered');

  // Simulate OS switching to dark.
  r.mqlHandlers.forEach(function (fn) { fn({ matches: true }); });
  assert(W.getTheme() === 'dark',
    'OS dark-mode change updates theme to "dark" when no manual pref');
  assert(r.htmlEl.attrs['data-theme'] === 'dark',
    'data-theme="dark" after simulated OS change');
  // Should NOT have persisted (manual preference not set).
  assert(r.storage.getItem('dash.theme') === null,
    'theme NOT persisted when OS change drove the update (no manual pref)');
}());

/* ------------------------------------------------------------------ */
/* Scenario 5b — matchMedia change ignored when manual pref is set    */
/* ------------------------------------------------------------------ */
console.log('\n--- Scenario 5b: OS change ignored after manual toggle ---');
(function () {
  var r = makeContext({ storedTheme: null, prefersDark: false });
  var W = r.DashLogic.ThemeWidget;

  // User manually sets dark via the toggle.
  r.toggleBtn.dispatch('click', {});
  assert(W.getTheme() === 'dark', 'manual toggle applied "dark"');
  assert(W.isManual() === true, 'manual preference recorded');

  // Simulate OS switching back to light.
  r.mqlHandlers.forEach(function (fn) { fn({ matches: false }); });
  assert(W.getTheme() === 'dark',
    'OS light-mode change does NOT override manually-set "dark"');
  assert(r.htmlEl.attrs['data-theme'] === 'dark',
    'data-theme stays "dark" after simulated OS change with manual pref');
}());

console.log('\n' + (process.exitCode ? 'SMOKE TEST FAILED' : 'ALL CHECKS PASSED'));
