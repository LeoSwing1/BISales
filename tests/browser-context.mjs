// Shared browser sandbox for template-level UI tests.
//
// public/app.js is one file: template functions first, then a bootstrap IIFE that
// wires them to the live DOM. These tests exercise only the template half, so they
// slice the file before the bootstrap marker and evaluate it in a minimal stand-in
// for the browser globals the module body touches while loading.
//
// This used to be copy-pasted into each suite. When app.js started registering a
// `beforeunload` listener the copies drifted: one sandbox declared `window` and two
// did not, so two suites failed with "window is not defined" while the rest passed.
// Keep the sandbox here, in one place, so a new top-level browser reference breaks
// every suite at once -- or none.
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

export const appSource = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const BOOTSTRAP = '(async()=>{showLoading';

/** app.js up to (but excluding) the bootstrap IIFE. */
export function templateSource(source = appSource) {
 const end = source.lastIndexOf(BOOTSTRAP);
 if (end < 0) throw new Error('app.js bootstrap marker not found; update tests/browser-context.mjs');
 return source.slice(0, end);
}

/** Minimal browser globals referenced by the template half of app.js. */
export function browserContext(extra = {}) {
 const noop = () => {};
 const element = {
  addEventListener: noop, removeEventListener: noop,
  querySelector: () => null, querySelectorAll: () => [],
  classList: {toggle: noop, add: noop, remove: noop}, remove: noop,
  setAttribute: noop, innerHTML: '', textContent: ''
 };
 return {
  document: {
   hidden: false, addEventListener: noop,
   querySelector: () => element, querySelectorAll: () => [], getElementById: () => null
  },
  window: {innerWidth: 1200, addEventListener: noop, removeEventListener: noop},
  location: {protocol: 'https:', hash: '', pathname: '/'},
  history: {replaceState: noop},
  console, URL,
  setInterval: () => 0, clearInterval: noop, setTimeout: () => 0, clearTimeout: noop,
  ...extra
 };
}

/**
 * Evaluate a template expression against app.js.
 * @param {string} expression  e.g. 'deskComposer(fixture)'
 * @param {{role?:string,id?:number,extra?:object,source?:string}} options
 */
export function renderTemplate(expression, {role = 'ASSOCIATE', id = 1, extra = {}, source = appSource} = {}) {
 const preamble = `\nme=${JSON.stringify({role, id})};\n`;
 return runInNewContext(templateSource(source) + preamble + expression, browserContext(extra));
}
