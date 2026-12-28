#!/usr/bin/env node
/*
 * SpringBench physics / contract regression.
 * No dependencies. Run from the repository root:
 *   node 03-reference-solution/tests/physics.test.cjs
 * Writes 05-verification/physics-results.json.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const P = require('../src/physics.js');
const ROOT = path.resolve(__dirname, '..', '..');
const VERIFY_DIR = path.join(ROOT, '05-verification');

const results = [];
let passed = 0;
let failed = 0;

function check(name, fn) {
  try {
    const detail = fn();
    results.push({ name, pass: true, detail: detail === undefined ? '' : String(detail) });
    passed += 1;
  } catch (err) {
    results.push({ name, pass: false, detail: err && err.message ? err.message : String(err) });
    failed += 1;
  }
}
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
    throw new Error((label || 'value') + ': relative error ' + err + ' > ' + tol + ' (' + actual + ' vs ' + expected + ')');
  }
  return (label || 'value') + ' rel=' + err.toExponential(2);
}

function analyticErrors(p, tEnd, dt, sampleEvery) {
  const sim = P.simulate(p, { tEnd, dt, sampleEvery: sampleEvery || 0.005 });
  let ex = 0;
  let ev = 0;
  for (const s of sim.samples) {
    const a = P.analyticState(p, s.t);
    ex = Math.max(ex, Math.abs(s.x - a.x));
    ev = Math.max(ev, Math.abs(s.v - a.v));
  }
  return { ex, ev, samples: sim.samples.length };
}

function fricSim(dt, tEnd) {
  return P.simulate({ m: 2, k: 200, c: 0.2, fc: 0.6, x0: 0.15, v0: 0, excitation: 'free' },
    { tEnd: tEnd || 40, dt: dt || 1 / 1000, sampleEvery: 0.005 });
}
function lastMovingTime(sim) {
  let last = 0;
  for (const s of sim.samples) if (s.v !== 0) last = s.t;
  return last;
}
function sweepCheck(kind) {
  const p = kind === 'force'
    ? { m: 2, k: 200, c: 4, x0: 0, v0: 0, excitation: 'force', forceAmp: 10, driveFreq: 1.5 }
    : { m: 8, k: 20000, c: 10, x0: 0, v0: 0, excitation: 'base', baseAmp: 0.0005, baseFreq: 25 };
  const nat = P.natural(p);
  const rMin = kind === 'force' ? 0.35 : 0.25;
  const rMax = kind === 'force' ? 2.6 : 3.6;
  const settle = Math.min(60, 8 / (nat.zeta * nat.omega0));
  let maxRel = 0;
  let worst = null;
  let count = 0;
  for (let i = 0; i < 17; i += 1) {
    const r = rMin + (i / 16) * (rMax - rMin);
    const f = r * nat.fn;
    const q = Object.assign({}, p, { x0: 0, v0: 0, integrator: 'rk4', dt: 1 / 500 });
    if (kind === 'force') q.driveFreq = f; else q.baseFreq = f;
    const sim = P.simulate(q, { tEnd: settle + 4 / f, dt: 1 / 500, sampleEvery: 1 / 250 });
    const fit = P.fitHarmonic(sim.samples, 2 * Math.PI * f, 3);
    if (!fit) continue;
    count += 1;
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
    if (err > maxRel) { maxRel = err; worst = { r, value, theory, err }; }
  }
  return { count, maxRel, worst };
}

/* ------------------------------------------------------------------ */
/* Closed-form relations                                              */
/* ------------------------------------------------------------------ */

