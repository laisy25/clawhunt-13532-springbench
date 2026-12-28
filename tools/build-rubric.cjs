#!/usr/bin/env node
/*
 * Build 04-rubric/rubric.md and 04-rubric/rubric.json.
 * Run from the repository root: node tools/build-rubric.cjs
 */
'use strict';

const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
const key = JSON.parse(fs.readFileSync(path.join(root, '04-rubric', 'answer-key.json'), 'utf8'));

const items = [
  /* A. delivery and provenance */
  { id: 'A1', cat: 'A 交付与来源', p0: true, cond: '同一目录或仓库内同时包含四部分：原始需求、输入素材、参考成品、验收 rubric；README 能定位到每一部分。', check: '目录树 + README 链接', evidence: '01-requirement/、02-inputs/、03-reference-solution/、04-rubric/ 与 README.md。' },
  { id: 'A2', cat: 'A 交付与来源', p0: true, cond: '原始需求是完整的多轮演进委托：至少覆盖自由振动、受迫响应、基础隔振、非线性/干摩擦/任务/导出四轮，并写明范围外。', check: '阅读 01-requirement/original-request.md', evidence: '四轮需求 + 范围外 + 数值验收口径。' },
  { id: 'A3', cat: 'A 交付与来源', p0: true, cond: '输入素材包含参考/设计稿、视觉与交互规范、场景数据；场景数据与参考成品默认值、预设和任务题设一致。', check: '查看 02-inputs/；运行 tests/physics.test.cjs 的契约检查', evidence: 'design-mockup.svg、visual-spec.md、lab-scenario.json；契约检查通过。' },
  { id: 'A4', cat: 'A 交付与来源', p0: true, cond: '参考成品可在干净环境启动运行，有运行/构建说明；不需要 npm 安装、构建或网络。', check: '按 03-reference-solution/README.md 打开 index.html；浏览器自动化检查', evidence: 'file:// 与本地 HTTP 均通过；41 项浏览器检查。' },
  { id: 'A5', cat: 'A 交付与来源', p0: true, cond: 'rubric 本身对视觉、功能、定量结果分别给出可判定“是/否”的条目、核验方法与数值容差。', check: '阅读本文件与 rubric.json', evidence: '52 条，其中 P0 34 条；含 answer-key.json。' },
  { id: 'A6', cat: 'A 交付与来源', p0: true, cond: '附素材与代码来源说明及授权文件；授权明确覆盖 AI 模型训练、评测、改写加工与再分发；第三方素材（若有）有许可证。', check: '阅读 SOURCES.md、LICENSE、LICENSE-CONTENT', evidence: '代码 MIT；文档/数据/图像 CC0；无第三方素材。' },
  { id: 'A7', cat: 'A 交付与来源', p0: true, cond: '来源披露如实：说明原创合成与 AI 参与，不虚构真实客户委托、人类从业者署名、验收案例或第三方背书；不含真实生产数据、有效凭证、个人隐私。', check: '阅读 SOURCES.md 的来源/独立性/数据章节与 README', evidence: '明确披露原创合成与 AI 代理制作；无真实客户/个人数据。' },
  { id: 'A8', cat: 'A 交付与来源', p0: true, cond: '题目确属“弹簧振子·Visual Coding 物理与工程仿真·专家”；题面、场景、数据、预设与任务为本题原创，未复用其他订单的题面/场景/数据；参考实现与 rubric 为本单新作；能提供唯一标识或指纹说明。', check: '对照指定场景与验收标准；查看原创文件与场景/参数集；平台查重', evidence: '场景与四轮需求均为本包原创；参考成品/测试为本单新写；未复用其他订单的题面/场景/数据；全平台查重以平台记录为准。' },

  /* V. visual */
  { id: 'V1', cat: 'V 视觉与响应', p0: false, cond: '1440 × 900 首屏同时显示页签、参数/舞台/读数三栏与三张图，页面无整页滚动条（面板内部可滚动）。', check: '1440×900 截图与 DOM 尺寸检查', evidence: 'free-standard-1440x900.png；浏览器滚动尺寸检查通过。' },
  { id: 'V2', cat: 'V 视觉与响应', p0: true, cond: '1024 × 768 下无整页横向滚动；控件、读数与画布仍可用，主区可纵向流向折行。', check: '1024×768 截图与 scrollWidth 检查', evidence: 'layout-1024x768.png；scrollWidth 检查通过。' },
  { id: 'V3', cat: 'V 视觉与响应', p0: true, cond: '三栏主区 + 三张图的结构完整，中文标签；顶部有模式页签、运行状态与时间；关键读数和坐标标签不重叠、不截断（1440）。', check: '人工目检 1440 截图', evidence: 'free/forced/isolation/task 四张 1440×900 截图。' },
  { id: 'V4', cat: 'V 视觉与响应', p0: false, cond: '深色仪器面板视觉统一；数值使用等宽数字与明确单位；存在 hover/focus 状态；颜色不是唯一的状态或数值编码。', check: '目检 + CSS/可访问性检查', evidence: '视觉规范与截图；焦点样式；状态同时有文字。' },
  { id: 'V5', cat: 'V 视觉与响应', p0: true, cond: '自由/受迫舞台含固定墙、弹簧、质量块、平衡线、x/v（受迫为 F）箭头与视窗范围；质量块位置随 x 实时变化；自动缩放不越界。', check: '四个截图 + 运行态截帧/视觉检查', evidence: '舞台画布非空检查；截图显示弹簧/质量块/箭头/刻度。' },
  { id: 'V6', cat: 'V 视觉与响应', p0: true, cond: '隔振舞台为竖直的质量块—弹簧/阻尼器—运动基座，带 x、y、z 与 T 标签；基础与质量块位移都可辨；自动缩放不越界。', check: '隔振截图 + 时域/相图检查', evidence: 'isolation-transmissibility-sweep-1440x900.png。' },
  { id: 'V7', cat: 'V 视觉与响应', p0: true, cond: '三张图均不为空、有坐标刻度与单位/图例；第三张图随视图切换为能量或频响/传递率；响应图含理论曲线、扫频点、当前点、目标线或隔振区。', check: '三图墨水像素检查 + 截图', evidence: '画布 ink 检查；forced/isolation sweep 截图。' },
  { id: 'V8', cat: 'V 视觉与响应', p0: false, cond: '运行/暂停、通过/未通过、隔振区/非隔振区均同时用文字与颜色表达；未稳定的实测值显示“—”，不显示旧值。', check: '界面行为检查/目检', evidence: 'run-state、task-result、isoRegion 文本与颜色。' },
  { id: 'V9', cat: 'V 视觉与响应', p0: false, cond: '视觉与 design-mockup.svg、visual-spec.md 的分区、配色和字号层次一致；交付 1440 与 1024 截图作为证据。', check: '对照输入素材与截图', evidence: '05-verification/screenshots/ 截图集。' },
  { id: 'V10', cat: 'V 视觉与响应', p0: false, cond: 'PNG 导出为当前舞台图像，含标题、时间、位移/速度与视窗；可解码且非空白。', check: '浏览器测试：解码 data URL 并取尺寸；目检', evidence: 'PNG 导出检查通过（>300×200，可解码）。' },

  /* F. functional */
  { id: 'F1', cat: 'F 功能与交互', p0: true, cond: '自由振动：可调 m/k/c/x₀/v₀，运行/暂停、单步、重置、快进、速度倍率可用；解析叠加、能量图、周期与对数衰减实测均工作。', check: '浏览器套件 + 数值测试', evidence: 'initial/advance/run/step/fast-forward 检查通过。' },
  { id: 'F2', cat: 'F 功能与交互', p0: false, cond: '欠/临界/过阻尼状态、c_c、T_d、Q 正确显示；临界/过阻尼不产生虚假振荡。', check: '预设截图 + 数值核对', evidence: '数值测试覆盖三种阻尼；预设存在。' },
  { id: 'F3', cat: 'F 功能与交互', p0: false, cond: '积分器 RK4/半隐式 Euler 与至少 5 档步长可选；结果稳定；干摩擦时明确提示积分器选项不生效。', check: 'UI 检查 + 收敛/误差测试', evidence: 'Euler/RK4 误差比较；步长选项 1/250–1/4000。' },
  { id: 'F4', cat: 'F 功能与交互', p0: true, cond: '受迫响应：F(t)=F₀cos(2πft) 施加并画出力箭头；可调 F₀/f；显示 X、φ、f_r、X_max、Q；共振由公式与数值互验。', check: '受迫截图 + 数值测试', evidence: 'forced preset 检查；相位/幅值与解析一致。' },
  { id: 'F5', cat: 'F 功能与交互', p0: false, cond: '实测稳态幅值仅在稳定等待后出现；未稳定显示“—”；显示稳定等待时长。', check: '代码/行为检查', evidence: '稳定等待时间读数；实测 ampMeas 检查。' },
  { id: 'F6', cat: 'F 功能与交互', p0: true, cond: '数值扫频独立积分至少 15 个点，覆盖约 0.35–2.6 f₀（受迫）或 0.25–3.6 f₀（隔振），与理论叠加并报告最大偏差；参数不满足线性条件时有禁用/提示。', check: '浏览器按钮/API 检查；物理测试', evidence: '17 点；受迫 0.0053%，隔振 0.0211%（最大相对偏差）。' },
  { id: 'F7', cat: 'F 功能与交互', p0: true, cond: '隔振：基础激励 Y/f 可调；显示 T、T dB、X、静压缩、r、隔振区；目标线 T=0.120 与 r=√2 标注；25 Hz 时域窗仍能分辨波形。', check: '隔振预设检查 + 截图', evidence: '隔振读数 0.11309/3.923 mm；时域窗 0.40 s。' },
  { id: 'F8', cat: 'F 功能与交互', p0: false, cond: '隔振任务从 k=12 kN/m、c=30 N·s/m 的未达标状态开始；调 k、c 达标后自动复算并显示通过。', check: '任务测试', evidence: 'k=12k,c=30 失败；k=20k,c=10 通过。' },
  { id: 'F9', cat: 'F 功能与交互', p0: true, cond: 'Duffing：β 可调；显示当前振幅的椭圆积分周期与 T(A)/T₀；周期随振幅增大而减小；能量含 ¼βx⁴ 项。', check: '数值测试 + 视图检查', evidence: 'T(0.18)=0.516587 s；四振幅单调递减。' },
  { id: 'F10', cat: 'F 功能与交互', p0: true, cond: '库仑干摩擦：仅自由振动启用；摩擦冲量 + 静止判据，停止后无每步反转/零速蠕变；显示停止带；干摩擦提示积分器不生效。', check: '数值测试 + 行为检查', evidence: '最终 |x|=0.000531 m；t=40 与 t=60 位置一致。' },
  { id: 'F11', cat: 'F 功能与交互', p0: true, cond: '四个内置任务可切换；锁定题设项；初始在未达标侧；提交后程序独立复算并返回通过/未通过与数值；切换或改参后清除旧结果。', check: '浏览器任务测试', evidence: '4 个任务失败/通过分支均验证。' },
  { id: 'F12', cat: 'F 功能与交互', p0: true, cond: 'CSV 导出：UTF-8 BOM、CRLF、7 列指定表头、行数等于采样数、数值有限；与当前采样一致。', check: '浏览器 CSV 检查', evidence: '401 行样本导出检查通过（BOM/CRLF/7 列/有限值）。' },
  { id: 'F13', cat: 'F 功能与交互', p0: false, cond: '支持 7 个预设、深链 preset/mode/task/paused/t、空格/R/1–4 快捷键；切换视图/预设/任务行为正确且可复现。', check: '浏览器深链与键盘测试', evidence: 'standard/forced/isolation/task 深链、file:// 与快捷键检查通过。' },
  { id: 'F14', cat: 'F 功能与交互', p0: false, cond: '可访问性：所有控件与画布有可访问名称；模式/任务标签有 role=tab 与 aria-selected；运行状态和任务结果用 aria-live；键盘焦点可见。', check: '浏览器可访问性断言 + CSS', evidence: '访问名称断言通过；焦点样式存在。' },

  /* Q. quantitative */
  { id: 'Q1', cat: 'Q 定量与物理', p0: true, cond: '标准参数 m=2 kg、k=200 N/m、c=2 N·s/m 下：ω₀=10 rad/s、f₀=1.59155 Hz、ζ=0.05、c_c=40 N·s/m、T_d=0.62911 s、Q=10（显示/读数误差在给定容差内）。', check: '读数对照 answer-key.json', evidence: 'Q1 对应的初始公式检查通过。' },
  { id: 'Q2', cat: 'Q 定量与物理', p0: true, cond: 'RK4、dt=1/1000 s 下，标准自由振动 6 s 内与闭式解的最大绝对位移差 ≤1e-4 m；临界/过阻尼也与解析解一致；同一步长 Euler 明显更差但仍稳定。', check: 'physics.test.cjs 数值回归', evidence: '参考最大 |Δx|=9.2e-11 m；临界/过阻尼 <2e-11 m；Euler 7.5e-4 m。' },
  { id: 'Q3', cat: 'Q 定量与物理', p0: true, cond: '从采样曲线实测：T_d=0.62911 s（±0.5%）、ζ=0.05（±0.003）、对数衰减率 δ=0.31455（±0.005）；采样不足时返回空/“—”，不得伪造。', check: '数值回归 + 浏览器读数', evidence: '实测 T=0.629105 s、ζ=0.0500；不足样本返回 null。' },
  { id: 'Q4', cat: 'Q 定量与物理', p0: true, cond: '受迫预设（m=2,k=200,c=4,F₀=10,f=1.5755 Hz）在 20 s 后拟合：稳态幅值 0.25126 m（±1%）、相位 84.21°（±1°）；整段时间的暂态+稳态与解析解一致。', check: '数值回归 + 浏览器实测', evidence: '拟合幅值 0.251259 m；相位 84.2125°；解析暂态误差 <1e-10 m。' },
  { id: 'Q5', cat: 'Q 定量与物理', p0: true, cond: '共振：f_r=1.575554 Hz（±0.5%）、X_max=0.251259 m（±1%）、Q=5；ζ≥1/√2 时不存在有限共振峰；无阻尼共振不得给出伪造的有限稳态。', check: 'answer-key + 数值测试', evidence: 'f_r=1.575554 Hz；峰值 0.251259 m；无阻尼共振幅值增长、无 NaN。' },
  { id: 'Q6', cat: 'Q 定量与物理', p0: true, cond: '数值扫频至少 15 点，与理论最大相对偏差 ≤0.5%（受迫与隔振两种模式均如此）；参考实现 17 点，偏差约 0.0053% 与 0.0211%。', check: 'physics.test.cjs + 浏览器 runSweep', evidence: 'force 0.0053%，base 0.0211%；峰值覆盖完整。' },
  { id: 'Q7', cat: 'Q 定量与物理', p0: true, cond: '隔振参考参数（m=8,k=20000,c=10,Y=0.5 mm,f=25 Hz）：T=0.113087（±0.5%）、X=0.05654 mm（±1%）、静压缩 3.92266 mm（±0.02 mm）、r=3.14159、r>√2 为真；T(√2)=1（±1e-6）。', check: 'answer-key + 数值测试', evidence: 'T=0.11308736；X=0.0565437 mm；静压缩 3.92266 mm。' },
  { id: 'Q8', cat: 'Q 定量与物理', p0: false, cond: '隔振场景在 16 s 数值积分后，末端三周期拟合的数值 T 与理论 T 相差 ≤3%；隔振任务对应通过。', check: '任务测试/浏览器', evidence: '参考实测 T=0.113087（偏差约 0）；任务通过。' },
  { id: 'Q9', cat: 'Q 定量与物理', p0: true, cond: 'Duffing 自由振动（β=4000）：A=0.18 m 时 T=0.516587 s（±0.5%）、T/T₀=0.82217；周期随 A 单调减小；椭圆积分与 RK4 过零周期一致；x₀≈0.12555 m 给出 T/T₀=0.900。', check: '数值回归 + 任务 4', evidence: '数值周期与积分相对误差 <1e-10；x₀=0.12555 通过任务。' },
  { id: 'Q10', cat: 'Q 定量与物理', p0: false, cond: 'β=4000、c=0 的 Duffing 在 60 s 内相对能量漂移 ≤1e-4；受迫非线性能量平衡残差 ≤1%；所有状态有限、无 NaN。', check: '数值测试', evidence: '参考能量漂移 1.6e-10；功-能残差 7e-7（相对）。' },
  { id: 'Q11', cat: 'Q 定量与物理', p0: true, cond: '干摩擦（m=2,k=200,c=0.2,f_c=0.6,x₀=0.15）：最终 |x|≤0.003 m，永久停止（约 6.6 s，±0.5 s），之后无蠕变；半周期振幅损失约 2f_c/k；dt 1/1000 与 1/4000 停止位置差 <0.1 mm。', check: '数值测试', evidence: '最终 x=0.000531 m，停止 6.61 s，差值 6.7e-6 m，无蠕变。' },
  { id: 'Q12', cat: 'Q 定量与物理', p0: true, cond: '四个任务判定：临界 c=20 失败/c=40 通过；共振 f=1.0 失败/f_r 通过；隔振 k=12k,c=30 失败/k=20k,c=10 通过；Duffing x₀=0.08 失败/x₀=0.12555 通过；结果含数值与理由。', check: '浏览器任务套件', evidence: '8 个失败/通过分支均验证；结果文本含数值。' },
  { id: 'Q13', cat: 'Q 定量与物理', p0: false, cond: '极端参数（m=0.5,k=30000,β=8000,x₀=0.02,v₀=1）运行有限时间无 NaN/Infinity；相同输入重复运行逐点一致；采样时间真实。', check: '数值测试', evidence: '极端参数 2 s 有限；重复模拟逐点一致；采样检验通过。' },

  /* E. engineering and reproduction */
  { id: 'E1', cat: 'E 工程与复现', p0: true, cond: '不引第三方库/CDN/外部字体/图片/数据；不发起网络请求；可在 file:// 与本地静态服务器直接打开。', check: '资源/网络断言；file:// 检查', evidence: '0 个外部资源；file:// 打开、t=2 s 一致、无应用错误。' },
  { id: 'E2', cat: 'E 工程与复现', p0: true, cond: '在干净环境用 Chromium 无头浏览器运行参考成品，1440×900 与 1024×768 均无控制台错误、未捕获异常或缺失资源。', check: 'run-browser-checks.cjs', evidence: '41/41 浏览器检查通过，console/app 错误均为 0。' },
  { id: 'E3', cat: 'E 工程与复现', p0: true, cond: '仓库含可复跑的自动化测试（数值 + 浏览器）和运行说明；当前交付版本全部通过。', check: '按 README 执行测试命令', evidence: 'physics 59/59、browser 41/41；命令见 README 与 tests 目录。' },
  { id: 'E4', cat: 'E 工程与复现', p0: false, cond: '测试覆盖闭式解与数值积分、扫频、隔振、Duffing、摩擦、四任务、CSV、深链、file://、两种视口与可访问性；不只是截图或烟雾测试。', check: '审阅测试清单与结果', evidence: '59 项数值断言、41 项浏览器检查，含上述全部范围。' },
  { id: 'E5', cat: 'E 工程与复现', p0: false, cond: '确定性：固定步长、无随机数；同一参数与初值重复运行结果一致；结果文件带时间戳并可重新生成。', check: '重复运行与结果对比', evidence: '重复模拟逐点一致；physics-results/browser-results 可重建。' },
  { id: 'E6', cat: 'E 工程与复现', p0: false, cond: '交互性能可接受：17 点扫频可完成；运行中图表/读数不卡死；1440/1024 下画布尺寸有效；无无限增长的内存采样。', check: '实际交互 + 浏览器检查', evidence: '扫频与画面检查通过；采样缓冲上限 6000 点。' },
  { id: 'E7', cat: 'E 工程与复现', p0: false, cond: '交付仓库干净：README、运行说明、许可证、来源说明、验收表、answer key、验证结果齐全；无 node_modules/构建缓存/密钥/本地绝对路径。', check: '仓库文件清单与清理检查', evidence: '包内无 node_modules、无密钥；来源与许可文件齐全。' }
];

