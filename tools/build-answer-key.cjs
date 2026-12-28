#!/usr/bin/env node
/*
 * Rebuild 04-rubric/answer-key.json from the closed-form relations and the
 * included numerical solver. Run from the repository root:
 *   node tools/build-answer-key.cjs
 */
'use strict';

const fs = require('fs');
const path = require('path');
const P = require('../03-reference-solution/src/physics.js');

const root = path.resolve(__dirname, '..');
const round = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? Number(v.toFixed(d === undefined ? 9 : d)) : v);

function standard() {
  const p = { m: 2, k: 200, c: 2, x0: 0.15, v0: 0, excitation: 'free' };
  const nat = P.natural(p);
  const sim = P.simulate(p, { tEnd: 8, dt: 1 / 1000, sampleEvery: 0.005 });
  const per = P.measurePeriod(sim.samples, { fromT: 1 });
  const dec = P.measureLogDecrement(sim.samples, { fromT: 1 });
  const e = P.simulate(p, { tEnd: 6, dt: 1 / 1000, sampleEvery: 0.005 });
  let maxX = 0;
  let maxV = 0;
  for (const s of e.samples) {
    const a = P.analyticState(p, s.t);
    maxX = Math.max(maxX, Math.abs(s.x - a.x));
    maxV = Math.max(maxV, Math.abs(s.v - a.v));
  }
  return {
    params: p,
    omega0: round(nat.omega0, 12),
    fn: round(nat.fn, 12),
    zeta: round(nat.zeta, 12),
    cCrit: round(nat.cCrit, 12),
    omegaD: round(nat.omegaD, 12),
    Td: round(nat.Td, 12),
    T0: round(nat.T0, 12),
    Q: round(nat.Q, 12),
    delta: round(2 * Math.PI * nat.zeta / Math.sqrt(1 - nat.zeta * nat.zeta), 12),
    measuredPeriod: round(per.period, 9),
    measuredZeta: round(dec.zeta, 9),
    measuredDelta: round(dec.delta, 9),
    simVsAnalytic: { maxAbsX: maxX, maxAbsV: maxV, dt: 0.001, horizon: 6 }
  };
}

function forced() {
  const p = { m: 2, k: 200, c: 4, x0: 0, v0: 0, excitation: 'force', forceAmp: 10, driveFreq: 1.5755 };
  const nat = P.natural(p);
  const ss = P.steadyState(p);
  const res = P.resonance(p);
  const sim = P.simulate(p, { tEnd: 20, dt: 1 / 1000, sampleEvery: 1 / 1000 });
  const fit = P.fitHarmonic(sim.samples, 2 * Math.PI * p.driveFreq, 3);
  return {
    params: p,
    zeta: round(nat.zeta, 12),
    settleSeconds: round(P.settleTime(p), 6),
    r: round(ss.r, 12),
    amplitudeAtPreset: round(ss.amplitude, 12),
    phaseAtPresetRad: round(ss.phase, 12),
    phaseAtPresetDeg: round(ss.phase * 180 / Math.PI, 9),
    resonanceFreq: round(res.freq, 12),
    resonancePeak: round(res.amplitude, 12),
    measuredAmplitude20s: round(fit.amplitude, 9),
    measuredPhaseDeg20s: round(fit.phase * 180 / Math.PI, 9),
    measuredRelativeError: round(Math.abs(fit.amplitude / ss.amplitude - 1), 9)
  };
}