check('natural: ω₀ = √(k/m) = 10 rad/s at m=2, k=200', () => {
  const n = P.natural({ m: 2, k: 200, c: 2 });
  near(n.omega0, 10, 1e-12, 'ω₀');
  return 'ω₀=10.000000000';
});
check('natural: f₀ = ω₀/2π = 1.591549 Hz', () => {
  const n = P.natural({ m: 2, k: 200, c: 2 });
  near(n.fn, 1.5915494309189535, 1e-12, 'f₀');
  return 'f₀=1.591549431 Hz';
});
check('damping ratio: ζ = c/(2√(mk)) = 0.050000', () => {
  const n = P.natural({ m: 2, k: 200, c: 2 });
  near(n.zeta, 0.05, 1e-12, 'ζ');
  return 'ζ=0.050000000';
});
check('critical damping coefficient c_c = 2√(mk) = 40.00 N·s/m', () => {
  const n = P.natural({ m: 2, k: 200, c: 2 });
  near(n.cCrit, 40, 1e-12, 'c_c');
  return 'c_c=40.000';
});
check('damped frequency/period: T_d = 0.629105 s for ζ=0.05', () => {
  const n = P.natural({ m: 2, k: 200, c: 2 });
  relNear(n.Td, 0.6291054045776003, 1e-12, 'T_d');
  relNear(n.omegaD, 9.98749217771987, 1e-12, 'ω_d');
  return 'T_d=0.629105405 s, ω_d=9.987492178 rad/s';
});
check('quality factor Q = 1/(2ζ) = 10', () => {
  near(P.natural({ m: 2, k: 200, c: 2 }).Q, 10, 1e-12, 'Q');
  return 'Q=10.000';
});
check('regimes: under / critical / over selected at ζ<1, =1, >1', () => {
  ok(P.natural({ m: 2, k: 200, c: 2 }).regime === 'under', 'c=2 should be under');
  ok(P.natural({ m: 2, k: 200, c: 40 }).regime === 'critical', 'c=40 should be critical');
  ok(P.natural({ m: 2, k: 200, c: 80 }).regime === 'over', 'c=80 should be over');
  return 'under/critical/over';
});
check('free analytic satisfies initial conditions x(0)=x₀, v(0)=v₀ in all regimes', () => {
  for (const c of [2, 40, 80]) {
    const p = { m: 2, k: 200, c, x0: 0.12, v0: -0.4, excitation: 'free' };
    const a = P.analyticState(p, 0);
    near(a.x, 0.12, 1e-12, 'x(0)');
    near(a.v, -0.4, 1e-12, 'v(0)');
  }
  return '3 regimes at t=0';
});
check('resonance: ζ=0.1 → f_r=1.575554 Hz, X_max=0.251259 m for F₀=10 N', () => {
  const r = P.resonance({ m: 2, k: 200, c: 4, forceAmp: 10, excitation: 'force' });
  ok(r.exists, 'resonance should exist');
  near(r.freq, 1.5755535532749356, 1e-9, 'f_r');
  near(r.amplitude, 0.251259453814803, 1e-9, 'X_max');
  return 'f_r=1.575553553 Hz, X_max=0.251259454 m';
});
check('resonance disappears for ζ ≥ 1/√2', () => {
  const p = { m: 2, k: 200, c: 40 * Math.SQRT1_2 * 1.0001, forceAmp: 10, excitation: 'force' };
  ok(!P.resonance(p).exists, 'no positive-frequency peak above 0.707');
  return 'ζ=0.7072 → no peak';
});
check('transmissibility at r=√2 is exactly 1 for every damping ratio', () => {
  for (const z of [0, 0.01, 0.1, 0.5, 1.2]) near(P.transmissibilityAtRatio(z, Math.SQRT2), 1, 1e-12, 'T(√2)');
  return 'T(√2)=1 across ζ';
});
check('isolation example: T=0.11308736, X=0.056544 mm, static sag=3.923 mm', () => {
  const t = P.transmissibility({ m: 8, k: 20000, c: 10, baseAmp: 0.0005, baseFreq: 25, excitation: 'base' });
  near(t.T, 0.11308736454579912, 1e-9, 'T');
  near(t.xAmplitude * 1000, 0.05654368227289956, 1e-9, 'X mm');
  near(t.staticDeflection * 1000, 3.92266, 1e-9, 'static mm');
  ok(t.r > Math.SQRT2, 'r should exceed √2');
  return 'T=0.113087, X=0.056544 mm, sag=3.923 mm, r=3.141593';
});
check('isolation region flag r>√2 and T<1 at r=3', () => {
  const t = P.transmissibility({ m: 8, k: 20000, c: 10, baseAmp: 0.0005, baseFreq: 25, excitation: 'base' });
  ok(t.iso, 'r=3.1416 should be in isolation region');
  ok(t.T < 1, 'T should be <1');
  ok(P.transmissibilityAtRatio(0.1, 1.2) > 1, 'r=1.2 should amplify');
  return 'T(3.1416)=0.1131, T(1.2)>1';
});
check('base-excitation phasor has the correct sign at t=0 and quarter period', () => {
  const p = { m: 8, k: 20000, c: 10, baseAmp: 0.0005, baseFreq: 25, excitation: 'base' };
  near(P.externalForceAt(p, 0), p.baseAmp * p.k, 1e-15, 'F(0)');
  const tq = 1 / (4 * p.baseFreq);
  near(P.externalForceAt(p, tq), -p.baseAmp * p.c * 2 * Math.PI * p.baseFreq, 1e-12, 'F(T/4)');
  return 'F(0)=Yk, F(T/4)=−Ycω';
});

/* ------------------------------------------------------------------ */
/* Linear integration                                                    */
/* ------------------------------------------------------------------ */