const cats = [];
for (const it of items) {
  if (!cats.includes(it.cat)) cats.push(it.cat);
}
const p0 = items.filter((it) => it.p0);

function mdTable(rows) {
  const cell = (s) => String(s).replace(/\|/g, '\\|');
  const out = [];
  out.push('| ID | P0 | 判定条件（是/否） | 核验方法 | 参考证据 |');
  out.push('| --- | --- | --- | --- | --- |');
  for (const it of rows) {
    out.push('| ' + it.id + ' | ' + (it.p0 ? 'P0' : 'P1') + ' | ' + cell(it.cond) + ' | ' + cell(it.check) + ' | ' + cell(it.evidence) + ' |');
  }
  return out.join('\n');
}

const head = `# SpringBench 验收 rubric

**题目**：弹簧振子 · Visual Coding 物理与工程仿真 · 专家（Visual Coding 弹簧振子实验台）
**验收对象**：按照 \`01-requirement/original-request.md\` 与 \`02-inputs/\` 交付的完整题目包（需求、输入素材、参考成品、rubric）。
**本文件**：${items.length} 条二值验收项，其中 P0 ${p0.length} 条、P1 ${items.length - p0.length} 条；视觉、功能、定量、交付与工程各成组。

## 判定规则

1. 每条只判“Y（是）/ N（否）”；证据不足一律记 N，不按“看起来差不多”通过。
2. **P0 全为 Y 才通过验收**；任一 P0 为 N 即为不通过。P1 为质量项，建议全部为 Y；P1 未通过时需记录原因和影响，不直接判 fatal，但不得隐瞒。
3. 定量条目以 \`04-rubric/answer-key.json\` 的参考值和容差为准；显示位数不足时按四舍五入到显示精度后再比较，容差仍按本表。
4. 视觉条目依据 1440 × 900 与 1024 × 768 的截图/实机检查；自动图像检查只作辅助，不替代人工目检。
5. 性能/运行类条目以干净环境、无扩展的 Chromium（本包实测 Chrome 159）为准；Node 仅用于测试脚本（本包实测 Node 24）。
6. 来源与合规条目按“可追溯、可公开、授权覆盖训练/评测/改写”核验；不得以“平台已有类似题”替代本案的来源与授权检查。

## 复跑命令

\`\`\`bash
# 在仓库根目录
node 03-reference-solution/tests/physics.test.cjs      # 59 项数值/契约断言
node 03-reference-solution/tests/run-browser-checks.cjs # 41 项浏览器/布局/导出检查（需本机 Chromium）
# 或（无依赖，Node ≥ 22）
npm test
\`\`\`

结果文件：\`05-verification/physics-results.json\`、\`05-verification/browser-results.json\`。
截图：\`05-verification/screenshots/\`。

## 关键数值基准（详见 answer-key.json）

| 项 | 参考值 |
| --- | --- |
| 标准自由振动 m=2,k=200,c=2 | ω₀=10 rad/s；f₀=1.591549 Hz；ζ=0.05；c_c=40 N·s/m；T_d=0.629105 s；Q=10 |
| 自由振动解析对照（RK4，1 ms，6 s） | max\\|Δx\\|=9.2e-11 m；max\\|Δv\\|=9.2e-10 m/s |
| 受迫共振 m=2,k=200,c=4,F₀=10 | f_r=1.575554 Hz；X_max=0.251259 m；预设 f=1.5755 Hz 时 φ=84.2125° |
| 隔振 m=8,k=20000,c=10,Y=0.5 mm,f=25 Hz | T=0.11308736；X=0.056544 mm；静压缩 3.92266 mm；r=3.141593；T(√2)=1 |
| Duffing β=4000,A=0.18 | T=0.51658703 s；T/T₀=0.82217379；T 随 A 单调递减 |
| 干摩擦 m=2,k=200,c=0.2,f_c=0.6,x₀=0.15 | 停止带 ±0.003 m；最终 x=0.000531 m；约 6.61 s 永久停止；无蠕变 |
| 数值扫频（17 点） | 受迫最大相对偏差 0.0053%；隔振 0.0211% |
| 四个任务答案示例 | 临界 c=40；共振 f=1.575554 Hz；隔振 k=20000,c=10；Duffing x₀=0.12555 m |

## 范围与边界

- “视觉/功能/定量”是核心验收维度；A/E 两组是题目包交付和可复现性的必要支撑。
- 本 rubric 不要求与参考成品逐像素一致；只要求题面指定的行为、物理和数值在容差内，以及输入素材规定的信息分区/视觉方向。
- 平台全量查重、真实买方最终验收、以及任何外部审查意见，不由本自检替代。
- 参考实现为原创合成、AI 代理制作；rubric 不要求人类从业者署名或真实客户背书。`;

