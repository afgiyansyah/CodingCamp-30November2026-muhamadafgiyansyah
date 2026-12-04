/**
 * Task 7.2 Node-based verification
 * Tests counter and sorting using DashLogic functions directly.
 * Uses a minimal DOM shim.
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
    _map: map
  };
}

function makeElement(id, tagName) {
  var el = {
    id: id,
    tagName: tagName || 'DIV',
    textContent: '',
    innerHTML: '',
    value: '',
    hidden: false,
    checked: false,
    type: '',
    disabled: false,
    options: [],
    children: [],
    classList: {
      _classes: {},
      add: function(c) { el.classList._classes[c] = true; },
      remove: function(c) { delete el.classList._classes[c]; },
      contains: function(c) { return !!el.classList._classes[c]; }
    },
    attrs: Object.create(null),
    handlers: Object.create(null),
    setAttribute: function (k, v) { this.attrs[k] = v; },
    getAttribute: function (k) { return this.attrs[k] !== undefined ? this.attrs[k] : null; },
    addEventListener: function (type, fn) {
      (this.handlers[type] = this.handlers[type] || []).push(fn);
    },
    dispatch: function (type, event) {
      var list = this.handlers[type] || [];
      for (var i = 0; i < list.length; i++) { list[i](event || {}); }
    },
    focus: function () { this.focused = true; },
    appendChild: function (child) {
      this.children.push(child);
    },
    querySelector: function (sel) {
      if (sel === '.todo-text') {
        // Return a simple text span mock
        return { textContent: this.textContent || '' };
      }
      return null;
    },
    remove: function () {}
  };
  return el;
}

// Elements we need
var elementsMap = {};
var allIds = [
  'greeting-time', 'greeting-date', 'greeting-message',
  'name-form', 'name-input', 'name-edit',
  'timer-display', 'timer-start', 'timer-pause', 'timer-reset',
  'timer-message',
  'todo-form', 'todo-input', 'todo-message', 'todo-list',
  'todo-counter', 'todo-sort',
  'theme-toggle', 'storage-notice',
  'link-form', 'link-name', 'link-url', 'link-message',
  'links-list', 'links-empty'
];

allIds.forEach(function(id) {
  var tagName = id === 'todo-list' ? 'UL' :
                id === 'todo-sort' ? 'SELECT' :
                id === 'todo-form' || id === 'name-form' ? 'FORM' :
                'DIV';
  elementsMap[id] = makeElement(id, tagName);
});

// Set up select options for todo-sort
var sortSelect = elementsMap['todo-sort'];
sortSelect.options = [
  { value: 'alpha', text: 'Abjad (A–Z)' },
  { value: 'status', text: 'Belum selesai dulu' }
];
sortSelect.value = 'status'; // default

// Set up todo-list to track children and have a simple innerHTML replacement
var todoList = elementsMap['todo-list'];
var listItems = [];
todoList.children = listItems;
// Override innerHTML set to clear children
Object.defineProperty(todoList, 'innerHTML', {
  get: function() { return ''; },
  set: function(v) {
    if (v === '') { listItems.length = 0; }
  }
});
// appendChild to track items
todoList.appendChild = function(child) { listItems.push(child); };

// Set up duration buttons query
var durationBtns = [5, 15, 25, 45, 60].map(function(m) {
  var btn = makeElement('duration-btn-' + m, 'BUTTON');
  btn.attrs['data-minutes'] = String(m);
  return btn;
});

global.window = global;
global.localStorage = makeStorage();
// Note: crypto is read-only on global in Node 26, but app falls back to Date.now() if randomUUID is unavailable.

global.document = {
  readyState: 'complete',
  documentElement: { dataset: {} },
  getElementById: function (id) {
    return Object.prototype.hasOwnProperty.call(elementsMap, id)
      ? elementsMap[id] : null;
  },
  querySelectorAll: function (sel) {
    if (sel === '.duration-btn') { return durationBtns; }
    return [];
  },
  createElement: function (tagName) {
    return makeElement('dynamic-' + Date.now() + '-' + Math.random(), tagName.toUpperCase());
  },
  addEventListener: function (type, fn) {
    if (type === 'DOMContentLoaded') { fn(); }
  }
};

global.window.matchMedia = function() {
  return { matches: false };
};

/* ------------------------------------------------------------------ */
/* Load the app                                                         */
/* ------------------------------------------------------------------ */

var appPath = path.join(__dirname, '..', 'js', 'app.js');
var appCode = fs.readFileSync(appPath, 'utf8');

try {
  vm.runInThisContext(appCode, { filename: appPath });
} catch (err) {
  console.error('FATAL: Failed to load app.js:', err.message);
  process.exit(1);
}

var DL = global.DashLogic;

/* ------------------------------------------------------------------ */
/* Assert helper                                                        */
/* ------------------------------------------------------------------ */

var passed = 0, failed = 0;

function assert(cond, msg) {
  if (!cond) {
    console.error('❌ FAIL: ' + msg);
    failed++;
  } else {
    console.log('✅ PASS: ' + msg);
    passed++;
  }
}

/* ------------------------------------------------------------------ */
/* Tests — DashLogic pure functions (countDone, sortTasks)             */
/* ------------------------------------------------------------------ */

console.log('\n=== DashLogic core functions ===\n');

// countDone
assert(typeof DL.countDone === 'function', 'DashLogic.countDone is a function');