check('under-damped free response: RK4 matches closed form to 1e-8 over 6 s', () => {
  const p = { m: 2, k: 200, c: 2, x0: 0.15, v0: 0, excitation: 'free' };
  const e = analyticErrors(p, 6, 1 / 1000);
  ok(e.ex < 1e-8 && e.ev < 1e-8, 'errors ' + JSON.stringify(e));
  return 'max |Δx|=' + e.ex.toExponential(2) + ', max |Δv|=' + e.ev.toExponential(2);
});
check('free response with non-zero initial velocity matches closed form', () => {
  const p = { m: 2, k: 200, c: 2, x0: 0.10, v0: -0.6, excitation: 'free' };
  const e = analyticErrors(p, 6, 1 / 1000);
  ok(e.ex < 1e-8 && e.ev < 1e-8, 'errors ' + JSON.stringify(e));
  return 'max |Δx|=' + e.ex.toExponential(2);
});
check('critically damped response matches (C+Dt)e^{-ω₀t}', () => {
  const p = { m: 2, k: 200, c: 40, x0: 0.15, v0: 0, excitation: 'free' };
  const e = analyticErrors(p, 5, 1 / 1000);
  ok(e.ex < 1e-8, 'error ' + e.ex);
  return 'max |Δx|=' + e.ex.toExponential(2);
});
check('over-damped response matches two real exponential roots', () => {
  const p = { m: 2, k: 200, c: 80, x0: 0.15, v0: 0, excitation: 'free' };
  const e = analyticErrors(p, 5, 1 / 1000);
  ok(e.ex < 1e-8, 'error ' + e.ex);
  return 'max |Δx|=' + e.ex.toExponential(2);
});
check('semi-implicit Euler is stable but less accurate than RK4 at the same step', () => {
  const base = { m: 2, k: 200, c: 2, x0: 0.15, v0: 0, excitation: 'free' };
  const rk = analyticErrors(Object.assign({}, base, { integrator: 'rk4' }), 6, 1 / 1000);
  const eu = analyticErrors(Object.assign({}, base, { integrator: 'euler' }), 6, 1 / 1000);
  ok(eu.ex > rk.ex * 100, 'Euler should be clearly worse');
  ok(eu.ex < 0.002, 'Euler should remain stable and bounded');
  return 'RK4 ' + rk.ex.toExponential(2) + ' vs Euler ' + eu.ex.toExponential(2);
});
check('time-step refinement reduces Euler error by about half', () => {
  const base = { m: 2, k: 200, c: 2, x0: 0.15, v0: 0, excitation: 'free', integrator: 'euler' };
  const e1 = analyticErrors(base, 6, 1 / 1000).ex;
  const e2 = analyticErrors(base, 6, 1 / 2000).ex;
  const ratio = e1 / e2;
  ok(ratio > 1.7 && ratio < 2.4, 'error ratio ' + ratio);
  return 'error ratio 1/1000→1/2000 = ' + ratio.toFixed(3);
});
check('measured period of the standard preset matches T_d to 1e-3 s', () => {
  const p = { m: 2, k: 200, c: 2, x0: 0.15, v0: 0, excitation: 'free' };
  const sim = P.simulate(p, { tEnd: 6, dt: 1 / 1000, sampleEvery: 0.005 });
  const per = P.measurePeriod(sim.samples, { fromT: 1 });
  near(per.period, 0.6291054, 1e-3, 'T_meas');
  return 'T_meas=' + per.period.toFixed(6) + ' s';
});
check('log-decrement measurement recovers ζ=0.0500 within 1e-3', () => {
  const p = { m: 2, k: 200, c: 2, x0: 0.15, v0: 0, excitation: 'free' };
  const sim = P.simulate(p, { tEnd: 8, dt: 1 / 1000, sampleEvery: 0.005 });
  const dec = P.measureLogDecrement(sim.samples, { fromT: 1 });
  near(dec.zeta, 0.05, 1e-3, 'ζ_meas');
  near(dec.delta, 0.314553, 2e-3, 'δ');
  return 'ζ_meas=' + dec.zeta.toFixed(5) + ', δ=' + dec.delta.toFixed(5);
});
check('force-excited transient+steady response matches full analytic solution', () => {
  const p = { m: 2, k: 200, c: 4, x0: 0, v0: 0, excitation: 'force', forceAmp: 10, driveFreq: 1.0 };
  const e = analyticErrors(p, 8, 1 / 1000);
  ok(e.ex < 1e-7 && e.ev < 1e-7, 'errors ' + JSON.stringify(e));
  return 'max |Δx|=' + e.ex.toExponential(2) + ', max |Δv|=' + e.ev.toExponential(2);
});
check('forced steady-state fit at resonance: amplitude 0.251259 m', () => {
  const p = { m: 2, k: 200, c: 4, x0: 0, v0: 0, excitation: 'force', forceAmp: 10, driveFreq: 1.5755 };
  const sim = P.simulate(p, { tEnd: 20, dt: 1 / 1000, sampleEvery: 1 / 1000 });
  const fit = P.fitHarmonic(sim.samples, 2 * Math.PI * p.driveFreq, 3);
  const theory = P.steadyState(p).amplitude;
  relNear(fit.amplitude, theory, 1e-3, 'amplitude');
  near(fit.amplitude, 0.2512594, 5e-4, 'amp');
  return 'fit=' + fit.amplitude.toFixed(6) + ' m, theory=' + theory.toFixed(6) + ' m';
});
check('forced phase lag at resonance is 84.21° and matches fit', () => {
  const p = { m: 2, k: 200, c: 4, x0: 0, v0: 0, excitation: 'force', forceAmp: 10, driveFreq: 1.5755 };
  const sim = P.simulate(p, { tEnd: 20, dt: 1 / 1000, sampleEvery: 1 / 1000 });
  const fit = P.fitHarmonic(sim.samples, 2 * Math.PI * p.driveFreq, 3);
  const theory = P.steadyState(p).phase;
  near(fit.phase, theory, 5e-3, 'phase');
  near(theory * 180 / Math.PI, 84.2125, 0.01, 'phase deg');
  return 'φ=' + (theory * 180 / Math.PI).toFixed(4) + '°';
});
check('forcing an exact resonant frequency shows linear growth at ζ=0 and no NaN', () => {
  const p = { m: 2, k: 200, c: 0, x0: 0, v0: 0, excitation: 'force', forceAmp: 1, driveFreq: 1.5915494309189535 };
  const sim = P.simulate(p, { tEnd: 8, dt: 1 / 1000, sampleEvery: 0.01 });
  let maxAbs = 0;
  for (const s of sim.samples) {
    ok(Number.isFinite(s.x) && Number.isFinite(s.v), 'non-finite state');
    maxAbs = Math.max(maxAbs, Math.abs(s.x));
  }
  ok(maxAbs > 0.05, 'undamped resonance should grow');
  return 'bounded growth to |x|=' + maxAbs.toFixed(4) + ' m in 8 s';
});
check('base-excitation transient+steady response matches full analytic solution', () => {
  const p = { m: 8, k: 20000, c: 10, x0: 0, v0: 0, excitation: 'base', baseAmp: 0.0005, baseFreq: 25 };
  const e = analyticErrors(p, 4, 1 / 1000);
  ok(e.ex < 1e-7 && e.ev < 1e-7, 'errors ' + JSON.stringify(e));
  return 'max |Δx|=' + e.ex.toExponential(2);
});
check('base-excitation simulation measures T=0.113087 vs theory 0.113087', () => {
  const p = { m: 8, k: 20000, c: 10, x0: 0, v0: 0, excitation: 'base', baseAmp: 0.0005, baseFreq: 25 };
  const sim = P.simulate(p, { tEnd: 16, dt: 1 / 1000, sampleEvery: 1 / 1000 });
  const fit = P.fitHarmonic(sim.samples, 2 * Math.PI * 25, 3);
  const measured = fit.amplitude / p.baseAmp;
  relNear(measured, P.transmissibility(p).T, 1e-3, 'T_meas');
  return 'T_meas=' + measured.toFixed(6);
});
check('settling time for ζ=0.1 is 8 s and for ζ=0.0125 is 12.8 s', () => {
  near(P.settleTime({ m: 2, k: 200, c: 4, excitation: 'force', driveFreq: 1.5 }), 8, 1e-12, 'settle ζ=.1');
  near(P.settleTime({ m: 8, k: 20000, c: 10, excitation: 'base', baseFreq: 25 }), 12.8, 1e-12, 'settle ζ=.0125');
  return '8.00 s / 12.80 s';
});
check('numerical sweep over 17 r points: max relative deviation <0.5% (force)', () => {
  const r = sweepCheck('force');
  ok(r.count === 17, 'expected 17 points, got ' + r.count);
  ok(r.maxRel < 0.005, 'max relative error ' + r.maxRel);
  return '17/17, max rel error ' + (r.maxRel * 100).toFixed(4) + '% at r=' + r.worst.r;
});
check('numerical sweep over 17 r points: max relative deviation <0.5% (base)', () => {
  const r = sweepCheck('base');
  ok(r.count === 17, 'expected 17 points, got ' + r.count);
  ok(r.maxRel < 0.005, 'max relative error ' + r.maxRel);
  return '17/17, max rel error ' + (r.maxRel * 100).toFixed(4) + '% at r=' + r.worst.r;
});