const parts = [head];
for (const cat of cats) {
  parts.push('## ' + cat + '\n');
  parts.push(mdTable(items.filter((it) => it.cat === cat)));
  parts.push('');
}

const summary = `## 参考成品自检

参考成品（t=3 s 标准自由振动、t=20 s 受迫、t=16 s 隔振、x₀=0.12555 m 的 Duffing 任务）在本包当前版本上：

- 数值/契约：**59 / 59** 通过（\`physics-results.json\`）。
- 浏览器：**41 / 41** 通过（\`browser-results.json\`），其中覆盖 1440×900、1024×768、file://、深链、CSV、PNG、键盘与可访问性。
- 52 条 rubric：参考成品逐项目检为 Y；其中 P0 ${p0.length} 条。截图与自动断言见 \`05-verification/\`。

> 说明：A8 的全平台查重与最终验收结论以平台/买方记录为准；本包只提供本地原创性与可复现证据。V3/V4/V8/V9/V10 的人工目检同样建议由买方复核。
`;

parts.push(summary);
fs.writeFileSync(path.join(root, '04-rubric', 'rubric.md'), parts.join('\n') + '\n', 'utf8');
fs.writeFileSync(path.join(root, '04-rubric', 'rubric.json'), JSON.stringify({
  schema: 'springbench-rubric/v1',
  title: 'SpringBench 弹簧振子实验台',
  totals: { items: items.length, p0: p0.length, p1: items.length - p0.length },
  rule: 'All P0 items must be Y; P1 are quality items.',
  key: { omega0: 10, zeta_standard: 0.05, T_d_standard: 0.629105404578, f_r_resonance: 1.575553553275, X_max_resonance: 0.251259453815, T_isolation: 0.113087364546, sag_mm_isolation: 3.92266, duffing_T_018: 0.51658702962, duffing_ratio_018: 0.822173793011, friction_final_x: -0.000531100712, friction_stop_s: 6.61, sweep_force_max_rel: 0.00005268818, sweep_base_max_rel: 0.000211276363 },
  categories: cats,
  items: items.map((it) => ({ id: it.id, category: it.cat, p0: it.p0, condition: it.cond, check: it.check, reference_evidence: it.evidence }))
}, null, 2) + '\n', 'utf8');
console.log('wrote rubric.md and rubric.json: ' + items.length + ' items (' + p0.length + ' P0)');
