/*
 * In-page browser acceptance suite for SpringBench.
 * Loaded by run-browser-checks.cjs via the DevTools protocol.
 */
(function () {
  'use strict';

  const SP = window.SpringPhysics;
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function byId(id) { return document.getElementById(id); }
  function getState() { return window.SpringBench.getState(); }
  function getParams() { return window.SpringBench.getParams(); }
  function getReadouts() { return window.SpringBench.getReadouts(); }
  function ok(cond, message) {
    if (!cond) throw new Error(message || 'assertion failed');
  }
  function near(actual, expected, tol, label) {
    const diff = Math.abs(actual - expected);
    if (!(diff <= tol)) {
      throw new Error((label || 'value') + ': got ' + actual + ', expected ' + expected +
        ' (|Δ|=' + diff + ' > ' + tol + ')');
    }
    return (label || 'value') + '=' + actual;
  }
  function relNear(actual, expected, tol, label) {
    const err = Math.abs(actual / expected - 1);
    if (!(err <= tol)) {
      throw new Error((label || 'value') + ': relative error ' + err + ' > ' + tol);
    }
    return (label || 'value') + ' rel=' + err.toExponential(2);
  }
  function readoutIds() {
    return Array.from(document.querySelectorAll('#readout-grid .readout'))
      .map((el) => el.dataset.readout);
  }
  function readoutText(id) {
    const el = document.querySelector('#readout-grid [data-readout="' + id + '"] .ro-val');
    return el ? el.textContent.trim() : null;
  }
  function countInk(canvasId, pred) {
    const canvas = byId(canvasId);
    if (!canvas || !canvas.width || !canvas.height) return 0;
    const ctx = canvas.getContext('2d');
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let n = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (pred(data[i], data[i + 1], data[i + 2], data[i + 3])) n += 1;
    }
    return n;
  }
  const isCyan = (r, g, b, a) => a > 100 && b > 160 && g > 110 && r < 170;
  const isGreen = (r, g, b, a) => a > 100 && g > 140 && r < 150 && b > 80 && b < 220;
  const isAmber = (r, g, b, a) => a > 100 && r > 190 && g > 120 && g < 225 && b < 130;
  const isBright = (r, g, b, a) => a > 100 && (r + g + b) > 360;

  function dispatchKey(key, code) {
    window.dispatchEvent(new KeyboardEvent('keydown', {
      key: key, code: code || '', bubbles: true, cancelable: true
    }));
  }

  window.__runBrowserSuite = async function () {
    const results = [];

    async function check(name, fn) {
      try {
        const detail = await fn();
        results.push({ name, pass: true, detail: detail === undefined ? '' : String(detail) });
      } catch (err) {
        results.push({ name, pass: false, detail: err && err.message ? err.message : String(err) });
      }
    }

    await check('app API ready (SpringBench 1.0.0)', () => {
      ok(window.SpringBench && window.SpringBench.isReady(), 'SpringBench not ready');
      ok(window.SpringPhysics && window.SpringData && window.SpringRender, 'modules missing');
      return 'ready';
    });

    await check('initial load: standard free preset, paused, t=0', () => {
      const s = getState();
      ok(s.view === 'free', 'view=' + s.view);
      ok(s.presetId === 'standard', 'presetId=' + s.presetId);
      ok(s.running === false, 'running=' + s.running);
      ok(s.kind === 'free', 'kind=' + s.kind);
      ok(Math.abs(s.sim.t) < 1e-12, 't=' + s.sim.t);
      ok(Math.abs(s.params.m - 2) < 1e-12 && Math.abs(s.params.k - 200) < 1e-12, 'params');
      return 'm=2, k=200, c=2, x₀=0.15';
    });

    await check('DOM: four mode tabs, four task tabs, three canvases, transport controls', () => {
      ok(document.querySelectorAll('.mode-tab').length === 4, 'mode tabs');
      ok(document.querySelectorAll('#task-tabs [data-task]').length === 4, 'task tabs');
      ok(document.querySelectorAll('.plot-wrap canvas').length === 3, 'plot canvases');
      ok(!!byId('stage') && !!byId('run-btn') && !!byId('step-btn') && !!byId('reset-btn'), 'transport');
      ok(!!byId('csv-btn') && !!byId('png-btn') && !!byId('sweep-btn'), 'export/sweep buttons');
      ok(!!byId('task-card') && byId('task-card').hidden === true, 'task card should start hidden');
      return '4 tabs / 3 charts / controls present';
    });

    await check('accessibility: every control and canvas has an accessible name', () => {
      const controls = Array.from(document.querySelectorAll('input,select,textarea,button'));
      const unnamed = [];
      for (const el of controls) {
        const aria = el.getAttribute('aria-label');
        const text = (el.textContent || '').trim();
        let labelFor = null;
        if (el.id) {
          const lab = document.querySelector('label[for="' + el.id + '"]');
          if (lab) labelFor = (lab.textContent || '').trim();
        }
        let wrapped = null;
        if (el.closest('label')) wrapped = el.closest('label').textContent.trim();
        if (!aria && !text && !labelFor && !wrapped) unnamed.push(el.id || el.tagName);
      }
      ok(unnamed.length === 0, 'unnamed: ' + unnamed.join(', '));
      const canvases = Array.from(document.querySelectorAll('canvas'));
      for (const c of canvases) ok(c.getAttribute('aria-label'), 'canvas missing aria-label: ' + c.id);
      const tabs = Array.from(document.querySelectorAll('[role="tab"]'));
      for (const t of tabs) ok(t.getAttribute('aria-selected') === 'true' || t.getAttribute('aria-selected') === 'false', 'tab aria-selected');
      return controls.length + ' controls / ' + canvases.length + ' canvases named';
    });

    await check('no external network resources are referenced', () => {
      const refs = Array.from(document.querySelectorAll('script[src],link[href],img[src],iframe[src]'))
        .map((el) => el.getAttribute('src') || el.getAttribute('href') || '');
      const ext = refs.filter((u) => /^(https?:)?\/\//i.test(u));
      ok(ext.length === 0, 'external refs: ' + ext.join(', '));
      const perf = performance.getEntriesByType('resource')
        .map((e) => e.name)
        .filter((u) => /^https?:/i.test(u) && u.indexOf(location.origin) !== 0);
      ok(perf.length === 0, 'external loads: ' + perf.join(', '));
      return refs.length + ' local refs, 0 external';
    });

    await check('initial closed-form readouts: ω₀=10, ζ=0.0500, c_c=40.00, T_d=0.6291', () => {
      const r = getReadouts();
      near(r.values.omega0, 10, 1e-9, 'ω₀');
      near(r.values.fn, 1.5915494309189535, 1e-9, 'f₀');
      near(r.values.zeta, 0.05, 1e-9, 'ζ');
      near(r.values.cCrit, 40, 1e-9, 'c_c');
      near(r.values.Td, 0.6291054045776003, 1e-9, 'T_d');
      near(r.values.Q, 10, 1e-9, 'Q');
      ok(readoutText('zeta') === '0.0500', 'ζ DOM=' + readoutText('zeta'));
      ok(readoutText('cCrit') === '40.00', 'c_c DOM=' + readoutText('cCrit'));
      ok(readoutText('x') === '15.000', 'x DOM=' + readoutText('x'));
      ok(readoutIds().includes('Tmeas') && !readoutIds().includes('T'), 'free readout set');
      return 'ω₀=10.000, ζ=0.0500, T_d=0.6291, x=15.000 cm';
    });

    await check('advance 3 s: state, clock, measured period and x readout agree with analytic', () => {
      window.SpringBench.setPaused(true);
      window.SpringBench.reset();
      const t = window.SpringBench.advance(3);
      near(t, 3, 1e-9, 't');
      const s = getState();
      const a = SP.analyticState(s.params, 3);
      near(s.sim.x, a.x, 1e-7, 'x(3)');
      near(s.sim.v, a.v, 1e-6, 'v(3)');
      const r = getReadouts();
      near(r.values.Tmeas, 0.6291054, 1e-3, 'T_meas');
      near(r.values.zetaMeas, 0.05, 5e-3, 'ζ_meas');
      near(r.values.energy, SP.energy(s.params, s.sim), 1e-9, 'E');
      ok(byId('clock-t').textContent.trim() === '3.00', 'clock=' + byId('clock-t').textContent);
      ok(byId('run-state').textContent.trim() === '已暂停', 'run state');
      return 't=3.00, x=' + s.sim.x.toFixed(6) + ' m, T_meas=' + r.values.Tmeas.toFixed(6) + ' s';
    });

    await check('canvas rendering: stage, time trace, phase portrait and energy chart have ink', () => {
      const stageCyan = countInk('stage', isCyan);
      const stageBright = countInk('stage', isBright);
      ok(stageCyan > 100, 'stage cyan=' + stageCyan);
      ok(stageBright > 300, 'stage bright=' + stageBright);
      ok(countInk('chart-time', isCyan) > 30, 'time chart ink');
      ok(countInk('chart-phase', isCyan) > 20, 'phase chart ink');
      ok(countInk('chart-third', isCyan) > 20, 'energy chart ink');
      return 'stage cyan=' + stageCyan + ', time/phase/energy ink present';
    });

    await check('run/pause button toggles state and UI', async () => {
      window.SpringBench.reset();
      window.SpringBench.setPaused(true);
      byId('run-btn').click();
      await sleep(90);
      ok(getState().running === true, 'should be running');
      ok(byId('run-state').textContent.trim() === '运行中', 'status text');
      byId('run-btn').click();
      ok(getState().running === false, 'should be paused');
      ok(byId('run-state').textContent.trim() === '已暂停', 'status text after pause');
      return 'running → paused';
    });

    await check('step button advances 0.01 s and pauses', () => {
      window.SpringBench.reset();
      window.SpringBench.setPaused(true);
      byId('step-btn').click();
      const s = getState();
      ok(Math.abs(s.sim.t - 0.01) < 1e-6, 't=' + s.sim.t);
      ok(s.running === false, 'must pause');
      return 't=' + s.sim.t.toFixed(6);
    });

    await check('fast-forward button reaches 10 s and pauses', () => {
      window.SpringBench.reset();
      window.SpringBench.setPaused(true);
      byId('ff-btn').click();
      const s = getState();
      ok(Math.abs(s.sim.t - 10) < 1e-6, 't=' + s.sim.t);
      ok(s.running === false, 'must pause');
      const r = getReadouts();
      near(r.values.Tmeas, 0.6291054, 1e-3, 'T_meas');
      return 't=' + s.sim.t.toFixed(3) + ', T_meas=' + r.values.Tmeas.toFixed(6);
    });

    await check('number input updates parameter and resets time', () => {
      window.SpringBench.setPreset('standard');
      window.SpringBench.setPaused(true);
      const input = byId('c-num');
      input.value = '3.5';
      input.dispatchEvent(new Event('change', { bubbles: true }));
      const s = getState();
      near(s.params.c, 3.5, 1e-12, 'c');
      near(s.sim.t, 0, 1e-12, 't');
      byId('c-num').value = '2';
      byId('c-num').dispatchEvent(new Event('change', { bubbles: true }));
      near(getParams().c, 2, 1e-12, 'c restored');
      return 'c=3.5 → reset; restored';
    });

    await check('logarithmic k slider maps its 0–1000 position to 20–30000 N/m', () => {
      window.SpringBench.setPreset('standard');
      const range = byId('k-range');
      range.value = '700';
      range.dispatchEvent(new Event('input', { bubbles: true }));
      const expected = 20 * Math.pow(30000 / 20, 0.7);
      near(getParams().k, expected, 2, 'k at position 700');
      window.SpringBench.setPreset('standard');
      near(getParams().k, 200, 1e-12, 'k restored');
      return 'k≈' + expected.toFixed(1) + ' N/m';
    });

    await check('switching to 受迫响应 loads resonance preset and the right controls/readouts', () => {
      window.SpringBench.setPreset('standard');
      window.SpringBench.setPaused(true);
      document.querySelector('.mode-tab[data-view="forced"]').click();
      const s = getState();
      ok(s.view === 'forced' && s.presetId === 'resonance' && s.kind === 'forced', JSON.stringify(s));
      ok(byId('stage-title').textContent.indexOf('受迫响应') >= 0, 'stage title');
      ok(!byId('field-forceAmp').classList.contains('is-hidden'), 'forceAmp should show');
      ok(!byId('field-driveFreq').classList.contains('is-hidden'), 'driveFreq should show');
      ok(byId('field-baseAmp').classList.contains('is-hidden'), 'baseAmp should hide');
      ok(byId('field-fc').classList.contains('is-hidden'), 'fc should hide');
      ok(!byId('field-beta').classList.contains('is-hidden'), 'beta should show');
      const ids = readoutIds();
      ok(ids.includes('ampX') && ids.includes('ampMeas') && ids.includes('phase'), 'forced readouts');
      ok(!ids.includes('T') && !ids.includes('staticDefl'), 'base readouts must be absent');
      ok(!byId('sweep-btn').classList.contains('is-hidden'), 'sweep button should show');
      return 'resonance preset, forced readouts';
    });

    await check('forced preset at t=20 s: measured amplitude/phase match the closed form', () => {
      window.SpringBench.setPaused(true);
      window.SpringBench.reset();
      window.SpringBench.advance(20);
      const p = getParams();
      const theory = SP.steadyState(p);
      const r = getReadouts();
      relNear(r.values.ampMeas, theory.amplitude, 5e-3, 'ampMeas');
      near(r.values.ampX, theory.amplitude, 1e-12, 'ampX');
      near(r.values.phase, theory.phase, 1e-2, 'phase');
      near(r.values.fr, SP.resonance(p).freq, 1e-9, 'f_r');
      near(r.values.xPeak, 0.251259453814803, 1e-6, 'xPeak');
      ok(readoutText('ampMeas') !== '—', 'ampMeas text');
      return 'amp=' + r.values.ampMeas.toFixed(6) + ' m, φ=' + (r.values.phase * 180 / Math.PI).toFixed(3) + '°';
    });

    await check('numerical sweep button computes 17 points with <0.5% max deviation (force)', async () => {
      byId('sweep-btn').click();
      await sleep(30);
      const sweep = window.SpringBench.getSweep();
      ok(sweep && sweep.kind === 'force', 'no force sweep');
      ok(sweep.points.length === 17, 'points=' + sweep.points.length);
      ok(sweep.maxRelError < 0.005, 'maxRel=' + sweep.maxRelError);
      ok(countInk('chart-third', isGreen) > 20, 'response theory curve ink');
      return '17 points, max rel ' + (sweep.maxRelError * 100).toFixed(4) + '%';
    });

    await check('switching to 隔振设计 loads the isolation preset and hides unused controls', () => {
      window.SpringBench.setPaused(true);
      document.querySelector('.mode-tab[data-view="isolation"]').click();
      const s = getState();
      ok(s.view === 'isolation' && s.presetId === 'isolation' && s.kind === 'isolation', JSON.stringify(s));
      ok(byId('stage-title').textContent.indexOf('隔振') >= 0, 'stage title');
      ok(!byId('field-baseAmp').classList.contains('is-hidden'), 'baseAmp visible');
      ok(!byId('field-baseFreq').classList.contains('is-hidden'), 'baseFreq visible');
      ok(byId('field-forceAmp').classList.contains('is-hidden'), 'forceAmp hidden');
      ok(byId('field-fc').classList.contains('is-hidden'), 'fc hidden');
      ok(byId('field-beta').classList.contains('is-hidden'), 'beta hidden');
      ok(byId('third-title').textContent.indexOf('传递率') >= 0, 'third title=' + byId('third-title').textContent);
      const ids = readoutIds();
      ok(ids.includes('T') && ids.includes('Tdb') && ids.includes('staticDefl'), 'base readouts');
      ok(!ids.includes('phase') && !ids.includes('ampMeas'), 'forced readouts absent');
      return 'isolation preset, T readouts';
    });

    await check('isolation preset readouts: T=0.1131, T_db=−18.93, sag=3.923 mm, region yes', () => {
      const r = getReadouts();
      near(r.values.T, 0.11308736454579912, 1e-9, 'T');
      near(r.values.Tdb, 20 * Math.log10(0.11308736454579912), 1e-9, 'Tdb');
      near(r.values.xSteady, 0.05654368227289956, 1e-9, 'X mm');
      near(r.values.staticDefl, 3.92266, 1e-9, 'sag');
      ok(r.values.isoRegion === '是', 'iso region');
      ok(readoutText('T') === '0.1131', 'T text=' + readoutText('T'));
      return 'T=0.1131, X=0.0565 mm, sag=3.923 mm';
    });

    await check('isolation at t=16 s: measured transmissibility matches theory', () => {
      window.SpringBench.setPaused(true);
      window.SpringBench.reset();
      window.SpringBench.advance(16);
      const r = getReadouts();
      ok(r.values.Tmeas !== null && r.values.Tmeas !== undefined, 'Tmeas is null');
      relNear(r.values.Tmeas, 0.11308736454579912, 3e-3, 'Tmeas');
      ok(countInk('chart-time', isCyan) > 20, 'isolation time chart ink');
      ok(countInk('chart-phase', isCyan) > 20, 'isolation phase chart ink');
      return 'T_meas=' + r.values.Tmeas.toFixed(6);
    });

    await check('numerical sweep button computes 17 points with <0.5% max deviation (base)', async () => {
      byId('sweep-btn').click();
      await sleep(30);
      const sweep = window.SpringBench.getSweep();
      ok(sweep && sweep.kind === 'base', 'no base sweep');
      ok(sweep.points.length === 17, 'points=' + sweep.points.length);
      ok(sweep.maxRelError < 0.005, 'maxRel=' + sweep.maxRelError);
      ok(countInk('chart-third', isGreen) > 20, 'transmissibility theory curve ink');
      return '17 points, max rel ' + (sweep.maxRelError * 100).toFixed(4) + '%';
    });

    await check('task view opens with 临界阻尼标定 and locks the题设 parameters', () => {
      window.SpringBench.setPaused(true);
      document.querySelector('.mode-tab[data-view="tasks"]').click();
      const s = getState();
      ok(s.view === 'tasks' && s.taskId === 't-critical', JSON.stringify({ view: s.view, taskId: s.taskId }));
      ok(byId('task-card').hidden === false, 'task card hidden');
      ok(byId('task-target').textContent.length > 20, 'task target');
      ok(byId('task-tabs').querySelectorAll('[data-task]').length === 4, 'task tabs');
      ok(byId('m-num').disabled === true, 'm must be locked');
      ok(byId('k-num').disabled === true, 'k must be locked');
      ok(byId('x0-num').disabled === true, 'x0 must be locked');
      ok(byId('c-num').disabled === false, 'c must be adjustable');
      ok(byId('integrator').disabled === true, 'integrator must be locked');
      ok(byId('dt').disabled === true, 'dt must be locked');
      return 't-critical active, only c adjustable';
    });

    await check('task 1 临界阻尼: c=20 fails, c=40 passes with no overshoot', () => {
      const fail = window.SpringBench.checkTask('t-critical');
      ok(fail.pass === false, 'c=20 should fail');
      ok(byId('task-result').hidden === false && byId('task-result').classList.contains('is-fail'), 'fail UI');
      window.SpringBench.setParams({ c: 40 });
      const pass = window.SpringBench.checkTask('t-critical');
      ok(pass.pass === true, 'c=40 should pass: ' + pass.message);
      ok(byId('task-result').classList.contains('is-pass'), 'pass UI');
      return pass.message;
    });

    await check('task 2 共振锁定: f=1.0 Hz fails, f=f_r passes and re-measures amplitude', () => {
      window.SpringBench.selectTask('t-resonance');
      const fail = window.SpringBench.checkTask('t-resonance');
      ok(fail.pass === false, 'f=1.0 should fail');
      window.SpringBench.setParams({ driveFreq: 1.5755535532749356 });
      const pass = window.SpringBench.checkTask('t-resonance');
      ok(pass.pass === true, pass.message);
      return pass.message;
    });

    await check('task 3 隔振设计: k=12k/c=30 fails, k=20k/c=10 passes with measured T', () => {
      window.SpringBench.selectTask('t-isolation');
      const fail = window.SpringBench.checkTask('t-isolation');
      ok(fail.pass === false, 'k=12000 should fail');
      window.SpringBench.setParams({ k: 20000, c: 10 });
      const pass = window.SpringBench.checkTask('t-isolation');
      ok(pass.pass === true, pass.message);
      return pass.message;
    });

    await check('task 4 硬弹簧频移: x₀=0.08 fails, x₀=0.12555 passes at T/T₀=0.900', () => {
      window.SpringBench.selectTask('t-duffing');
      const fail = window.SpringBench.checkTask('t-duffing');
      ok(fail.pass === false, 'x0=0.08 should fail');
      ok(byId('x0-num').disabled === false, 'x0 adjustable');
      ok(byId('m-num').disabled === true, 'm locked');
      window.SpringBench.setParams({ x0: 0.12555 });
      const pass = window.SpringBench.checkTask('t-duffing');
      ok(pass.pass === true, pass.message);
      ok(byId('task-result').classList.contains('is-pass'), 'pass class');
      return pass.message;
    });

    await check('keyboard: Space toggles run, R resets, 1–4 switch views', async () => {
      window.SpringBench.setPreset('standard');
      window.SpringBench.setPaused(true);
      window.SpringBench.reset();
      dispatchKey(' ', 'Space');
      await sleep(80);
      ok(getState().running === true, 'Space should run');
      dispatchKey(' ', 'Space');
      await sleep(20);
      ok(getState().running === false, 'Space should pause');
      window.SpringBench.setPaused(true);
      window.SpringBench.advance(1);
      dispatchKey('r', 'KeyR');
      near(getState().sim.t, 0, 1e-12, 'R reset');
      dispatchKey('2', 'Digit2');
      ok(getState().view === 'forced', '2 should switch to forced');
      window.SpringBench.setPreset('standard');
      return 'Space/R/2 handled';
    });

    await check('CSV export: BOM, CRLF, 7 columns, row count and finite values', () => {
      window.SpringBench.setPreset('standard');
      window.SpringBench.setPaused(true);
      window.SpringBench.advance(2);
      const csv = window.SpringBench.buildCSV();
      ok(csv.charCodeAt(0) === 0xFEFF, 'missing BOM');
      ok(csv.indexOf('\r\n') > 0, 'missing CRLF');
      const lines = csv.split('\r\n');
      ok(lines[0].replace('\uFEFF', '') === 't_s,x_m,v_mps,a_mps2,energy_J,external_force_N,base_y_m', 'header=' + lines[0]);
      const s = getState();
      ok(lines.length === s.sampleCount + 2, 'lines=' + lines.length + ', samples=' + s.sampleCount);
      const first = lines[1].split(',');
      const last = lines[lines.length - 2].split(',');
      ok(first.length === 7 && last.length === 7, 'column count');
      ok(first[0] === '0.000000', 'first t=' + first[0]);
      near(parseFloat(last[0]), 2, 1e-6, 'last t');
      for (const v of last) ok(Number.isFinite(parseFloat(v)), 'non-finite CSV value');
      return s.sampleCount + ' rows × 7 columns';
    });

    await check('PNG export returns a decodable stage image larger than 300×200', async () => {
      const url = window.SpringBench.exportStageDataURL();
      ok(url.indexOf('data:image/png;base64,') === 0, 'not a PNG data URL');
      ok(url.length > 20000, 'PNG too small: ' + url.length);
      const info = await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
        img.onerror = () => reject(new Error('PNG decode failed'));
        img.src = url;
      });
      ok(info.w > 300 && info.h > 200, 'dimensions ' + info.w + '×' + info.h);
      return info.w + '×' + info.h + ' px';
    });

    await check('no app-level errors were recorded during the suite', () => {
      const errors = window.SpringBench.getErrors();
      ok(errors.length === 0, errors.join(' | '));
      return '0 errors';
    });

    window.SpringBench.setPreset('standard');
    window.SpringBench.setPaused(true);
    return { results };
  };
})();
