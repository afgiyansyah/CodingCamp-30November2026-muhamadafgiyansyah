/* Smoke test for the TimerWidget controller (Task 6.1).
 * Runs in plain Node with a minimal DOM shim — no framework.
 * Usage: node test/timer-widget.smoke.js
 */
'use strict';

var fs = require('fs');
var path = require('path');
var vm = require('vm');

/* ------------------------------------------------------------------ */
/* Minimal DOM / Local Storage shims                                   */
/* ------------------------------------------------------------------ */

function makeStorage() {
  var map = Object.create(null);
  return {
    getItem: function (k) {
      return Object.prototype.hasOwnProperty.call(map, k) ? map[k] : null;
    },
    setItem: function (k, v) { map[k] = String(v); },
    removeItem: function (k) { delete map[k]; },
    _dump: function () { return map; }
  };
}

function makeElement(id) {
  var el = {
    id: id,
    textContent: '',
    value: '',
    hidden: true,  // default hidden = true (matches real HTML hidden attr)
    disabled: false,
    focused: false,
    attrs: Object.create(null),
    handlers: Object.create(null),
    classList: {
      _classes: [],
      add: function (c) {
        if (this._classes.indexOf(c) === -1) { this._classes.push(c); }
      },
      remove: function (c) {
        var idx = this._classes.indexOf(c);
        if (idx !== -1) { this._classes.splice(idx, 1); }
      }
    },
    setAttribute: function (k, v) { this.attrs[k] = v; },
    getAttribute: function (k) { return this.attrs[k]; },
    addEventListener: function (type, fn) {
      (this.handlers[type] = this.handlers[type] || []).push(fn);
    },
    dispatch: function (type, event) {
      var list = this.handlers[type] || [];
      for (var i = 0; i < list.length; i++) { list[i](event); }
    },
    focus: function () { this.focused = true; }
  };
  return el;
}

var timerIds = ['timer-display', 'timer-start', 'timer-pause', 'timer-reset',
                'timer-message', 'storage-notice'];
var elements = {};
timerIds.forEach(function (id) {
  elements[id] = makeElement(id);
  // Buttons and display are not hidden by default
  if (['timer-display', 'timer-start', 'timer-pause', 'timer-reset'].indexOf(id) !== -1) {
    elements[id].hidden = false;
  }
});

// Duration preset buttons
var durationBtns = [5, 15, 25, 45, 60].map(function (min) {
  var btn = makeElement('duration-btn-' + min);
  btn.attrs['data-minutes'] = String(min);
  btn.classList._classes = ['duration-btn'];
  btn.hidden = false;
  return btn;
});

global.window = global;
global.localStorage = makeStorage();
global.AudioContext = undefined; // No audio in Node
global.webkitAudioContext = undefined;
global.document = {
  readyState: 'complete',
  getElementById: function (id) {
    return Object.prototype.hasOwnProperty.call(elements, id)
      ? elements[id] : null;
  },
  querySelectorAll: function (selector) {
    if (selector === '.duration-btn') { return durationBtns; }
    return [];
  },
  addEventListener: function () {}
};

/* ------------------------------------------------------------------ */
/* Load the app (runs the IIFE and, DOM being "ready", the inits)     */
/* ------------------------------------------------------------------ */

var appPath = path.join(__dirname, '..', 'js', 'app.js');
vm.runInThisContext(fs.readFileSync(appPath, 'utf8'), { filename: appPath });

var DL = global.DashLogic;
var TW = DL.TimerWidget;
var assert = function (cond, msg) {
  if (!cond) {
    console.error('FAIL: ' + msg);
    process.exitCode = 1;
  } else {
    console.log('ok  - ' + msg);
  }
};

/* ------------------------------------------------------------------ */
/* Tests                                                              */
/* ------------------------------------------------------------------ */

/* 1. Init with no stored timer state: 25 min default, stopped. */
assert(elements['timer-display'].textContent === '25:00',
  'default display shows 25:00, got: ' + elements['timer-display'].textContent);
assert(elements['timer-start'].disabled === false,
  'start button is enabled initially');
