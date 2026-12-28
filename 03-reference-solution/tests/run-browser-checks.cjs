#!/usr/bin/env node
/*
 * SpringBench browser regression runner.
 * No npm dependencies: local HTTP server + headless Chrome/Edge over the
 * DevTools protocol (Node >= 22, global WebSocket).
 *
 *   node 03-reference-solution/tests/run-browser-checks.cjs
 *
 * Writes 05-verification/browser-results.json and screenshots.
 */
'use strict';

const { spawn } = require('node:child_process');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const solutionRoot = path.resolve(__dirname, '..');
const verificationDir = path.resolve(__dirname, '..', '..', '05-verification');
const screenshotDir = path.join(verificationDir, 'screenshots');
fs.mkdirSync(screenshotDir, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function findChrome() {
  const env = process.env.CHROME_PATH;
  const candidates = env ? [env] : [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/snap/bin/chromium'
  ];
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) return candidate;
  }
  return null;
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.csv': 'text/csv; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
  '.ico': 'image/x-icon'
};

function startServer(root) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      try {
        const url = new URL(req.url, 'http://127.0.0.1');
        if (url.pathname === '/favicon.ico') {
          res.writeHead(204);
          res.end();
          return;
        }
        let pathname = decodeURIComponent(url.pathname);
        if (pathname === '/') pathname = '/index.html';
        const filePath = path.resolve(root, '.' + pathname);
        if (!filePath.startsWith(root + path.sep) && filePath !== root) {
          res.writeHead(403);
          res.end('forbidden');
          return;
        }
        fs.readFile(filePath, (err, data) => {
          if (err) {
            res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
            res.end('not found');
            return;
          }
          res.writeHead(200, {
            'content-type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
            'cache-control': 'no-store'
          });
          res.end(data);
        });
      } catch (err) {
        res.writeHead(500);
        res.end('server error');
      }
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

async function waitForJson(url, tries = 150) {
  for (let i = 0; i < tries; i += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) return response.json();
    } catch (err) { /* retry */ }
    await sleep(120);
  }
  throw new Error('DevTools endpoint did not become ready: ' + url);
}

class Cdp {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 0;
    this.pending = new Map();
    this.listeners = [];
    this.waiters = [];
    this.ready = new Promise((resolve, reject) => {
      this.ws.onopen = resolve;
      this.ws.onerror = reject;
    });
    this.ws.onmessage = (event) => {
      const message = JSON.parse(event.data);
      if (message.id) {
        const pending = this.pending.get(message.id);
        if (pending) {
          this.pending.delete(message.id);
          if (message.error) pending.reject(new Error(JSON.stringify(message.error)));
          else pending.resolve(message.result);
        }
      } else {
        for (const fn of this.listeners) fn(message);
        for (const waiter of this.waiters.slice()) {
          if (waiter.method === message.method) {
            this.waiters = this.waiters.filter((w) => w !== waiter);
            clearTimeout(waiter.timer);
            waiter.resolve(message);
          }
        }
      }
    };
  }
  on(fn) { this.listeners.push(fn); }
  once(method, timeoutMs) {
    return new Promise((resolve, reject) => {
      const waiter = {
        method,
        resolve: (msg) => { clearTimeout(waiter.timer); resolve(msg); }
      };
      waiter.timer = setTimeout(() => {
        this.waiters = this.waiters.filter((w) => w !== waiter);
        reject(new Error('Timed out waiting for ' + method + ' after ' + timeoutMs + ' ms'));
      }, timeoutMs || 20000);
      this.waiters.push(waiter);
    });
  }
  send(method, params) {
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params: params || {} }));
    });
  }
  async evaluate(expression, awaitPromise) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: awaitPromise !== false,
      returnByValue: true
    });
    if (result.exceptionDetails) {
      const details = result.exceptionDetails;
      throw new Error('Page exception: ' + (details.text || '') + ' ' +
        ((details.exception && details.exception.description) || ''));
    }
    return result.result ? result.result.value : undefined;
  }
  close() { try { this.ws.close(); } catch (err) { /* ignore */ } }
}

const suitePath = path.join(__dirname, 'browser-suite.js');
const suiteSource = fs.readFileSync(suitePath, 'utf8');

const extraResults = [];
function extra(name, pass, detail) {
  extraResults.push({ name, pass: !!pass, detail: detail === undefined ? '' : String(detail) });
}

