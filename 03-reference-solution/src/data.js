/*!
 * SpringBench task data: defaults, presets, built-in bench tasks and readout
 * definitions. All values are original synthetic engineering choices for this
 * package (not measured customer data).
 */
(function (root) {
  'use strict';

  const VERSION = '1.0.0';

  const BASE_DEFAULTS = {
    m: 2,
    k: 200,
    c: 2,
    x0: 0.15,
    v0: 0,
    beta: 0,
    fc: 0,
    excitation: 'free',
    forceAmp: 0,
    driveFreq: 1.5755,
    baseAmp: 0.0005,
    baseFreq: 25,
    integrator: 'rk4',
    dt: 1 / 1000
  };

  const SCENARIO = {
    title: '精密光学平台基础振动',
    source: '原创合成工程场景（2026-12-29），非真实客户项目',
    equipment: { name: '精密光学平台', massKg: 8, staticDeflectionLimitMm: 4.0 },
    floorDisturbance: { frequencyHz: 25, amplitudeMm: 0.5, targetTransmissibility: 0.12 }
  };

  const PRESETS = [
    {
      id: 'standard',
      label: '标准欠阻尼',
      view: 'free',
      note: 'm=2 kg、k=200 N/m、c=2 N·s/m：ζ=0.050，T_d≈0.629 s；虚线为解析解。',
      params: { excitation: 'free', m: 2, k: 200, c: 2, x0: 0.15, v0: 0, beta: 0, fc: 0 }
    },
    {
      id: 'critical',
      label: '临界阻尼',
      view: 'free',
      note: 'c=c_c=2√(mk)=40 N·s/m：不再振荡，按 (C+Dt)e^{-ω₀t} 单调衰减。',
      params: { excitation: 'free', m: 2, k: 200, c: 40, x0: 0.15, v0: 0, beta: 0, fc: 0 }
    },
    {
      id: 'overdamped',
      label: '过阻尼',
      view: 'free',
      note: 'c=80 N·s/m：两个实根指数衰减，回到平衡比临界阻尼更慢。',
      params: { excitation: 'free', m: 2, k: 200, c: 80, x0: 0.15, v0: 0, beta: 0, fc: 0 }
    },
    {
      id: 'duffing',
      label: '硬弹簧 Duffing',
      view: 'free',
      note: 'β=4000 N/m³，无阻尼：振幅越大周期越短；周期可由第一类完全椭圆积分精确求得。',
      params: { excitation: 'free', m: 2, k: 200, c: 0, x0: 0.18, v0: 0, beta: 4000, fc: 0 }
    },
    {
      id: 'friction',
      label: '干摩擦衰减',
      view: 'free',
      note: 'f_c=0.6 N：库仑摩擦使每个半周期振幅近似减少 2f_c/k=6 mm，最后停在 |x|≤f_c/k 的带内。',
      params: { excitation: 'free', m: 2, k: 200, c: 0.2, x0: 0.15, v0: 0, beta: 0, fc: 0.6 }
    },
    {
      id: 'resonance',
      label: '受迫共振',
      view: 'forced',
      note: 'ζ=0.1、F₀=10 N，驱动频率 1.5755 Hz≈f_r：稳态幅值 ≈0.251 m，约 20 s 后基本稳定。',
      params: {
        excitation: 'force', m: 2, k: 200, c: 4, x0: 0, v0: 0, beta: 0, fc: 0,
        forceAmp: 10, driveFreq: 1.5755
      }
    },
    {
      id: 'isolation',
      label: '达标示例',
      view: 'isolation',
      note: 'm=8 kg、k=20 kN/m、c=10 N·s/m，25 Hz/0.5 mm 基础激励：T≈0.113、静压缩 3.92 mm，满足目标。',
      params: {
        excitation: 'base', m: 8, k: 20000, c: 10, x0: 0, v0: 0, beta: 0, fc: 0,
        baseAmp: 0.0005, baseFreq: 25
      }
    }
  ];

  const MODE_PRESET = { free: 'standard', forced: 'resonance', isolation: 'isolation' };

  const TASKS = [
    {
      id: 't-critical',
      index: 1,
      title: '临界阻尼标定',
      check: 'critical',
      setup: {
        excitation: 'free', m: 2, k: 200, c: 20, x0: 0.15, v0: 0, beta: 0, fc: 0,
        forceAmp: 0, driveFreq: 1.5755, baseAmp: 0.0005, baseFreq: 25,
        integrator: 'rk4', dt: 1 / 1000
      },
      lock: ['m', 'k', 'x0', 'v0', 'beta', 'fc', 'forceAmp', 'driveFreq', 'baseAmp', 'baseFreq', 'integrator', 'dt'],
      target: '只调节阻尼 c，使系统成为临界阻尼 ζ=1.000（m=2 kg、k=200 N/m 固定，β=0、无干摩擦），并从 x₀=0.15 m 静止释放后 12 s 内不过冲。'
    },
    {
      id: 't-resonance',
      index: 2,
      title: '共振锁定',
      check: 'resonance',
      setup: {
        excitation: 'force', m: 2, k: 200, c: 4, x0: 0, v0: 0, beta: 0, fc: 0,
        forceAmp: 10, driveFreq: 1.0, baseAmp: 0.0005, baseFreq: 25,
        integrator: 'rk4', dt: 1 / 1000
      },
      lock: ['m', 'k', 'c', 'forceAmp', 'x0', 'v0', 'beta', 'fc', 'baseAmp', 'baseFreq', 'integrator', 'dt'],
      target: '固定 m=2 kg、k=200 N/m、c=4 N·s/m、F₀=10 N，只调节驱动频率 f，使 f 落在共振频率 f_r 的 ±0.5% 内；提交时程序会再跑 8 s 稳态拟合，实测幅值须与当前频率的理论稳态幅值相差 ≤2%。'
    },
    {
      id: 't-isolation',
      index: 3,
      title: '隔振设计达标',
      check: 'isolation',
      setup: {
        excitation: 'base', m: 8, k: 12000, c: 30, x0: 0, v0: 0, beta: 0, fc: 0,
        forceAmp: 0, driveFreq: 1.5755, baseAmp: 0.0005, baseFreq: 25,
        integrator: 'rk4', dt: 1 / 1000
      },
      lock: ['m', 'x0', 'v0', 'beta', 'fc', 'forceAmp', 'driveFreq', 'baseAmp', 'baseFreq', 'integrator', 'dt'],
      target: '设备质量 8 kg，地面振动 25 Hz、幅值 0.5 mm。只调 k 与 c，使传递率 T=X/Y ≤ 0.120 且静态压缩 m·g/k ≤ 4.00 mm；提交时程序会再跑 16 s 数值稳态，实测传递率与理论值相差 ≤3%。'
    },
    {
      id: 't-duffing',
      index: 4,
      title: '硬弹簧频移',
      check: 'duffing',
      setup: {
        excitation: 'free', m: 2, k: 200, c: 0, x0: 0.08, v0: 0, beta: 4000, fc: 0,
        forceAmp: 0, driveFreq: 1.5755, baseAmp: 0.0005, baseFreq: 25,
        integrator: 'rk4', dt: 1 / 1000
      },
      lock: ['m', 'k', 'c', 'beta', 'v0', 'fc', 'forceAmp', 'driveFreq', 'baseAmp', 'baseFreq', 'integrator', 'dt'],
      target: '固定 m=2 kg、k=200 N/m、c=0、β=4000 N/m³，只调节初始位移 x₀（v₀=0）。使实测周期 T 与线性周期 T₀=2π√(m/k)=0.6283 s 之比达到 0.900 ± 0.005（即 T≈0.5655 s）。'
    }
  ];

  const PARAMS = [
    { id: 'm', label: '质量 m', unit: 'kg', min: 0.5, max: 20, step: 0.05, digits: 2, views: ['free', 'forced', 'isolation'] },
    { id: 'k', label: '刚度 k', unit: 'N/m', min: 20, max: 30000, step: 1, digits: 0, log: true, views: ['free', 'forced', 'isolation'] },
    { id: 'c', label: '阻尼 c', unit: 'N·s/m', min: 0, max: 80, step: 0.05, digits: 2, views: ['free', 'forced', 'isolation'] },
    { id: 'x0', label: '初始位移 x₀', unit: 'm', min: 0, max: 0.3, step: 0.001, digits: 3, views: ['free', 'forced', 'isolation'] },
    { id: 'v0', label: '初始速度 v₀', unit: 'm/s', min: -2, max: 2, step: 0.02, digits: 2, views: ['free', 'forced', 'isolation'] },
    { id: 'beta', label: '立方刚度 β', unit: 'N/m³', min: 0, max: 8000, step: 20, digits: 0, views: ['free', 'forced'] },
    { id: 'fc', label: '库仑摩擦力 f_c', unit: 'N', min: 0, max: 5, step: 0.02, digits: 2, views: ['free'] },
    { id: 'forceAmp', label: '激振力幅 F₀', unit: 'N', min: 0, max: 40, step: 0.1, digits: 1, views: ['forced'] },
    { id: 'driveFreq', label: '驱动频率 f', unit: 'Hz', min: 0.2, max: 3.5, step: 0.0005, digits: 4, views: ['forced'] },
    { id: 'baseAmp', label: '基础幅值 Y', unit: 'mm', min: 0, max: 5, step: 0.01, digits: 2, unitScale: 0.001, views: ['isolation'] },
    { id: 'baseFreq', label: '基础频率 f', unit: 'Hz', min: 1, max: 40, step: 0.01, digits: 2, views: ['isolation'] }
  ];

  const READOUTS = {
    common: [
      { id: 'omega0', label: '固有角频率 ω₀', unit: 'rad/s', digits: 3 },
      { id: 'fn', label: '固有频率 f₀', unit: 'Hz', digits: 4 },
      { id: 'zeta', label: '阻尼比 ζ', unit: '', digits: 4 },
      { id: 'regime', label: '阻尼状态', text: true },
      { id: 'cCrit', label: '临界阻尼 c_c', unit: 'N·s/m', digits: 2 },
      { id: 'Td', label: '有阻尼周期 T_d', unit: 's', digits: 4 },
      { id: 'Q', label: '品质因数 Q', unit: '', digits: 2 },
      { id: 'energy', label: '机械能 E', unit: 'J', digits: 4 }
    ],
    free: [
      { id: 'x', label: '位移 x', unit: 'cm', digits: 3, scale: 100 },
      { id: 'v', label: '速度 v', unit: 'm/s', digits: 4 },
      { id: 'Tmeas', label: '实测周期 T', unit: 's', digits: 4 },
      { id: 'zetaMeas', label: '实测阻尼比 ζ', unit: '', digits: 4 },
      { id: 'deltaMeas', label: '对数衰减率 δ', unit: '', digits: 4 },
      { id: 'amp', label: '当前振幅 A', unit: 'm', digits: 4 },
      { id: 'duffingT', label: '硬弹簧周期 T(A)', unit: 's', digits: 4 }
    ],
    forced: [
      { id: 'x', label: '位移 x', unit: 'cm', digits: 3, scale: 100 },
      { id: 'v', label: '速度 v', unit: 'm/s', digits: 4 },
      { id: 'r', label: '频率比 r', unit: '', digits: 4 },
      { id: 'ampX', label: '稳态幅值 X', unit: 'm', digits: 5 },
      { id: 'phase', label: '相位差 φ', unit: '°', digits: 2, scale: 57.29577951308232 },
      { id: 'fr', label: '共振频率 f_r', unit: 'Hz', digits: 4 },
      { id: 'xPeak', label: '共振峰值 X_max', unit: 'm', digits: 5 },
      { id: 'ampMeas', label: '实测稳态幅值', unit: 'm', digits: 5 },
      { id: 'settle', label: '稳定等待', unit: 's', digits: 2 }
    ],
    isolation: [
      { id: 'x', label: '位移 x', unit: 'mm', digits: 4, scale: 1000 },
      { id: 'v', label: '速度 v', unit: 'mm/s', digits: 3, scale: 1000 },
      { id: 'r', label: '频率比 r', unit: '', digits: 4 },
      { id: 'T', label: '传递率 T', unit: '', digits: 4 },
      { id: 'Tdb', label: '传递率', unit: 'dB', digits: 2 },
      { id: 'xSteady', label: '绝对幅值 X', unit: 'mm', digits: 4 },
      { id: 'staticDefl', label: '静压缩 m·g/k', unit: 'mm', digits: 3 },
      { id: 'isoRegion', label: '隔振区 r>√2', text: true },
      { id: 'Tmeas', label: '数值传递率', unit: '', digits: 4 },
      { id: 'settle', label: '稳定等待', unit: 's', digits: 2 }
    ]
  };

  const SPEEDS = [1, 4, 16];
  const DT_OPTIONS = [1 / 250, 1 / 500, 1 / 1000, 1 / 2000, 1 / 4000];

  root.SpringData = {
    VERSION,
    BASE_DEFAULTS,
    SCENARIO,
    PRESETS,
    MODE_PRESET,
    TASKS,
    PARAMS,
    READOUTS,
    SPEEDS,
    DT_OPTIONS
  };
})(typeof window !== 'undefined' ? window : globalThis);