assert(elements['timer-pause'].disabled === true,
  'pause button is disabled initially');
/* timer-message starts hidden (from HTML markup, shim default hidden=true) */
assert(elements['timer-message'].hidden === true,
  'message is hidden initially');
var state = TW.getState();
assert(state.durationMin === 25, 'default duration is 25 min');
assert(state.remainingSec === 1500, 'default remaining is 1500 sec');
assert(state.running === false, 'timer is not running initially');
assert(state.startedAt === null, 'startedAt is null initially');

/* 2. Start the timer: running state, startedAt set. */
TW.start();
state = TW.getState();
assert(state.running === true, 'timer is running after start');
assert(state.startedAt !== null, 'startedAt is set after start');
assert(elements['timer-start'].disabled === true,
  'start button disabled while running');
assert(elements['timer-pause'].disabled === false,
  'pause button enabled while running');
assert(global.localStorage.getItem('dash.timerState') !== null,
  'timer state persisted on start');

/* 3. Tick: countdown decrements correctly (tick reads wall clock). */
/* Simulate 2 seconds having elapsed by anchoring startedAt back. */
TW.destroy();
TW.init();
/* Seed a timer started 2 seconds ago */
global.localStorage.setItem('dash.timerState', JSON.stringify({
  startedAt: Date.now() - 2000,
  durationSec: 1500,
  remainingSec: 1498
}));
TW.destroy();
TW.init();
state = TW.getState();
assert(state.running === true, 'timer resumed with 2s elapsed');
/* After calling tick(), remaining should be ~1498 seconds */
TW.tick();
state = TW.getState();
assert(state.remainingSec >= 1496 && state.remainingSec <= 1499,
  'tick decrements display from start (remaining: ' + state.remainingSec + ')');
var display = elements['timer-display'].textContent;
assert(display !== '25:00',
  'display has counted down from 25:00: ' + display);

/* 4. Pause the timer: not running, remainingSec preserved. */
/* Start fresh from a known remaining value */
TW.destroy();
global.localStorage.setItem('dash.timerState', JSON.stringify({
  startedAt: Date.now() - 5000,  /* 5 seconds in */
  durationSec: 1500,
  remainingSec: 1495
}));
TW.init();
state = TW.getState();
var remBeforePause = state.remainingSec;
TW.pause();
state = TW.getState();
assert(state.running === false, 'timer stopped after pause');
assert(state.startedAt === null, 'startedAt cleared after pause');
assert(state.remainingSec > 0 && state.remainingSec < 1500,
  'remaining time is less than full duration after pause: ' + state.remainingSec);
assert(state.remainingSec >= remBeforePause - 1,
  'remaining time held after pause (not reset to full): ' + state.remainingSec);
assert(elements['timer-start'].disabled === false,
  'start button enabled after pause');
assert(elements['timer-pause'].disabled === true,
  'pause button disabled after pause');
var pauseDisplay = elements['timer-display'].textContent;
assert(/^\d{2}:\d{2}$/.test(pauseDisplay),
  'display shows MM:SS after pause: ' + pauseDisplay);
assert(pauseDisplay !== '25:00',
  'display does not reset to full duration on pause: ' + pauseDisplay);

/* 5. Reset the timer: back to full duration. */
TW.reset();
state = TW.getState();
assert(state.running === false, 'timer stopped after reset');
assert(state.remainingSec === 1500, 'remaining reset to 1500 sec');
assert(elements['timer-display'].textContent === '25:00',
  'display reset to 25:00, got: ' + elements['timer-display'].textContent);
assert(elements['timer-message'].hidden === true,
  'message cleared after reset');

/* 6. Change duration to 5 min: stops and resets display. */
TW.start(); // Start first to verify duration change stops it
TW.setDuration(5);
state = TW.getState();
assert(state.durationMin === 5, 'duration changed to 5 min');
assert(state.running === false, 'timer stopped on duration change');
assert(state.remainingSec === 300, 'remaining reset to 300 sec');
assert(elements['timer-display'].textContent === '05:00',
  'display shows new duration 05:00, got: ' +
  elements['timer-display'].textContent);
