# SpringBench reference solution

Self-contained static web app: **spring oscillator · forced response · base isolation · Duffing/Coulomb friction**. Zero runtime dependencies, no build step, no network.

## Run

```bash
# directly
index.html                      # double-click / file://

# or via a static server
python -m http.server 8080      # from this directory
# http://127.0.0.1:8080/index.html
```

`index.html` loads four classic scripts (`src/physics.js`, `src/data.js`, `src/renderer.js`, `src/app.js`) and `styles.css`. It works from `file://` because there are no ES modules, fetches, images, fonts, or web workers. Canvas is the only rendering surface.

## Views and controls

| View | Physics | Controls | Charts |
| --- | --- | --- | --- |
| 自由振动 | `mẍ + cẋ + kx + βx³ = −f_c·sgn(ẋ)` | m, k, c, x₀, v₀, β, f_c, integrator, dt | x(t)+analytic, phase portrait, E(t) |
| 受迫响应 | force `F₀cos(2πft)` | m, k, c, x₀, v₀, β, F₀, f | x(t)+analytic, phase portrait, X(r) theory + sweep |
| 隔振设计 | base `y=Ycos(2πft)` | m, k, c, x₀, v₀, Y, f | x(t)+y+analytic, phase portrait, T(r) log axis + sweep |
| 实验任务 | as selected task | only the task's allowed control(s) | as its excitation type |

Transport: 运行/暂停, 单步 +0.01 s, 重置, 快进 10 s, speed 1×/4×/16×.
Keyboard (when focus is not an input/select/textarea): `Space` run/pause, `R` reset, `1`–`4` switch views. Presets: 标准欠阻尼 / 临界阻尼 / 过阻尼 / 硬弹簧 Duffing / 干摩擦衰减 / 受迫共振 / 达标示例.

Any parameter change resets the simulation to the initial conditions, clears the sweep and the previous task result, and keeps the run/pause state. A manual reset pauses. The scene defaults, presets, built-in tasks and readout labels live in `src/data.js`, in sync with `02-inputs/lab-scenario.json` (contract-tested).

## Physics kernel (`src/physics.js`)

- State `{x, v, t}`, SI units.
- Smooth systems: RK4 (default) or semi-implicit Euler at the selected fixed step (1/250 … 1/4000 s). Time-dependent forcing is evaluated at the RK4 stage times.
- Analytic `x(t)` (valid for β=0, f_c=0): arbitrary initial conditions, harmonic force or base-excitation phasor; under-, critical-, and over-damped homogeneous solutions; full transient + particular response. Used for the dashed overlay and regression tests.
- Base excitation: `mẍ + cẋ + kx = cẏ + ky`, `y = Ycos(Ωt)`; phasor `F̂ = Y(k + i cΩ)`. `T = X/Y` is evaluated both from the phasor and from the closed formula.
- Resonance: `Ω_r = ω₀√(1−2ζ²)` for `ζ < 1/√2`, `X_max = F₀/(2ζk√(1−ζ²))`; no finite peak at `ζ ≥ 1/√2`; an undamped resonance is reported as infinite and the simulation is allowed to grow without pretending it has a steady state.
- Duffing: exact conservative period `T(A) = 4/ω₀ ∫₀^{π/2} dθ / √(1+α(1+sin²θ))`, `α=βA²/(2k)` (2048-point midpoint integration); amplitude from energy solves `βA⁴/4 + kA²/2 = E`.
- Coulomb friction: **friction-impulse semi-implicit Euler**. The unconstrained velocity update is compared to the friction impulse `f_c·dt/m`; when the applied (spring + external) force is within `f_c` the state sticks exactly at `v=0`. The `integrator` setting is ignored while `f_c>0` (the UI says so). This is deliberately separate from the smooth RK4 path because the friction law is non-smooth.
- Measurement helpers: zero-crossing interpolation for period, parabolic extrema for log decrement, least-squares harmonic fit (cos, sin, offset) over the final three cycles for forced/base steady state. `fitHarmonic` requires enough history for the whole window and returns `null` otherwise; the UI displays “—” for unavailable measurements.
- Settling time: `8/(ζω₀)` for under-damped, `8/ω₀` at critical, `8/(ω₀(ζ−√(ζ²−1)))` for over-damped, capped at 120 s; `∞` when ζ=0 and forced/base.
- Default sample interval adapts to the fastest relevant frequency: `max(1 ms, min(5 ms, 1/(40f)))`, where `f` is the natural / drive / base frequency. Buffer capped at 6000 samples. This keeps 25 Hz base-excitation traces and the phase portrait readable and lets the 18–25 Hz measurement fits use real samples.
- No randomness; all fixed-step deterministic. No storage, no network, no eval.

