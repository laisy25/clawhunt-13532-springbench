# SpringBench 振衡台

**一道完整的「弹簧振子 · Visual Coding 物理与工程仿真 · 专家」题包**：原始需求（四轮演进）、输入素材、可运行参考成品、可判定验收 rubric 四部分齐全，另附来源/授权说明与可复跑的验证证据。

- 公开仓库：<https://github.com/laisy25/clawhunt-13532-springbench>（tag `v1.0.0`）

- 题目场景：精密光学平台的基础振动与隔振设计（合成场景，见 `02-inputs/lab-scenario.json`）
- 题目类型：Visual Coding 物理与工程仿真；难度：专家
- 包标识：`springbench-1.0.0`；ClawHunt 订单 `#13532`（题目标签 `#04521`）
- 运行方式：纯静态网页，`file://` 或本地静态服务器直接打开；无构建、无网络、无第三方库/字体/图片

## 目录

```
01-requirement/original-request.md      四轮演进的需求，含范围外与数值口径
02-inputs/design-mockup.svg             1440×900 界面设计稿（参考成品截图 + 自包含 SVG）
02-inputs/visual-spec.md                配色、版式、控件、图表、预设与任务约定
02-inputs/lab-scenario.json             设备/地面振动场景、目标、参考默认值
03-reference-solution/                  可运行参考成品（index.html + styles.css + src/ + tests/）
04-rubric/rubric.md, rubric.json        52 条二值验收项（P0 34 条；视觉/功能/定量/工程）
04-rubric/answer-key.json               参考数值与容差
05-verification/                        数值/浏览器结果、测试报告、截图
tools/                                 答案键/rubric/设计稿的可复现生成脚本
SOURCES.md, LICENSE, LICENSE-CONTENT     来源、AI 参与披露与授权
MANIFEST.sha256                         文件哈希清单
```

## 立即运行

```bash
# 方式 A：直接双击（file://）
03-reference-solution/index.html

# 方式 B：本地静态服务器（任选其一）
cd 03-reference-solution && python -m http.server 8080
# 打开 http://127.0.0.1:8080/index.html
```

不需要安装任何依赖。参考实现只在测试时需要本机 Node.js（≥ 22，用于浏览器测试的 WebSocket）与 Chromium 浏览器（本包在 Chrome 159 上实测）。

### 复跑测试

```bash
# 在仓库根目录
node 03-reference-solution/tests/physics.test.cjs        # 59 项数值/契约断言
node 03-reference-solution/tests/run-browser-checks.cjs  # 41 项浏览器/布局/导出检查（需 Chromium）
# 或使用无依赖的 npm 脚本：
npm test          # 仅数值/契约（59 项）
npm run test:browser  # 仅浏览器（41 项）
npm run verify    # 两套都跑
# 可选：由同一套方程重建答案键与 rubric
node tools/build-answer-key.cjs
node tools/build-rubric.cjs
```

浏览器测试从 1440×900、1024×768、file:// 与本地 HTTP 四种路径检查；它需要本机有 Chrome 或 Edge，可用 `CHROME_PATH` 指定路径。测试结果写入 `05-verification/`。

## 当前版本的实跑结果

| 套件 | 结果 | 证据 |
| --- | --- | --- |
| 物理/契约 | **59 / 59** 通过 | `05-verification/physics-results.json` |
| 浏览器/布局/导出 | **41 / 41** 通过 | `05-verification/browser-results.json` |
| Rubric | 52 项，P0 34 项 | `04-rubric/rubric.md`、`rubric.json` |

关键实测值（与 `04-rubric/answer-key.json` 一致）：

