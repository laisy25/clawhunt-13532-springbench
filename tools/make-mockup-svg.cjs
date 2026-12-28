#!/usr/bin/env node
// Build the self-contained design mockup from the deterministic 1440×900 capture.
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
const source = path.join(root, '05-verification', 'screenshots', 'free-standard-1440x900.png');
const target = path.join(root, '02-inputs', 'design-mockup.svg');
if (!fs.existsSync(source)) {
  console.error('Missing screenshot: ' + source + ' — run the browser checks first.');
  process.exit(1);
}
const b64 = fs.readFileSync(source).toString('base64');
const svg = [
  '<svg xmlns="http://www.w3.org/2000/svg" width="1440" height="900" viewBox="0 0 1440 900" role="img" aria-labelledby="title desc">',
  '  <title id="title">SpringBench 振衡台 · 1440×900 界面设计稿</title>',
  '  <desc id="desc">深色仪器面板：顶部品牌、四个视图页签和运行状态；三栏主区为参数、弹簧振子舞台、实时读数；下方三张图为时域响应、相平面、能量衰减。界面为原创实现，截图取自本任务包的参考成品（t=3.00 s，已暂停）。</desc>',
  '  <defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#060e1a"/><stop offset="1" stop-color="#081426"/></linearGradient></defs>',
  '  <rect width="1440" height="900" fill="url(#bg)"/>',
  '  <image x="0" y="0" width="1440" height="900" preserveAspectRatio="xMidYMid meet" href="data:image/png;base64,' + b64 + '"/>',
  '</svg>',
  ''
].join('\n');
fs.writeFileSync(target, svg, 'utf8');
console.log('wrote ' + target + ' (' + fs.statSync(target).size + ' bytes)');