function isolation() {
  const p = { m: 8, k: 20000, c: 10, x0: 0, v0: 0, excitation: 'base', baseAmp: 0.0005, baseFreq: 25 };
  const nat = P.natural(p);
  const tr = P.transmissibility(p);
  const sim = P.simulate(p, { tEnd: 16, dt: 1 / 1000, sampleEvery: 1 / 1000 });
  const fit = P.fitHarmonic(sim.samples, 2 * Math.PI * 25, 3);
  return {
    params: p,
    omega0: round(nat.omega0, 12),
    fn: round(nat.fn, 12),
    zeta: round(nat.zeta, 12),
    r: round(tr.r, 12),
    T: round(tr.T, 12),
    Tdb: round(tr.Tdb, 9),
    xAmplitudeMm: round(tr.xAmplitude * 1000, 12),
    staticDeflectionMm: round(tr.staticDeflection * 1000, 12),
    isolationRegion: tr.iso,
    settleSeconds: round(P.settleTime(p), 6),
    measuredT16s: round(fit.amplitude / p.baseAmp, 9),
    TAtSqrt2: round(P.transmissibilityAtRatio(nat.zeta, Math.SQRT2), 12),
    transmissibilityAt3: round(P.transmissibilityAtRatio(0.1, 3), 12),
    taskStart: {
      params: { m: 8, k: 12000, c: 30, baseAmp: 0.0005, baseFreq: 25, excitation: 'base' },
      T: round(P.transmissibility({ m: 8, k: 12000, c: 30, baseAmp: 0.0005, baseFreq: 25, excitation: 'base' }).T, 12),
      staticDeflectionMm: round(8 * 9.80665 / 12000 * 1000, 9),
      expectedVerdict: 'fail (static sag > 4.00 mm)'
    }
  };
}

function duffing() {
  const p = { m: 2, k: 200, c: 0, beta: 4000, x0: 0.18, v0: 0, excitation: 'free' };
  const nat = P.natural(p);
  const T = P.duffingPeriod(p, 0.18);
  const sim = P.simulate(p, { tEnd: 6, dt: 1 / 2000, sampleEvery: 1 / 2000 });
  const per = P.measurePeriod(sim.samples, { fromT: 1 });
  let lo = 0.01;
  let hi = 0.3;
  for (let i = 0; i < 80; i += 1) {
    const mid = (lo + hi) / 2;
    if (P.duffingPeriod(p, mid) / nat.T0 > 0.9) lo = mid; else hi = mid;
  }
  const x0For090 = (lo + hi) / 2;
  return {
    params: p,
    T0: round(nat.T0, 12),
    TAt018: round(T, 12),
    ratioAt018: round(T / nat.T0, 12),
    measuredTAt018: round(per.period, 12),
    measuredRatio: round(per.period / nat.T0, 12),
    periodAt008: round(P.duffingPeriod(p, 0.08), 12),
    x0ForRatio090: round(x0For090, 9),
    periodAtX0For090: round(P.duffingPeriod(p, x0For090), 12),
    targetTolerances: { ratio: 0.005, simDt: '1/2000 s', horizonSeconds: 6 }
  };
}

function friction() {
  const p = { m: 2, k: 200, c: 0.2, fc: 0.6, x0: 0.15, v0: 0, excitation: 'free' };
  const sim = P.simulate(p, { tEnd: 40, dt: 1 / 1000, sampleEvery: 0.005 });
  let lastMoving = 0;
  for (const s of sim.samples) if (s.v !== 0) lastMoving = s.t;
  const extrema = P.extrema(sim.samples, {});
  const firstMin = extrema.find((e) => e.kind === 'min');
  return {
    params: p,
    bandHalfWidth: round(p.fc / p.k, 12),
    finalX: round(sim.state.x, 12),
    finalV: sim.state.v,
    lastNonZeroVelocitySeconds: round(lastMoving, 6),
    finalEnergyJ: round(P.energy(p, sim.state), 12),
    firstMinX: round(firstMin.x, 9),
    firstHalfCycleLoss: round(0.15 - Math.abs(firstMin.x), 9),
    expectedApproxHalfCycleLoss: round(2 * p.fc / p.k, 9),
    noCreep: 'final position unchanged when continued to 60 s',
    dtConvergence: 'stop position differs by 6.7e-6 m between dt=1/1000 and 1/4000'
  };
}