| 项目 | 结果 |
| --- | --- |
| 自由振动 m=2 kg, k=200 N/m, c=2 N·s/m | ω₀=10.000 rad/s，f₀=1.591549 Hz，ζ=0.0500，T_d=0.629105 s |
| 数值 vs 闭式（RK4，dt=1 ms，6 s） | 最大 `|Δx|=9.2e-11 m`，`|Δv|=9.2e-10 m/s` |
| 受迫共振 m=2, k=200, c=4, F₀=10 N | f_r=1.575554 Hz，X_max=0.251259 m；预设 f=1.5755 Hz 时 φ=84.2125° |
| 隔振 m=8 kg, k=20 kN/m, c=10 N·s/m, Y=0.5 mm, 25 Hz | T=0.113087，X=0.056544 mm，静压缩 3.92266 mm，r=3.141593 |
| Duffing m=2, k=200, β=4000, A=0.18 m | T=0.516587 s（T/T₀=0.822174）；T 随 A 单调减小 |
| 干摩擦 m=2, k=200, c=0.2, f_c=0.6, x₀=0.15 m | 最终 x=0.000531 m（带 ±0.003 m），约 6.61 s 永久停止，无蠕变 |
| 数值扫频（17 点） | 受迫最大相对偏差 0.0053%；隔振 0.0211% |
| 四个内置任务（失败侧 → 通过侧） | 临界 c=20→40；共振 f=1.0→f_r；隔振 k=12k,c=30→k=20k,c=10；Duffing x₀=0.08→0.12555 m |

参考截图：

- `05-verification/screenshots/free-standard-1440x900.png`
- `05-verification/screenshots/forced-resonance-sweep-1440x900.png`
- `05-verification/screenshots/isolation-transmissibility-sweep-1440x900.png`
- `05-verification/screenshots/task-duffing-pass-1440x900.png`
- `05-verification/screenshots/layout-1024x768.png`

## 专家难度来自哪里

不是堆页面，而是四层相互校验的物理与数值：

1. **闭式解与数值解的互验**：自由振动覆盖欠/临界/过阻尼三种闭式解；受迫响应包含暂态+稳态的完整解析解；RK4 与半隐式 Euler 可对比；共振/频响用闭式公式与末端谐波拟合互验。
2. **基础激励与隔振设计**：`m·ẍ+c·ẋ+kx=c·ẏ+ky`，绝对传递率公式、静压缩、`r>√2` 隔振区、目标线；同一套内核输出设计判定，并用 16 s 仿真复核。
3. **非线性与干摩擦**：Duffing 周期用椭圆积分精确给出并与 RK4 过零周期核对；库仑摩擦用摩擦冲量 + 静止判据处理非光滑，停止带与无蠕变有定义。
4. **可复跑验证**：59 项数值/契约与 41 项浏览器检查，覆盖闭式解、扫频、任务分支、CSV/PNG、深链、file://、两种视口与可访问性；结果文件与截图随包提供。

## 来源、AI 参与与授权（简版）

- 本包是**原创合成**的评测题：委托方、实验室、设备与场景均为虚构；不是真实客户委托或真实委托脱敏，也没有真实测量数据、个人隐私、凭证或第三方素材。**不声称**人类设计师/前端工程师署名，也不声称真实客户背书。
- 代码、文档、数据、SVG 设计稿、测试与截图均由本订单的 AI 代理统筹制作；设计稿是参考成品的 1440×900 截图，用来固定视觉方向（同源素材，已在 `SOURCES.md` 披露）。物理公式是教科书级标准关系，未复制任何教材文字、代码或图表。
- 授权：**代码 MIT**，**题面/数据/设计稿/rubric/截图 CC0 1.0**；明确允许复制、修改、再分发、AI 模型训练/评测/基准测试与改写加工。系统和浏览器/Node 本身不随包授权。
- 详见 `SOURCES.md`、`LICENSE`、`LICENSE-CONTENT.md`。平台全量查重与最终验收以平台/买方记录为准。

## 范围与限制

- **不含**：三维/有限元、多自由度、真实传感器采集、云端/账号/多人协作、移动原生 App、任意几何或通用阻尼模型。
- **浏览器**：参考实现用原生 HTML/CSS/JS + Canvas 2D；建议 Chromium/Chrome/Edge；不依赖字体/图标/CDN。测试在 Chrome 159（Windows，headless）与 Node 24 上实跑；其他版本未逐一验证。
- **性能**：扫频为同步计算（17 点），默认参数下可接受；无阻尼或极小阻尼的极端参数会得到发散/极慢响应，界面会提示或限幅，不声称任意参数下都有稳态。
- **来源条款**：本包走的是“原创合成 + AI 参与并披露”的路径，而不是“真实委托脱敏/人类从业者制作”的路径；对外展示时请保留这一说明。
