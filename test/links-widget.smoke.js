/* Smoke test for the LinksWidget controller (Task 8.1).
 * Runs in plain Node with a minimal DOM shim — no framework.
 * Usage: node test/links-widget.smoke.js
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

function makeElement(id, tagName) {
  var el = {
    id: id,
    tagName: (tagName || 'div').toUpperCase(),
    textContent: '',
    value: '',
    hidden: false,
    checked: false,
    type: '',
    href: '',
    target: '',
    rel: '',
    className: '',
    attrs: Object.create(null),
    handlers: Object.create(null),
    children: [],
    innerHTML: '',
    classList: {
      _classes: [],
      add: function (c) { this._classes.push(c); },
      remove: function (c) {
        var i = this._classes.indexOf(c);
        if (i > -1) { this._classes.splice(i, 1); }
      }
    },
    setAttribute: function (k, v) { this.attrs[k] = v; },
    getAttribute: function (k) {
      return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null;
    },
    addEventListener: function (type, fn) {
      (this.handlers[type] = this.handlers[type] || []).push(fn);
    },
    dispatch: function (type, event) {
      var list = this.handlers[type] || [];
      for (var i = 0; i < list.length; i++) { list[i](event || {}); }
    },
    focus: function () { this.focused = true; },
    appendChild: function (child) { this.children.push(child); },
    querySelectorAll: function () { return []; }
  };
  return el;
}

/* Elements needed for LinksWidget and the other widgets */
var ids = [
  /* LinksWidget */
  'link-form', 'link-name', 'link-url', 'link-message', 'links-list', 'links-empty',
  /* GreetingWidget (must be present so its init doesn't bail) */
  'greeting-time', 'greeting-date', 'greeting-message',
  'name-form', 'name-input', 'name-edit',
  /* TimerWidget */
  'timer-display', 'timer-start', 'timer-pause', 'timer-reset', 'timer-message',
  /* TodoWidget */
  'todo-form', 'todo-input', 'todo-message', 'todo-list', 'todo-counter', 'todo-sort',
  /* storage banner */
  'storage-notice'
];

var elements = {};
ids.forEach(function (id) { elements[id] = makeElement(id); });

/* Make links-list a proper UL with innerHTML-cleared children array */
var linksList = elements['links-list'];
/* Override innerHTML setter to clear children on empty assignment */
Object.defineProperty(linksList, 'innerHTML', {
  set: function (v) {
    if (v === '') { this.children = []; }
  },
  get: function () { return ''; }
});

global.window = global;
global.localStorage = makeStorage();

/* crypto.randomUUID shim */
global.crypto = {
  randomUUID: function () {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = Math.random() * 16 | 0;
      var v = c === 'x' ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
  }
};

/* createElement shim that tracks created elements */
var createdElements = [];
global.document = {
  readyState: 'complete',
  getElementById: function (id) {
    return Object.prototype.hasOwnProperty.call(elements, id)
      ? elements[id] : null;
  },
  addEventListener: function () {},
  createElement: function (tag) {
    var el = makeElement('', tag);
    createdElements.push(el);
    return el;
  },
  querySelectorAll: function () { return []; }
};

/* setInterval / clearInterval / setTimeout shims */
global.setInterval = function () { return 1; };
global.clearInterval = function () {};
global.setTimeout = function (fn, ms) {
  /* For tests we don't fire async callbacks */
  return 1;
};
global.clearTimeout = function () {};

/* ------------------------------------------------------------------ */
/* Load the app                                                         */
/* ------------------------------------------------------------------ */

var appPath = path.join(__dirname, '..', 'js', 'app.js');
vm.runInThisContext(fs.readFileSync(appPath, 'utf8'), { filename: appPath });

var DL = global.DashLogic;
var W = DL.LinksWidget;
var assert = function (cond, msg) {
  if (!cond) {
    console.error('FAIL: ' + msg);
    process.exitCode = 1;
  } else {
    console.log('ok  - ' + msg);
  }
};

/* ------------------------------------------------------------------ */
/* 1. Empty state on fresh load                                        */
/* ------------------------------------------------------------------ */
assert(W.getLinks().length === 0, 'starts with empty links array');
assert(elements['links-empty'].hidden === false,
  'empty-state message visible when no links');

/* ------------------------------------------------------------------ */
/* 2. Add a valid link                                                 */
/* ------------------------------------------------------------------ */
elements['link-name'].value = 'GitHub';
elements['link-url'].value = 'https://github.com';
elements['link-form'].dispatch('submit', { preventDefault: function () {} });

var linksAfterAdd = W.getLinks();
assert(linksAfterAdd.length === 1, 'one link in array after add');
assert(linksAfterAdd[0].name === 'GitHub', 'link name stored correctly');
assert(linksAfterAdd[0].url === 'https://github.com', 'link URL stored correctly');
assert(typeof linksAfterAdd[0].id === 'string' && linksAfterAdd[0].id.length > 0,
  'link has a non-empty id');

/* Persisted under dash.links */
var stored = JSON.parse(global.localStorage.getItem('dash.links') || '[]');
assert(Array.isArray(stored) && stored.length === 1,
  'link array persisted under dash.links');
assert(stored[0].url === 'https://github.com',
  'correct URL in persisted data');

