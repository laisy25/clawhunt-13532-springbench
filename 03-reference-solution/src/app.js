/*!
 * SpringBench application layer: state, controls, readouts, charts, built-in
 * bench tasks, CSV/PNG export and deterministic deep links.
 *
 * Original implementation for this task package. Classic script; works from
 * file:// with no server, no external requests and no build step.
 */
(function () {
  'use strict';

  const SP = window.SpringPhysics;
  const SD = window.SpringData;
  const R = window.SpringRender;

  const MAX_SAMPLES = 6000;
  const WINDOW_SECONDS = 8;
  const TARGET_T = SD.SCENARIO.floorDisturbance.targetTransmissibility;

  window.__springErrors = window.__springErrors || [];
  window.addEventListener('error', function (event) {
    window.__springErrors.push('error: ' + (event.message || event.error || 'unknown'));
  });
  window.addEventListener('unhandledrejection', function (event) {
    window.__springErrors.push('rejection: ' + (event.reason && event.reason.message ? event.reason.message : event.reason));
  });

  const state = {
    view: 'free',
    taskId: null,
    taskMemory: null,
    presetId: 'standard',
    params: SP.normalizeParams(Object.assign({}, SD.BASE_DEFAULTS)),
    sim: { x: SD.BASE_DEFAULTS.x0, v: SD.BASE_DEFAULTS.v0, t: 0 },
    running: true,
    speed: 1,
    samples: [],
    lastSampleT: 0,
    sampleInterval: 0.005,
    maxAbsX: 0,
    sweep: null,
    taskResult: null,
    metrics: null,
    readoutDefs: [],
    readoutEls: {},
    lastReadoutKind: null,
    ready: false
  };

  let acc = 0;
  let lastFrame = 0;
  let lastUi = 0;
  let toastTimer = 0;

  function $(id) { return document.getElementById(id); }
  function currentTask() {
    if (state.view !== 'tasks') return null;
    return SD.TASKS.find(function (task) { return task.id === state.taskId; }) || null;
  }
  function kindOf() {
    const e = state.params.excitation;
    if (e === 'force') return 'forced';
    if (e === 'base') return 'isolation';
    return 'free';
  }
  function kindLabel(kind) {
    return kind === 'forced' ? '受迫响应' : kind === 'isolation' ? '隔振设计' : '自由振动';
  }
  function near(a, b, tol) {
    return Math.abs(Number(a) - Number(b)) <= (tol === undefined ? 1e-9 : tol);
  }
  function fmtVal(value, digits) {
    if (value === null || value === undefined) return '—';
    if (typeof value === 'string') return value;
    if (typeof value !== 'number' || Number.isNaN(value)) return '—';
    if (!Number.isFinite(value)) return value > 0 ? '∞' : '−∞';
    let v = value;
    if (Math.abs(v) < 0.5 * Math.pow(10, -(digits === undefined ? 2 : digits))) v = 0;
    return v.toFixed(digits === undefined ? 2 : digits);
  }
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

  function toast(text, bad) {
    const el = $('toast');
    if (!el) return;
    el.textContent = text;
    el.classList.toggle('bad', !!bad);
    el.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { el.hidden = true; }, 2800);
  }

  /* ------------------------------------------------------------------ */
  /* Parameter controls                                                 */
  /* ------------------------------------------------------------------ */

  function formatUiValue(def, stored) {
    const ui = stored / (def.unitScale || 1);
    return ui.toFixed(def.digits);
  }

  function buildParamFields() {
    const grid = $('param-grid');
    grid.innerHTML = '';
    for (const def of SD.PARAMS) {
      const wrap = document.createElement('div');
      wrap.className = 'field';
      wrap.dataset.param = def.id;
      wrap.id = 'field-' + def.id;

      const head = document.createElement('div');
      head.className = 'field-head';
      const label = document.createElement('label');
      label.htmlFor = def.id + '-num';
      label.textContent = def.label;
      const unit = document.createElement('span');
      unit.className = 'unit';
      unit.textContent = def.unit;
      const num = document.createElement('input');
      num.type = 'number';
      num.id = def.id + '-num';
      num.className = 'num-input';
      num.min = String(def.min);
      num.max = String(def.max);
      num.step = String(def.step);
      num.setAttribute('inputmode', 'decimal');
      num.setAttribute('aria-label', def.label + ' 数值（' + def.unit + '）');

      const range = document.createElement('input');
      range.type = 'range';
      range.id = def.id + '-range';
      range.className = 'range-input';
      if (def.log) {
        range.min = '0'; range.max = '1000'; range.step = '1';
      } else {
        range.min = String(def.min); range.max = String(def.max); range.step = String(def.step);
      }
      range.setAttribute('aria-label', def.label + ' 滑块');

      head.appendChild(label);
      head.appendChild(unit);
      head.appendChild(num);
      wrap.appendChild(head);
      wrap.appendChild(range);
      grid.appendChild(wrap);

      num.addEventListener('change', function () { onParamUi(def, parseFloat(num.value)); });
      num.addEventListener('keydown', function (event) {
        if (event.key === 'Enter') num.blur();
      });
      range.addEventListener('input', function () {
        let ui = parseFloat(range.value);
        if (def.log) ui = def.min * Math.pow(def.max / def.min, clamp(ui, 0, 1000) / 1000);
        onParamUi(def, ui);
      });
    }
  }

  function onParamUi(def, uiValue) {
    if (!Number.isFinite(uiValue)) { syncControlValues(); return; }
    const ui = clamp(uiValue, def.min, def.max);
    const stored = ui * (def.unitScale || 1);
    if (Math.abs(stored - state.params[def.id]) <= 1e-15) {
      syncControlValues();
      return;
    }
    state.params[def.id] = stored;
    state.sweep = null;
    state.taskResult = null;
    resetSim();
    refreshAll();
  }

  function syncControlValues() {
    const kind = kindOf();
    const task = currentTask();
    for (const def of SD.PARAMS) {
      const wrap = $('field-' + def.id);
      const num = $(def.id + '-num');
      const range = $(def.id + '-range');
      if (!wrap || !num || !range) continue;
      const visible = def.views.indexOf(kind) >= 0;
      wrap.classList.toggle('is-hidden', !visible);
      const locked = !!(task && task.lock.indexOf(def.id) >= 0);
      wrap.classList.toggle('is-locked', locked);
      num.disabled = locked;
      range.disabled = locked;
      const ui = state.params[def.id] / (def.unitScale || 1);
      num.value = formatUiValue(def, state.params[def.id]);
      if (def.log) {
        const pos = 1000 * Math.log(clamp(ui, def.min, def.max) / def.min) / Math.log(def.max / def.min);
        range.value = String(clamp(pos, 0, 1000));
      } else {
        range.value = String(clamp(ui, def.min, def.max));
      }
    }

    const intLocked = !!(task && task.lock.indexOf('integrator') >= 0);
    const dtLocked = !!(task && task.lock.indexOf('dt') >= 0);
    const integrator = $('integrator');
    const dtSelect = $('dt');
    integrator.value = state.params.integrator;
    integrator.disabled = intLocked || state.params.fc > 0;
    dtSelect.value = String(state.params.dt);
    dtSelect.disabled = dtLocked;
    const note = $('integrator-note');
    if (intLocked) note.textContent = '由题设固定。';
    else if (state.params.fc > 0) note.textContent = '干摩擦路径使用摩擦钳位半隐式 Euler；积分器选项不生效。';
    else note.textContent = 'RK4 为默认；半隐式 Euler 用于对比收敛。';
    $('speed-select').value = String(state.speed);
  }

  /* ------------------------------------------------------------------ */
  /* Readouts                                                           */
  /* ------------------------------------------------------------------ */

  function formatReadout(def, value) {
    if (def.text) return value === null || value === undefined ? '—' : String(value);
    if (value === null || value === undefined) return '—';
    if (typeof value !== 'number' || Number.isNaN(value)) return '—';
    if (!Number.isFinite(value)) return value > 0 ? '∞' : '−∞';
    let v = value * (def.scale || 1);
    const d = def.digits === undefined ? 3 : def.digits;
    if (Math.abs(v) < 0.5 * Math.pow(10, -d)) v = 0;
    return v.toFixed(d);
  }

  function buildReadouts(kind) {
    const grid = $('readout-grid');
    grid.innerHTML = '';
    const defs = SD.READOUTS.common.concat(SD.READOUTS[kind] || []);
    state.readoutDefs = defs;
    state.readoutEls = {};
    for (const def of defs) {
      const chip = document.createElement('div');
      chip.className = 'readout';
      chip.dataset.readout = def.id;
      const label = document.createElement('span');
      label.className = 'ro-label';
      label.textContent = def.label;
      const row = document.createElement('span');
      row.className = 'ro-row';
      const val = document.createElement('span');
      val.className = 'ro-val';
      val.textContent = '—';
      row.appendChild(val);
      if (def.unit) {
        const unit = document.createElement('span');
        unit.className = 'ro-unit';
        unit.textContent = def.unit;
        row.appendChild(unit);
      }
      chip.appendChild(label);
      chip.appendChild(row);
      grid.appendChild(chip);
      state.readoutEls[def.id] = val;
    }
    state.lastReadoutKind = kind;
  }

  function measuredFit(p, settle) {
    const f = p.excitation === 'force' ? p.driveFreq : p.baseFreq;
    if (!(f > 0)) return null;
    if (!Number.isFinite(settle)) return null;
    if (state.sim.t < settle + 2 / f) return null;
    return SP.fitHarmonic(state.samples, 2 * Math.PI * f, 3);
  }

  function computeMetrics() {
    const p = state.params;
    const sim = state.sim;
    const kind = kindOf();
    const nat = SP.natural(p);
    const out = {
      omega0: nat.omega0,
      fn: nat.fn,
      zeta: nat.zeta,
      regime: nat.regime === 'under' ? '欠阻尼' : nat.regime === 'critical' ? '临界阻尼' : '过阻尼',
      cCrit: nat.cCrit,
      Td: nat.Td,
      Q: nat.Q,
      energy: SP.energy(p, sim),
      x: sim.x,
      v: sim.v
    };
    const fromT = Math.max(0, sim.t - WINDOW_SECONDS);
    if (kind === 'free') {
      const per = SP.measurePeriod(state.samples, { fromT });
      const dec = SP.measureLogDecrement(state.samples, { fromT });
      const amp = SP.amplitudeFromState(p, sim);
      out.Tmeas = per.period;
      out.zetaMeas = dec.zeta;
      out.deltaMeas = dec.delta;
      out.amp = amp;
      out.duffingT = SP.duffingPeriod(p, amp);
    } else if (kind === 'forced') {
      const ss = SP.steadyState(p);
      const res = SP.resonance(p);
      const settle = SP.settleTime(p);
      const fit = measuredFit(p, settle);
      out.r = p.driveFreq / nat.fn;
      out.ampX = ss.amplitude;
      out.phase = ss.phase;
      out.fr = res.exists ? res.freq : null;
      out.xPeak = res.exists ? res.amplitude : null;
      out.ampMeas = fit ? fit.amplitude : null;
      out.settle = settle;
    } else if (kind === 'isolation') {
      const tr = SP.transmissibility(p);
      const settle = SP.settleTime(p);
      const fit = measuredFit(p, settle);
      out.r = tr.r;
      out.T = tr.T;
      out.Tdb = tr.Tdb;
      out.xSteady = tr.xAmplitude * 1000;
      out.staticDefl = tr.staticDeflection * 1000;
      out.isoRegion = tr.r > Math.SQRT2 ? '是' : '否';
      out.Tmeas = fit && p.baseAmp > 0 ? fit.amplitude / p.baseAmp : null;
      out.settle = settle;
    }
    return out;
  }

  function updateReadouts() {
    const kind = kindOf();
    if (state.lastReadoutKind !== kind) buildReadouts(kind);
    state.metrics = computeMetrics();
    for (const def of state.readoutDefs) {
      const el = state.readoutEls[def.id];
      if (el) el.textContent = formatReadout(def, state.metrics[def.id]);
    }
    $('clock-t').textContent = state.sim.t.toFixed(2);
    const p = state.params;
    $('footer-status').textContent = '样本 ' + state.samples.length + ' 点 · 步长 ' +
      p.dt.toFixed(4) + ' s · ' + (p.fc > 0 ? '摩擦钳位 Euler' : p.integrator.toUpperCase()) +
      ' · 速度 ' + state.speed + '×';
  }

  /* ------------------------------------------------------------------ */
  /* Mode chrome                                                        */
  /* ------------------------------------------------------------------ */

  function refreshPresetSelect() {
    const sel = $('preset-select');
    if (state.view === 'tasks') {
      sel.innerHTML = '';
      sel.appendChild(new Option('题目参数（固定）', ''));
      sel.disabled = true;
      return;
    }
    sel.disabled = false;
    const list = SD.PRESETS.filter(function (p) { return p.view === state.view; });
    const sig = list.map(function (p) { return p.id; }).join(',');
    if (sel.dataset.sig !== sig) {
      sel.innerHTML = '';
      for (const p of list) sel.appendChild(new Option(p.label, p.id));
      sel.dataset.sig = sig;
    }
    if (state.presetId) sel.value = state.presetId;
    else if (list.length) sel.selectedIndex = 0;
  }

  function titleInfo() {
    const kind = kindOf();
    if (state.view === 'tasks') {
      const task = currentTask();
      return { title: '实验任务 · ' + (task ? task.title : ''), kind: kind };
    }
    const pre = SD.PRESETS.find(function (p) { return p.id === state.presetId; });
    return {
      title: kindLabel(kind) + ' · ' + (pre ? pre.label : '自定义'),
      kind: kind
    };
  }

  function updateChrome() {
    const kind = kindOf();
    const task = currentTask();
    const info = titleInfo();
    const pre = SD.PRESETS.find(function (p) { return p.id === state.presetId; });
    $('stage-title').textContent = info.title;
    $('mode-note').textContent = state.view === 'tasks'
      ? '题设固定参数，只调可用控件；提交后程序独立复算。'
      : (pre ? pre.note : '');
    $('controls-sub').textContent = state.view === 'tasks'
      ? '灰色项为固定题设'
      : '调参后从初始条件重启';
    $('readout-sub').textContent = '解析值与采样拟合互验';

    for (const tab of document.querySelectorAll('.mode-tab')) {
      const active = tab.dataset.view === state.view;
      tab.setAttribute('aria-selected', String(active));
      tab.classList.toggle('is-active', active);
    }
    refreshPresetSelect();
    syncControlValues();
    if (state.lastReadoutKind !== kind) buildReadouts(kind);

    $('task-card').hidden = state.view !== 'tasks';
    if (state.view === 'tasks') {
      for (const btn of document.querySelectorAll('#task-tabs [data-task]')) {
        const active = btn.dataset.task === state.taskId;
        btn.setAttribute('aria-selected', String(active));
        btn.classList.toggle('is-active', active);
      }
      $('task-target').textContent = task ? task.target : '';
      const resultEl = $('task-result');
      if (state.taskResult) {
        resultEl.hidden = false;
        resultEl.textContent = state.taskResult.message;
        resultEl.classList.toggle('is-pass', !!state.taskResult.pass);
        resultEl.classList.toggle('is-fail', !state.taskResult.pass);
      } else {
        resultEl.hidden = true;
        resultEl.textContent = '';
        resultEl.classList.remove('is-pass', 'is-fail');
      }
    }

    const timeWindow = kind === 'isolation' ? clamp(10 / state.params.baseFreq, 0.25, 10) : 10;
    const phaseWindow = kind === 'isolation' ? clamp(10 / state.params.baseFreq, 0.2, 6) : 6;
    $('time-hint').textContent = kind === 'isolation'
      ? '最近 ' + fmtVal(timeWindow, timeWindow < 1 ? 2 : 1) + ' s · x (mm) 与基础 y'
      : '最近 10 s · x (cm)';
    $('phase-hint').textContent = kind === 'isolation'
      ? '最近 ' + fmtVal(phaseWindow, phaseWindow < 1 ? 2 : 1) + ' s · x (mm) – v (mm/s)'
      : '最近 6 s · x (cm) – v (m/s)';
    if (kind === 'free') {
      $('third-title').textContent = '能量衰减 E(t)';
      $('third-hint').textContent = '最近 10 s · E (J)';
    } else if (kind === 'forced') {
      $('third-title').textContent = '稳态频响 X(r)';
      $('third-hint').textContent = 'r = f/f₀ · X (m)' + (state.params.beta > 0 ? ' · 线性参考' : '');
    } else {
      $('third-title').textContent = '隔振传递率 T(r)';
      $('third-hint').textContent = 'r = f/f₀ · 对数纵轴';
    }
    $('stage-hint').textContent = kind === 'free'
      ? '弹簧左端固定；虚线为平衡位置。'
      : kind === 'forced'
        ? '驱动力 F(t)=F₀cos(2πft) 加在质量块上。'
        : '基础按 y(t)=Ycos(2πft) 运动；弹簧与阻尼器并联，T=X/Y。';

    const sweepBtn = $('sweep-btn');
    sweepBtn.classList.toggle('is-hidden', kind === 'free');
    sweepBtn.disabled = kind === 'free' || state.params.beta > 0 || state.params.fc > 0;
  }

  function updateTaskLive() {
    if (state.view !== 'tasks') return;
    const task = currentTask();
    if (!task) return;
    const p = state.params;
    const m = state.metrics || computeMetrics();
    let line = '';
    if (task.check === 'critical') {
      const z = SP.natural(p).zeta;
      line = '当前 ζ = ' + fmtVal(z, 4) + '（目标 1.000 ± 0.002）· c = ' + fmtVal(p.c, 2) + ' N·s/m';
    } else if (task.check === 'resonance') {
      const res = SP.resonance(p);
      line = '当前 f = ' + fmtVal(p.driveFreq, 4) + ' Hz · 共振频率 f_r = ' +
        (res.exists ? fmtVal(res.freq, 4) : '—') + ' Hz · 目标相对误差 ≤ 0.5%';
    } else if (task.check === 'isolation') {
      const tr = SP.transmissibility(p);
      line = '当前 T = ' + fmtVal(tr.T, 4) + '（目标 ≤ 0.120）· 静压缩 = ' +
        fmtVal(tr.staticDeflection * 1000, 2) + ' mm（目标 ≤ 4.00 mm）';
    } else if (task.check === 'duffing') {
      const T0 = SP.natural(p).T0;
      const ratio = m.Tmeas ? m.Tmeas / T0 : null;
      line = '当前实测周期 T = ' + (m.Tmeas ? fmtVal(m.Tmeas, 4) : '—') + ' s · T/T₀ = ' +
        (ratio ? fmtVal(ratio, 4) : '—') + '（目标 0.900 ± 0.005）';
    }
    $('task-metrics').textContent = line;
  }

  function refreshAll() {
    updateChrome();
    updateReadouts();
    updateTaskLive();
    renderNow();
  }

  /* ------------------------------------------------------------------ */
  /* Simulation lifecycle                                               */
  /* ------------------------------------------------------------------ */

  function desiredSampleInterval(p) {
    let f;
    if (p.excitation === 'force') f = p.driveFreq;
    else if (p.excitation === 'base') f = p.baseFreq;
    else f = SP.natural(p).fn;
    if (!(f > 0)) f = 1;
    return Math.max(0.001, Math.min(0.005, 1 / (f * 40)));
  }

  function resetSim() {
    const p = state.params;
    state.sim = { x: p.x0, v: p.v0, t: 0 };
    state.samples = [{ t: 0, x: p.x0, v: p.v0 }];
    state.lastSampleT = 0;
    state.sampleInterval = desiredSampleInterval(p);
    state.maxAbsX = Math.abs(p.x0);
    state.taskResult = null;
    acc = 0;
  }

  function enforceExcitation(p) {
    if (p.excitation === 'base') {
      p.beta = 0;
      p.fc = 0;
    } else if (p.excitation === 'force') {
      p.fc = 0;
    }
    return p;
  }

  function applyPreset(id) {
    const preset = SD.PRESETS.find(function (p) { return p.id === id; });
    if (!preset) return;
    state.view = preset.view;
    state.taskId = null;
    state.presetId = preset.id;
    state.params = enforceExcitation(SP.normalizeParams(Object.assign({}, SD.BASE_DEFAULTS, preset.params)));
    state.sweep = null;
    state.taskResult = null;
    resetSim();
    refreshAll();
  }

  function selectTask(id) {
    const task = SD.TASKS.find(function (t) { return t.id === id; });
    if (!task) return;
    state.view = 'tasks';
    state.taskId = task.id;
    state.taskMemory = task.id;
    state.presetId = null;
    state.params = enforceExcitation(SP.normalizeParams(Object.assign({}, SD.BASE_DEFAULTS, task.setup)));
    state.sweep = null;
    state.taskResult = null;
    resetSim();
    refreshAll();
  }

  function setView(view) {
    if (view === 'tasks') {
      selectTask(state.taskMemory || 't-critical');
      return;
    }
    const id = SD.MODE_PRESET[view];
    if (id) applyPreset(id);
  }

  function maybeSample() {
    const t = state.sim.t;
    const interval = Math.max(state.sampleInterval, state.params.dt);
    if (t - state.lastSampleT >= interval - 1e-9) {
      state.samples.push({ t: t, x: state.sim.x, v: state.sim.v });
      state.lastSampleT = t;
      state.maxAbsX = Math.max(state.maxAbsX, Math.abs(state.sim.x));
      if (state.samples.length > MAX_SAMPLES) {
        state.samples.splice(0, state.samples.length - MAX_SAMPLES);
      }
    }
  }

  function advance(seconds) {
    const total = Math.max(0, Number(seconds) || 0);
    const dt = state.params.dt;
    let remaining = total;
    let guard = 0;
    while (remaining > 1e-12 && guard < 8000000) {
      const h = Math.min(dt, remaining);
      state.sim = SP.step(state.sim, state.params, h);
      maybeSample();
      remaining -= h;
      guard += 1;
    }
    if (guard >= 8000000) toast('快进步数过多，已截断', true);
    acc = 0;
    updateReadouts();
    updateTaskLive();
    renderNow();
    return state.sim.t;
  }

  function setRunning(run) {
    state.running = !!run;
    acc = 0;
    if (state.running) lastFrame = performance.now();
    updateRunChrome();
  }

  function updateRunChrome() {
    $('run-btn').textContent = state.running ? '暂停' : '运行';
    $('run-btn').setAttribute('aria-pressed', String(state.running));
    $('run-state').textContent = state.running ? '运行中' : '已暂停';
    $('run-state').classList.toggle('is-paused', !state.running);
  }

  function doReset() {
    setRunning(false);
    resetSim();
    refreshAll();
  }

  function doStep() {
    setRunning(false);
    advance(0.01);
  }

  function doFastForward() {
    setRunning(false);
    advance(10);
  }

  /* ------------------------------------------------------------------ */
  /* Canvas rendering                                                   */
  /* ------------------------------------------------------------------ */

  function stageRange() {
    const p = state.params;
    const isBase = p.excitation === 'base';
    let maxAbs = Math.max(state.maxAbsX, Math.abs(state.sim.x));
    if (isBase) {
      maxAbs = Math.max(maxAbs, p.baseAmp);
      return Math.max(0.0002, 1.25 * maxAbs);
    }
    return Math.max(0.05, 1.25 * maxAbs);
  }

  function renderNow() {
    if (!state.ready && !document.getElementById('stage')) return;
    const p = state.params;
    const kind = kindOf();
    const base = p.excitation === 'base';
    const range = stageRange();
    let baseT = null;
    let timeWindow = 10;
    let phaseWindow = 6;
    if (base) {
      baseT = SP.transmissibility(p).T;
      timeWindow = clamp(10 / p.baseFreq, 0.25, 10);
      phaseWindow = clamp(10 / p.baseFreq, 0.2, 6);
    }
    R.drawStage($('stage'), {
      title: titleInfo().title,
      params: p,
      t: state.sim.t,
      x: state.sim.x,
      v: state.sim.v,
      base: base ? SP.baseDisplacementAt(p, state.sim.t) : 0,
      force: p.excitation === 'force' ? SP.externalForceAt(p, state.sim.t) : undefined,
      forceAmp: p.forceAmp,
      range: range,
      T: baseT,
      statusText: state.running ? '运行中' : '已暂停'
    });
    R.drawTime($('chart-time'), {
      params: p,
      samples: state.samples,
      now: state.sim.t,
      window: timeWindow,
      showAnalytic: p.beta === 0 && p.fc === 0
    });
    R.drawPhase($('chart-phase'), {
      params: p,
      samples: state.samples,
      now: state.sim.t,
      window: phaseWindow,
      state: state.sim
    });
    if (kind === 'free') {
      R.drawEnergy($('chart-third'), { params: p, samples: state.samples, now: state.sim.t });
    } else {
      R.drawResponse($('chart-third'), {
        params: p,
        sweep: state.sweep,
        targetT: TARGET_T,
        currentAmplitude: SP.steadyState(p).amplitude
      });
    }
  }

  /* ------------------------------------------------------------------ */
  /* Sweep                                                              */
  /* ------------------------------------------------------------------ */

  function runSweep() {
    const kind = kindOf();
    if (kind === 'free') {
      toast('自由振动视图没有频响曲线', true);
      return null;
    }
    const p = state.params;
    if (p.beta > 0 || p.fc > 0) {
      toast('仅 β=0、f_c=0 的线性系统可做数值扫频', true);
      return null;
    }
    const nat = SP.natural(p);
    if (!(nat.zeta > 0)) {
      toast('无阻尼系统没有稳态，无法扫频', true);
      return null;
    }
    if (p.excitation === 'force' && !(p.forceAmp > 0)) {
      toast('F₀ = 0，没有受迫响应', true);
      return null;
    }
    const rMin = kind === 'forced' ? 0.35 : 0.25;
    const rMax = kind === 'forced' ? 2.6 : 3.6;
    const nPoints = 17;
    const dt = 1 / 500;
    const sampleEvery = 1 / 250;
    const settleBase = Math.min(60, 8 / (nat.zeta * nat.omega0));
    const points = [];
    let maxRelError = 0;
    for (let i = 0; i < nPoints; i += 1) {
      const r = rMin + (i / (nPoints - 1)) * (rMax - rMin);
      const f = r * nat.fn;
      const period = 1 / f;
      const q = Object.assign({}, p, {
        x0: 0, v0: 0, integrator: 'rk4', dt: dt
      });
      if (p.excitation === 'force') q.driveFreq = f;
      else q.baseFreq = f;
      const tEnd = settleBase + 4 * period;
      const sim = SP.simulate(q, { tEnd: tEnd, dt: dt, sampleEvery: sampleEvery });
      const fit = SP.fitHarmonic(sim.samples, 2 * Math.PI * f, 3);
      if (!fit) continue;
      if (p.excitation === 'force') {
        const theory = SP.steadyState(q).amplitude;
        const rel = theory > 0 ? Math.abs(fit.amplitude - theory) / theory : null;
        points.push({ r: r, f: f, amplitude: fit.amplitude, theory: theory, relError: rel });
        if (rel !== null) maxRelError = Math.max(maxRelError, rel);
      } else {
        const theory = SP.transmissibility(q, f).T;
        const value = q.baseAmp > 0 ? fit.amplitude / q.baseAmp : NaN;
        const rel = theory > 0 ? Math.abs(value - theory) / theory : null;
        points.push({ r: r, f: f, T: value, theory: theory, relError: rel });
        if (rel !== null) maxRelError = Math.max(maxRelError, rel);
      }
    }
    state.sweep = {
      kind: p.excitation,
      points: points,
      maxRelError: maxRelError,
      rMin: rMin,
      rMax: rMax,
      createdAt: Date.now()
    };
    renderNow();
    toast('数值扫频完成：' + points.length + ' 点，最大相对偏差 ' +
      (maxRelError * 100).toFixed(2) + '%', maxRelError > 0.05);
    return state.sweep;
  }

  /* ------------------------------------------------------------------ */
  /* Built-in bench tasks                                               */
  /* ------------------------------------------------------------------ */

  function taskFail(message) { return { pass: false, message: message }; }

  function taskCheck(task) {
    const p = state.params;
    if (task.check === 'critical') {
      if (!(near(p.m, 2) && near(p.k, 200) && near(p.x0, 0.15) && near(p.v0, 0) &&
        near(p.beta, 0) && near(p.fc, 0))) {
        return taskFail('未通过：请保持 m=2、k=200、x₀=0.15、v₀=0、β=0、f_c=0 的题设。');
      }
      const z = SP.natural(p).zeta;
      if (Math.abs(z - 1) > 0.002) {
        return taskFail('未通过：当前 ζ=' + fmtVal(z, 4) + '，目标 1.000±0.002。');
      }
      const q = Object.assign({}, p, { x0: 0.15, v0: 0, beta: 0, fc: 0, excitation: 'free' });
      const sim = SP.simulate(q, { tEnd: 12, dt: 1 / 2000, sampleEvery: 0.01 });
      let minX = Infinity;
      let minT = 0;
      for (const s of sim.samples) {
        if (s.x < minX) { minX = s.x; minT = s.t; }
      }
      if (minX < -1e-4) {
        return taskFail('未通过：释放后出现过冲（最小位移 ' + fmtVal(minX, 5) + ' m @ ' + fmtVal(minT, 2) + ' s）。');
      }
      if (Math.abs(sim.state.x) > 5e-4) {
        return taskFail('未通过：12 s 后尚未充分回到平衡（x=' + fmtVal(sim.state.x, 5) + ' m）。');
      }
      return { pass: true, message: '通过：ζ=' + fmtVal(z, 4) + '，c=' + fmtVal(p.c, 2) +
        ' N·s/m；静止释放后无过冲，12 s 时 |x|=' + Math.abs(sim.state.x).toExponential(2) + ' m。' };
    }

    if (task.check === 'resonance') {
      if (!(near(p.m, 2) && near(p.k, 200) && near(p.c, 4) && near(p.forceAmp, 10) &&
        near(p.x0, 0) && near(p.v0, 0) && near(p.beta, 0) && near(p.fc, 0))) {
        return taskFail('未通过：请保持 m=2、k=200、c=4、F₀=10、x₀=0、v₀=0、β=0、f_c=0 的题设。');
      }
      const res = SP.resonance(p);
      if (!res.exists) return taskFail('未通过：当前参数没有有限共振峰。');
      const relF = Math.abs(p.driveFreq - res.freq) / res.freq;
      if (relF > 0.005) {
        return taskFail('未通过：|f−f_r|/f_r=' + (relF * 100).toFixed(2) +
          '%，当前 f=' + fmtVal(p.driveFreq, 4) + ' Hz，f_r=' + fmtVal(res.freq, 4) + ' Hz。');
      }
      const period = 1 / p.driveFreq;
      const settle = SP.settleTime(p);
      const tEnd = Math.max(20, settle + 4 * period);
      const sim = SP.simulate(p, { tEnd: tEnd, dt: 1 / 1000, sampleEvery: 1 / 1000 });
      const fit = SP.fitHarmonic(sim.samples, 2 * Math.PI * p.driveFreq, 3);
      if (!fit) return taskFail('未通过：稳态拟合失败。');
      const theory = SP.steadyState(p).amplitude;
      const relA = Math.abs(fit.amplitude - theory) / theory;
      if (relA > 0.02) {
        return taskFail('未通过：实测稳态幅值 ' + fmtVal(fit.amplitude, 5) +
          ' m 与理论值 ' + fmtVal(theory, 5) + ' m 相差 ' + (relA * 100).toFixed(2) + '%（要求 ≤2%）。');
      }
      return { pass: true, message: '通过：f=' + fmtVal(p.driveFreq, 4) + ' Hz，f_r=' +
        fmtVal(res.freq, 4) + ' Hz（' + (relF * 100).toFixed(2) + '%）；稳态拟合 ' +
        fmtVal(fit.amplitude, 5) + ' m vs 理论 ' + fmtVal(theory, 5) + ' m（' +
        (relA * 100).toFixed(2) + '%）。' };
    }

    if (task.check === 'isolation') {
      if (!(near(p.m, 8) && near(p.baseAmp, 0.0005) && near(p.baseFreq, 25) &&
        near(p.x0, 0) && near(p.v0, 0) && near(p.beta, 0) && near(p.fc, 0))) {
        return taskFail('未通过：请保持 m=8、Y=0.5 mm、f=25 Hz、x₀=v₀=0、β=f_c=0 的题设。');
      }
      const tr = SP.transmissibility(p);
      if (!(tr.T <= 0.12 + 1e-12)) {
        return taskFail('未通过：T=' + fmtVal(tr.T, 4) + '，目标 ≤0.120。');
      }
      if (!(tr.staticDeflection <= 0.004 + 1e-12)) {
        return taskFail('未通过：静压缩 ' + (tr.staticDeflection * 1000).toFixed(2) + ' mm，目标 ≤4.00 mm。');
      }
      const settle = SP.settleTime(p);
      const tEnd = Math.max(16, Number.isFinite(settle) ? settle + 6 / p.baseFreq : 20);
      const sim = SP.simulate(p, { tEnd: tEnd, dt: 1 / 1000, sampleEvery: 1 / 1000 });
      const fit = SP.fitHarmonic(sim.samples, 2 * Math.PI * p.baseFreq, 3);
      if (!fit) return taskFail('未通过：稳态拟合失败。');
      const measured = fit.amplitude / p.baseAmp;
      const relT = Math.abs(measured - tr.T) / tr.T;
      if (relT > 0.03) {
        return taskFail('未通过：16 s 数值稳态测得 T=' + fmtVal(measured, 4) +
          '，与理论 ' + fmtVal(tr.T, 4) + ' 相差 ' + (relT * 100).toFixed(2) + '%（要求 ≤3%）。');
      }
      return { pass: true, message: '通过：T=' + fmtVal(tr.T, 4) + '，静压缩 ' +
        (tr.staticDeflection * 1000).toFixed(2) + ' mm；数值稳态 T=' + fmtVal(measured, 4) +
        '（偏差 ' + (relT * 100).toFixed(2) + '%）。' };
    }

    if (task.check === 'duffing') {
      if (!(near(p.m, 2) && near(p.k, 200) && near(p.c, 0) && near(p.beta, 4000) &&
        near(p.v0, 0) && near(p.fc, 0))) {
        return taskFail('未通过：请保持 m=2、k=200、c=0、β=4000、v₀=0、f_c=0 的题设。');
      }
      if (!(p.x0 > 0.005)) return taskFail('未通过：x₀ 需大于 0.005 m。');
      const sim = SP.simulate(p, { tEnd: 6, dt: 1 / 2000, sampleEvery: 1 / 2000 });
      const per = SP.measurePeriod(sim.samples, { fromT: 2 });
      if (!per.period) return taskFail('未通过：采样不足，无法测量周期。');
      const T0 = 2 * Math.PI * Math.sqrt(p.m / p.k);
      const ratio = per.period / T0;
      if (Math.abs(ratio - 0.9) > 0.005) {
        return taskFail('未通过：T/T₀=' + fmtVal(ratio, 4) + '（T=' + fmtVal(per.period, 4) +
          ' s），目标 0.900±0.005。请调 x₀ 使周期更短/更长。');
      }
      return { pass: true, message: '通过：x₀=' + fmtVal(p.x0, 3) + ' m，T=' +
        fmtVal(per.period, 4) + ' s，T/T₀=' + fmtVal(ratio, 4) + '（目标 0.900±0.005）。' };
    }

    return taskFail('未知任务');
  }

  function checkTask(id) {
    let task = currentTask();
    if (id && (!task || task.id !== id)) {
      selectTask(id);
      task = currentTask();
    }
    if (!task) return taskFail('当前不在实验任务视图。');
    const result = taskCheck(task);
    state.taskResult = result;
    updateTaskLive();
    if (state.view === 'tasks') {
      const resultEl = $('task-result');
      resultEl.hidden = false;
      resultEl.textContent = result.message;
      resultEl.classList.toggle('is-pass', !!result.pass);
      resultEl.classList.toggle('is-fail', !result.pass);
    }
    toast(result.pass ? '检查通过' : '检查未通过', !result.pass);
    return result;
  }

  /* ------------------------------------------------------------------ */
  /* Export                                                             */
  /* ------------------------------------------------------------------ */

  function buildCSV() {
    const p = state.params;
    const lines = ['t_s,x_m,v_mps,a_mps2,energy_J,external_force_N,base_y_m'];
    for (const s of state.samples) {
      const a = SP.acceleration(p, s.x, s.v, s.t);
      const e = SP.energy(p, s);
      const f = SP.externalForceAt(p, s.t);
      const y = SP.baseDisplacementAt(p, s.t);
      lines.push([
        s.t.toFixed(6),
        s.x.toFixed(6),
        s.v.toFixed(6),
        a.toFixed(6),
        e.toFixed(6),
        f.toFixed(6),
        y.toFixed(6)
      ].join(','));
    }
    return '\uFEFF' + lines.join('\r\n') + '\r\n';
  }

  function exportStageDataURL() {
    const canvas = $('stage');
    if (!canvas) return '';
    return canvas.toDataURL('image/png');
  }

  function download(name, blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    window.setTimeout(function () {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 500);
  }

  function downloadCSV() {
    const kind = kindOf();
    const name = 'springbench-' + kind + '-t' + state.sim.t.toFixed(1) + '.csv';
    download(name, new Blob([buildCSV()], { type: 'text/csv;charset=utf-8' }));
    toast('已导出 CSV（' + state.samples.length + ' 行数据）');
  }

  function downloadPNG() {
    const canvas = $('stage');
    if (!canvas) return;
    canvas.toBlob(function (blob) {
      if (!blob) { toast('PNG 导出失败', true); return; }
      const kind = kindOf();
      download('springbench-' + kind + '-t' + state.sim.t.toFixed(1) + '.png', blob);
      toast('已导出 PNG');
    }, 'image/png');
  }

  /* ------------------------------------------------------------------ */
  /* Events                                                             */
  /* ------------------------------------------------------------------ */

  function bindEvents() {
    for (const tab of document.querySelectorAll('.mode-tab')) {
      tab.addEventListener('click', function () { setView(tab.dataset.view); });
    }
    $('preset-select').addEventListener('change', function () {
      if ($('preset-select').value) applyPreset($('preset-select').value);
    });
    $('integrator').addEventListener('change', function () {
      state.params.integrator = $('integrator').value === 'euler' ? 'euler' : 'rk4';
      state.sweep = null;
      resetSim();
      refreshAll();
    });
    $('dt').addEventListener('change', function () {
      const v = parseFloat($('dt').value);
      if (v > 0) {
        state.params.dt = v;
        state.sweep = null;
        resetSim();
        refreshAll();
      }
    });
    $('speed-select').addEventListener('change', function () {
      state.speed = Number($('speed-select').value) || 1;
      updateReadouts();
    });
    $('run-btn').addEventListener('click', function () { setRunning(!state.running); });
    $('step-btn').addEventListener('click', doStep);
    $('reset-btn').addEventListener('click', doReset);
    $('ff-btn').addEventListener('click', doFastForward);
    $('sweep-btn').addEventListener('click', runSweep);
    $('csv-btn').addEventListener('click', downloadCSV);
    $('png-btn').addEventListener('click', downloadPNG);
    $('task-check-btn').addEventListener('click', function () { checkTask(); });
    $('task-reset-btn').addEventListener('click', function () {
      if (state.taskId) selectTask(state.taskId);
    });

    window.addEventListener('keydown', function (event) {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const tag = (event.target && event.target.tagName ? event.target.tagName : '').toUpperCase();
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' ||
        (event.target && event.target.isContentEditable)) return;
      if (event.code === 'Space') {
        if (tag === 'BUTTON') return;
        event.preventDefault();
        setRunning(!state.running);
      } else if (event.key === 'r' || event.key === 'R') {
        event.preventDefault();
        doReset();
      } else if (event.key >= '1' && event.key <= '4') {
        const views = ['free', 'forced', 'isolation', 'tasks'];
        event.preventDefault();
        setView(views[Number(event.key) - 1]);
      }
    });
  }

  function buildTaskTabs() {
    const holder = $('task-tabs');
    holder.innerHTML = '';
    for (const task of SD.TASKS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'task-tab';
      btn.dataset.task = task.id;
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', 'false');
      btn.textContent = task.index + ' · ' + task.title;
      btn.addEventListener('click', function () { selectTask(task.id); });
      holder.appendChild(btn);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Initialisation                                                     */
  /* ------------------------------------------------------------------ */

  function applyInitialFromURL() {
    const q = new URLSearchParams(window.location.search);
    const reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const pausedParam = q.get('paused');
    state.running = pausedParam === '1' ? false : pausedParam === '0' ? true : !reduced;

    const taskId = q.get('task');
    const presetId = q.get('preset');
    const mode = q.get('mode');
    if (taskId && SD.TASKS.some(function (t) { return t.id === taskId; })) {
      selectTask(taskId);
    } else if (presetId && SD.PRESETS.some(function (p) { return p.id === presetId; })) {
      applyPreset(presetId);
    } else if (mode === 'tasks') {
      selectTask('t-critical');
    } else if (mode && SD.MODE_PRESET[mode]) {
      applyPreset(SD.MODE_PRESET[mode]);
    } else {
      applyPreset('standard');
    }

    const t = Number(q.get('t'));
    if (Number.isFinite(t) && t > 0) advance(t);
    updateRunChrome();
    renderNow();
  }

  function init() {
    buildParamFields();
    buildTaskTabs();
    bindEvents();
    const dtSelect = $('dt');
    dtSelect.innerHTML = '';
    for (const opt of SD.DT_OPTIONS) {
      const denom = Math.round(1 / opt);
      dtSelect.appendChild(new Option('1/' + denom + ' s', String(opt)));
    }
    state.ready = true;
    applyInitialFromURL();
    lastFrame = performance.now();
    lastUi = 0;
    window.requestAnimationFrame(loop);
    exposeAPI();
  }

  function loop(now) {
    const elapsed = Math.min(0.12, Math.max(0, (now - lastFrame) / 1000));
    lastFrame = now;
    if (state.running) {
      acc += elapsed * state.speed;
      let steps = 0;
      while (acc >= state.params.dt && steps < 5000) {
        state.sim = SP.step(state.sim, state.params, state.params.dt);
        maybeSample();
        acc -= state.params.dt;
        steps += 1;
      }
      if (steps >= 5000) acc = 0;
    }
    renderNow();
    if (now - lastUi > 90) {
      updateReadouts();
      updateTaskLive();
      lastUi = now;
    }
    window.requestAnimationFrame(loop);
  }

  var api = null;

  function exposeAPI() {
    api = {
      version: SD.VERSION,
      getState: function () {
        return {
          view: state.view,
          taskId: state.taskId,
          presetId: state.presetId,
          running: state.running,
          speed: state.speed,
          kind: kindOf(),
          params: Object.assign({}, state.params),
          sim: { x: state.sim.x, v: state.sim.v, t: state.sim.t },
          sampleCount: state.samples.length
        };
      },
      getParams: function () { return Object.assign({}, state.params); },
      getSim: function () { return { x: state.sim.x, v: state.sim.v, t: state.sim.t }; },
      getSamples: function (limit) {
        const n = limit === undefined ? state.samples.length : Math.max(0, Math.floor(limit));
        return state.samples.slice(-n).map(function (s) { return { t: s.t, x: s.x, v: s.v }; });
      },
      getReadouts: function () {
        const m = computeMetrics();
        const values = {};
        const text = {};
        for (const def of state.readoutDefs) {
          values[def.id] = m[def.id];
          text[def.id] = formatReadout(def, m[def.id]);
        }
        return { kind: kindOf(), values: values, text: text };
      },
      getSweep: function () { return state.sweep; },
      getTaskResult: function () { return state.taskResult; },
      getErrors: function () { return window.__springErrors.slice(); },
      getScenario: function () { return JSON.parse(JSON.stringify(SD.SCENARIO)); },
      setView: setView,
      setPreset: applyPreset,
      selectTask: selectTask,
      setParams: function (patch) {
        if (!patch) return null;
        const next = Object.assign({}, state.params, patch);
        if (patch.excitation && state.view !== 'tasks') {
          const v = patch.excitation === 'force' ? 'forced' : patch.excitation === 'base' ? 'isolation' : 'free';
          state.view = v;
          state.taskId = null;
          state.presetId = null;
        }
        state.params = enforceExcitation(SP.normalizeParams(next));
        state.sweep = null;
        state.taskResult = null;
        resetSim();
        refreshAll();
        return Object.assign({}, state.params);
      },
      setPaused: function (paused) { setRunning(!paused); },
      setRunning: function (run) { setRunning(run); },
      reset: doReset,
      step: doStep,
      advance: advance,
      runSweep: runSweep,
      checkTask: checkTask,
      buildCSV: buildCSV,
      exportStageDataURL: exportStageDataURL,
      render: renderNow,
      isReady: function () { return true; }
    };
    window.SpringBench = api;
  }

  try {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', init);
    } else {
      init();
    }
  } catch (err) {
    window.__springErrors.push('init: ' + (err && err.stack ? err.stack : err));
    throw err;
  }
})();
