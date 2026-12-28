// Small canvas plotting helpers: high-DPI canvases that redraw on resize and theme change,
// linear and log scales with tick generation, axes, and a hover tooltip on the nearest mark.

export const css = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// A canvas inside `host` whose height follows `aspect` (height/width), bounded by minH and maxH (px).
// draw(ctx, w, h) is called with CSS-pixel coordinates.
export function canvasPlot(host, { aspect = 0.62, minH = 220, maxH = 520, draw }) {
  const cv = document.createElement('canvas');
  host.appendChild(cv);
  const tip = document.createElement('div'); tip.className = 'tip'; host.appendChild(tip);
  const st = { cv, ctx: cv.getContext('2d'), w: 0, h: 0, hits: [], tip, draw, pinned: false };
  function size() {
    const w = host.clientWidth; const a = typeof aspect === 'function' ? aspect(w) : aspect; const h = Math.round(Math.min(maxH, Math.max(minH, w * a)));
    host.style.height = h + 'px';
    const d = Math.min(window.devicePixelRatio || 1, 2.5);
    cv.width = Math.round(w * d); cv.height = Math.round(h * d);
    st.w = w; st.h = h; st.ctx.setTransform(d, 0, 0, d, 0, 0);
    st.redraw();
  }
  st.redraw = () => { if (!st.w) return; st.hits = []; st.ctx.clearRect(0, 0, st.w, st.h); st.draw(st.ctx, st.w, st.h, st); };
  new ResizeObserver(size).observe(host);
  window.addEventListener('themechange', () => st.redraw());
  // tooltip: nearest registered hit within its radius
  function move(e) {
    const r = cv.getBoundingClientRect(); const x = e.clientX - r.left, y = e.clientY - r.top;
    let best = null, bd = Infinity;
    for (const h of st.hits) { const d = Math.hypot(h.x - x, h.y - y); if (d < (h.r || 14) && d < bd) { bd = d; best = h; } }
    if (best) {
      tip.innerHTML = best.html; tip.classList.add('on');
      const tw = tip.offsetWidth; const left = Math.min(Math.max(best.x, tw / 2 + 4), st.w - tw / 2 - 4);
      tip.style.left = left + 'px'; tip.style.top = best.y + 'px';
      if (best.y - tip.offsetHeight - 14 < 0) tip.style.transform = 'translate(-50%, 14px)'; else tip.style.transform = '';
    } else tip.classList.remove('on');
    if (st.onhover) st.onhover(best, e);
  }
  cv.addEventListener('pointermove', move);
  cv.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') move(e); });
  cv.addEventListener('pointerleave', () => tip.classList.remove('on'));
  return st;
}

// ---- scales
export function linear(d0, d1, r0, r1) {
  const f = v => r0 + (v - d0) / (d1 - d0) * (r1 - r0);
  f.inv = p => d0 + (p - r0) / (r1 - r0) * (d1 - d0); f.domain = [d0, d1]; f.log = false; return f;
}
export function logScale(d0, d1, r0, r1) {
  const l0 = Math.log10(d0), l1 = Math.log10(d1);
  const f = v => r0 + (Math.log10(v) - l0) / (l1 - l0) * (r1 - r0);
  f.inv = p => 10 ** (l0 + (p - r0) / (r1 - r0) * (l1 - l0)); f.domain = [d0, d1]; f.log = true; return f;
}
export function niceTicks(a, b, n = 5) {
  if (a > b) [a, b] = [b, a];
  const span = b - a; const step0 = span / Math.max(1, n);
  const mag = 10 ** Math.floor(Math.log10(step0)); const err = step0 / mag;
  const step = (err >= 7.5 ? 10 : err >= 3.5 ? 5 : err >= 1.5 ? 2 : 1) * mag;
  const out = []; for (let v = Math.ceil(a / step - 1e-9) * step; v <= b + step * 1e-9; v += step) out.push(+v.toPrecision(12));
  return out;
}
export function logTicks(a, b) {
  const out = []; const e0 = Math.floor(Math.log10(a)), e1 = Math.ceil(Math.log10(b));
  const many = e1 - e0 > 4;
  for (let e = e0; e <= e1; e++) for (const m of (many ? [1] : [1, 2, 5])) { const v = m * 10 ** e; if (v >= a * 0.999 && v <= b * 1.001) out.push(v); }
  return out;
}
export const fmt = (v, d) => {
  if (d !== undefined) return v.toFixed(d);
  const a = Math.abs(v);
  if (a !== 0 && (a < 1e-3 || a >= 1e5)) { const e = Math.floor(Math.log10(a)); const m = v / 10 ** e; return (Math.abs(m - 1) < 1e-9 ? '' : +m.toFixed(1) + '×') + '10' + sup(e); }
  return String(+v.toPrecision(4));
};
const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
export const sup = e => String(e).split('').map(c => SUP[c]).join('');