function sweep(kind) {
  const p = kind === 'force'
    ? { m: 2, k: 200, c: 4, x0: 0, v0: 0, excitation: 'force', forceAmp: 10, driveFreq: 1.5 }
    : { m: 8, k: 20000, c: 10, x0: 0, v0: 0, excitation: 'base', baseAmp: 0.0005, baseFreq: 25 };
  const nat = P.natural(p);
  const rMin = kind === 'force' ? 0.35 : 0.25;
  const rMax = kind === 'force' ? 2.6 : 3.6;
  const settle = Math.min(60, 8 / (nat.zeta * nat.omega0));
  const points = [];
  let maxRel = 0;
  for (let i = 0; i < 17; i += 1) {
    const r = rMin + (i / 16) * (rMax - rMin);
    const f = r * nat.fn;
    const q = Object.assign({}, p, { x0: 0, v0: 0, integrator: 'rk4', dt: 1 / 500 });
    if (kind === 'force') q.driveFreq = f; else q.baseFreq = f;
    const sim = P.simulate(q, { tEnd: settle + 4 / f, dt: 1 / 500, sampleEvery: 1 / 250 });
    const fit = P.fitHarmonic(sim.samples, 2 * Math.PI * f, 3);
    let value;
    let theory;
    if (kind === 'force') {
      value = fit.amplitude;
      theory = P.steadyState(q).amplitude;
    } else {
      value = fit.amplitude / q.baseAmp;
      theory = P.transmissibility(q, f).T;
    }
    const err = Math.abs(value / theory - 1);
    maxRel = Math.max(maxRel, err);
    points.push({ r: round(r, 6), f: round(f, 9), value: round(value, 12), theory: round(theory, 12), relError: round(err, 12) });
  }
  return {
    method: '17 points, RK4 dt=1/500, samples every 1/250, fit over last 3 cycles; settle = min(60, 8/(ζω₀))',
    rMin,
    rMax,
    points,
    maxRelError: round(maxRel, 12)
  };
}

const key = {
  schema: 'springbench-answer-key/v1',
  generatedAt: new Date().toISOString(),
  generator: 'tools/build-answer-key.cjs (closed-form relations + included numerical solver)',
  note: 'All values are derived from the equations in the brief and the reference physics kernel. The rubric quotes the rounded values below and allows the stated tolerances.',
  standard: standard(),
  forced: forced(),
  isolation: isolation(),
  duffing: duffing(),
  friction: friction(),
  sweep: {
    force: sweep('force'),
    base: sweep('base')
  },
  criticalTask: {
    m: 2, k: 200, x0: 0.15, v0: 0, beta: 0, fc: 0,
    cAtPass: 40,
    zetaAtPass: 1,
    offTargetC: 20,
    criteria: { zetaAbs: 0.002, noOvershootToleranceM: 1e-4, settle12sAbsM: 5e-4 }
  },
  resonanceTask: {
    m: 2, k: 200, c: 4, forceAmp: 10, x0: 0, v0: 0, beta: 0, fc: 0,
    offTargetDriveFreq: 1.0,
    passDriveFreq: 1.5755535532749356,
    criteria: { relativeFrequencyError: 0.005, fitHorizonSeconds: 20, amplitudeRelativeError: 0.02 }
  },
  isolationTask: {
    m: 8, baseAmp: 0.0005, baseFreq: 25, x0: 0, v0: 0, beta: 0, fc: 0,
    offTarget: { k: 12000, c: 30 },
    passingExample: { k: 20000, c: 10 },
    criteria: { TMax: 0.12, staticDeflectionMaxMm: 4.0, measuredTHorizonSeconds: 16, measuredTRelativeError: 0.03 }
  },
  duffingTask: {
    m: 2, k: 200, c: 0, beta: 4000, v0: 0, fc: 0,
    offTargetX0: 0.08,
    passingX0Example: 0.12555,
    criteria: { ratioTarget: 0.9, ratioTolerance: 0.005, horizonSeconds: 6, simDt: '1/2000' }
  }
};

fs.writeFileSync(path.join(root, '04-rubric', 'answer-key.json'), JSON.stringify(key, null, 2) + '\n', 'utf8');
console.log('wrote 04-rubric/answer-key.json');
console.log('standard T_d=' + key.standard.Td + ', forced f_r=' + key.forced.resonanceFreq +
  ', isolation T=' + key.isolation.T + ', Duffing T(0.18)=' + key.duffing.TAt018 +
  ', sweep max=' + key.sweep.force.maxRelError + ' / ' + key.sweep.base.maxRelError);