async function main() {
  const chromePath = findChrome();
  if (!chromePath) {
    console.error('No Chrome/Edge found. Set CHROME_PATH to a Chromium-based browser executable.');
    process.exitCode = 2;
    return;
  }

  const { server, port } = await startServer(solutionRoot);
  const base = 'http://127.0.0.1:' + port + '/index.html';
  const cdpPort = 9300 + Math.floor(Math.random() * 600);
  const profile = path.join(os.tmpdir(), 'springbench-browser-' + Date.now());
  const consoleErrors = [];
  const requests = [];
  const screenshots = [];
  let chrome = null;
  let cdp = null;

  try {
    chrome = spawn(chromePath, [
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--hide-scrollbars',
      '--disable-extensions',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows',
      '--remote-debugging-port=' + cdpPort,
      '--user-data-dir=' + profile,
      '--window-size=1440,900',
      'about:blank'
    ], { stdio: 'ignore' });

    const targets = await waitForJson('http://127.0.0.1:' + cdpPort + '/json/list');
    const page = targets.find((target) => target.type === 'page');
    if (!page) throw new Error('No page target found in Chrome');
    cdp = new Cdp(page.webSocketDebuggerUrl);
    await cdp.ready;
    await cdp.send('Runtime.enable');
    await cdp.send('Page.enable');
    await cdp.send('Log.enable');
    await cdp.send('Network.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1440, height: 900, deviceScaleFactor: 1, mobile: false
    });

    cdp.on((message) => {
      if (message.method === 'Runtime.exceptionThrown') {
        const details = message.params.exceptionDetails;
        consoleErrors.push('exception: ' + (details.text || '') + ' ' +
          ((details.exception && details.exception.description) || ''));
      }
      if (message.method === 'Runtime.consoleAPICalled' &&
          (message.params.type === 'error' || message.params.type === 'assert')) {
        consoleErrors.push('console.' + message.params.type + ': ' +
          message.params.args.map((arg) => arg.value || arg.description || '').join(' '));
      }
      if (message.method === 'Log.entryAdded' && message.params.entry &&
          message.params.entry.level === 'error') {
        consoleErrors.push('log: ' + message.params.entry.text);
      }
      if (message.method === 'Network.requestWillBeSent') {
        const req = message.params.request;
        if (req && req.url && /^https?:\/\//i.test(req.url)) requests.push(req.url);
      }
    });

    async function waitForApp(timeoutMs) {
      const started = Date.now();
      const limit = timeoutMs || 20000;
      while (Date.now() - started < limit) {
        try {
          const ready = await cdp.evaluate(
            '!!(window.SpringBench && window.SpringBench.isReady && window.SpringBench.isReady() && document.readyState === "complete")',
            false
          );
          if (ready) return true;
        } catch (err) { /* navigation in flight */ }
        await sleep(120);
      }
      throw new Error('SpringBench did not become ready');
    }

    async function navigate(url) {
      const loaded = cdp.once('Page.loadEventFired', 25000);
      await cdp.send('Page.navigate', { url });
      await loaded;
      await waitForApp();
      await sleep(350);
    }

    async function shot(name) {
      const image = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
      fs.writeFileSync(path.join(screenshotDir, name), Buffer.from(image.data, 'base64'));
      screenshots.push(name);
    }

    // --- main suite -------------------------------------------------
    await navigate(base + '?preset=standard&paused=1');
    await cdp.evaluate(suiteSource, false);
    const outcome = await cdp.evaluate('window.__runBrowserSuite()', true);
    if (!outcome || !Array.isArray(outcome.results)) {
      throw new Error('Suite returned no results');
    }

    // --- layout at 1440×900 -----------------------------------------
    await navigate(base + '?preset=standard&paused=1&t=3');
    const deep = await cdp.evaluate(`JSON.stringify((function () {
      var b = window.SpringBench;
      var s = b.getState();
      var a = window.SpringPhysics.analyticState(s.params, s.sim.t);
      var r = function (sel) { var e = document.querySelector(sel); if (!e) return null; var q = e.getBoundingClientRect(); return { t: q.top, l: q.left, r: q.right, b: q.bottom }; };
      return {
        t: s.sim.t, x: s.sim.x, ax: a.x, view: s.view, running: s.running,
        errors: b.getErrors().length,
        iw: innerWidth, ih: innerHeight,
        sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight,
        bsw: document.body.scrollWidth, bsh: document.body.scrollHeight,
        topbar: r('.topbar'), layout: r('.layout'), plots: r('.plots'), footer: r('.footer'),
        readoutCount: document.querySelectorAll('#readout-grid .readout').length
      };
    })())`, false);
    const deepData = JSON.parse(deep);
    extra('deep link ?preset=standard&paused=1&t=3: t=3, paused, x matches analytic',
      Math.abs(deepData.t - 3) < 1e-9 && deepData.running === false &&
      Math.abs(deepData.x - deepData.ax) < 1e-7 && deepData.errors === 0,
      't=' + deepData.t + ', x=' + deepData.x + ', analytic=' + deepData.ax);
    extra('1440×900: no page scroll and all main regions inside the viewport',
      deepData.sw <= deepData.iw + 1 && deepData.bsw <= deepData.iw + 1 &&
      deepData.sh <= deepData.ih + 1 &&
      deepData.plots && deepData.plots.b <= deepData.ih + 1 &&
      deepData.footer && deepData.footer.b <= deepData.ih + 1 &&
      deepData.plots.r <= deepData.iw + 1,
      'viewport=' + deepData.iw + '×' + deepData.ih + ', scroll=' + deepData.sw + '×' + deepData.sh +
      ', plots.bottom=' + (deepData.plots && deepData.plots.b) + ', footer.bottom=' + (deepData.footer && deepData.footer.b) +
      ', readouts=' + deepData.readoutCount);
    await shot('free-standard-1440x900.png');

    // --- 1024×768 layout -------------------------------------------
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1024, height: 768, deviceScaleFactor: 1, mobile: false
    });
    await sleep(500);
    const small = JSON.parse(await cdp.evaluate(`JSON.stringify((function () {
      var c = document.querySelector('#stage');
      var plots = Array.from(document.querySelectorAll('.plot-card')).map(function (e) {
        var q = e.getBoundingClientRect(); return { l: q.left, r: q.right, b: q.bottom };
      });
      return {
        iw: innerWidth, ih: innerHeight,
        sw: document.documentElement.scrollWidth, bsw: document.body.scrollWidth,
        stageW: c.clientWidth, stageH: c.clientHeight, plots: plots
      };
    })())`, false));
    extra('1024×768: no horizontal overflow; stage canvas has usable size',
      small.sw <= small.iw + 1 && small.bsw <= small.iw + 1 &&
      small.stageW > 200 && small.stageH > 150 &&
      small.plots.every((p) => p.r <= small.iw + 1),
      'viewport=' + small.iw + '×' + small.ih + ', scrollWidth=' + small.sw +
      ', stage=' + small.stageW + '×' + small.stageH);
    await shot('layout-1024x768.png');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1440, height: 900, deviceScaleFactor: 1, mobile: false
    });
    await sleep(350);

    // --- forced response + sweep -----------------------------------
    await navigate(base + '?preset=resonance&paused=1&t=20');
    const forcedState = JSON.parse(await cdp.evaluate(`JSON.stringify((function () {
      var b = window.SpringBench; var s = b.getState(); var r = b.getReadouts();
      return { t: s.sim.t, view: s.view, ampMeas: r.values.ampMeas, ampX: r.values.ampX, phase: r.values.phase };
    })())`, false));
    const forcedSweep = await cdp.evaluate('window.SpringBench.runSweep()', true);
    extra('deep link ?preset=resonance&t=20: t=20 and measured amplitude matches theory',
      Math.abs(forcedState.t - 20) < 1e-9 && Math.abs(forcedState.ampMeas / forcedState.ampX - 1) < 0.005,
      't=' + forcedState.t + ', amp=' + forcedState.ampMeas + ' vs ' + forcedState.ampX);
    extra('forced sweep via app API: 17 points, max relative error <0.5%',
      forcedSweep && forcedSweep.points.length === 17 && forcedSweep.maxRelError < 0.005,
      forcedSweep ? '17 points, max=' + (forcedSweep.maxRelError * 100).toFixed(4) + '%' : 'null');
    await sleep(250);
    await shot('forced-resonance-sweep-1440x900.png');

    // --- isolation + sweep -----------------------------------------
    await navigate(base + '?preset=isolation&paused=1&t=16');
    const isoState = JSON.parse(await cdp.evaluate(`JSON.stringify((function () {
      var b = window.SpringBench; var s = b.getState(); var r = b.getReadouts();
      return { t: s.sim.t, view: s.view, T: r.values.T, Tmeas: r.values.Tmeas, staticDefl: r.values.staticDefl, Tdb: r.values.Tdb };
    })())`, false));
    const isoSweep = await cdp.evaluate('window.SpringBench.runSweep()', true);
    extra('deep link ?preset=isolation&t=16: T=0.1131, measured-T matches theory, sag=3.923 mm',
      Math.abs(isoState.t - 16) < 1e-9 && Math.abs(isoState.T - 0.1130873645) < 1e-6 &&
      Math.abs(isoState.Tmeas / isoState.T - 1) < 0.005 && Math.abs(isoState.staticDefl - 3.92266) < 1e-3,
      't=' + isoState.t + ', T=' + isoState.T + ', Tmeas=' + isoState.Tmeas + ', sag=' + isoState.staticDefl + ' mm');
    extra('base-excitation sweep via app API: 17 points, max relative error <0.5%',
      isoSweep && isoSweep.points.length === 17 && isoSweep.maxRelError < 0.005,
      isoSweep ? '17 points, max=' + (isoSweep.maxRelError * 100).toFixed(4) + '%' : 'null');
    await sleep(250);
    await shot('isolation-transmissibility-sweep-1440x900.png');

    // --- built-in task pass state ----------------------------------
    await navigate(base + '?task=t-duffing&paused=1&t=4');
    await cdp.evaluate('window.SpringBench.setParams({ x0: 0.12555 }); window.SpringBench.setPaused(true); window.SpringBench.advance(4); window.SpringBench.checkTask("t-duffing");', true);
    const taskState = JSON.parse(await cdp.evaluate(`JSON.stringify((function () {
      var b = window.SpringBench; var r = b.getReadouts(); var res = b.getTaskResult(); var s = b.getState();
      return { t: s.sim.t, x0: s.params.x0, T: r.values.Tmeas, taskPass: res && res.pass, msg: res && res.message };
    })())`, false));
    extra('task t-duffing reaches T/T₀=0.900 and passes the built-in check',
      taskState.taskPass === true && Math.abs(taskState.x0 - 0.12555) < 1e-9,
      'x0=' + taskState.x0 + ', T=' + taskState.T + ', pass=' + taskState.taskPass);
    await sleep(200);
    await shot('task-duffing-pass-1440x900.png');

    // --- file:// direct open --------------------------------------
    const fileUrl = pathToFileURL(path.join(solutionRoot, 'index.html')).href + '?preset=standard&paused=1&t=2';
    await navigate(fileUrl);
    const fileState = JSON.parse(await cdp.evaluate(`JSON.stringify((function () {
      var b = window.SpringBench; var s = b.getState();
      return { t: s.sim.t, running: s.running, errors: b.getErrors().length, ready: !!b };
    })())`, false));
    extra('file:// direct open works: app ready, t=2, no app errors',
      fileState.ready === true && Math.abs(fileState.t - 2) < 1e-9 &&
      fileState.running === false && fileState.errors === 0,
      't=' + fileState.t + ', errors=' + fileState.errors);

    // --- network + console checks ---------------------------------
    const origin = 'http://127.0.0.1:' + port;
    const external = requests.filter((u) => /^https?:/i.test(u) && u.indexOf(origin) !== 0);
    extra('all network requests stay on the local test server (no CDN/API/fonts)',
      external.length === 0,
      requests.length + ' requests, external=' + external.length + (external.length ? ': ' + external.slice(0, 3).join(', ') : ''));
    extra('no browser console errors or uncaught exceptions during the run',
      consoleErrors.length === 0,
      consoleErrors.slice(0, 8).join(' | '));

    const lastAppErrors = await cdp.evaluate('window.SpringBench.getErrors()', true);
    extra('no app-level errors on the final page', Array.isArray(lastAppErrors) && lastAppErrors.length === 0,
      Array.isArray(lastAppErrors) ? lastAppErrors.join(' | ') : 'unavailable');

    const all = outcome.results.concat(extraResults);
    const failed = all.filter((r) => !r.pass);
    const report = {
      suite: 'springbench-browser',
      timestamp: new Date().toISOString(),
      node: process.version,
      userAgent: await cdp.evaluate('navigator.userAgent', true),
      url: 'http://127.0.0.1:<ephemeral>/index.html',
      browserExecutable: path.basename(chromePath),
      total: all.length,
      passed: all.length - failed.length,
      failed: failed.length,
      results: all,
      screenshots,
      consoleErrors,
      requests
    };
    fs.writeFileSync(path.join(verificationDir, 'browser-results.json'),
      JSON.stringify(report, null, 2) + '\n', 'utf8');

    console.log('SpringBench browser checks: ' + report.passed + ' / ' + report.total + ' passed');
    if (failed.length) {
      for (const r of failed) console.error(' - ' + r.name + ' -> ' + r.detail);
      process.exitCode = 1;
    }
    console.log('Screenshots: ' + screenshots.join(', '));
  } finally {
    if (cdp) cdp.close();
    if (chrome) {
      try { chrome.kill(); } catch (err) { /* ignore */ }
    }
    try { server.close(); } catch (err) { /* ignore */ }
    await sleep(400);
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (err) { /* ignore */ }
  }
}

main().catch((err) => {
  console.error('browser check run failed:', err && err.stack ? err.stack : err);
  process.exitCode = 2;
});