/* ------------------------------------------------------------------ */
/* Duffing hardening spring                                           */
/* ------------------------------------------------------------------ */

check('Duffing period from elliptic integral matches RK4 at A=0.05…0.25', () => {
  const p0 = { m: 2, k: 200, c: 0, v0: 0, beta: 4000, excitation: 'free' };
  const lines = [];
  for (const A of [0.05, 0.1, 0.18, 0.25]) {
    const p = Object.assign({}, p0, { x0: A });
    const sim = P.simulate(p, { tEnd: 6, dt: 1 / 2000, sampleEvery: 1 / 2000 });
    const per = P.measurePeriod(sim.samples, { fromT: 1 });
    const theory = P.duffingPeriod(p, A);
    const rel = Math.abs(per.period / theory - 1);
    ok(rel < 1e-4, 'A=' + A + ' rel error ' + rel);
    lines.push(A + ' m → ' + theory.toFixed(6) + ' s');
  }
  return lines.join('; ');
});
check('Duffing period decreases with amplitude (hardening)', () => {
  const p = { m: 2, k: 200, beta: 4000 };
  const T = [0.05, 0.1, 0.18, 0.25].map((A) => P.duffingPeriod(p, A));
  for (let i = 1; i < T.length; i += 1) ok(T[i] < T[i - 1], 'T should decrease');
  return T.map((v) => v.toFixed(4)).join(' > ');
});
check('Duffing amplitude recovered from energy is the inverse of E(A)', () => {
  const p = { m: 2, k: 200, beta: 4000 };
  for (const A of [0.03, 0.12555, 0.2]) {
    const E = P.energy(p, { x: A, v: 0 });
    near(P.duffingAmplitude(p, E), A, 1e-12, 'A from E');
    const E2 = P.energy(p, { x: 0, v: Math.sqrt(2 * E / p.m) });
    near(P.duffingAmplitude(p, E2), A, 1e-12, 'A from E (v)');
  }
  return '3 amplitudes round-trip';
});
check('x₀=0.12555 m is the 0.900·T₀ working point of task #4', () => {
  const p = { m: 2, k: 200, c: 0, beta: 4000, v0: 0, excitation: 'free' };
  const T0 = 2 * Math.PI * Math.sqrt(p.m / p.k);
  const ratio = P.duffingPeriod(p, 0.12555) / T0;
  ok(Math.abs(ratio - 0.9) < 5e-4, 'ratio ' + ratio);
  return 'T(0.12555)=' + P.duffingPeriod(p, 0.12555).toFixed(6) + ' s, T/T₀=' + ratio.toFixed(5);
});
check('conservative Duffing energy is preserved over 60 s', () => {
  const p = { m: 2, k: 200, c: 0, beta: 4000, x0: 0.18, v0: 0, excitation: 'free' };
  let st = { x: 0.18, v: 0, t: 0 };
  const E0 = P.energy(p, st);
  let maxDrift = 0;
  for (let i = 0; i < 120000; i += 1) {
    st = P.step(st, p, 1 / 2000);
    maxDrift = Math.max(maxDrift, Math.abs(P.energy(p, st) - E0) / E0);
  }
  ok(maxDrift < 1e-8, 'relative drift ' + maxDrift);
  return 'max relative energy drift ' + maxDrift.toExponential(2);
});
check('forced Duffing: energy balance ΔE = W_drive − W_damping to 1e-5', () => {
  const p = { m: 2, k: 200, c: 2, beta: 4000, x0: 0.1, v0: 0, excitation: 'force', forceAmp: 10, driveFreq: 1.5 };
  const dt = 1 / 2000;
  let st = { x: p.x0, v: p.v0, t: 0 };
  const E0 = P.energy(p, st);
  let Wd = 0;
  let Wc = 0;
  let prev = st;
  for (let i = 0; i < 40000; i += 1) {
    const next = P.step(st, p, dt);
    Wd += 0.5 * (P.externalForceAt(p, prev.t) * prev.v + P.externalForceAt(p, next.t) * next.v) * dt;
    Wc += 0.5 * (p.c * prev.v * prev.v + p.c * next.v * next.v) * dt;
    st = next;
    prev = next;
  }
  const E1 = P.energy(p, st);
  const residual = Math.abs(E1 - E0 - Wd + Wc) / Math.abs(E0);
  ok(residual < 1e-5, 'relative residual ' + residual);
  return 'E: ' + E0.toFixed(4) + '→' + E1.toFixed(4) + ' J, drive ' + Wd.toFixed(4) +
    ', damping ' + Wc.toFixed(4) + ', rel residual ' + residual.toExponential(2);
});

