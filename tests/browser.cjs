// Run a throwaway copy of the real static page in Chrome. No npm dependencies.
'use strict';

const { spawnSync } = require('node:child_process');
const { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');

const chrome = process.env.CHROME_BIN ||
  (process.env.GITHUB_ACTIONS && process.platform === 'linux' ? 'google-chrome' : '');
if (!chrome) {
  console.log('Browser tests skipped. Set CHROME_BIN to a Chrome or Chromium executable to run them.');
  process.exit(0);
}

function exercise() {
  const $ = (selector) => {
    const element = document.querySelector(selector);
    if (!element) throw new Error('Missing element ' + selector);
    return element;
  };
  const click = (selector) => $(selector).click();
  const enter = (selector, value, event = 'input') => {
    const el = $(selector);
    el.value = value;
    el.dispatchEvent(new Event(event, { bubbles: true }));
  };
  let passed = 0;
  const check = (ok, message) => {
    if (!ok) throw new Error('Check ' + (passed + 1) + ' failed. ' + message);
    passed++;
  };
  const play = () => click('#read');
  const pick = i => $('#emojiGrid').children[i].click();
  const score = () => $('#score').textContent;
  const detail = () => $('#matched-score').textContent;
  const shortcut = options => $('#clue').dispatchEvent(new KeyboardEvent('keydown',
    { key: 'Enter', ctrlKey: true, cancelable: true, ...options }));
  check($('#read').disabled && $('#evidence').hidden, 'initial state');
  enter('#clue', '生气');
  shortcut({});
  check(score() === '0 / 0', 'no guess without choice');
  pick(4);
  check($('#emojiGrid').children[4].getAttribute('aria-pressed') === 'true', 'choice pressed');
  shortcut({isComposing:true});
  shortcut({repeat:true});
  check(score() === '0 / 0', 'composition and repeat are ignored');
  check(!shortcut({}) && score() === '1 / 1', 'keyboard submission');
  play();
  enter('#clue', ' 生气 \n');
  play();
  check($('#read').disabled && score() === '1 / 1', 'same or padded clue cannot rescore');
  check(!$('#evidence').hidden && $('#highlight mark').textContent === '生气', 'overlap highlighted once');
  click('summary');
  check($('#evidence').open && $('#ranking').children.length === 1, 'expand evidence');
  enter('#clue', '空气');
  check(!$('#read').disabled && $('#evidence').hidden && !$('#evidence').open && !$('#highlight').textContent, 'edit clears stale evidence');
  enter('#clue', '生气');
  check($('#read').disabled && $('#guess').textContent === '😤' && score() === '1 / 1', 'restore exact result');
  pick(0);
  check(!$('#read').disabled && !$('#reason').textContent, 'new secret opens a round');
  pick(4);
  check($('#read').disabled && score() === '1 / 1', 'switch back without scoring twice');
  enter('#clue', '天气和空气');
  play();
  check($('#guess').textContent === '😀' && $('#reason').textContent.includes('默认') && $('#evidence').hidden, 'neutral context');
  check(score() === '1 / 2' && detail().includes('1 / 1') && detail().includes('默认猜测 1 次'), 'separate default counts');
  const clue = '<b>🧑🏽‍🎨哈哈</b>\n生气' + 'x'.repeat(110);
  enter('#clue', clue);
  shortcut({ctrlKey:false, metaKey:true});
  check($('#guess').textContent === '😀' && score() === '1 / 3', 'tie handled independently of choice');
  check($('#reason').textContent.includes('得分相同'), 'tie explained');
  click('summary');
  check($('#highlight').textContent === clue && !$('#highlight').querySelector('b'), 'literal clue');
  check($('#highlight mark').textContent === '哈哈', 'Unicode offset retained');
  check($('#ranking').children.length === 2 && [...$('#ranking').children].every(li => li.textContent.includes('并列')), 'all joint leaders');
  check(document.documentElement.scrollWidth <= document.documentElement.clientWidth, 'long clue fits');
  pick(5);
  enter('#clue', '不开心');
  play();
  check($('#guess').textContent === '🥺' && detail().includes('2 / 3'), 'unhappy phrase');
  enter('#clue', '');
  play();
  check(detail().includes('默认猜测 2 次') && score() === '2 / 5', 'optional empty clue');
  click('#reset');
  check(score() === '0 / 0' && !detail() && $('#read').disabled && !$('#clue').value, 'reset score and draft');
  check($('#evidence').hidden && !$('#highlight').textContent && !$('#ranking').textContent, 'reset evidence');
  check(!document.querySelector('[aria-pressed=true]') && document.activeElement === $('#emojiGrid').firstElementChild, 'reset focus');
  pick(5);
  enter('#clue', '不开心');
  play();
  check(score() === '1 / 1' && detail().includes('1 / 1'), 'previous clue can play again after reset');
  return passed;
}

function report() {
  try {
    const n = exercise();
    const root = document.documentElement;
    if (root.scrollWidth > root.clientWidth + 1) {
      throw new Error('Page overflow. Width ' + root.clientWidth + ' content ' + root.scrollWidth);
    }
    if (window.firstPageError) throw new Error(window.firstPageError);
    window.parent.document.body.textContent = 'Checks passed ' + n + ' at ' + window.innerWidth;
  } catch (err) {
    window.parent.document.body.textContent = 'Check failure ' + encodeURIComponent(err.stack || err.message);
  }
}

const root = join(__dirname, '..');
const temp = mkdtempSync(join(tmpdir(), 'static-ui-'));
try {
  for (const file of ["app.js","style.css"]) {
    copyFileSync(join(root, file), join(temp, file));
  }
  const entry = join(temp, 'index.html');
  const html = readFileSync(join(root, 'index.html'), 'utf8')
    .replace('<head>', () => '<head><script>addEventListener("error", e => { window.firstPageError ||= e.message || "Script error"; });</script>')
    .replace('</body>', () => '<script>' + exercise + '\nwindow.addEventListener(\'load\', ' + report + ', { once: true });</script></body>');
  for (const width of [320,768,1280]) {
    // A desktop Chrome window may silently clamp 320px to 500px. A same-origin
    // inline frame gives the page the requested CSS viewport, even on a laptop.
    const escaped = html.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
    const frame = '<!doctype html><meta charset="utf-8"><body><iframe width="' +
      width + '" height="900" srcdoc="' + escaped + '"></iframe></body>';
    writeFileSync(entry, width < 500 ? frame : html);
    const result = spawnSync(chrome, [
      '--headless', '--window-size=' + width + ',900', '--no-first-run', '--disable-background-networking', '--disable-sync',
      '--user-data-dir=' + join(temp, 'profile-' + width), '--dump-dom', pathToFileURL(entry).href,
    ], { encoding: 'utf8', timeout: 45000, maxBuffer: 8 * 1024 * 1024 });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error('Chrome exited early. ' + result.stderr.slice(-800));
    const output = result.stdout.match(/<body[^>]*>Checks passed (\d+) at (\d+)\s*<\/body>/);
    if (!output) {
      const error = result.stdout.match(/<body[^>]*>Check failure ([^<]*)<\/body>/);
      throw new Error(error ? decodeURIComponent(error[1].trim()) : 'No test result from Chrome');
    }
    if (Number(output[2]) !== width) {
      throw new Error('Expected viewport ' + width + 'px but got ' + output[2] + 'px');
    }
    console.log('Browser checks passed ' + output[1] + ' at ' + output[2] + 'px');
  }
} finally {
  rmSync(temp, { recursive: true, force: true, maxRetries: 3 });
}
