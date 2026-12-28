# SpringBench 验证报告

**版本**：`springbench-1.0.0`（ClawHunt 订单 `#13532`，标签 `#04521`）
**验证对象**：本包的参考成品、场景数据与验收口径。
**执行日期**：2026-12-29。

## 1. 环境与命令

- Node.js **v24.14.0**（测试脚本；无 npm 依赖）
- Google Chrome **159.0.8154.113**，headless 模式，Windows
- 运行环境：本机回环 HTTP 服务器与 `file://` 两种路径
- 应用运行时不需要 Node/Chrome 以外的任何环境；测试需要 Node ≥ 22（全局 WebSocket）和本机 Chromium

```bash
# 仓库根目录
node 03-reference-solution/tests/physics.test.cjs        # 59 checks
node 03-reference-solution/tests/run-browser-checks.cjs  # 41 checks + screenshots
```

结果文件：

- `physics-results.json` — 59 项数值/契约断言
- `browser-results.json` — 41 项浏览器、布局与导航检查
- `screenshots/` — 5 张 1440×900 / 1024×768 截图
- `test-report.md` — 本文件

## 2. 结果汇总

| 套件 | 通过/总数 | 失败 |
| --- | --- | --- |
| 数值/契约（Node） | **59 / 59** | 0 |
| 浏览器/布局/导航（Chrome headless） | **41 / 41** | 0 |
| 浏览器控制台错误 / 未捕获异常 | 0 | — |
| 应用级错误（`__springErrors`） | 0 | — |
| 外部网络请求 | 0 | — |

浏览器结果 = 29 项页内验收 + 12 项跨页面检查（深链、1440/1024 布局、file://、网络、控制台/应用错误）。

## 3. 数值与物理验证（59 项）

权威参照是**闭式解**（不依赖被测试的积分器）与独立的积分路径。覆盖与关键实测：

- 一阶/二阶关系：ω₀、f₀、ζ、c_c、ω_d、T_d、Q、三种阻尼状态、共振频率与峰值、传递率、T(√2)=1。
- 自由振动：RK4（dt=1 ms）与解析解 6 s 内最大 `|Δx|=9.2×10⁻¹¹ m`、`|Δv|=9.2×10⁻¹⁰ m/s`；临界与过阻尼同样吻合；同一步长半隐式 Euler 误差 7.5×10⁻⁴ m，约为 RK4 的 10⁷ 倍但仍稳定收敛。
- 受迫响应：完整暂态+稳态解析对照；20 s 后末端 3 周期谐波拟合幅值 0.251259 m（理论 0.251259 m）、相位 84.2125°；共振 f_r=1.575554 Hz、峰值 0.251259 m；无阻尼共振不产生 NaN、幅值随时间增长。
- 基础激励：4 s 暂态+稳态解析对照（`max |Δx|≈1.5×10⁻¹⁰ m`）；16 s 数值积分测得 T=0.113087，理论 0.113087。
- 扫频（复刻应用逻辑，17 点，dt=1/500）：受迫最大相对偏差 **0.0053%**，隔振 **0.0211%**，都远小于 0.5% 门槛。
- Duffing：椭圆积分周期与 RK4 过零周期的相对误差 <1×10⁻¹⁰（A=0.05/0.10/0.18/0.25 m）；周期随振幅单调减小；60 s 能量相对漂移 1.6×10⁻¹⁰；受迫非线性能量平衡相对残差 7×10⁻⁷。
- 干摩擦：最终 v=0、`x=-0.000531 m`（带 ±0.003 m）；6.61 s 永久停止；40 s→60 s 无蠕变；dt 1/1000 vs 1/4000 的停止位置差 6.7×10⁻⁶ m；半周期振幅损失 0.00816 m（与 2f_c/k + 黏性损失相符）。
- 采样、确定性、极端参数、输入契约：通过。`lab-scenario.json` 与 `src/data.js` 的 8 个场景字段一致；预设/任务参数与题设一致；任务 1–4 的起始状态确实在未达标侧。

## 4. 浏览器与交互验证（41 项）

- 首次加载：标准欠阻尼、暂停、t=0；ω₀=10.000 rad/s、ζ=0.0500、c_c=40.00 N·s/m、T_d=0.6291 s。
- 运行/暂停、单步、重置、快进；数字输入与对数 k 滑块；修改参数重置。
- 视图切换：自由→受迫→隔振→实验任务；对应控件显示/隐藏、读数集切换。
- 受迫模式：深链 `?preset=resonance&paused=1&t=20` 的实测幅值与理论一致；17 点扫频按钮最大相对偏差 0.0053%（实际应用 API 的结果见 browser-results）。
- 隔振模式：深链 `?preset=isolation&paused=1&t=16`；T=0.1131、静压缩 3.923 mm、实测 T 与理论一致；17 点扫频。
- 四个任务：均验证了“起始失败 → 达标参数 → 通过”两端；UI 锁定与结果文本、结果样式；切换/改参行为。
- 导出：CSV（BOM、CRLF、7 列、行数 = 采样行、有限值）；PNG（可解码的舞台图，>300×200）。
- 键盘：空格、R、1–4；深链 standard t=3 与解析解一致（|Δx|<1e-7 m）。
- 布局：1440×900 无整页滚动且主区/图表/页脚都在视口内；1024×768 无横向滚动、画布有效尺寸。
- 直接 `file://` 打开：可运行、t=2 s、无应用错误。
- 可访问性：所有 input/select/button 有可访问名称；canvas 有 aria-label；tab 有 aria-selected。
- 资源：0 个外部引用，所有网络请求都发往本地回环测试服务器；0 个控制台错误。

## 5. 截图

| 文件 | 内容 |
| --- | --- |
| `screenshots/free-standard-1440x900.png` | 标准欠阻尼，t=3 s，解析叠加、相图、能量 |
| `screenshots/forced-resonance-sweep-1440x900.png` | 受迫共振预设，t=20 s，17 点数值扫频叠加 |
| `screenshots/isolation-transmissibility-sweep-1440x900.png` | 隔振达标示例，t=16 s，对数 T 曲线、目标线、隔振区 |
| `screenshots/task-duffing-pass-1440x900.png` | 任务 4 达到 T/T₀=0.900 并通过 |
| `screenshots/layout-1024x768.png` | 1024×768 折行布局 |

## 6. 与 rubric 的对应

- A1–A8、F1–F14、Q1–Q13、E1–E7 与 `04-rubric/rubric.md` 的条目对应；自动化测试直接支撑大多数功能/定量/工程条目。
- 视觉条目（V1–V10）由截图与上述 DOM/画布检查支撑，其中 V3/V4/V8/V9/V10 仍建议由买方做人工目检。
- **未在本轮验证**：其他浏览器/操作系统、Docker/CI、移动原生、真实传感器/生产数据、平台全量查重、真实买方验收。本报告不把这些计为已通过。
- **来源性质**：本包为原创合成（AI 代理参与并披露），不是真实委托脱敏或人类从业者制作；详见 `SOURCES.md`。平台对该来源条款的判断不在本报告的自检范围内。

## 7. 重新生成

```bash
node 03-reference-solution/tests/physics.test.cjs
node 03-reference-solution/tests/run-browser-checks.cjs
node tools/build-answer-key.cjs   # 可选：重建 04-rubric/answer-key.json
node tools/build-rubric.cjs       # 可选：重建 04-rubric/rubric.{md,json}
node tools/make-mockup-svg.cjs    # 可选：用最新 free 截图重建 design-mockup.svg
```

`MANIFEST.sha256` 记录本包当前文件的 SHA-256；在重建任何生成物后请重新生成清单。