/* ------------------------------------------------------------------ */
/* Coulomb dry friction                                               */
/* ------------------------------------------------------------------ */

check('Coulomb friction model stops exactly and stays inside |x|≤f_c/k', () => {
  const sim = fricSim(1 / 1000, 40);
  near(sim.state.v, 0, 0, 'final v');
  ok(Math.abs(sim.state.x) <= 0.6 / 200 + 1e-9, 'outside band: ' + sim.state.x);
  ok(Math.abs(sim.state.x) < 0.003, 'not fully at rest');
  return 'x_final=' + sim.state.x.toFixed(6) + ' m, |x|≤0.003 m';
});
check('Coulomb friction stops within 8 s (permanent stick at ~6.6 s)', () => {
  const sim = fricSim(1 / 1000, 40);
  const tStop = lastMovingTime(sim);
  ok(tStop > 3 && tStop < 8, 'stop time ' + tStop);
  return 'last non-zero velocity at t=' + tStop.toFixed(3) + ' s';
});
check('dry friction dissipates nearly all energy (initial 2.25 J → <1e-3 J)', () => {
  const p = { m: 2, k: 200, c: 0.2, fc: 0.6, x0: 0.15, v0: 0, excitation: 'free' };
  const sim = fricSim(1 / 1000, 40);
  const E = P.energy(p, sim.state);
  ok(E < 1e-3, 'final energy ' + E);
  return 'E_final=' + E.toExponential(2) + ' J';
});
check('Coulomb rest state has no numerical creep (t=40 s vs t=60 s)', () => {
  const a = fricSim(1 / 1000, 40);
  const b = fricSim(1 / 1000, 60);
  ok(Math.abs(a.state.x - b.state.x) < 1e-12 && b.state.v === 0, 'creep detected');
  return 'x(40)=x(60)=' + a.state.x.toFixed(6) + ' m';
});
check('friction time step refinement changes stop position by <0.1 mm', () => {
  const a = fricSim(1 / 1000, 40);
  const b = fricSim(1 / 4000, 40);
  const diff = Math.abs(a.state.x - b.state.x);
  ok(diff < 1e-4, 'difference ' + diff);
  return 'Δx=' + diff.toExponential(2) + ' m, Δt_stop=' +
    (lastMovingTime(b) - lastMovingTime(a)).toFixed(3) + ' s';
});
check('first half-cycle amplitude loss is about 2f_c/k plus viscous loss', () => {
  const withFriction = P.extrema(fricSim(1 / 1000, 40).samples, {});
  const firstMin = withFriction.find((e) => e.kind === 'min');
  ok(firstMin, 'no first minimum');
  const loss = 0.15 - Math.abs(firstMin.x);
  ok(loss > 0.007 && loss < 0.011, 'loss ' + loss);
  return 'A₀→|A₁|=' + loss.toFixed(5) + ' m (2f_c/k=0.006 m)';
});
check('with f_c=0 the same system still oscillates at 40 s', () => {
  const p = { m: 2, k: 200, c: 0.2, fc: 0, x0: 0.15, v0: 0, excitation: 'free' };
  const sim = P.simulate(p, { tEnd: 40, dt: 1 / 1000, sampleEvery: 0.01 });
  ok(Math.abs(sim.state.v) > 1e-6 || Math.abs(sim.state.x) > 1e-5, 'should still be moving');
  return 'v(40)=' + sim.state.v.toExponential(2) + ' m/s (residual free oscillation)';
});