// Frame with gridlines, ticks and labels. box = {l, t, r, b} plot rectangle in px.
export function axes(ctx, box, X, Y, { xlabel = '', ylabel = '', xticks, yticks, xfmt = fmt, yfmt = fmt, grid = true, small = false } = {}) {
  const fs = small ? 11 : 12;
  ctx.save();
  ctx.font = `${fs}px ${css('--sans')}`;
  const xt = xticks || (X.log ? logTicks(...X.domain) : niceTicks(...X.domain, Math.max(2, Math.round((box.r - box.l) / 80))));
  const yt = yticks || (Y.log ? logTicks(...Y.domain) : niceTicks(...Y.domain, Math.max(2, Math.round((box.b - box.t) / 55))));
  ctx.strokeStyle = css('--grid'); ctx.lineWidth = 1;
  if (grid) {
    ctx.beginPath();
    for (const v of xt) { const x = Math.round(X(v)) + .5; ctx.moveTo(x, box.t); ctx.lineTo(x, box.b); }
    for (const v of yt) { const y = Math.round(Y(v)) + .5; ctx.moveTo(box.l, y); ctx.lineTo(box.r, y); }
    ctx.stroke();
  }
  ctx.strokeStyle = css('--axis'); ctx.beginPath();
  ctx.moveTo(box.l + .5, box.t); ctx.lineTo(box.l + .5, box.b + .5); ctx.lineTo(box.r, box.b + .5); ctx.stroke();
  ctx.fillStyle = css('--text-2');
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  for (const v of xt) { const x = X(v); ctx.beginPath(); ctx.moveTo(x, box.b); ctx.lineTo(x, box.b + 4); ctx.stroke(); ctx.fillText(xfmt(v), x, box.b + 7); }
  ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  for (const v of yt) { const y = Y(v); ctx.beginPath(); ctx.moveTo(box.l - 4, y); ctx.lineTo(box.l, y); ctx.stroke(); ctx.fillText(yfmt(v), box.l - 7, y); }
  ctx.fillStyle = css('--text-2'); ctx.font = `500 ${fs}px ${css('--sans')}`;
  if (xlabel) { ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.fillText(xlabel, (box.l + box.r) / 2, box.b + 40); }
  if (ylabel) { ctx.save(); ctx.translate(2, (box.t + box.b) / 2); ctx.rotate(-Math.PI / 2); ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillText(ylabel, 0, 0); ctx.restore(); }
  ctx.restore();
}

export function dot(ctx, x, y, r, fill, ring) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI);
  if (ring) { ctx.lineWidth = 2; ctx.strokeStyle = ring; ctx.stroke(); }
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
}
export function clip(ctx, box) { ctx.save(); ctx.beginPath(); ctx.rect(box.l, box.t, box.r - box.l, box.b - box.t); ctx.clip(); }

// Debounced "the user stopped dragging" helper for sliders.
export function bindRange(input, out, fmtv, onInput) {
  const upd = () => { const v = +input.value; if (out) out.textContent = fmtv(v); onInput(v); };
  input.addEventListener('input', upd); upd();
}
