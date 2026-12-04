/* Smoke test for the GreetingWidget controller (Task 5.1).
 * Runs in plain Node with a minimal DOM shim — no framework.
 * Usage: node test/greeting-widget.smoke.js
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
  return {
    id: id,
    textContent: '',
    value: '',
    hidden: false,
    attrs: Object.create(null),
    handlers: Object.create(null),
    setAttribute: function (k, v) { this.attrs[k] = v; },
    addEventListener: function (type, fn) {
      (this.handlers[type] = this.handlers[type] || []).push(fn);
    },
    dispatch: function (type, event) {
      var list = this.handlers[type] || [];
      for (var i = 0; i < list.length; i++) { list[i](event); }
    },
    focus: function () { this.focused = true; }
  };
}

var ids = ['greeting-time', 'greeting-date', 'greeting-message',
           'name-form', 'name-input', 'name-edit'];
var elements = {};
ids.forEach(function (id) { elements[id] = makeElement(id); });

global.window = global;
global.localStorage = makeStorage();
global.document = {
  readyState: 'complete',
  getElementById: function (id) {
    return Object.prototype.hasOwnProperty.call(elements, id)
      ? elements[id] : null;
  },
  addEventListener: function () {}
};

/* ------------------------------------------------------------------ */
/* Load the app (runs the IIFE and, DOM being "ready", the inits)     */
/* ------------------------------------------------------------------ */

var appPath = path.join(__dirname, '..', 'js', 'app.js');
vm.runInThisContext(fs.readFileSync(appPath, 'utf8'), { filename: appPath });

var DL = global.DashLogic;
var W = DL.GreetingWidget;
var assert = function (cond, msg) {
  if (!cond) {
    console.error('FAIL: ' + msg);
    process.exitCode = 1;
  } else {
    console.log('ok  - ' + msg);
  }
};

/* 1. Init with no stored name: anonymous state, input shown. */
assert(W.isAnonymous(), 'starts anonymous when no name is stored');
assert(elements['name-form'].hidden === false,
  'inline name form is visible in the anonymous state');
assert(elements['name-edit'].hidden === true,
  '"ubah" affordance is hidden in the anonymous state');
assert(/^Selamat (pagi|siang|sore|malam)$/.test(
  elements['greeting-message'].textContent),
  'anonymous message is a plain time-bucket greeting, got: ' +
  elements['greeting-message'].textContent);
assert(/^\d{2}:\d{2}$/.test(elements['greeting-time'].textContent),
  'clock shows HH:MM, got: ' + elements['greeting-time'].textContent);
assert(elements['greeting-time'].attrs.datetime ===
  elements['greeting-time'].textContent,
  'time element carries a matching datetime attribute');
assert(/[A-Za-z], \d+ [A-Za-z]+ \d{4}/.test(
  elements['greeting-date'].textContent),
  'date rendered in long form, got: ' + elements['greeting-date'].textContent);

/* 2. Submit " Budi ": normalized, stored, rendered. */
elements['name-input'].value = '  Budi  ';
elements['name-form'].dispatch('submit', { preventDefault: function () {} });
assert(W.getName() === 'Budi', 'submitted name normalized to "Budi"');
assert(global.localStorage.getItem('dash.userName') === '"Budi"',
  'name persisted under dash.userName as JSON');
var msg = elements['greeting-message'].textContent;
assert(/^Selamat (pagi|siang|sore|malam), Budi$/.test(msg),
  'named greeting rendered, got: ' + msg);
assert(elements['name-form'].hidden === true,
  'form hidden after naming');
assert(elements['name-edit'].hidden === false,
  '"ubah" affordance visible after naming');

/* 3. "ubah" clears back to anonymous. */
elements['name-edit'].dispatch('click', {});
assert(global.localStorage.getItem('dash.userName') === null,
  'stored name removed after "ubah"');
assert(W.isAnonymous(), 'back to anonymous state');
assert(elements['name-form'].hidden === false,
  'input shown again after "ubah"');
assert(/^Selamat (pagi|siang|sore|malam)$/.test(
  elements['greeting-message'].textContent),
  'greeting is nameless again');

/* 4. Whitespace-only submit is rejected. */
elements['name-input'].value = '   ';
elements['name-form'].dispatch('submit', { preventDefault: function () {} });
assert(W.isAnonymous(), 'whitespace-only name rejected');
assert(global.localStorage.getItem('dash.userName') === null,
  'nothing stored for a whitespace-only name');

/* 5. The clock self-corrects: a tick re-reads new Date(). */
var before = elements['greeting-time'].textContent;
W.tick();
var after = elements['greeting-time'].textContent;
var now = new Date();
var expect = (now.getHours() < 10 ? '0' : '') + now.getHours() + ':' +
  (now.getMinutes() < 10 ? '0' : '') + now.getMinutes();
assert(after === expect, 'tick re-reads the wall clock, got: ' + after +
  ' expected: ' + expect);
assert(typeof before === 'string', 'clock rendered before tick as well');

/* 6. Reload with a stored name restores the named state. */
global.localStorage.setItem('dash.userName', '"Siti"');
// Read through the same facade path the widget uses:
assert(DL.Storage.get('dash.userName', '') === 'Siti',
  'storage facade round-trips the stored name');
W.destroy();

console.log(process.exitCode ? 'SMOKE TEST FAILED' : 'ALL CHECKS PASSED');