/* ------------------------------------------------------------------ */
/* Sampling, determinism and robustness                               */
/* ------------------------------------------------------------------ */

check('simulate is deterministic for repeated identical runs', () => {
  const p = { m: 2, k: 200, c: 2, x0: 0.15, v0: 0, excitation: 'free' };
  const a = P.simulate(p, { tEnd: 3, dt: 1 / 1000, sampleEvery: 0.005 });
  const b = P.simulate(p, { tEnd: 3, dt: 1 / 1000, sampleEvery: 0.005 });
  ok(a.samples.length === b.samples.length, 'length mismatch');
  for (let i = 0; i < a.samples.length; i += 1) {
    ok(a.samples[i].t === b.samples[i].t && a.samples[i].x === b.samples[i].x, 'mismatch at ' + i);
  }
  return a.samples.length + ' identical samples';
});
check('sampling emits t=0 and 5 ms samples (201 points for 1 s)', () => {
  const p = { m: 2, k: 200, c: 2, x0: 0.15, v0: 0, excitation: 'free' };
  const sim = P.simulate(p, { tEnd: 1, dt: 1 / 1000, sampleEvery: 0.005 });
  ok(sim.samples.length === 201, 'expected 201, got ' + sim.samples.length);
  near(sim.samples[1].t, 0.005, 1e-12, 't[1]');
  near(sim.samples[200].t, 1.0, 1e-12, 't[last]');
  return '201 samples, 5 ms spacing';
});
check('sample period does not have to divide dt (samples use actual state time)', () => {
  const p = { m: 2, k: 200, c: 2, x0: 0.15, v0: 0, excitation: 'free' };
  const sim = P.simulate(p, { tEnd: 0.1, dt: 1 / 1000, sampleEvery: 0.003 });
  for (const s of sim.samples) {
    ok(Math.abs(s.t / 0.003 - Math.round(s.t / 0.003)) < 1e-9, 'sample time ' + s.t);
  }
  ok(sim.samples.length >= 33, 'too few samples');
  return sim.samples.length + ' aligned samples';
});
check('measurePeriod / fitHarmonic return null-like results when data are insufficient', () => {
  const short = P.simulate({ m: 2, k: 200, c: 2, x0: 0.15, v0: 0, excitation: 'free' },
    { tEnd: 0.1, dt: 1 / 1000, sampleEvery: 0.005 });
  ok(P.measurePeriod(short.samples).period === null, 'period should be null');
  ok(P.fitHarmonic(short.samples, 2 * Math.PI * 1.59, 3) === null, 'fit should be null');
  return 'insufficient data handled';
});
check('extreme parameter set stays finite over 2 s (no NaN/Infinity)', () => {
  const p = { m: 0.5, k: 30000, c: 0, beta: 8000, x0: 0.02, v0: 1, excitation: 'free', dt: 1 / 4000 };
  const sim = P.simulate(p, { tEnd: 2, dt: 1 / 4000, sampleEvery: 0.002 });
  for (const s of sim.samples) {
    ok(Number.isFinite(s.x) && Number.isFinite(s.v), 'non-finite');
  }
  return sim.samples.length + ' finite samples';
});
check('energy is conserved for a smooth forced nonlinear case at tiny step', () => {
  const p = { m: 2, k: 200, c: 0, beta: 4000, x0: 0.1, v0: 0, excitation: 'force', forceAmp: 5, driveFreq: 1.2, dt: 1 / 4000 };
  let st = { x: p.x0, v: p.v0, t: 0 };
  let W = 0;
  let prev = st;
  const E0 = P.energy(p, st);
  let maxResid = 0;
  for (let i = 0; i < 8000; i += 1) {
    const next = P.step(st, p, 1 / 4000);
    W += 0.5 * (P.externalForceAt(p, prev.t) * prev.v + P.externalForceAt(p, next.t) * next.v) * (1 / 4000);
    st = next;
    prev = next;
    maxResid = Math.max(maxResid, Math.abs(P.energy(p, st) - E0 - W) / Math.abs(E0));
  }
  ok(maxResid < 1e-6, 'work-energy residual ' + maxResid);
  return 'max work-energy residual ' + maxResid.toExponential(2);
});
check('status() reports finite acceleration, energy and base displacement', () => {
  const p = { m: 8, k: 20000, c: 10, x0: 0, v0: 0, excitation: 'base', baseAmp: 0.0005, baseFreq: 25 };
  const st = P.status({ x: 0, v: 0, t: 1 }, p);
  ok(Number.isFinite(st.acceleration) && Number.isFinite(st.energy) && Number.isFinite(st.base), 'non-finite');
  return 'a=' + st.acceleration.toFixed(3) + ' m/s², E=' + st.energy.toFixed(3) + ' J';
});

