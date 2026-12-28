/*!
 * SpringBench canvas renderer: stage, time trace, phase portrait, energy and
 * steady-state response. Pure Canvas 2D, system fonts, no external assets.
 */
(function (root) {
  'use strict';

  const SP = root.SpringPhysics;
  const FONT = 'ui-sans-serif, "Segoe UI", "Microsoft YaHei", "Noto Sans SC", sans-serif';
  const MONO = 'ui-monospace, "Cascadia Mono", "Consolas", monospace';
  const C = {
    bg: '#08121f',
    bg2: '#0a1728',
    grid: 'rgba(124, 154, 194, 0.12)',
    axis: 'rgba(142, 165, 197, 0.38)',
    text: '#dce8f8',
    muted: '#90a7c5',
    faint: '#617792',
    cyan: '#45c9f6',
    cyanFill: 'rgba(69, 201, 246, 0.16)',
    green: '#41dd98',
    greenFill: 'rgba(65, 221, 152, 0.10)',
    amber: '#f7b54c',
    red: '#ff6f7e',
    violet: '#aa8dff',
    steel: '#7f96b5'
  };

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function isFiniteNumber(v) { return typeof v === 'number' && Number.isFinite(v); }
  function fmt(v, digits) {
    if (v === null || v === undefined) return '—';
    if (typeof v !== 'number') return String(v);
    if (Number.isNaN(v)) return '—';
    if (!Number.isFinite(v)) return v > 0 ? '∞' : '−∞';
    return v.toFixed(digits === undefined ? 2 : digits);
  }

  function setupCanvas(canvas) {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return null;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const bw = Math.max(1, Math.round(w * dpr));
    const bh = Math.max(1, Math.round(h * dpr));
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw;
      canvas.height = bh;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }

  function paintBg(ctx, w, h) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, C.bg2);
    g.addColorStop(1, C.bg);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }

  function roundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  function niceStep(span, target) {
    if (!(span > 0)) return 1;
    const raw = span / Math.max(1, target);
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const norm = raw / mag;
    let step;
    if (norm < 1.5) step = 1 * mag;
    else if (norm < 3.2) step = 2 * mag;
    else if (norm < 7.2) step = 5 * mag;
    else step = 10 * mag;
    return step;
  }

  function axisTicks(min, max, target) {
    const step = niceStep(max - min, target || 5);
    const ticks = [];
    const first = Math.ceil(min / step - 1e-9) * step;
    for (let v = first; v <= max + step * 1e-9; v += step) {
      ticks.push(Math.abs(v) < step * 1e-9 ? 0 : v);
    }
    return { ticks, step };
  }

  function tickLabel(v, step) {
    if (v === 0) return '0';
    const decimals = clamp(Math.ceil(-Math.log10(step)), 0, 7);
    let s = v.toFixed(decimals);
    if (s.indexOf('.') >= 0) s = s.replace(/0+$/, '').replace(/\.$/, '');
    return s;
  }

  function drawArrow(ctx, x1, y1, x2, y2, color, width, head) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 1.5) return;
    const hd = head === undefined ? 7 : head;
    const ux = dx / len;
    const uy = dy / len;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = width || 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - ux * hd - uy * hd * 0.55, y2 - uy * hd + ux * hd * 0.55);
    ctx.lineTo(x2 - ux * hd + uy * hd * 0.55, y2 - uy * hd - ux * hd * 0.55);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function badge(ctx, text, x, y, color) {
    ctx.save();
    ctx.font = '600 10px ' + FONT;
    const tw = ctx.measureText(text).width;
    roundRect(ctx, x, y, tw + 14, 20, 6);
    ctx.fillStyle = 'rgba(8, 18, 31, 0.82)';
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + 7, y + 10.5);
    ctx.restore();
    return tw + 14;
  }

  function drawLegend(ctx, items, xRight, y) {
    ctx.save();
    ctx.font = '10px ' + FONT;
    let total = 0;
    for (const item of items) {
      total += 20 + ctx.measureText(item.label).width + 12;
    }
    let x = xRight - total;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (const item of items) {
      ctx.strokeStyle = item.color;
      ctx.lineWidth = 2;
      ctx.setLineDash(item.dash || []);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 14, y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = C.muted;
      ctx.fillText(item.label, x + 18, y + 0.5);
      x += 20 + ctx.measureText(item.label).width + 12;
    }
    ctx.restore();
  }

  function gridFrame(ctx, box) {
    ctx.save();
    ctx.strokeStyle = C.grid;
    ctx.lineWidth = 1;
    for (const t of box.xTicks) {
      const x = box.X(t);
      ctx.beginPath();
      ctx.moveTo(x, box.top);
      ctx.lineTo(x, box.bottom);
      ctx.stroke();
    }
    for (const t of box.yTicks) {
      const y = box.Y(t);
      ctx.beginPath();
      ctx.moveTo(box.left, y);
      ctx.lineTo(box.right, y);
      ctx.stroke();
    }
    if (box.xZero !== null && box.xZero !== undefined) {
      const x = box.X(box.xZero);
      ctx.strokeStyle = C.axis;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, box.top);
      ctx.lineTo(x, box.bottom);
      ctx.stroke();
    }
    if (box.yZero !== null && box.yZero !== undefined) {
      const y = box.Y(box.yZero);
      ctx.strokeStyle = C.axis;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(box.left, y);
      ctx.lineTo(box.right, y);
      ctx.stroke();
    }
    ctx.fillStyle = C.faint;
    ctx.font = '10px ' + MONO;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (const t of box.xTicks) {
      const x = box.X(t);
      if (x < box.left - 1 || x > box.right + 1) continue;
      ctx.fillText(box.xFormat ? box.xFormat(t) : tickLabel(t, box.xStep), x, box.bottom + 6);
    }
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (const t of box.yTicks) {
      const y = box.Y(t);
      if (y < box.top - 1 || y > box.bottom + 1) continue;
      ctx.fillText(box.yFormat ? box.yFormat(t) : tickLabel(t, box.yStep), box.left - 7, y);
    }
    ctx.restore();
  }

  /* ------------------------------------------------------------------ */
  /* Stage                                                              */
  /* ------------------------------------------------------------------ */

  function drawSpringH(ctx, x1, x2, y, coils, amp, color) {
    const lead = 9;
    const span = Math.max(2, x2 - x1 - 2 * lead);
    const n = Math.max(40, Math.round(coils * 14));
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.3;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, y);
    ctx.lineTo(x1 + lead, y);
    for (let i = 0; i <= n; i += 1) {
      const u = i / n;
      const yy = y + amp * Math.sin(u * Math.PI * 2 * coils);
      ctx.lineTo(x1 + lead + u * span, yy);
    }
    ctx.lineTo(x2, y);
    ctx.stroke();
    ctx.restore();
  }

  function drawSpringV(ctx, x, yTop, yBottom, coils, amp, color) {
    const lead = 9;
    const span = Math.max(2, yBottom - yTop - 2 * lead);
    const n = Math.max(40, Math.round(coils * 14));
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.3;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, yTop);
    ctx.lineTo(x, yTop + lead);
    for (let i = 0; i <= n; i += 1) {
      const u = i / n;
      const xx = x + amp * Math.sin(u * Math.PI * 2 * coils);
      ctx.lineTo(xx, yTop + lead + u * span);
    }
    ctx.lineTo(x, yBottom);
    ctx.stroke();
    ctx.restore();
  }

  function drawDamperV(ctx, x, yTop, yBottom, color) {
    const mid = (yTop + yBottom) / 2;
    const cy = (yTop + yBottom) / 2;
    const bodyH = Math.min(38, Math.max(18, (yBottom - yTop) * 0.24));
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = 'rgba(127, 150, 181, 0.10)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x, yTop);
    ctx.lineTo(x, cy - bodyH / 2);
    ctx.moveTo(x, cy + bodyH / 2);
    ctx.lineTo(x, yBottom);
    ctx.stroke();
    roundRect(ctx, x - 9, cy - bodyH / 2, 18, bodyH, 4);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x - 6, cy);
    ctx.lineTo(x + 6, cy);
    ctx.stroke();
    ctx.restore();
    return mid;
  }

  function drawGround(ctx, x1, x2, y, color) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x1, y);
    ctx.lineTo(x2, y);
    ctx.stroke();
    ctx.lineWidth = 1;
    for (let x = x1 + 6; x < x2; x += 12) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 8, y + 10);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawLinearStage(ctx, w, h, opt, p, range) {
    const blockW = clamp(w * 0.105, 58, 94);
    const blockH = clamp(h * 0.26, 58, 112);
    const halfW = blockW / 2;
    const wallX = w * 0.105;
    const centerX = w * 0.55;
    const cy = h * 0.48;
    const travel = w * 0.335 - halfW;
    const pxPerM = travel / range;
    const massX = centerX + opt.x * pxPerM;
    const flag = p.beta > 0 || p.fc > 0 || p.c > 0;

    // faint vertical grid
    ctx.save();
    ctx.strokeStyle = 'rgba(124,154,194,0.05)';
    ctx.lineWidth = 1;
    for (let gx = w * 0.05; gx < w; gx += w * 0.1) {
      ctx.beginPath();
      ctx.moveTo(gx, h * 0.16);
      ctx.lineTo(gx, h * 0.86);
      ctx.stroke();
    }
    ctx.restore();

    // equilibrium marker
    ctx.save();
    ctx.setLineDash([4, 5]);
    ctx.strokeStyle = 'rgba(124,154,194,0.34)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(centerX, cy - blockH * 0.95);
    ctx.lineTo(centerX, cy + blockH * 0.95);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = C.faint;
    ctx.font = '10px ' + FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText('x = 0', centerX, cy + blockH * 0.95 + 6);
    ctx.restore();

    // wall
    const wallW = 13;
    roundRect(ctx, wallX - wallW / 2, cy - blockH * 0.78, wallW, blockH * 1.56, 3);
    ctx.fillStyle = 'rgba(127, 150, 181, 0.22)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(160, 182, 211, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    drawGround(ctx, wallX - 26, wallX + 2, cy + blockH * 0.86, 'rgba(127,150,181,0.45)');

    // spring (drawn behind the block)
    drawSpringH(ctx, wallX + wallW / 2, massX - halfW, cy, 14, clamp(blockH * 0.12, 8, 15),
      p.beta > 0 ? C.amber : C.cyan);

    // displacement arrow (behind block)
    if (Math.abs(massX - centerX) > 2) {
      drawArrow(ctx, centerX, cy + blockH * 0.62, massX, cy + blockH * 0.62, 'rgba(69,201,246,0.85)', 1.6, 6);
    }

    // mass block
    const bx = massX - halfW;
    const by = cy - blockH / 2;
    const grd = ctx.createLinearGradient(bx, by, bx + blockW, by + blockH);
    grd.addColorStop(0, '#1d3554');
    grd.addColorStop(0.55, '#152a44');
    grd.addColorStop(1, '#0f2035');
    roundRect(ctx, bx, by, blockW, blockH, 11);
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 12;
    ctx.fillStyle = grd;
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = p.beta > 0 ? 'rgba(247,181,76,0.75)' : 'rgba(69,201,246,0.7)';
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.fillStyle = C.text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 16px ' + FONT;
    ctx.fillText('m', massX, cy - blockH * 0.16);
    ctx.font = '10px ' + MONO;
    ctx.fillStyle = C.muted;
    ctx.fillText(p.m.toFixed(2) + ' kg', massX, cy + blockH * 0.17);

    // velocity arrow
    const vLen = clamp(Math.abs(opt.v) * 46, 0, 64);
    if (vLen > 2) {
      drawArrow(ctx, massX, cy - blockH / 2 - 22, massX + Math.sign(opt.v) * vLen,
        cy - blockH / 2 - 22, C.green, 2, 7);
      ctx.fillStyle = C.green;
      ctx.font = '600 11px ' + FONT;
      ctx.textAlign = opt.v >= 0 ? 'left' : 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillText('v', massX + (opt.v >= 0 ? 6 : -6), cy - blockH / 2 - 27);
    }

    // force arrow
    if (opt.force !== undefined && Math.abs(opt.force) > 1e-9) {
      const fRef = Math.max(p.forceAmp, Math.abs(opt.force), 1);
      const fLen = clamp(Math.abs(opt.force) / fRef * 70, 0, 84);
      drawArrow(ctx, massX, cy - blockH / 2 - 48, massX + Math.sign(opt.force) * fLen,
        cy - blockH / 2 - 48, C.amber, 2, 7);
      ctx.fillStyle = C.amber;
      ctx.font = '600 11px ' + FONT;
      ctx.textAlign = opt.force >= 0 ? 'left' : 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillText('F(t)', massX + (opt.force >= 0 ? 6 : -6), cy - blockH / 2 - 53);
    }

    // ruler
    const rulerY = h - 48;
    ctx.save();
    ctx.strokeStyle = 'rgba(124,154,194,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(centerX - travel, rulerY);
    ctx.lineTo(centerX + travel, rulerY);
    ctx.stroke();
    for (const f of [-1, 0, 1]) {
      const x = centerX + f * travel;
      ctx.beginPath();
      ctx.moveTo(x, rulerY - 5);
      ctx.lineTo(x, rulerY + 5);
      ctx.stroke();
      ctx.fillStyle = C.faint;
      ctx.font = '10px ' + MONO;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const label = f === 0 ? '0' : (f > 0 ? '+' : '−') +
        Math.abs(range * 100).toFixed(range * 100 < 10 ? 1 : 0) + ' cm';
      ctx.fillText(label, x, rulerY + 8);
    }
    ctx.restore();

    // bottom caption
    ctx.fillStyle = C.muted;
    ctx.font = '11px ' + MONO;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    const cap = 'x = ' + fmt(opt.x * 100, 2) + ' cm   v = ' + fmt(opt.v, 3) + ' m/s' +
      (opt.force !== undefined && p.excitation === 'force' ? '   F = ' + fmt(opt.force, 2) + ' N' : '');
    ctx.fillText(cap, 16, h - 10);

    // badges
    let bx0 = 16;
    if (p.beta > 0) {
      bx0 += badge(ctx, '硬弹簧 β=' + fmt(p.beta, 0) + ' N/m³', bx0, 54, C.amber) + 8;
    }
    if (p.fc > 0) {
      badge(ctx, '干摩擦 f_c=' + fmt(p.fc, 2) + ' N', bx0, 54, C.violet);
    }
    if (!p.beta && !p.fc && p.c > 0) {
      badge(ctx, '黏性阻尼 c=' + fmt(p.c, 2) + ' N·s/m', 16, 54, C.steel);
    }
  }

  function drawBaseStage(ctx, w, h, opt, p) {
    const massW = clamp(w * 0.27, 150, 250);
    const massH = clamp(h * 0.15, 42, 66);
    const baseW = massW * 1.28;
    const baseH = clamp(h * 0.05, 12, 21);
    const centerX = w * 0.5;
    const massY = h * 0.335;
    const baseY = h * 0.80;
    const travel = h * 0.145;
    const pxPerM = travel / opt.range;
    const mY = massY - opt.x * pxPerM;
    const bY = baseY - opt.base * pxPerM;

    // faint vertical guide at equilibrium
    ctx.save();
    ctx.strokeStyle = 'rgba(124,154,194,0.12)';
    ctx.setLineDash([3, 6]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(centerX, h * 0.06);
    ctx.lineTo(centerX, h * 0.90);
    ctx.stroke();
    ctx.restore();

    // spring + damper between mass and base
    const springX = centerX - 22;
    const damperX = centerX + 32;
    drawSpringV(ctx, springX, mY + massH / 2, bY - baseH / 2, 10, 12, C.cyan);
    if (p.c > 0) drawDamperV(ctx, damperX, mY + massH / 2, bY - baseH / 2, 'rgba(127,150,181,0.8)');

    // base plate
    roundRect(ctx, centerX - baseW / 2, bY - baseH / 2, baseW, baseH, 5);
    ctx.fillStyle = 'rgba(56, 78, 106, 0.92)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(160, 182, 211, 0.5)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.save();
    ctx.strokeStyle = 'rgba(160,182,211,0.35)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 7; i += 1) {
      const x = centerX - baseW / 2 + 14 + i * (baseW - 28) / 6;
      ctx.beginPath();
      ctx.moveTo(x, bY);
      ctx.lineTo(x - 9, bY + baseH * 0.55);
      ctx.stroke();
    }
    ctx.restore();

    // actuator + ground
    ctx.save();
    ctx.strokeStyle = 'rgba(127,150,181,0.5)';
    ctx.fillStyle = 'rgba(127,150,181,0.14)';
    ctx.lineWidth = 1.4;
    roundRect(ctx, centerX - 30, bY + baseH / 2, 60, 16, 4);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    drawGround(ctx, centerX - baseW * 0.56, centerX + baseW * 0.56, h - 28, 'rgba(127,150,181,0.4)');

    // mass
    roundRect(ctx, centerX - massW / 2, mY - massH / 2, massW, massH, 10);
    const grd = ctx.createLinearGradient(centerX - massW / 2, mY - massH / 2, centerX + massW / 2, mY + massH / 2);
    grd.addColorStop(0, '#213a5b');
    grd.addColorStop(0.55, '#162b46');
    grd.addColorStop(1, '#0f2035');
    ctx.fillStyle = grd;
    ctx.fill();
    ctx.strokeStyle = 'rgba(69,201,246,0.7)';
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.fillStyle = C.text;
    ctx.font = '700 15px ' + FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('m = ' + p.m.toFixed(2) + ' kg', centerX, mY);

    // arrows and labels
    const xLen = clamp(Math.abs(opt.x) * pxPerM, 0, 60);
    if (xLen > 2) {
      drawArrow(ctx, centerX - massW / 2 - 18, mY, centerX - massW / 2 - 18 - Math.sign(opt.x) * 0,
        mY - Math.sign(opt.x) * xLen, C.cyan, 2, 7);
    }
    const yLen = clamp(Math.abs(opt.base) * pxPerM, 0, 60);
    if (yLen > 2) {
      drawArrow(ctx, centerX + baseW / 2 + 14, bY, centerX + baseW / 2 + 14,
        bY - Math.sign(opt.base) * yLen, C.amber, 2, 7);
    }

    // labels
    ctx.font = '11px ' + FONT;
    ctx.fillStyle = C.muted;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('质量块 x', centerX - massW / 2 + 2, mY - massH / 2 - 12);
    ctx.fillStyle = C.amber;
    ctx.fillText('基座 y(t)', centerX + baseW / 2 + 24, bY);
    ctx.fillStyle = C.muted;
    ctx.font = '10px ' + MONO;
    ctx.fillText('x = ' + fmt(opt.x * 1000, 3) + ' mm', centerX - massW / 2 + 2, mY + massH / 2 + 14);
    ctx.fillStyle = C.amber;
    ctx.fillText('y = ' + fmt(opt.base * 1000, 3) + ' mm', centerX + baseW / 2 + 24, bY + 16);

    // top-left explanatory line
    ctx.fillStyle = C.faint;
    ctx.font = '10px ' + MONO;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('基础激励 y = Y cos(2πft)  ·  绝对位移 x  ·  T = X / Y', 16, 52);
    ctx.fillText('z = x − y = ' + fmt((opt.x - opt.base) * 1000, 3) + ' mm', 16, 68);

    // bottom caption
    ctx.fillStyle = C.muted;
    ctx.font = '11px ' + MONO;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillText('t = ' + fmt(opt.t, 2) + ' s   ·   ' + p.baseFreq.toFixed(1) + ' Hz 激励下 X/Y = ' + fmt(opt.T, 4), 16, h - 40);
  }

  function drawStage(canvas, opt) {
    const view = setupCanvas(canvas);
    if (!view) return;
    const { ctx, w, h } = view;
    paintBg(ctx, w, h);
    const p = opt.params;
    const isBase = p.excitation === 'base';
    if (isBase) drawBaseStage(ctx, w, h, opt, p);
    else drawLinearStage(ctx, w, h, opt, p, opt.range);

    // top overlay
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = C.cyan;
    ctx.font = '600 13px ' + FONT;
    ctx.fillText(opt.title, 16, 24);
    ctx.fillStyle = C.muted;
    ctx.font = '10px ' + MONO;
    ctx.fillText('视窗 ±' + fmt(opt.range * (isBase ? 1000 : 100), isBase ? 2 : 0) +
      (isBase ? ' mm' : ' cm') + ' · 自适应', 16, 40);
    ctx.textAlign = 'right';
    ctx.fillStyle = C.text;
    ctx.font = '700 14px ' + MONO;
    ctx.fillText('t = ' + fmt(opt.t, 2) + ' s', w - 16, 24);
    ctx.fillStyle = C.muted;
    ctx.font = '10px ' + FONT;
    ctx.fillText(opt.statusText || '', w - 16, 40);
    ctx.restore();
  }

  /* ------------------------------------------------------------------ */
  /* Time chart                                                         */
  /* ------------------------------------------------------------------ */

  function makeBox(w, h) {
    return {
      left: 48,
      right: w - 12,
      top: 24,
      bottom: h - 24,
      get width() { return this.right - this.left; },
      get height() { return this.bottom - this.top; }
    };
  }

  function sampleRows(samples, xMin, xMax) {
    const rows = [];
    for (const s of samples) {
      if (s.t >= xMin - 1e-9 && s.t <= xMax + 1e-9) rows.push(s);
    }
    return rows;
  }

  function drawTime(canvas, opt) {
    const view = setupCanvas(canvas);
    if (!view) return;
    const { ctx, w, h } = view;
    paintBg(ctx, w, h);
    const p = opt.params;
    const isBase = p.excitation === 'base';
    const scale = isBase ? 1000 : 100;
    const span = opt.window || 10;
    const xMax = Math.max(span, opt.now);
    const xMin = xMax - span;
    const box = makeBox(w, h);
    const rows = sampleRows(opt.samples, xMin, xMax);
    const analyticOn = !!opt.showAnalytic;
    const legend = [{ color: C.cyan, label: 'x' }];
    if (analyticOn) legend.push({ color: C.green, label: '解析', dash: [5, 4] });
    if (isBase) legend.push({ color: C.amber, label: 'y', dash: [2, 3] });

    const analyticPts = [];
    if (analyticOn) {
      for (let i = 0; i <= 260; i += 1) {
        const t = xMin + (i / 260) * span;
        const a = SP.analyticState(p, t);
        analyticPts.push({ t, x: a.x * scale, y: isBase ? SP.baseDisplacementAt(p, t) * scale : null });
      }
    }

    let maxAbs = 1e-9;
    for (const s of rows) maxAbs = Math.max(maxAbs, Math.abs(s.x * scale));
    for (const a of analyticPts) {
      if (Number.isFinite(a.x)) maxAbs = Math.max(maxAbs, Math.abs(a.x));
      if (isBase) maxAbs = Math.max(maxAbs, Math.abs(a.y));
    }
    if (isBase) {
      for (let i = 0; i <= 120; i += 1) {
        const t = xMin + (i / 120) * span;
        maxAbs = Math.max(maxAbs, Math.abs(p.baseAmp * Math.cos(2 * Math.PI * p.baseFreq * t) * scale));
      }
    }
    const minLim = isBase ? 0.005 : 0.05;
    const lim = Math.max(minLim, maxAbs * 1.14);
    const yTicks = axisTicks(-lim, lim, 5);
    const xTicks = axisTicks(xMin, xMax, 5);
    box.xTicks = xTicks.ticks;
    box.yTicks = yTicks.ticks;
    box.xStep = xTicks.step;
    box.yStep = yTicks.step;
    box.xZero = 0;
    box.yZero = 0;
    box.X = (t) => box.left + ((t - xMin) / (xMax - xMin)) * box.width;
    box.Y = (v) => box.top + ((lim - v) / (2 * lim)) * box.height;
    gridFrame(ctx, box);

    // base displacement (amber) behind mass displacement
    if (isBase) {
      ctx.save();
      ctx.strokeStyle = 'rgba(247,181,76,0.55)';
      ctx.lineWidth = 1.3;
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      for (let i = 0; i <= 240; i += 1) {
        const t = xMin + (i / 240) * span;
        const y = p.baseAmp * Math.cos(2 * Math.PI * p.baseFreq * t) * scale;
        const px = box.X(t);
        const py = box.Y(y);
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.restore();
    }

    // analytic curve
    if (analyticOn) {
      ctx.save();
      ctx.strokeStyle = 'rgba(65,221,152,0.72)';
      ctx.lineWidth = 1.3;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      let started = false;
      for (const a of analyticPts) {
        if (!Number.isFinite(a.x)) { started = false; continue; }
        const px = box.X(a.t);
        const py = box.Y(clamp(a.x, -lim, lim));
        if (!started) { ctx.moveTo(px, py); started = true; } else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.restore();
    }

    // sampled displacement
    ctx.save();
    ctx.strokeStyle = C.cyan;
    ctx.lineWidth = 1.8;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    let started = false;
    const step = Math.max(1, Math.ceil(rows.length / 1300));
    for (let i = 0; i < rows.length; i += step) {
      const s = rows[i];
      const px = box.X(s.t);
      const py = box.Y(clamp(s.x * scale, -lim, lim));
      if (!started) { ctx.moveTo(px, py); started = true; } else ctx.lineTo(px, py);
    }
    if (rows.length) {
      const s = rows[rows.length - 1];
      ctx.lineTo(box.X(s.t), box.Y(clamp(s.x * scale, -lim, lim)));
    }
    ctx.stroke();
    ctx.restore();

    // legend and notes
    drawLegend(ctx, legend, box.right - 4, 13);
    if (!analyticOn) {
      ctx.save();
      ctx.fillStyle = C.faint;
      ctx.font = '10px ' + FONT;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText('解析解：不适用（β>0 或 f_c>0）', box.left, 8);
      ctx.restore();
    }
    if (!rows.length) {
      ctx.save();
      ctx.fillStyle = C.faint;
      ctx.font = '11px ' + FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('按运行或快进生成时程', (box.left + box.right) / 2, (box.top + box.bottom) / 2);
      ctx.restore();
    }
  }

  /* ------------------------------------------------------------------ */
  /* Phase portrait                                                     */
  /* ------------------------------------------------------------------ */

  function drawPhase(canvas, opt) {
    const view = setupCanvas(canvas);
    if (!view) return;
    const { ctx, w, h } = view;
    paintBg(ctx, w, h);
    const p = opt.params;
    const isBase = p.excitation === 'base';
    const scaleX = isBase ? 1000 : 100;
    const scaleV = isBase ? 1000 : 1;
    const span = opt.window || 6;
    const tMax = Math.max(0, opt.now);
    const tMin = Math.max(0, tMax - span);
    const rows = opt.samples.filter((s) => s.t >= tMin - 1e-9 && s.t <= tMax + 1e-9);
    const box = makeBox(w, h);

    let maxX = 1e-9;
    let maxV = 1e-9;
    for (const s of rows) {
      maxX = Math.max(maxX, Math.abs(s.x * scaleX));
      maxV = Math.max(maxV, Math.abs(s.v * scaleV));
    }
    const limX = Math.max(isBase ? 0.005 : 0.05, maxX * 1.16);
    const limV = Math.max(isBase ? 0.02 : 0.05, maxV * 1.16);
    const xTicks = axisTicks(-limX, limX, 4);
    const yTicks = axisTicks(-limV, limV, 4);
    box.xTicks = xTicks.ticks;
    box.yTicks = yTicks.ticks;
    box.xStep = xTicks.step;
    box.yStep = yTicks.step;
    box.xZero = 0;
    box.yZero = 0;
    box.X = (x) => box.left + ((x + limX) / (2 * limX)) * box.width;
    box.Y = (v) => box.top + ((limV - v) / (2 * limV)) * box.height;
    gridFrame(ctx, box);

    if (rows.length > 1) {
      const cutoff = tMax - Math.min(1.6, span * 0.4);
      const drawSegment = (from, color, width) => {
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        let started = false;
        for (let i = 0; i < rows.length; i += 1) {
          if (rows[i].t < from) continue;
          const px = box.X(clamp(rows[i].x * scaleX, -limX, limX));
          const py = box.Y(clamp(rows[i].v * scaleV, -limV, limV));
          if (!started) { ctx.moveTo(px, py); started = true; } else ctx.lineTo(px, py);
        }
        ctx.stroke();
        ctx.restore();
      };
      drawSegment(tMin, 'rgba(69,201,246,0.28)', 1.2);
      drawSegment(cutoff, 'rgba(69,201,246,0.9)', 1.8);
    }

    const cur = opt.state;
    if (cur) {
      const px = box.X(clamp(cur.x * scaleX, -limX, limX));
      const py = box.Y(clamp(cur.v * scaleV, -limV, limV));
      ctx.save();
      ctx.fillStyle = C.amber;
      ctx.beginPath();
      ctx.arc(px, py, 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(247,181,76,0.35)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(px, py, 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (!rows.length) {
      ctx.save();
      ctx.fillStyle = C.faint;
      ctx.font = '11px ' + FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('运行后生成相平面轨迹', (box.left + box.right) / 2, (box.top + box.bottom) / 2);
      ctx.restore();
    }
    ctx.save();
    ctx.fillStyle = C.faint;
    ctx.font = '10px ' + FONT;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('x', box.left + 2, 6);
    ctx.textAlign = 'right';
    ctx.fillText('v', box.right - 2, 6);
    ctx.restore();
  }

  /* ------------------------------------------------------------------ */
  /* Energy                                                             */
  /* ------------------------------------------------------------------ */

  function drawEnergy(canvas, opt) {
    const view = setupCanvas(canvas);
    if (!view) return;
    const { ctx, w, h } = view;
    paintBg(ctx, w, h);
    const p = opt.params;
    const tMax = Math.max(10, opt.now);
    const tMin = tMax - 10;
    const box = makeBox(w, h);
    const rows = opt.samples.filter((s) => s.t >= tMin - 1e-9 && s.t <= tMax + 1e-9);
    let maxE = 0;
    const pts = [];
    for (const s of opt.samples) {
      const e = SP.energy(p, s);
      if (e > maxE) maxE = e;
    }
    for (const s of rows) pts.push({ t: s.t, e: SP.energy(p, s) });
    const yMax = Math.max(maxE * 1.1, 1e-7);
    const xTicks = axisTicks(tMin, tMax, 5);
    const yTicks = axisTicks(0, yMax, 4);
    box.xTicks = xTicks.ticks;
    box.yTicks = yTicks.ticks;
    box.xStep = xTicks.step;
    box.yStep = yTicks.step;
    box.xZero = null;
    box.yZero = null;
    box.X = (t) => box.left + ((t - tMin) / (tMax - tMin)) * box.width;
    box.Y = (e) => box.top + ((yMax - e) / yMax) * box.height;
    gridFrame(ctx, box);

    if (pts.length) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(box.X(pts[0].t), box.Y(0));
      for (const q of pts) ctx.lineTo(box.X(q.t), box.Y(clamp(q.e, 0, yMax)));
      ctx.lineTo(box.X(pts[pts.length - 1].t), box.Y(0));
      ctx.closePath();
      const grd = ctx.createLinearGradient(0, box.top, 0, box.bottom);
      grd.addColorStop(0, 'rgba(69,201,246,0.28)');
      grd.addColorStop(1, 'rgba(69,201,246,0.02)');
      ctx.fillStyle = grd;
      ctx.fill();
      ctx.strokeStyle = C.cyan;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      for (let i = 0; i < pts.length; i += 1) {
        const q = pts[i];
        const px = box.X(q.t);
        const py = box.Y(clamp(q.e, 0, yMax));
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.restore();
    }
    drawLegend(ctx, [{ color: C.cyan, label: 'E = ½mv² + ½kx² + ¼βx⁴' }], box.right - 4, 13);
    if (!pts.length) {
      ctx.save();
      ctx.fillStyle = C.faint;
      ctx.font = '11px ' + FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('运行后生成能量曲线', (box.left + box.right) / 2, (box.top + box.bottom) / 2);
      ctx.restore();
    }
  }

  /* ------------------------------------------------------------------ */
  /* Frequency response / transmissibility                              */
  /* ------------------------------------------------------------------ */

  function drawResponse(canvas, opt) {
    const view = setupCanvas(canvas);
    if (!view) return;
    const { ctx, w, h } = view;
    paintBg(ctx, w, h);
    const p = opt.params;
    const isBase = p.excitation === 'base';
    const nat = SP.natural(p);
    const z = nat.zeta;
    const box = makeBox(w, h);
    const rMin = isBase ? 0 : 0.25;
    const rMax = isBase ? 4 : 3;
    const theory = isBase
      ? (r) => SP.transmissibilityAtRatio(z, r)
      : (r) => {
        const den = p.k * Math.sqrt((1 - r * r) ** 2 + (2 * z * r) ** 2);
        return den > 1e-14 ? p.forceAmp / den : NaN;
      };
    const xTicks = axisTicks(rMin, rMax, 6);
    box.xTicks = xTicks.ticks;
    box.xStep = xTicks.step;
    box.xZero = null;

    // Isolation shading
    if (isBase) {
      const rx = Math.max(box.left, box.left + (Math.SQRT2 - rMin) / (rMax - rMin) * box.width);
      ctx.save();
      ctx.fillStyle = 'rgba(65,221,152,0.07)';
      ctx.fillRect(rx, box.top, box.right - rx, box.height);
      ctx.fillStyle = 'rgba(65,221,152,0.55)';
      ctx.font = '10px ' + FONT;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.fillText('r > √2 隔振区', box.right - 4, box.top + 6);
      ctx.restore();
    }

    if (isBase) {
      const yMin = 0.01;
      const yMax = 100;
      const lMin = Math.log10(yMin);
      const lMax = Math.log10(yMax);
      box.Y = (v) => box.top + ((lMax - Math.log10(clamp(v, yMin, yMax))) / (lMax - lMin)) * box.height;
      box.yTicks = [0.01, 0.1, 1, 10, 100];
      box.yStep = 1;
      box.yFormat = (v) => (v >= 1 ? String(v) : v.toFixed(v < 0.1 ? 2 : 1));
      box.X = (r) => box.left + ((r - rMin) / (rMax - rMin)) * box.width;
      gridFrame(ctx, box);

      // target transmissibility
      const target = opt.targetT !== undefined ? opt.targetT : 0.12;
      if (target > yMin && target < yMax) {
        const ty = box.Y(target);
        ctx.save();
        ctx.strokeStyle = 'rgba(247,181,76,0.55)';
        ctx.lineWidth = 1;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(box.left, ty);
        ctx.lineTo(box.right, ty);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = C.amber;
        ctx.font = '10px ' + MONO;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'bottom';
        ctx.fillText('目标 T=' + target.toFixed(2), box.left + 4, ty - 4);
        ctx.restore();
      }

      // theory curve
      ctx.save();
      ctx.strokeStyle = C.green;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i <= 360; i += 1) {
        const r = rMin + (i / 360) * (rMax - rMin);
        const t = theory(r);
        if (!Number.isFinite(t) || t <= 0) { started = false; continue; }
        const px = box.X(r);
        const py = box.Y(t);
        if (!started) { ctx.moveTo(px, py); started = true; } else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.restore();

      // guide lines at 1 and sqrt(2)
      for (const [rr, label] of [[1, 'f₀'], [Math.SQRT2, '√2']]) {
        const px = box.X(rr);
        ctx.save();
        ctx.strokeStyle = 'rgba(142,165,197,0.28)';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(px, box.top);
        ctx.lineTo(px, box.bottom);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = C.faint;
        ctx.font = '9px ' + MONO;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(label, px, box.bottom - 3);
        ctx.restore();
      }

      // sweep points
      if (opt.sweep && opt.sweep.points) {
        ctx.save();
        for (const q of opt.sweep.points) {
          if (q.r < rMin || q.r > rMax) continue;
          const t = q.T !== undefined ? q.T : null;
          if (!Number.isFinite(t) || t <= 0) continue;
          ctx.beginPath();
          ctx.arc(box.X(q.r), box.Y(t), 2.6, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(69,201,246,0.85)';
          ctx.fill();
        }
        ctx.restore();
      }
    } else {
      const yTicks = axisTicks(0, 1, 5);
      let maxTheory = 0;
      let finiteCount = 0;
      for (let i = 0; i <= 360; i += 1) {
        const r = rMin + (i / 360) * (rMax - rMin);
        const v = theory(r);
        if (Number.isFinite(v)) { maxTheory = Math.max(maxTheory, v); finiteCount += 1; }
      }
      const staticAmp = p.forceAmp / p.k;
      let yMax = Math.max(maxTheory * 1.12, staticAmp * 1.2, 1e-9);
      yMax = Math.min(yMax, Math.max(staticAmp * 80, 1e-9));
      if (!(yMax > 0)) yMax = 1;
      box.X = (r) => box.left + ((r - rMin) / (rMax - rMin)) * box.width;
      box.Y = (v) => box.top + ((yMax - clamp(v, 0, yMax)) / yMax) * box.height;
      box.yTicks = axisTicks(0, yMax, 5).ticks;
      box.yStep = axisTicks(0, yMax, 5).step;
      gridFrame(ctx, box);

      ctx.save();
      ctx.strokeStyle = C.green;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i <= 360; i += 1) {
        const r = rMin + (i / 360) * (rMax - rMin);
        const v = theory(r);
        if (!Number.isFinite(v)) { started = false; continue; }
        const px = box.X(r);
        const py = box.Y(v);
        if (!started) { ctx.moveTo(px, py); started = true; } else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.restore();

      const res = SP.resonance(p);
      const guide = res.exists && res.freq ? res.ratio : 1;
      const px = box.X(guide);
      ctx.save();
      ctx.strokeStyle = 'rgba(247,181,76,0.45)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(px, box.top);
      ctx.lineTo(px, box.bottom);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = C.amber;
      ctx.font = '9px ' + MONO;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(res.exists ? 'r_r' : 'r=1', px, box.bottom - 3);
      ctx.restore();

      if (opt.sweep && opt.sweep.points) {
        ctx.save();
        for (const q of opt.sweep.points) {
          if (q.r < rMin || q.r > rMax) continue;
          if (!Number.isFinite(q.amplitude)) continue;
          ctx.beginPath();
          ctx.arc(box.X(q.r), box.Y(q.amplitude), 2.6, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(69,201,246,0.85)';
          ctx.fill();
        }
        ctx.restore();
      }
    }

    // current operating point
    const currentR = isBase ? p.baseFreq / nat.fn : p.driveFreq / nat.fn;
    if (currentR >= rMin && currentR <= rMax) {
      const currentY = isBase
        ? SP.transmissibility(p).T
        : (opt.currentAmplitude !== undefined ? opt.currentAmplitude : theory(currentR));
      if (Number.isFinite(currentY) && currentY > 0) {
        const px = box.X(currentR);
        const py = box.Y(currentY);
        ctx.save();
        ctx.strokeStyle = 'rgba(247,181,76,0.45)';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 4]);
        ctx.beginPath();
        ctx.moveTo(px, box.top);
        ctx.lineTo(px, box.bottom);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = C.amber;
        ctx.beginPath();
        ctx.arc(px, py, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(8,18,31,0.9)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.restore();
      }
    }

    const legend = [{ color: C.green, label: isBase ? '理论 T(r)' : '理论 X(r)' }];
    if (opt.sweep && opt.sweep.points) legend.push({ color: C.cyan, label: '数值扫频' });
    legend.push({ color: C.amber, label: '当前' });
    drawLegend(ctx, legend, box.right - 4, 13);

    if (p.beta > 0) {
      ctx.save();
      ctx.fillStyle = C.faint;
      ctx.font = '10px ' + FONT;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText('β>0：理论曲线按线性(β=0)计算，仅作参考', box.left, 6);
      ctx.restore();
    }
    if (!isBase && p.forceAmp <= 0) {
      ctx.save();
      ctx.fillStyle = C.faint;
      ctx.font = '11px ' + FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('F₀ = 0：无受迫稳态', (box.left + box.right) / 2, (box.top + box.bottom) / 2);
      ctx.restore();
    }
  }

  root.SpringRender = {
    COLORS: C,
    FONT,
    MONO,
    drawStage,
    drawTime,
    drawPhase,
    drawEnergy,
    drawResponse,
    fmt
  };
})(typeof window !== 'undefined' ? window : globalThis);