/* Inputs cleared after add */
assert(elements['link-name'].value === '', 'name input cleared after add');
assert(elements['link-url'].value === '', 'URL input cleared after add');

/* Empty-state hidden when list is non-empty */
assert(elements['links-empty'].hidden === true,
  'empty-state hidden after first link added');

/* Rendered <a> element in the DOM: child of links-list has an anchor child */
var listChildren = elements['links-list'].children;
assert(listChildren.length === 1, 'one <li> appended to links-list');
var li = listChildren[0];
/* li.children: [anchor, deleteBtn] */
var anchor = li.children[0];
assert(anchor.tagName === 'A', 'link item contains an <a> element');
assert(anchor.href === 'https://github.com', '<a> href is correct');
assert(anchor.target === '_blank', '<a> target is _blank');
assert(anchor.rel === 'noopener noreferrer', '<a> rel is noopener noreferrer');
assert(anchor.textContent === 'GitHub', '<a> text is the link name');

/* ------------------------------------------------------------------ */
/* 3. Invalid URL rejected with feedback                               */
/* ------------------------------------------------------------------ */
elements['link-name'].value = 'Bad Link';
elements['link-url'].value = 'not-a-url';
elements['link-form'].dispatch('submit', { preventDefault: function () {} });

assert(W.getLinks().length === 1, 'invalid URL does not add a link');
assert(elements['link-message'].hidden === false,
  'feedback message shown for invalid URL');
assert(elements['link-message'].textContent === 'URL tidak valid',
  'feedback text is "URL tidak valid", got: ' + elements['link-message'].textContent);

/* ftp:// also rejected */
elements['link-name'].value = 'FTP';
elements['link-url'].value = 'ftp://files.example.com';
var resultFtp = W.addLink('FTP', 'ftp://files.example.com');
assert(resultFtp === false, 'ftp:// URL is rejected');
assert(W.getLinks().length === 1, 'ftp:// URL does not add a link');

/* http:// is accepted */
elements['link-name'].value = 'HTTP Site';
elements['link-url'].value = 'http://example.com';
var resultHttp = W.addLink('HTTP Site', 'http://example.com');
assert(resultHttp === true, 'http:// URL is accepted');
assert(W.getLinks().length === 2, 'http:// URL adds a link');

/* ------------------------------------------------------------------ */
/* 4. Delete a link                                                    */
/* ------------------------------------------------------------------ */
var idToDelete = W.getLinks()[0].id;
W.deleteLink(idToDelete);
assert(W.getLinks().length === 1, 'link count decremented after delete');
assert(W.getLinks()[0].name !== 'GitHub' || W.getLinks()[0].url !== 'https://github.com' ||
  W.getLinks()[0].id !== idToDelete, 'deleted link is gone');

/* Persisted after delete */
var storedAfterDelete = JSON.parse(global.localStorage.getItem('dash.links') || '[]');
assert(storedAfterDelete.length === 1, 'storage updated after delete');

/* ------------------------------------------------------------------ */
/* 5. Delete all links → empty state reappears                        */
/* ------------------------------------------------------------------ */
var remainingId = W.getLinks()[0].id;
W.deleteLink(remainingId);
assert(W.getLinks().length === 0, 'all links deleted');
assert(elements['links-empty'].hidden === false,
  'empty-state reappears after last link deleted');

/* ------------------------------------------------------------------ */
/* 6. Reload with stored links renders them correctly                  */
/* ------------------------------------------------------------------ */
/* Pre-seed storage */
var seedLinks = [
  { id: 'abc-1', name: 'MDN', url: 'https://developer.mozilla.org' },
  { id: 'abc-2', name: 'Node', url: 'https://nodejs.org' }
];
global.localStorage.setItem('dash.links', JSON.stringify(seedLinks));

/* Destroy and re-init to simulate a reload */
W.destroy();
/* Re-create list element children tracking */
elements['links-list'].children = [];
elements['links-empty'].hidden = false;

W.init();
assert(W.getLinks().length === 2, 'seeded links loaded on init');
assert(W.getLinks()[0].name === 'MDN', 'first seeded link name correct');
assert(W.getLinks()[1].url === 'https://nodejs.org', 'second seeded link URL correct');
assert(elements['links-empty'].hidden === true, 'empty-state hidden with seeded links');

/* ------------------------------------------------------------------ */
/* 7. Corrupt storage degrades to []                                   */
/* ------------------------------------------------------------------ */
global.localStorage.setItem('dash.links', 'NOT_JSON');
W.destroy();
elements['links-list'].children = [];
elements['links-empty'].hidden = false;
W.init();
assert(W.getLinks().length === 0, 'corrupt storage degrades to empty array');
assert(elements['links-empty'].hidden === false,
  'empty-state shown after corrupt storage degrades to []');

/* ------------------------------------------------------------------ */
/* 8. Name trimming                                                    */
/* ------------------------------------------------------------------ */
var resultTrimmed = W.addLink('  My Blog  ', 'https://blog.example.com');
assert(resultTrimmed === true, 'link with padded name added');
var trimmedLink = W.getLinks()[0];
assert(trimmedLink.name === 'My Blog', 'name is trimmed on add');

console.log(process.exitCode ? 'SMOKE TEST FAILED' : 'ALL CHECKS PASSED');
