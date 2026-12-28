// Colour contrast, measured rather than eyeballed.
//
// Three themes multiply the ways a token pairing can go wrong, and a dark theme
// hides the failure from anyone with good eyesight on a good monitor. Measuring
// found two real ones: ledger's faint text sat at 2.95:1 on a card -- below AA
// even for large text, while carrying .muted, small, table headings and section
// summaries -- and signal's primary button label at 3.50:1, which 13px semibold
// text is not large enough to be allowed.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
const block = css.slice(css.indexOf('v0.7.2 — INTERFACE DIRECTIONS'));

function tokens(scope) {
 const at = block.indexOf(scope + '{');
 assert.ok(at > -1, scope + ' not found');
 const body = block.slice(at, block.indexOf('}', at));
 return Object.fromEntries([...body.matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g)].map(m => [m[1], m[2].trim()]));
}
const channels = value => {
 const h = value.replace('#', '');
 assert.match(h, /^[0-9a-f]{6}$/i, 'expected a plain hex colour, got ' + value);
 return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
};
const luminance = value => {
 const [r, g, b] = channels(value).map(v => {
  v /= 255;
  return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
 });
 return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
 const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
 return (hi + 0.05) / (lo + 0.05);
};

// Every pairing the stylesheet actually produces for text.
const PAIRS = [
 ['body text on the page', '--ink', '--bg'],
 ['body text on a card', '--ink', '--surface'],
 ['secondary text', '--ink-soft', '--surface'],
 ['faint text on a card', '--ink-faint', '--surface'],
 ['faint text on the page', '--ink-faint', '--bg'],
 ['faint text in navigation', '--ink-faint', '--nav-bg'],
 ['faint text on a sunken surface', '--ink-faint', '--surface-2'],
 ['navigation label', '--nav-ink', '--nav-bg'],
 ['navigation label when active', '--ink', '--nav-active'],
 ['accent as text', '--accent', '--accent-soft'],
 ['primary button label', '--accent-ink', '--accent'],
 ['failure text', '--alert', '--surface'],
 ['failure text on its own tint', '--alert', '--alert-soft'],
 ['success text', '--good', '--surface'],
 ['success text on its own tint', '--good', '--good-soft'],
 ['warning text', '--warn', '--surface'],
 ['warning text on its own tint', '--warn', '--warn-soft']
];
const SCOPES = ['[data-ui="ledger"]', '[data-ui="signal"]', '[data-ui="floor"]'];
const AA = 4.5;

for (const scope of SCOPES) {
 test(scope + ' meets WCAG AA for normal text everywhere', () => {
  const t = tokens(scope);
  const failures = [];
  for (const [what, fg, bg] of PAIRS) {
   assert.ok(t[fg], scope + ' is missing ' + fg);
   assert.ok(t[bg], scope + ' is missing ' + bg);
   const ratio = contrast(t[fg], t[bg]);
   if (ratio < AA) failures.push(`${what}: ${t[fg]} on ${t[bg]} is ${ratio.toFixed(2)}:1`);
  }
  assert.deepEqual(failures, [], scope + ' has text below 4.5:1');
 });
}

test('status colours stay distinguishable from one another', () => {
 // Success, warning and failure must not be told apart by hue alone at a glance;
 // they also carry a mark in the toast, but the colours still need to differ.
 for (const scope of SCOPES) {
  const t = tokens(scope);
  for (const [a, b] of [['--good', '--alert'], ['--good', '--warn'], ['--alert', '--warn']]) {
   const [ra, ga, ba] = channels(t[a]), [rb, gb, bb] = channels(t[b]);
   const distance = Math.hypot(ra - rb, ga - gb, ba - bb);
   assert.ok(distance > 60, `${scope} ${a} and ${b} are too close (${distance.toFixed(0)})`);
  }
 }
});

test('a severity is never carried by colour alone', () => {
 const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
 // Each toast gets a mark as well as a tint, so severity survives a colour-blind
 // reader and a greyscale screen.
 assert.match(app, /k==='bad'\?'!':k==='good'\?'\\u2713':'\\u2022'/);
 assert.match(css, /\.bi-toast\[data-kind="good"\] \.bi-toast-mark/);
});

test('no surface stays light when the theme is dark', () => {
 // Earlier phases painted backgrounds directly, from before there were themes.
 // Left alone they put white islands on a dark workspace, and the worst of them
 // are the screens an associate uses on a phone. Each must be re-pointed at a
 // token in the theme block, which is last in the file and therefore wins.
 const theme = block;
 const mustFollowTheme = [
  '.mobile-nav', '.mobile-menu[open]', '.workspace-menu[open]', '.navigation-directory',
  '.quick-entry .entry-extra', '.flow-tile', '.flow-icon', '.tool-list', '.onboarding-guide',
  '.desk-goal', '.desk-kpis>div', '.elapsed', '.sync-label', '.lane', '.lead-card',
  '.stage-tile', '.page-loading', '.install-banner', '.calendar-day.achieved'
 ];
 const missing = mustFollowTheme.filter(selector => !theme.includes(selector));
 assert.deepEqual(missing, [], 'these surfaces would stay light under a dark theme');

 // And each of those rules must actually use a token, not another fixed colour.
 for (const selector of mustFollowTheme) {
  const at = theme.indexOf(selector);
  const rule = theme.slice(at, theme.indexOf('}', at));
  assert.match(rule, /var\(--/, selector + ' is listed but does not use a token');
 }
});

test('a message never covers the bottom navigation on a phone', () => {
 // The bar is fixed at bottom 0 with z-index 35; toasts are z-index 60, so
 // without clearance every confirmation would sit on top of it.
 assert.match(css, /\.mobile-nav\{[^}]*position:fixed[^}]*bottom:0/);
 const narrow = css.slice(css.lastIndexOf('@media(max-width:640px)'));
 assert.match(narrow, /#toast[^}]*bottom:calc\(var\(--mobile-nav-size/,
  'toasts must clear the height of the bottom navigation bar');
});