var empty = DL.countDone([]);
assert(empty.done === 0 && empty.total === 0, 'countDone([]) returns {done:0,total:0}');

var testTasks = [
  { id: '1', text: 'Task A', done: false, createdAt: 1 },
  { id: '2', text: 'Task B', done: true,  createdAt: 2 },
  { id: '3', text: 'Task C', done: false, createdAt: 3 },
  { id: '4', text: 'Task D', done: true,  createdAt: 4 }
];

var counts = DL.countDone(testTasks);
assert(counts.done === 2, 'countDone finds 2 done tasks in 4-item list');
assert(counts.total === 4, 'countDone returns total=4 for 4-item list');

// sortTasks - alpha
assert(typeof DL.sortTasks === 'function', 'DashLogic.sortTasks is a function');

var mixedTasks = [
  { id: '1', text: 'Zebra', done: false, createdAt: 1 },
  { id: '2', text: 'Apple', done: true,  createdAt: 2 },
  { id: '3', text: 'Mango', done: false, createdAt: 3 },
  { id: '4', text: 'Banana', done: true, createdAt: 4 }
];

var alphaSorted = DL.sortTasks(mixedTasks, 'alpha');
assert(alphaSorted[0].text === 'Apple', 'alpha sort: first is Apple');
assert(alphaSorted[1].text === 'Banana', 'alpha sort: second is Banana');
assert(alphaSorted[2].text === 'Mango', 'alpha sort: third is Mango');
assert(alphaSorted[3].text === 'Zebra', 'alpha sort: fourth is Zebra');

// sortTasks - status
var statusSorted = DL.sortTasks(mixedTasks, 'status');
assert(statusSorted[0].done === false, 'status sort: first task is not-done');
assert(statusSorted[1].done === false, 'status sort: second task is not-done');
assert(statusSorted[2].done === true, 'status sort: third task is done');
assert(statusSorted[3].done === true, 'status sort: fourth task is done');

// Input not mutated
assert(mixedTasks[0].text === 'Zebra', 'sortTasks does not mutate input array');

// Sorting is idempotent
var sorted1 = DL.sortTasks(mixedTasks, 'alpha');
var sorted2 = DL.sortTasks(sorted1, 'alpha');
var idempotent = sorted1.every(function(t, i) { return t.id === sorted2[i].id; });
assert(idempotent, 'alpha sort is idempotent');

/* ------------------------------------------------------------------ */
/* Tests — TodoWidget counter and sort integration                      */
/* ------------------------------------------------------------------ */

console.log('\n=== TodoWidget integration (counter and sorting) ===\n');

var TW = DL.TodoWidget;
assert(typeof TW !== 'undefined', 'DashLogic.TodoWidget is exposed');

// Reset storage and widget
global.localStorage = makeStorage();
listItems.length = 0;

// Set sort to default
sortSelect.value = 'status';
elementsMap['todo-counter'].textContent = '0/0 selesai';

// Add 3 tasks
TW.addTask('Zebra');
TW.addTask('Apple');
TW.addTask('Mango');

var tasks = TW.getTasks();
assert(tasks.length === 3, 'Added 3 tasks');

// Counter text: 0/3 selesai
var counterText = elementsMap['todo-counter'].textContent;
assert(counterText === '0/3 selesai', 'Counter shows "0/3 selesai", got "' + counterText + '"');

// Toggle one done
TW.toggleDone(tasks[0].id);
counterText = elementsMap['todo-counter'].textContent;
assert(counterText === '1/3 selesai', 'Counter updates to "1/3 selesai" after toggle, got "' + counterText + '"');

// Delete one task
TW.deleteTask(tasks[1].id);
counterText = elementsMap['todo-counter'].textContent;
assert(counterText === '1/2 selesai', 'Counter updates to "1/2 selesai" after delete, got "' + counterText + '"');

// Add more for sort test
TW.addTask('Banana');  // fresh tasks for sorting

// Verify sort mode
assert(TW.getSort() === 'status', 'Default sort mode is "status"');

// Verify sort select value is set
assert(sortSelect.value === 'status', 'Sort dropdown shows "status"');

// Sort mode persists under dash.taskSort
var storedSort = global.localStorage.getItem('dash.taskSort');
// First, change sort to alpha (simulates change event)
sortSelect.value = 'alpha';
sortSelect.dispatch('change', {});

storedSort = global.localStorage.getItem('dash.taskSort');
assert(storedSort !== null, 'Sort mode is persisted to localStorage');
// It's stored as JSON string "alpha"
assert(storedSort === '"alpha"', 'Sort mode persisted as "alpha", got "' + storedSort + '"');
assert(TW.getSort() === 'alpha', 'currentSort updated to "alpha"');

// Sort mode restores on reload
TW.destroy();
TW.init();
assert(TW.getSort() === 'alpha', 'Sort mode restored to "alpha" after reload');
assert(sortSelect.value === 'alpha', 'Sort dropdown restored to "alpha"');

/* ------------------------------------------------------------------ */
/* Summary                                                              */
/* ------------------------------------------------------------------ */

console.log('\n' + '='.repeat(60));
console.log('Results: ' + passed + ' passed, ' + failed + ' failed');
console.log('='.repeat(60));

if (failed > 0) {
  console.log('\n❌ SOME TESTS FAILED');
  process.exitCode = 1;
} else {
  console.log('\n✅ ALL TESTS PASSED — Task 7.2 implementation is complete');
}