/* ------------------------------------------------------------------ */
/* Data / scenario contract                                           */
/* ------------------------------------------------------------------ */

function loadData() {
  const sandbox = { window: {} };
  const source = fs.readFileSync(path.join(ROOT, '03-reference-solution', 'src', 'data.js'), 'utf8');
  vm.runInNewContext(source, sandbox, { filename: 'data.js' });
  return sandbox.window.SpringData;
}
const SD = loadData();
const SCENARIO = JSON.parse(fs.readFileSync(path.join(ROOT, '02-inputs', 'lab-scenario.json'), 'utf8'));

check('data.js exports version 1.0.0, 7 presets, 4 tasks and 11 parameters', () => {
  ok(SD.VERSION === '1.0.0', 'version');
  ok(SD.PRESETS.length === 7, 'presets=' + SD.PRESETS.length);
  ok(SD.TASKS.length === 4, 'tasks=' + SD.TASKS.length);
  ok(SD.PARAMS.length === 11, 'params=' + SD.PARAMS.length);
  return SD.PRESETS.length + ' presets, ' + SD.TASKS.length + ' tasks, ' + SD.PARAMS.length + ' params';
});
check('preset/task/parameter/readout identifiers are unique', () => {
  const all = [];
  for (const p of SD.PRESETS) all.push('preset:' + p.id);
  for (const t of SD.TASKS) all.push('task:' + t.id);
  for (const p of SD.PARAMS) all.push('param:' + p.id);
  for (const group of Object.keys(SD.READOUTS)) {
    for (const r of SD.READOUTS[group]) all.push('readout:' + group + ':' + r.id);
  }
  ok(new Set(all).size === all.length, 'duplicate id');
  const ids = SD.READOUTS.common.map((r) => r.id);
  for (const kind of ['free', 'forced', 'isolation']) {
    const allIds = ids.concat(SD.READOUTS[kind].map((r) => r.id));
    ok(new Set(allIds).size === allIds.length, 'duplicate readout in ' + kind);
  }
  return SD.PRESETS.length + '+' + SD.TASKS.length + '+' + SD.PARAMS.length + ' ids unique';
});
check('lab-scenario.json matches data.js scenario and task targets', () => {
  ok(SD.SCENARIO.equipment.massKg === SCENARIO.equipment.massKg, 'mass');
  ok(SD.SCENARIO.equipment.staticDeflectionLimitMm === SCENARIO.equipment.staticDeflectionLimitMm, 'sag limit');
  ok(SD.SCENARIO.floorDisturbance.frequencyHz === SCENARIO.floorDisturbance.frequencyHz, 'frequency');
  ok(SD.SCENARIO.floorDisturbance.amplitudeMm === SCENARIO.floorDisturbance.amplitudeMm, 'amplitude');
  ok(SD.SCENARIO.floorDisturbance.targetTransmissibility === SCENARIO.floorDisturbance.targetTransmissibility, 'target');
  const task = SD.TASKS.find((t) => t.id === SCENARIO.isolationTask.id);
  ok(!!task, 'isolation task missing');
  for (const key of Object.keys(SCENARIO.isolationTask.fixed)) {
    ok(Math.abs(task.setup[key] - SCENARIO.isolationTask.fixed[key]) < 1e-12, 'task setup ' + key);
  }
  return '8 shared fields';
});
check('reference presets match the stated scenario defaults and pass their target', () => {
  const iso = SD.PRESETS.find((p) => p.id === 'isolation');
  ok(iso && iso.params.m === 8 && iso.params.baseFreq === 25 && iso.params.baseAmp === 0.0005, 'isolation preset');
  const tr = P.transmissibility(Object.assign({ excitation: 'base' }, iso.params));
  ok(tr.T <= 0.12, 'T target failed: ' + tr.T);
  ok(tr.staticDeflection * 1000 <= 4.0, 'sag target failed');
  const res = SD.PRESETS.find((p) => p.id === 'resonance');
  const rp = Object.assign({ excitation: 'force' }, res.params);
  ok(Math.abs(rp.driveFreq - P.resonance(rp).freq) / P.resonance(rp).freq < 0.005, 'preset not at resonance');
  const std = SD.PRESETS.find((p) => p.id === 'standard');
  ok(std.params.m === 2 && std.params.k === 200 && std.params.c === 2, 'standard preset');
  return 'isolation T=' + tr.T.toFixed(4) + ', resonance f=' + rp.driveFreq + ' Hz';
});
check('task setups are disjoint from their passing targets where intended', () => {
  const isoTask = SD.TASKS.find((t) => t.id === 't-isolation');
  const p = Object.assign({ excitation: 'base' }, isoTask.setup);
  const tr = P.transmissibility(p);
  ok(tr.T > 0.12 || tr.staticDeflection * 1000 > 4.0, 'isolation task should start off-target');
  const duff = SD.TASKS.find((t) => t.id === 't-duffing');
  const ratio0 = P.duffingPeriod(duff.setup, duff.setup.x0) / P.natural(duff.setup).T0;
  ok(Math.abs(ratio0 - 0.9) > 0.01, 'Duffing task should start off-target');
  const crit = SD.TASKS.find((t) => t.id === 't-critical');
  ok(Math.abs(P.natural(crit.setup).zeta - 1) > 0.2, 'critical task should start off-target');
  return 'all three start off-target';
});
check('task lock lists only existing parameter/integrator/dt ids and leave one adjustable control', () => {
  const valid = SD.PARAMS.map((p) => p.id).concat(['integrator', 'dt']);
  for (const task of SD.TASKS) {
    for (const id of task.lock) ok(valid.indexOf(id) >= 0, 'unknown lock id ' + id);
    const adjustable = valid.filter((id) => task.lock.indexOf(id) < 0);
    ok(adjustable.length >= 1, task.id + ' has no adjustable control');
  }
  return '4 lock lists valid';
});
check('parameter views cover exactly the three simulation kinds', () => {
  for (const def of SD.PARAMS) {
    for (const v of def.views) ok(['free', 'forced', 'isolation'].indexOf(v) >= 0, 'bad view ' + v);
    ok(def.views.length >= 1, 'no view for ' + def.id);
  }
  return SD.PARAMS.length + ' parameter visibility specs';
});
check('physics defaults and data defaults agree on the shared keys', () => {
  for (const key of Object.keys(P.DEFAULTS)) {
    ok(Object.prototype.hasOwnProperty.call(SD.BASE_DEFAULTS, key), 'missing key ' + key);
    ok(P.DEFAULTS[key] === SD.BASE_DEFAULTS[key], 'mismatch ' + key + ': ' + P.DEFAULTS[key] + ' vs ' + SD.BASE_DEFAULTS[key]);
  }
  return Object.keys(P.DEFAULTS).length + ' shared defaults';
});

/* ------------------------------------------------------------------ */

const report = {
  suite: 'springbench-physics',
  timestamp: new Date().toISOString(),
  node: process.version,
  total: results.length,
  passed,
  failed,
  results
};
fs.mkdirSync(VERIFY_DIR, { recursive: true });
fs.writeFileSync(path.join(VERIFY_DIR, 'physics-results.json'), JSON.stringify(report, null, 2) + '\n', 'utf8');

console.log('SpringBench physics checks: ' + passed + ' / ' + results.length + ' passed');
if (failed) {
  console.error('FAILED:');
  for (const r of results) if (!r.pass) console.error(' - ' + r.name + ' -> ' + r.detail);
  process.exitCode = 1;
}