`src/renderer.js` draws the stage (horizontal wall-spring-mass for free/forced; vertical mass–spring/damper–shaker for base), time trace, phase portrait, energy or response chart. Colors and chart conventions match `02-inputs/visual-spec.md`. All drawing is Canvas 2D with system fonts.

## Built-in tasks (`src/data.js`, `src/app.js`)

Four tasks; the setup, only-adjustable control list, target and acceptance tolerance are in the data file. Locked controls are disabled *and* re-checked at submit time. Checks re-simulate from the current parameters; they never read the last on-screen measurement.

| Task | Off-target start | Passing example | Re-simulation |
| --- | --- | --- | --- |
| 临界阻尼标定 | c=20 | c=40 | 12 s at 1/2000 s, no overshoot, x(12 s)≈0 |
| 共振锁定 | f=1.0 Hz | f=1.575553553 Hz | 20 s, final 3-cycle fit within 2% of theory |
| 隔振设计达标 | k=12000, c=30 | k=20000, c=10 | 16 s, fit T within 3% of theory |
| 硬弹簧频移 | x₀=0.08 m | x₀=0.12555 m | 6 s at 1/2000 s, zero-crossing period within ±0.005 of 0.900·T₀ |

## Deep links

`index.html?preset=standard&paused=1&t=3` renders deterministically at t=3.00 s and stays paused.
Supported query keys: `preset=<id>`, `mode=free|forced|isolation|tasks`, `task=<id>`, `paused=0|1`, `t=<seconds>`. `preset` wins over `mode`; `task` wins over both. Initial view without query: 标准欠阻尼, running unless `prefers-reduced-motion` is set.

## CSV / PNG

- CSV: UTF-8 BOM, CRLF, header `t_s,x_m,v_mps,a_mps2,energy_J,external_force_N,base_y_m`, one row per retained sample (t=0 included), six decimals.
- PNG: export of the stage canvas at its backing resolution, including the title, time, displacement/velocity and view-scale overlay. It is not a DOM screenshot.

## Automated API (for the browser suite)

`window.SpringBench`: `getState`, `getParams`, `getSim`, `getSamples`, `getReadouts`, `getSweep`, `getTaskResult`, `getErrors`, `getScenario`, `setView`, `setPreset`, `selectTask`, `setParams`, `setPaused`, `setRunning`, `reset`, `step`, `advance`, `runSweep`, `checkTask`, `buildCSV`, `exportStageDataURL`, `render`, `isReady`. `window.SpringPhysics` exports the numerical/analytic helpers; `window.SpringData` the scenario/presets/tasks; `window.SpringRender` the canvas functions.

## Tests

```bash
node tests/physics.test.cjs        # 59 numeric/contract checks; writes ../05-verification/physics-results.json
node tests/run-browser-checks.cjs  # 41 browser checks + screenshots; writes ../05-verification/browser-results.json
# or from the repository root: npm test / npm run verify
```

- `tests/physics.test.cjs` uses only Node built-ins. It treats the closed-form relations as the independent oracle for the integrator, duplicates the 17-point sweep logic, checks the friction stick band / no-creep / convergence, checks the data–scenario contract, and validates that test-only defaults cannot drift.
- `tests/run-browser-checks.cjs` starts its own loopback HTTP server and drives a local Chromium over the DevTools protocol (Node ≥ 22 global WebSocket). It runs `browser-suite.js`, checks 1440×900 and 1024×768, deep links, forced/isolation sweeps, all four task branches, keyboard, file:// opening, CSV, PNG, accessibility names, external resources, network requests and console errors. No Playwright/Puppeteer/npm packages are required. Set `CHROME_PATH` if Chrome/Edge is not in a standard location.
- Current verified environment: Node 24.14.0, Chrome 159.0.8154.113 (headless, Windows), 59/59 + 41/41.

## Known limits

- Forced Duffing response is not claimed to have a closed-form frequency response; the response chart is labeled as the linear (β=0) reference, and sweep is disabled when β>0 or f_c>0.
- A zero-damping resonant force/base case has no steady state; the UI reports this and the sweep is disabled (settling time is infinite). The simulation may diverge, which is physical.
- Coulomb friction uses the impulse-clamp semi-implicit scheme; it is not RK4. Stop position depends on step size at the sub-millimetre level (measured difference 6.7×10⁻⁶ m between dt 1/1000 and 1/4000 in the default preset).
- The stage's vertical view scale is auto-fit to the recent amplitude, not a fixed real-world scale; the displayed ± range is always shown. Base-excitation amplitudes are in mm and visually magnified.
- PNG export is the canvas backing store, not a composite of the whole page. At devicePixelRatio 1 the stage is roughly 750×250 px on a 1440-wide layout.
- Browser support is verified on Chromium 159; other engines were not part of the test run. `file://` works because classic scripts are used.
- The package deliberately stays single-degree-of-freedom. Multi-DOF, 3D, FEA, sensor acquisition and cloud features are out of scope.
