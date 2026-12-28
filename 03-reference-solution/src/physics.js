/*!
 * SpringBench physics core — spring oscillator, forced response, base isolation,
 * Duffing hardening spring and Coulomb dry friction.
 *
 * Original implementation written for this task package. No third-party code.
 * Runs as a classic browser script (window.SpringPhysics) and as CommonJS.
 *
 * Conventions
 *   x  : mass displacement from the static equilibrium, metres (absolute
 *        displacement for the base-excitation case)
 *   v  : velocity, m/s
 *   t  : time, s
 *   base excitation y(t) = baseAmp * cos(2*pi*baseFreq*t)
 *   forcing phasor uses Re[Fhat * exp(i*omega*t)]
 *   linear analytic solutions are valid only for beta = 0 and fc = 0
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SpringPhysics = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const TAU = Math.PI * 2;
  const G = 9.80665;

  const DEFAULTS = {
    m: 2,
    k: 200,
    c: 2,
    x0: 0.15,
    v0: 0,
    beta: 0,
    fc: 0,
    excitation: 'free', // 'free' | 'force' | 'base'
    forceAmp: 0,
    driveFreq: 1.5755,
    baseAmp: 0.0005,
    baseFreq: 25,
    integrator: 'rk4', // 'rk4' | 'euler' (ignored while fc > 0)
    dt: 1 / 1000
  };

  function normalizeParams(input) {
    const p = Object.assign({}, DEFAULTS, input || {});
    const numeric = ['m', 'k', 'c', 'x0', 'v0', 'beta', 'fc', 'forceAmp',
      'driveFreq', 'baseAmp', 'baseFreq', 'dt'];
    for (const key of numeric) {
      const value = Number(p[key]);
      p[key] = Number.isFinite(value) ? value : DEFAULTS[key];
    }
    if (!(p.m > 0)) p.m = DEFAULTS.m;
    if (!(p.k > 0)) p.k = DEFAULTS.k;
    if (p.c < 0) p.c = 0;
    if (p.beta < 0) p.beta = 0;
    if (p.fc < 0) p.fc = 0;
    if (p.forceAmp < 0) p.forceAmp = 0;
    if (p.baseAmp < 0) p.baseAmp = 0;
    if (!(p.dt > 0)) p.dt = DEFAULTS.dt;
    if (p.excitation !== 'force' && p.excitation !== 'base') p.excitation = 'free';
    if (p.integrator !== 'euler') p.integrator = 'rk4';
    return p;
  }

  /* ------------------------------------------------------------------ */
  /* Closed-form relations                                              */
  /* ------------------------------------------------------------------ */

  function natural(pIn) {
    const p = normalizeParams(pIn);
    const omega0 = Math.sqrt(p.k / p.m);
    const zeta = p.c / (2 * Math.sqrt(p.m * p.k));
    const cCrit = 2 * Math.sqrt(p.m * p.k);
    let regime = 'under';
    if (Math.abs(zeta - 1) <= 1e-9) regime = 'critical';
    else if (zeta > 1) regime = 'over';
    const under = zeta < 1;
    const omegaD = under ? omega0 * Math.sqrt(1 - zeta * zeta) : null;
    const fd = under ? omegaD / TAU : null;
    const Td = under ? 1 / fd : null;
    return {
      omega0,
      fn: omega0 / TAU,
      zeta,
      cCrit,
      regime,
      under,
      omegaD,
      fd,
      Td,
      T0: TAU / omega0,
      Q: zeta === 0 ? Infinity : 1 / (2 * zeta),
      criticalC: cCrit
    };
  }

  function forcingPhasor(pIn) {
    const p = normalizeParams(pIn);
    if (p.excitation === 'force') {
      return { re: p.forceAmp, im: 0, omega: TAU * p.driveFreq };
    }
    if (p.excitation === 'base') {
      const omega = TAU * p.baseFreq;
      // m*x'' + c*x' + k*x = c*y' + k*y, y = Y cos(omega t)
      return { re: p.baseAmp * p.k, im: p.baseAmp * p.c * omega, omega };
    }
    return { re: 0, im: 0, omega: 0 };
  }

  function externalForceAt(pIn, t) {
    const p = normalizeParams(pIn);
    if (p.excitation === 'force') {
      return p.forceAmp * Math.cos(TAU * p.driveFreq * t);
    }
    if (p.excitation === 'base') {
      const w = TAU * p.baseFreq;
      return p.baseAmp * (p.k * Math.cos(w * t) - p.c * w * Math.sin(w * t));
    }
    return 0;
  }

  function baseDisplacementAt(pIn, t) {
    const p = normalizeParams(pIn);
    if (p.excitation !== 'base') return 0;
    return p.baseAmp * Math.cos(TAU * p.baseFreq * t);
  }

  function acceleration(pIn, x, v, t) {
    const p = normalizeParams(pIn);
    return (externalForceAt(p, t) - p.c * v - p.k * x - p.beta * x * x * x) / p.m;
  }

  function energy(pIn, state) {
    const p = normalizeParams(pIn);
    const x = state.x;
    return 0.5 * p.m * state.v * state.v + 0.5 * p.k * x * x + 0.25 * p.beta * x * x * x * x;
  }

  /* ------------------------------------------------------------------ */
  /* Time integration                                                    */
  /* ------------------------------------------------------------------ */

  function stepRK4(state, p, h) {
    const t = state.t;
    const x = state.x;
    const v = state.v;
    const k1x = v;
    const k1v = acceleration(p, x, v, t);

    const x2 = x + 0.5 * h * k1x;
    const v2 = v + 0.5 * h * k1v;
    const k2x = v2;
    const k2v = acceleration(p, x2, v2, t + 0.5 * h);

    const x3 = x + 0.5 * h * k2x;
    const v3 = v + 0.5 * h * k2v;
    const k3x = v3;
    const k3v = acceleration(p, x3, v3, t + 0.5 * h);

    const x4 = x + h * k3x;
    const v4 = v + h * k3v;
    const k4x = v4;
    const k4v = acceleration(p, x4, v4, t + h);

    return {
      x: x + (h / 6) * (k1x + 2 * k2x + 2 * k3x + k4x),
      v: v + (h / 6) * (k1v + 2 * k2v + 2 * k3v + k4v),
      t: t + h
    };
  }

  function stepEuler(state, p, h) {
    const a = acceleration(p, state.x, state.v, state.t);
    const v = state.v + a * h;
    const x = state.x + v * h;
    return { x, v, t: state.t + h };
  }

  /**
   * Non-smooth Coulomb friction: semi-implicit Euler with a clamped friction
   * impulse. The friction impulse stops the mass when |F_applied| <= fc;
   * otherwise the residual force accelerates it again. This is the standard
   * time-stepping treatment for a dry-friction oscillator and is deliberately
   * different from the smooth RK4 path. The `integrator` option is ignored
   * while fc > 0.
   */
  function stepFriction(state, p, h) {
    const t = state.t;
    const fApplied = externalForceAt(p, t) - p.k * state.x - p.beta * state.x ** 3;
    const fDrag = p.c * state.v;
    const trial = state.v + ((fApplied - fDrag) / p.m) * h;
    const dvF = (p.fc * h) / p.m;
    let vNew = trial;

    if (Math.abs(trial) <= dvF) {
      if (Math.abs(fApplied) <= p.fc) {
        vNew = 0;
      } else {
        const residual = fApplied - Math.sign(fApplied) * p.fc;
        vNew = (residual / p.m) * h;
      }
    } else {
      vNew = trial - Math.sign(trial) * dvF;
    }

    // Never overshoot through zero within one step while friction is present.
    if (state.v > 0 && vNew < 0) vNew = 0;
    if (state.v < 0 && vNew > 0) vNew = 0;
    if (state.v === 0 && Math.abs(fApplied) <= p.fc) vNew = 0;

    return { x: state.x + vNew * h, v: vNew, t: t + h };
  }

  function step(state, pIn, h) {
    const p = normalizeParams(pIn);
    if (!(h > 0)) return Object.assign({}, state);
    if (p.fc > 0) return stepFriction(state, p, h);
    if (p.integrator === 'euler') return stepEuler(state, p, h);
    return stepRK4(state, p, h);
  }

  /**
   * Simulate from the initial conditions.
   * options: { tEnd, dt, sampleEvery }
   * Returns { state, samples } where samples is [] unless sampleEvery > 0.
   */
  function simulate(pIn, options) {
    const p = normalizeParams(pIn);
    const opts = options || {};
    const tEnd = opts.tEnd === undefined ? 10 : Number(opts.tEnd);
    const dt = opts.dt === undefined ? p.dt : Number(opts.dt);
    const sampleEvery = opts.sampleEvery === undefined ? 0 : Number(opts.sampleEvery);
    let state = { x: p.x0, v: p.v0, t: 0 };
    const samples = [];
    if (sampleEvery > 0) samples.push({ t: 0, x: state.x, v: state.v });
    let lastSampleT = 0;
    const maxSteps = opts.maxSteps === undefined ? 4000000 : opts.maxSteps;
    let steps = 0;
    while (state.t < tEnd - 1e-12 && steps < maxSteps) {
      const h = Math.min(dt, tEnd - state.t);
      state = step(state, p, h);
      steps += 1;
      if (sampleEvery > 0 && state.t - lastSampleT >= sampleEvery - 1e-12) {
        samples.push({ t: state.t, x: state.x, v: state.v });
        lastSampleT = state.t;
      }
    }
    return { state, samples, steps };
  }

  /* ------------------------------------------------------------------ */
  /* Analytic solutions (linear, beta = 0, fc = 0)                       */
  /* ------------------------------------------------------------------ */

  function homogeneousState(p, xh0, vh0, t) {
    const nat = natural(p);
    const w0 = nat.omega0;
    const z = nat.zeta;
    if (z < 1 - 1e-9) {
      const wd = w0 * Math.sqrt(1 - z * z);
      const C = xh0;
      const D = (vh0 + z * w0 * xh0) / wd;
      const e = Math.exp(-z * w0 * t);
      const cos = Math.cos(wd * t);
      const sin = Math.sin(wd * t);
      return {
        x: e * (C * cos + D * sin),
        v: e * (-z * w0 * (C * cos + D * sin) + (-C * wd * sin + D * wd * cos))
      };
    }
    if (Math.abs(z - 1) <= 1e-9) {
      const C = xh0;
      const D = vh0 + w0 * xh0;
      const e = Math.exp(-w0 * t);
      return {
        x: e * (C + D * t),
        v: e * (D - w0 * (C + D * t))
      };
    }
    const s = w0 * Math.sqrt(z * z - 1);
    const r1 = -z * w0 + s;
    const r2 = -z * w0 - s;
    const C1 = (vh0 - r2 * xh0) / (r1 - r2);
    const C2 = xh0 - C1;
    const e1 = Math.exp(r1 * t);
    const e2 = Math.exp(r2 * t);
    return {
      x: C1 * e1 + C2 * e2,
      v: C1 * r1 * e1 + C2 * r2 * e2
    };
  }

  function analyticState(pIn, t) {
    const p = normalizeParams(pIn);
    const ph = forcingPhasor(p);
    let xp0 = 0;
    let vp0 = 0;
    let xp = 0;
    let vp = 0;
    if (ph.omega > 0) {
      const dr = p.k - p.m * ph.omega * ph.omega;
      const di = p.c * ph.omega;
      const den = dr * dr + di * di;
      if (den === 0) return { x: NaN, v: NaN, degenerate: true };
      const a = (ph.re * dr + ph.im * di) / den;
      const b = (ph.im * dr - ph.re * di) / den;
      const w = ph.omega;
      xp0 = a;
      vp0 = -w * b;
      xp = a * Math.cos(w * t) - b * Math.sin(w * t);
      vp = -w * a * Math.sin(w * t) - w * b * Math.cos(w * t);
    }
    const xh = homogeneousState(p, p.x0 - xp0, p.v0 - vp0, t);
    return { x: xh.x + xp, v: xh.v + vp };
  }

  /** Particular (steady-state) response for the current harmonic excitation. */
  function steadyState(pIn) {
    const p = normalizeParams(pIn);
    const ph = forcingPhasor(p);
    const nat = natural(p);
    if (!(ph.omega > 0)) {
      return { omega: 0, r: 0, amplitude: 0, phase: 0, a: 0, b: 0 };
    }
    const dr = p.k - p.m * ph.omega * ph.omega;
    const di = p.c * ph.omega;
    const den = dr * dr + di * di;
    if (den === 0) {
      return { omega: ph.omega, r: ph.omega / nat.omega0, amplitude: Infinity, phase: 0, a: Infinity, b: 0 };
    }
    const a = (ph.re * dr + ph.im * di) / den;
    const b = (ph.im * dr - ph.re * di) / den;
    return {
      omega: ph.omega,
      r: ph.omega / nat.omega0,
      amplitude: Math.hypot(a, b),
      phase: Math.atan2(-b, a),
      a,
      b
    };
  }

  /** Displacement-amplitude resonance for the force-excited oscillator. */
  function resonance(pIn) {
    const p = normalizeParams(pIn);
    const nat = natural(p);
    const z = nat.zeta;
    if (p.excitation !== 'force' || !(p.forceAmp > 0)) {
      return { exists: false, reason: 'not-force-excited' };
    }
    if (z === 0) {
      return {
        exists: true,
        undamped: true,
        omega: nat.omega0,
        freq: nat.fn,
        amplitude: Infinity,
        ratio: 1
      };
    }
    if (z >= Math.SQRT1_2) {
      return { exists: false, reason: 'overdamped-peak' };
    }
    const omega = nat.omega0 * Math.sqrt(1 - 2 * z * z);
    return {
      exists: true,
      omega,
      freq: omega / TAU,
      amplitude: p.forceAmp / (2 * z * p.k * Math.sqrt(1 - z * z)),
      ratio: omega / nat.omega0
    };
  }

  function transmissibilityAtRatio(zeta, r) {
    const a = 2 * zeta * r;
    return Math.sqrt(1 + a * a) / Math.sqrt((1 - r * r) ** 2 + a * a);
  }

  /** Base-excitation absolute transmissibility X/Y. */
  function transmissibility(pIn, freqHz) {
    const p = normalizeParams(pIn);
    const nat = natural(p);
    const freq = freqHz === undefined ? p.baseFreq : Number(freqHz);
    const r = freq / nat.fn;
    const T = transmissibilityAtRatio(nat.zeta, r);
    return {
      r,
      freq,
      T,
      Tdb: Number.isFinite(T) && T > 0 ? 20 * Math.log10(T) : -Infinity,
      iso: r > Math.SQRT2,
      baseAmp: p.baseAmp,
      xAmplitude: T * p.baseAmp,
      staticDeflection: (p.m * G) / p.k
    };
  }

  /* ------------------------------------------------------------------ */
  /* Duffing hardening spring (free, conservative)                       */
  /* ------------------------------------------------------------------ */

  /**
   * Exact small-amplitude-period of x'' + w0^2 (x + (beta/(2k)) x^3) = 0
   * T(A) = 4/w0 * ∫0^{pi/2} dθ / sqrt(1 + alpha (1 + sin²θ)),
   * alpha = beta A² / (2k).  A = 0 or beta = 0 gives 2*pi/w0.
   */
  function duffingPeriod(pIn, amplitude) {
    const p = normalizeParams(pIn);
    const nat = natural(p);
    const A = Math.abs(Number(amplitude) || 0);
    if (!(p.beta > 0) || A === 0) return nat.T0;
    const alpha = (p.beta * A * A) / (2 * p.k);
    const n = 2048;
    let sum = 0;
    const h = (Math.PI / 2) / n;
    for (let i = 0; i < n; i += 1) {
      const theta = (i + 0.5) * h;
      const s = Math.sin(theta);
      sum += 1 / Math.sqrt(1 + alpha * (1 + s * s));
    }
    return (4 / nat.omega0) * h * sum;
  }

  /** Positive turning-point amplitude for a given conservative energy. */
  function duffingAmplitude(pIn, energyValue) {
    const p = normalizeParams(pIn);
    const E = Math.max(0, Number(energyValue) || 0);
    if (!(p.beta > 0)) return Math.sqrt((2 * E) / p.k);
    const y = (Math.sqrt(p.k * p.k + 4 * p.beta * E) - p.k) / p.beta;
    return Math.sqrt(Math.max(0, y));
  }

  function amplitudeFromState(pIn, state) {
    const p = normalizeParams(pIn);
    return duffingAmplitude(p, energy(p, state));
  }

  /* ------------------------------------------------------------------ */
  /* Measurement helpers for sampled traces                              */
  /* ------------------------------------------------------------------ */

  function zeroCrossings(samples, fromT) {
    const out = [];
    const start = fromT === undefined ? 0 : fromT;
    for (let i = 1; i < samples.length; i += 1) {
      const a = samples[i - 1];
      const b = samples[i];
      if (a.t < start) continue;
      if (!Number.isFinite(a.x) || !Number.isFinite(b.x)) continue;
      if (a.x === 0) {
        out.push(a.t);
      } else if (a.x * b.x < 0) {
        const t = a.t + (0 - a.x) * ((b.t - a.t) / (b.x - a.x));
        out.push(t);
      }
    }
    // Collapse duplicate crossing times (exact zero at a sample boundary).
    const unique = [];
    for (const t of out) {
      if (!unique.length || t - unique[unique.length - 1] > 1e-9) unique.push(t);
    }
    return unique;
  }

  function measurePeriod(samples, options) {
    const opts = options || {};
    const crossings = zeroCrossings(samples, opts.fromT);
    if (crossings.length < 3) {
      return { period: null, frequency: null, crossings, intervals: [] };
    }
    const intervals = [];
    for (let i = 1; i < crossings.length; i += 1) {
      const d = crossings[i] - crossings[i - 1];
      if (d > 1e-6) intervals.push(d);
    }
    if (intervals.length < 2) {
      return { period: null, frequency: null, crossings, intervals };
    }
    const mean = intervals.reduce((s, v) => s + v, 0) / intervals.length;
    const period = 2 * mean;
    return { period, frequency: 1 / period, crossings, intervals };
  }

  function extrema(samples, options) {
    const opts = options || {};
    const fromT = opts.fromT === undefined ? 0 : opts.fromT;
    const out = [];
    for (let i = 1; i < samples.length - 1; i += 1) {
      const prev = samples[i - 1];
      const cur = samples[i];
      const next = samples[i + 1];
      if (cur.t < fromT) continue;
      const a = prev.x;
      const b = cur.x;
      const c = next.x;
      if (!(Number.isFinite(a) && Number.isFinite(b) && Number.isFinite(c))) continue;
      let kind = null;
      if (b > a && b >= c) kind = 'max';
      else if (b < a && b <= c) kind = 'min';
      if (!kind) continue;
      const denom = a - 2 * b + c;
      let s = 0;
      let value = b;
      if (Math.abs(denom) > 1e-18) {
        s = 0.5 * (a - c) / denom;
        if (Math.abs(s) > 1) s = 0;
        value = b - 0.25 * (c - a) * s;
      }
      const dt = (next.t - prev.t) / 2;
      const tPeak = cur.t + s * dt;
      out.push({ kind, t: tPeak, x: value });
    }
    return out;
  }

  function measureLogDecrement(samples, options) {
    const opts = options || {};
    const ex = extrema(samples, { fromT: opts.fromT });
    const maxima = ex.filter((e) => e.kind === 'max');
    const minima = ex.filter((e) => e.kind === 'min');
    const deltas = [];
    const collect = (list) => {
      for (let i = 1; i < list.length; i += 1) {
        const a = Math.abs(list[i - 1].x);
        const b = Math.abs(list[i].x);
        if (a > 1e-9 && b > 1e-9) deltas.push(Math.log(a / b));
      }
    };
    collect(maxima);
    collect(minima);
    if (!deltas.length) {
      return { delta: null, zeta: null, maxima, minima, deltas };
    }
    const delta = deltas.reduce((s, v) => s + v, 0) / deltas.length;
    const zeta = delta / Math.sqrt(4 * Math.PI * Math.PI + delta * delta);
    return { delta, zeta, maxima, minima, deltas };
  }

  function solve3(M, rhs) {
    // Gaussian elimination with partial pivoting for a 3x3 system.
    const A = M.map((row, i) => row.slice().concat(rhs[i]));
    for (let col = 0; col < 3; col += 1) {
      let pivot = col;
      for (let r = col + 1; r < 3; r += 1) {
        if (Math.abs(A[r][col]) > Math.abs(A[pivot][col])) pivot = r;
      }
      if (Math.abs(A[pivot][col]) < 1e-14) return null;
      if (pivot !== col) {
        const tmp = A[col];
        A[col] = A[pivot];
        A[pivot] = tmp;
      }
      for (let r = col + 1; r < 3; r += 1) {
        const f = A[r][col] / A[col][col];
        for (let c = col; c < 4; c += 1) A[r][c] -= f * A[col][c];
      }
    }
    const out = [0, 0, 0];
    for (let r = 2; r >= 0; r -= 1) {
      let s = A[r][3];
      for (let c = r + 1; c < 3; c += 1) s -= A[r][c] * out[c];
      out[r] = s / A[r][r];
    }
    return out;
  }

  /**
   * Least-squares fit of x(t) = a cos(wt) + b sin(wt) + offset over the final
   * `cycles` drive cycles. Returns the harmonic amplitude and lag phase
   * (positive phase = x lags the cosinusoidal drive/base displacement).
   */
  function fitHarmonic(samples, omega, cycles) {
    if (!(omega > 0)) return null;
    if (!samples.length) return null;
    const nCycles = cycles === undefined ? 3 : cycles;
    const tEnd = samples[samples.length - 1].t;
    const tStart = tEnd - nCycles * (TAU / omega);
    if (tStart < samples[0].t - 1e-9) return null; // not enough history for the window
    const rows = [];
    for (const s of samples) {
      if (s.t >= tStart && s.t <= tEnd + 1e-12) rows.push(s);
    }
    if (rows.length < 12) return null;
    let Sc = 0;
    let Ss = 0;
    let Scc = 0;
    let Sss = 0;
    let Scs = 0;
    let Sx = 0;
    let Sxc = 0;
    let Sxs = 0;
    for (const s of rows) {
      const c = Math.cos(omega * s.t);
      const q = Math.sin(omega * s.t);
      Sc += c;
      Ss += q;
      Scc += c * c;
      Sss += q * q;
      Scs += c * q;
      Sx += s.x;
      Sxc += s.x * c;
      Sxs += s.x * q;
    }
    const N = rows.length;
    const sol = solve3(
      [
        [Scc, Scs, Sc],
        [Scs, Sss, Ss],
        [Sc, Ss, N]
      ],
      [Sxc, Sxs, Sx]
    );
    if (!sol) return null;
    const a = sol[0];
    const b = sol[1];
    return {
      amplitude: Math.hypot(a, b),
      phase: Math.atan2(b, a),
      a,
      b,
      offset: sol[2],
      samples: N,
      tStart,
      tEnd
    };
  }

  /** Time needed for the slowest homogeneous mode to decay to ~e^-8. */
  function settleTime(pIn) {
    const p = normalizeParams(pIn);
    const nat = natural(p);
    if (!(forcingPhasor(p).omega > 0)) return 0;
    const z = nat.zeta;
    if (!(z > 0)) return Infinity;
    let rate;
    if (z < 1) rate = z * nat.omega0;
    else if (z === 1) rate = nat.omega0;
    else rate = nat.omega0 * (z - Math.sqrt(z * z - 1));
    if (!(rate > 0)) return Infinity;
    return Math.min(120, 8 / rate);
  }

  function status(state, pIn) {
    const p = normalizeParams(pIn);
    const nat = natural(p);
    return {
      state: Object.assign({}, state),
      energy: energy(p, state),
      velocity: state.v,
      natural: nat,
      acceleration: acceleration(p, state.x, state.v, state.t),
      base: baseDisplacementAt(p, state.t)
    };
  }

  return {
    VERSION: '1.0.0',
    TAU,
    G,
    DEFAULTS,
    normalizeParams,
    natural,
    forcingPhasor,
    externalForceAt,
    baseDisplacementAt,
    acceleration,
    energy,
    stepRK4,
    stepEuler,
    stepFriction,
    step,
    simulate,
    homogeneousState,
    analyticState,
    steadyState,
    resonance,
    transmissibilityAtRatio,
    transmissibility,
    duffingPeriod,
    duffingAmplitude,
    amplitudeFromState,
    settleTime,
    status,
    zeroCrossings,
    measurePeriod,
    extrema,
    measureLogDecrement,
    fitHarmonic
  };
});