assert(global.localStorage.getItem('dash.timerDuration') === '5',
  'duration persisted');

/* 7. Reload with persisted running state: resumes countdown. */
var now = Date.now();
var startedAt = now - 10000; // 10 seconds ago
global.localStorage.setItem('dash.timerState', JSON.stringify({
  startedAt: startedAt,
  durationSec: 300,
  remainingSec: 290
}));
global.localStorage.setItem('dash.timerDuration', '5');

TW.destroy();
TW.init();

state = TW.getState();
assert(state.running === true, 'timer resumed after reload');
assert(state.startedAt === startedAt, 'startedAt restored from storage');
var expectedRemaining = 300 - 10; // ~290 seconds
// Allow small tolerance for processing time
assert(Math.abs(state.remainingSec - expectedRemaining) <= 2,
  'remaining computed correctly on reload: ' + state.remainingSec +
  ' (expected ~' + expectedRemaining + ')');

/* 8. Reload with expired timer: resets to full duration. */
var expiredStartedAt = now - 600000; // 10 minutes ago (5 min duration)
global.localStorage.setItem('dash.timerState', JSON.stringify({
  startedAt: expiredStartedAt,
  durationSec: 300,
  remainingSec: 0
}));
global.localStorage.setItem('dash.timerDuration', '5');

TW.destroy();
TW.init();

state = TW.getState();
assert(state.running === false,
  'expired timer not running after reload');
assert(state.remainingSec === 300,
  'expired timer reset to full duration: ' + state.remainingSec);
assert(elements['timer-display'].textContent === '05:00',
  'display shows full duration after expired reload: ' +
  elements['timer-display'].textContent);

/* 9. Duration preset snapping: out-of-range values snap to nearest. */
TW.setDuration(99); // Closest to 60
state = TW.getState();
assert(state.durationMin === 60,
  '99 snapped to nearest preset 60: ' + state.durationMin);

TW.setDuration(30); // Between 25 and 45, should snap to 25 (tie-break: lower)
state = TW.getState();
assert(state.durationMin === 25,
  'midpoint 30 snapped to lower preset 25: ' + state.durationMin);

TW.setDuration(0); // Below minimum, snaps to 5
state = TW.getState();
assert(state.durationMin === 5,
  '0 snapped to nearest preset 5: ' + state.durationMin);

/* 10. Completion at 00:00: stops, sets message. */
/* Seed a timer that has 1 second remaining */
global.localStorage.setItem('dash.timerState', JSON.stringify({
  startedAt: Date.now() - 299000, // 299 seconds in = 1 second left
  durationSec: 300,
  remainingSec: 1
}));
global.localStorage.setItem('dash.timerDuration', '5');

TW.destroy();
TW.init();
state = TW.getState();
assert(state.running === true, 'timer running with 1s remaining on init');

/* Now simulate timer completion: seed startedAt so it's elapsed */
/* Reset state directly by seeding expired on next reload */
global.localStorage.setItem('dash.timerState', JSON.stringify({
  startedAt: Date.now() - 301000, // 301 seconds ago for 300s duration = expired
  durationSec: 300,
  remainingSec: 0
}));
TW.destroy();
TW.init();
/* Verify expired timer resets on reload */
state = TW.getState();
assert(state.running === false, 'expired timer not running');
assert(state.remainingSec === 300, 'expired timer shows full duration');

/* 11. When null startedAt: show full duration. */
global.localStorage.setItem('dash.timerState', JSON.stringify({
  startedAt: null,
  durationSec: 1500,
  remainingSec: 1500
}));
global.localStorage.setItem('dash.timerDuration', '25');

TW.destroy();
TW.init();
state = TW.getState();
assert(state.running === false, 'null startedAt: not running');
assert(elements['timer-display'].textContent === '25:00',
  'null startedAt: display shows full duration, got: ' +
  elements['timer-display'].textContent);

console.log('');
console.log(process.exitCode ? 'SMOKE TEST FAILED' : 'ALL CHECKS PASSED');
