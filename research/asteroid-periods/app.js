// Interactive parts of the asteroid-periods page. Data files are built by tools/build_periods_data.py from the
// public repository github.com/sehajchawla/gaia-dr4-period-reliability.
import { css, canvasPlot, linear, logScale, axes, dot, clip, bindRange, reducedMotion } from '../../assets/js/plot.js';
import { mat, drawEllipsoid } from '../../assets/js/ellipsoid.js';

const $ = id => document.getElementById(id);
const load = f => fetch('data/' + f).then(r => { if (!r.ok) throw new Error(f); return r.json(); });
const pct = (x, d = 1) => (100 * x).toFixed(d) + '%';
const D2R = Math.PI / 180;
const SUN = (() => { const v = [-0.55, 0.5, 0.67]; const l = Math.hypot(...v); return v.map(x => x / l); })();
const fmtP = p => p >= 100 ? p.toFixed(1) + ' h' : p >= 10 ? p.toFixed(2) + ' h' : p.toFixed(3) + ' h';

function animate(el, step) {
  let on = false, raf = 0, last = 0;
  const loop = t => { const dt = last ? Math.min(0.1, (t - last) / 1000) : 0; last = t; step(dt); if (on) raf = requestAnimationFrame(loop); };
  new IntersectionObserver(es => { const v = es[0].isIntersecting; if (v && !on) { on = true; last = 0; raf = requestAnimationFrame(loop); } if (!v && on) { on = false; cancelAnimationFrame(raf); } }).observe(el);
}

// Relation of a DR4 period to a reference period, with the paper's 2% tolerance and the alias families (0.05 c/d).
function relation(P, Pref) {
  const R = P / Pref;
  if (Math.abs(R - 1) <= 0.02) return { key: 'correct', short: 'agrees (within 2%)', text: 'agrees with it within 2%' };
  if (Math.abs(R / 2 - 1) <= 0.02) return { key: 'doubled', short: 'twice as long (doubled)', text: 'is twice as long: doubled' };
  if (Math.abs(2 * R - 1) <= 0.02) return { key: 'halved', short: 'half as long', text: 'is half as long' };
  const Fd = 48 / P, Fl = 48 / Pref;
  for (const [lab, v] of [['F − 12', Fl - 12], ['12 − F', 12 - Fl], ['F − 16', Fl - 16], ['16 − F', 16 - Fl], ['28 − F', 28 - Fl]])
    if (Math.abs(Fd - v) <= 0.05) return { key: 'alias', short: `alias (F<sub>DR4</sub> = ${lab})`, text: `lies on an alias of Gaia’s spin (F<sub>DR4</sub> = ${lab})` };
  return { key: 'other', short: `different (ratio ${R.toFixed(3)})`, text: `is different (ratio ${R.toFixed(3)})` };
}

// ======================================================================= hero illustration
function hero() {
  const ax = [1, 0.55, 0.45], tilt = 62 * D2R;
  const rot = ph => mat.mul(mat.rx(-tilt), mat.rz(ph));
  const area = ph => { const v = mat.app(mat.T(rot(ph)), [0, 0, 1]); return Math.hypot(v[0] / ax[0], v[1] / ax[1], v[2] / ax[2]) * ax[0] * ax[1] * ax[2]; };
  const mag = ph => -2.5 * Math.log10(area(ph));
  let rng = 7; const rand = () => (rng = (rng * 16807) % 2147483647) / 2147483647;
  const samples = Array.from({ length: 14 }, () => rand() * 4 * Math.PI);
  let ph = 0;
  const P = canvasPlot($('hero'), {
    aspect: 0.85, minH: 280, maxH: 460, draw(ctx, w, h) {
      const hb = h * 0.56, sc = Math.min(w, hb) * 0.42;
      drawEllipsoid(ctx, w / 2, hb / 2 + 6, sc, ax, rot(ph), SUN, { color: css('--body'), axis: true, axisColor: css('--text-3'), axisLen: 1.7 });
      const box = { l: 14, r: w - 14, t: hb + 18, b: h - 16 };
      let lo = Infinity, hi = -Infinity; for (let p = 0; p < 2 * Math.PI; p += 0.05) { const m = mag(p); lo = Math.min(lo, m); hi = Math.max(hi, m); }
      const X = linear(0, 4 * Math.PI, box.l, box.r), Y = linear(hi + 0.05, lo - 0.05, box.b, box.t);
      ctx.strokeStyle = css('--grid'); ctx.lineWidth = 1; ctx.strokeRect(box.l + .5, box.t + .5, box.r - box.l, box.b - box.t);
      ctx.beginPath(); for (let p = 0; p <= 4 * Math.PI; p += 0.03) { const x = X(p), y = Y(mag(p)); p ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
      ctx.strokeStyle = css('--ref'); ctx.lineWidth = 1.5; ctx.stroke();
      for (const s of samples) dot(ctx, X(s), Y(mag(s)), 4.5, css('--accent'), css('--surface'));
      const cp = ph % (4 * Math.PI); ctx.strokeStyle = css('--accent-2'); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(X(cp), box.t); ctx.lineTo(X(cp), box.b); ctx.stroke();
      ctx.fillStyle = css('--text-3'); ctx.font = `11px ${css('--sans')}`; ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillText('brightness over two rotations', box.l + 6, box.t + 5);
    }
  });
  if (reducedMotion()) return;
  animate($('hero'), dt => { ph += dt * 0.9; P.redraw(); });
}

// ======================================================================= step 1: fold real DR4 photometry
function fit2h(t, y, P) {   // two-harmonic Fourier series by normal equations; returns variance explained and coefficients
  const n = t.length, A = Array.from({ length: 5 }, () => new Float64Array(5)), b = new Float64Array(5), row = new Float64Array(5);
  const w = 2 * Math.PI * 24 / P;
  for (let i = 0; i < n; i++) {
    const p = w * t[i]; row[0] = 1; row[1] = Math.cos(p); row[2] = Math.sin(p); row[3] = Math.cos(2 * p); row[4] = Math.sin(2 * p);
    for (let j = 0; j < 5; j++) { b[j] += row[j] * y[i]; for (let k = 0; k < 5; k++) A[j][k] += row[j] * row[k]; }
  }
  for (let c = 0; c < 5; c++) {       // Gaussian elimination with partial pivoting
    let m = c; for (let r = c + 1; r < 5; r++) if (Math.abs(A[r][c]) > Math.abs(A[m][c])) m = r;
    [A[c], A[m]] = [A[m], A[c]]; [b[c], b[m]] = [b[m], b[c]];
    for (let r = c + 1; r < 5; r++) { const f = A[r][c] / A[c][c]; for (let k = c; k < 5; k++) A[r][k] -= f * A[c][k]; b[r] -= f * b[c]; }
  }
  const c = new Float64Array(5); for (let r = 4; r >= 0; r--) { let s = b[r]; for (let k = r + 1; k < 5; k++) s -= A[r][k] * c[k]; c[r] = s / A[r][r]; }
  let mu = 0; for (const v of y) mu += v; mu /= n;
  let ss = 0, sr = 0, rm = 0; const res = new Float64Array(n);
  for (let i = 0; i < n; i++) { const p = w * t[i]; res[i] = y[i] - (c[0] + c[1] * Math.cos(p) + c[2] * Math.sin(p) + c[3] * Math.cos(2 * p) + c[4] * Math.sin(2 * p)); rm += res[i]; ss += (y[i] - mu) ** 2; }
  rm /= n; for (let i = 0; i < n; i++) sr += (res[i] - rm) ** 2;
  return { v: 1 - sr / ss, c };
}
function refine(t, y, P0) { let best = null; for (let i = -200; i <= 200; i++) { const P = P0 * (1 + 0.001 * i / 200); const f = fit2h(t, y, P); if (!best || f.v > best.v) best = { P, ...f }; } return best; }

const EXNOTE = {
  '4954': 'Eric has a large amplitude (0.8 mag) and a clear double-peaked lightcurve. DR4 finds the right period. Note that half the period fits almost as well in the top plot: two identical halves fold onto each other. The model’s assumption of two maxima per rotation decides between them, correctly here.',
  '10': 'Hygiea is nearly round. Folded at its true period of 13.83 h (known from disk-resolved images) the curve has one maximum per rotation. Folded at twice that, it shows two identical halves, which the ellipsoid reads as the two maxima of one rotation. DR4 reports 27.66 h.',
  '5186': 'Donalu rotates fast (3.15 h). Its DR4 period of 14.77 h sits on the alias F<sub>DR4</sub> = F − 12 of Step 3, and fits the data clearly worse than the true period.',
  'rhea': 'Saturn’s moon Rhea always turns the same face to Saturn, so it rotates once per orbit (108.4 h). Its leading side is brighter, so its brightness varies once per rotation, and DR4 gives twice the orbital period.',
};
function folding(examples) {
  let ex = examples[0], cur = null;
  const chips = $('exChips');
  examples.forEach((e, i) => { const b = document.createElement('button'); b.className = 'chip'; b.type = 'button'; b.textContent = e.label; b.dataset.i = i; b.addEventListener('click', () => pick(i)); chips.appendChild(b); });
  const pg = canvasPlot($('pgPlot'), {
    aspect: w => (w < 600 ? 0.5 : 0.3), minH: 190, maxH: 300, draw(ctx, w, h, st) {
      const box = { l: 46, t: 8, r: w - 10, b: h - 44 }, X = logScale(2, 500, box.l, box.r), Y = linear(0, 1, box.b, box.t);
      st.X = X; st.box = box;
      axes(ctx, box, X, Y, { xlabel: 'Trial period (hours)', ylabel: 'Fit quality', xticks: [2, 5, 10, 20, 50, 100, 200, 500], yfmt: v => v.toFixed(1) });
      clip(ctx, box);
      ctx.beginPath(); ex.pgP.forEach((p, i) => { const x = X(p), y = Y(Math.max(0, ex.pgV[i])); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
      ctx.strokeStyle = css('--text-3'); ctx.lineWidth = 1; ctx.stroke();
      const mark = (p, col, wdt) => { ctx.strokeStyle = col; ctx.lineWidth = wdt; ctx.beginPath(); ctx.moveTo(X(p), box.t); ctx.lineTo(X(p), box.b); ctx.stroke(); };
      mark(ex.Pref, css('--accent-2'), 2); mark(ex.Pdr4, css('--accent'), 2); if (cur) { ctx.setLineDash([4, 3]); mark(cur.P, css('--text'), 1.5); ctx.setLineDash([]); }
      ctx.restore();
    }
  });
  pg.onhover = (_, e) => { const r = pg.cv.getBoundingClientRect(), x = e.clientX - r.left; const t = pg.tip; if (!pg.X || x < pg.box.l || x > pg.box.r) { t.classList.remove('on'); return; } t.innerHTML = `${fmtP(pg.X.inv(x))} · tap to fold`; t.style.left = x + 'px'; t.style.top = (pg.box.t + 6) + 'px'; t.style.transform = 'translate(-50%, 0)'; t.classList.add('on'); };
  pg.cv.addEventListener('click', e => {
    const r = pg.cv.getBoundingClientRect(), x = e.clientX - r.left; if (x < pg.box.l || x > pg.box.r) return;
    const P0 = pg.X.inv(x); let bi = 0, bd = Infinity;  // best periodogram peak within ±4 px
    ex.pgP.forEach((p, i) => { const d = Math.abs(pg.X(p) - x); if (d <= 4 && (bd > 4 || ex.pgV[i] > ex.pgV[bi])) { bi = i; bd = d; } });
    fold(bd <= 4 ? ex.pgP[bi] : P0);
  });
  const fp = canvasPlot($('foldPlot'), {
    aspect: w => (w < 600 ? 0.7 : 0.38), minH: 220, maxH: 360, draw(ctx, w, h) {
      if (!cur) return;
      const box = { l: 52, t: 8, r: w - 10, b: h - 44 };
      let lo = Infinity, hi = -Infinity; for (const v of ex.y) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
      const pad = 0.1 * (hi - lo), X = linear(0, 2, box.l, box.r), Y = linear(hi + pad, lo - pad, box.b, box.t);
      axes(ctx, box, X, Y, { xlabel: 'Rotation phase (two rotations)', ylabel: 'Δ magnitude', xticks: [0, 0.5, 1, 1.5, 2], yfmt: v => v.toFixed(2) });
      clip(ctx, box);
      const c = cur.c, w0 = 2 * Math.PI;
      ctx.beginPath(); for (let x = 0; x <= 2.0001; x += 0.005) { const p = w0 * x; const y = c[0] + c[1] * Math.cos(p) + c[2] * Math.sin(p) + c[3] * Math.cos(2 * p) + c[4] * Math.sin(2 * p); x ? ctx.lineTo(X(x), Y(y)) : ctx.moveTo(X(x), Y(y)); }
      ctx.strokeStyle = css('--text-2'); ctx.lineWidth = 1.5; ctx.stroke();
      const col = cur.which === 'ref' ? css('--accent-2') : cur.which === 'dr4' ? css('--accent') : css('--text-2'), surf = css('--surface');
      ex.t.forEach((t, i) => { const ph = ((t * 24 / cur.P) % 1 + 1) % 1; for (const k of [0, 1]) dot(ctx, X(ph + k), Y(ex.y[i]), 3.5, col, surf); });
      ctx.restore();
    }
  });
  function fold(P0, which) {
    const f = refine(ex.t, ex.y, P0); cur = { ...f, which: which || 'user' };
    $('foldP').textContent = fmtP(cur.P);
    const rel = relation(cur.P, ex.Pref);
    const row = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
    $('foldFacts').innerHTML = row('Fold period', fmtP(cur.P)) + row('Variance explained', pct(cur.v, 0)) +
      row(ex.kind === 'orbital' ? 'Against the orbital period' : 'Against the ground-based period', rel.short) + row('Transits', ex.t.length);
    pg.redraw(); fp.redraw();
  }
  function pick(i) {
    ex = examples[i];
    chips.querySelectorAll('.chip').forEach(c => c.setAttribute('aria-pressed', String(+c.dataset.i === i)));
    $('foldRef').textContent = ex.kind === 'orbital' ? `Fold at orbital period (${fmtP(ex.Pref)})` : `Fold at ground-based period (${fmtP(ex.Pref)})`;
    $('foldDr4').textContent = `Fold at DR4 period (${fmtP(ex.Pdr4)})`;
    $('exNote').innerHTML = EXNOTE[ex.key];
    fold(ex.Pref, 'ref');
  }
  $('foldRef').addEventListener('click', () => fold(ex.Pref, 'ref'));
  $('foldDr4').addEventListener('click', () => fold(ex.Pdr4, 'dr4'));
  pick(1);
}

// ======================================================================= step 2: doubling vs amplitude; satellites
function doubling(T) {
  const a = T.amp, idx = a.n.map((n, i) => i).filter(i => a.n[i] >= 10);
  const lab = s => s.replace(/[(\]]/g, '').split(',').map(v => +v).map((v, k) => k === 1 && v >= 3 ? '' : v).join('–').replace(/–$/, '+');
  canvasPlot($('ampPlot'), {
    aspect: 0.7, minH: 230, maxH: 340, draw(ctx, w, h, st) {
      const box = { l: 50, t: 10, r: w - 10, b: h - 46 }, n = idx.length;
      const X = linear(-0.5, n - 0.5, box.l, box.r), Y = linear(0, 0.35, box.b, box.t);
      axes(ctx, box, X, Y, { xlabel: 'Lightcurve amplitude (mag)', ylabel: 'Doubled', xticks: idx.map((_, k) => k), xfmt: k => lab(a.bin[idx[k]]), yfmt: v => Math.round(v * 100) + '%' });
      const col = css('--accent-2'), surf = css('--surface');
      idx.forEach((i, k) => {
        ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(X(k), Y(a.d_lo[i])); ctx.lineTo(X(k), Y(a.d_hi[i])); ctx.stroke();
        dot(ctx, X(k), Y(a.dshare[i]), 6, col, surf);
        st.hits.push({ x: X(k), y: Y(a.dshare[i]), html: `amplitude ${lab(a.bin[i])} mag<br><b>${pct(a.dshare[i])}</b> doubled · ${a.n[i]} asteroids` });
      });
    }
  });
  const s = T.satellites;
  $('satTable').innerHTML = '<thead><tr><th>Object</th><th>True period</th><th>DR4 period</th><th>Ratio</th></tr></thead><tbody>' +
    s.name.map((n, i) => `<tr><td>${n}${n === 'Phoebe' ? ' <span class="badge">not locked</span>' : ''}</td><td>${fmtP(s.Pref[i])}</td><td>${fmtP(s.P[i])}</td><td>${s.ratio[i].toFixed(3)}</td></tr>`).join('') + '</tbody>';
}

// ======================================================================= step 3: aliases
const FAM = [['F − 12', F => F - 12], ['12 − F', F => 12 - F], ['F − 16', F => F - 16], ['16 − F', F => 16 - F], ['28 − F', F => 28 - F]];
function aliases(T, L) {
  let P = 3;
  const win = canvasPlot($('winPlot'), {
    aspect: 0.7, minH: 230, maxH: 340, draw(ctx, w, h) {
      const box = { l: 46, t: 10, r: w - 10, b: h - 46 }, X = linear(0, 32, box.l, box.r), Y = linear(0, 0.18, box.b, box.t);
      axes(ctx, box, X, Y, { xlabel: 'Frequency (cycles per day)', ylabel: 'Window power', xticks: [0, 4, 8, 12, 16, 20, 24, 28, 32], yfmt: v => v.toFixed(2) });
      clip(ctx, box);
      const F = 48 / P;
      ctx.strokeStyle = css('--accent-3'); ctx.setLineDash([4, 3]); ctx.lineWidth = 1.5;
      for (const [, f] of FAM) { const v = f(F); if (v > 0.024 && v <= 20) { ctx.beginPath(); ctx.moveTo(X(v), box.t); ctx.lineTo(X(v), box.b); ctx.stroke(); } }
      ctx.setLineDash([]); ctx.strokeStyle = css('--accent'); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(X(F), box.t); ctx.lineTo(X(F), box.b); ctx.stroke();
      ctx.beginPath(); T.window.f.forEach((f, i) => { const x = X(f), y = Y(T.window.W[i]); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
      ctx.strokeStyle = css('--text-2'); ctx.lineWidth = 1; ctx.stroke();
      ctx.restore();
    }
  });
  const FL = L.PL.map(p => 48 / p), FD = L.P.map(p => 48 / p);
  const ff = canvasPlot($('ffPlot'), {
    aspect: 0.85, minH: 260, maxH: 420, draw(ctx, w, h, st) {
      const box = { l: 46, t: 10, r: w - 10, b: h - 46 }, X = linear(0, 24, box.l, box.r), Y = linear(0, 20, box.b, box.t);
      axes(ctx, box, X, Y, { xlabel: 'Ground-based F (cycles per day)', ylabel: 'DR4 F (cycles per day)', xticks: [0, 4, 8, 12, 16, 20, 24], yticks: [0, 4, 8, 12, 16, 20] });
      clip(ctx, box);
      ctx.strokeStyle = css('--accent-3'); ctx.setLineDash([4, 3]); ctx.lineWidth = 1;
      for (const [, f] of FAM) { ctx.beginPath(); for (let x = 0; x <= 24; x += 0.1) { const y = f(x); ctx.lineTo(X(x), Y(y)); } ctx.stroke(); }
      ctx.setLineDash([]);
      const F = 48 / P; ctx.strokeStyle = css('--accent'); ctx.globalAlpha = 0.5; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(X(F), box.t); ctx.lineTo(X(F), box.b); ctx.stroke(); ctx.globalAlpha = 1;
      const groups = [[c => c === 0 || c === 2 || c === 3 || c === 4, css('--ref'), 0.35], [c => c === 1, css('--accent'), 0.35], [c => c === 5, css('--accent-3'), 0.9]];
      const r = w < 500 ? 1.3 : 1.6;
      for (const [sel, col, al] of groups) {
        ctx.fillStyle = col; ctx.globalAlpha = al; ctx.beginPath();
        for (let i = 0; i < FL.length; i++) if (sel(L.cls[i]) && FL[i] <= 24) { const x = X(FL[i]), y = Y(FD[i]); ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, 2 * Math.PI); }
        ctx.fill();
      }
      ctx.globalAlpha = 1; ctx.restore();
      for (let i = 0; i < FL.length; i++) if (L.cls[i] === 5) st.hits.push({ x: X(FL[i]), y: Y(FD[i]), r: 6, html: `<b>(${L.num[i]}) ${L.name[i]}</b><br>ground ${fmtP(L.PL[i])} · DR4 ${fmtP(L.P[i])}` });
    }
  });
  const inp = $('aliasP'), toP = v => 2 * 15 ** (v / 1000), toV = p => Math.round(1000 * Math.log(p / 2) / Math.log(15));
  inp.value = toV(3);
  bindRange(inp, $('aliasPOut'), v => fmtP(toP(v)), v => {
    P = toP(v); const F = 48 / P;
    const row = (k, val) => `<div><dt>${k}</dt><dd>${val}</dd></div>`;
    let html = row('Lightcurve frequency F', F.toFixed(2) + ' per day');
    for (const [lab, f] of FAM) { const v2 = f(F); if (v2 > 0.024 && v2 <= 20) html += row(`Alias F<sub>DR4</sub> = ${lab}`, fmtP(48 / v2)); }
    $('aliasOut').innerHTML = html; win.redraw(); ff.redraw();
  });
}

// ======================================================================= step 4: ratio histogram
function ratios(L) {
  let U = 3, aMin = 0, aMax = 1.5;
  const NB = 90, L0 = -1, L1 = 1;   // bins in log10(R)
  const cat = c => (c === 1 ? 0 : c === 2 || c === 3 ? 1 : c === 5 ? 2 : 3);
  function sel() {
    const out = []; const all = aMin <= 0 && aMax >= 1.5;
    for (let i = 0; i < L.P.length; i++) {
      if (U === 3 && L.U[i] !== 3) continue;
      const A = L.A[i];
      if (!all && (A == null || A < aMin || (aMax < 1.5 && A > aMax))) continue;
      out.push(i);
    }
    return out;
  }
  const P = canvasPlot($('ratioPlot'), {
    aspect: w => (w < 600 ? 0.75 : 0.42), minH: 240, maxH: 400, draw(ctx, w, h, st) {
      const ids = sel(), H = Array.from({ length: NB }, () => [0, 0, 0, 0]);
      for (const i of ids) { const lr = Math.log10(L.P[i] / L.PL[i]); const b = Math.min(NB - 1, Math.max(0, Math.floor((lr - L0) / (L1 - L0) * NB))); H[b][cat(L.cls[i])]++; }
      const mx = Math.max(1, ...H.map(b => b[0] + b[1] + b[2] + b[3]));
      const box = { l: 50, t: 10, r: w - 10, b: h - 46 }, X = logScale(0.1, 10, box.l, box.r);
      const Ys = v => box.b - Math.sqrt(v / mx) * (box.b - box.t);   // square-root scale so that small bars stay visible
      const ticks = [1, 10, 50, 100, 200, 500, 1000, 2000, 5000].filter(v => v <= mx);
      const Y = Ys; Y.domain = [0, mx]; Y.log = false;
      axes(ctx, box, X, Y, { xlabel: 'DR4 period / ground-based period', ylabel: 'Asteroids (square-root scale)', xticks: [0.1, 0.2, 0.5, 1, 2, 5, 10], yticks: [0, ...ticks] });
      const cols = [css('--accent'), css('--accent-2'), css('--accent-3'), css('--ref')], bw = (box.r - box.l) / NB;
      H.forEach((b, k) => {
        let base = 0; const x = box.l + k * bw;
        for (let c = 0; c < 4; c++) { if (!b[c]) continue; ctx.fillStyle = cols[c]; const y0 = Ys(base), y1 = Ys(base + b[c]); ctx.fillRect(x + 0.5, y1, Math.max(1, bw - 1), y0 - y1); base += b[c]; }
        const tot = b[0] + b[1] + b[2] + b[3];
        if (tot) st.hits.push({ x: x + bw / 2, y: Ys(tot), r: Math.max(8, bw), html: `ratio ${(10 ** (L0 + k / NB * (L1 - L0))).toFixed(2)}–${(10 ** (L0 + (k + 1) / NB * (L1 - L0))).toFixed(2)}<br><b>${tot}</b> asteroids` });
      });
      const n = ids.length, cnt = [0, 0, 0, 0], dbl = ids.filter(i => L.cls[i] === 2).length;
      for (const i of ids) cnt[cat(L.cls[i])]++;
      const row = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
      $('ratioOut').innerHTML = row('Asteroids', n.toLocaleString('en')) + row('Correct', n ? pct(cnt[0] / n) : '–') +
        row('Doubled share (of correct + doubled)', cnt[0] + dbl ? pct(dbl / (cnt[0] + dbl)) : '–') + row('Alias of Gaia’s spin', n ? pct(cnt[2] / n) : '–');
    }
  });
  document.querySelectorAll('#uSel button').forEach(b => b.addEventListener('click', () => { U = +b.dataset.u; document.querySelectorAll('#uSel button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); P.redraw(); }));
  const mn = $('aMin'), mxIn = $('aMax');
  bindRange(mn, $('aMinOut'), v => v.toFixed(2) + ' mag', v => { aMin = v; if (aMin > aMax - 0.05) { aMax = Math.min(1.5, aMin + 0.05); mxIn.value = aMax; $('aMaxOut').textContent = aMax >= 1.5 ? 'any' : aMax.toFixed(2) + ' mag'; } P.redraw(); });
  bindRange(mxIn, $('aMaxOut'), v => v >= 1.5 ? 'any' : v.toFixed(2) + ' mag', v => { aMax = v; if (aMax < aMin + 0.05) { aMin = Math.max(0, aMax - 0.05); mn.value = aMin; $('aMinOut').textContent = aMin.toFixed(2) + ' mag'; } P.redraw(); });
}

// ======================================================================= step 5: score
function scoring(L, T) {
  const ids = L.U.map((u, i) => i).filter(i => L.U[i] === 3 && L.s[i] != null);
  let thr = 0.8;
  const hist = canvasPlot($('scoreHist'), {
    aspect: 0.7, minH: 230, maxH: 340, draw(ctx, w, h, st) {
      const NB = 20, H = Array.from({ length: NB }, () => [0, 0]);
      for (const i of ids) H[Math.min(NB - 1, Math.floor(L.s[i] * NB))][L.cls[i] === 1 ? 0 : 1]++;
      const mx = Math.max(...H.map(b => b[0] + b[1])), box = { l: 50, t: 10, r: w - 10, b: h - 46 };
      const X = linear(0, 1, box.l, box.r), Y = linear(0, mx * 1.05, box.b, box.t);
      axes(ctx, box, X, Y, { xlabel: 'Reliability score', ylabel: 'Asteroids', xticks: [0, 0.2, 0.4, 0.6, 0.8, 1], yfmt: v => String(Math.round(v)) });
      const bw = (box.r - box.l) / NB, c0 = css('--accent'), c1 = css('--accent-2');
      H.forEach((b, k) => { const x = box.l + k * bw; ctx.globalAlpha = (k + 0.5) / NB >= thr ? 1 : 0.35; ctx.fillStyle = c0; ctx.fillRect(x + 1, Y(b[0]), bw - 2, box.b - Y(b[0])); ctx.fillStyle = c1; ctx.fillRect(x + 1, Y(b[0] + b[1]), bw - 2, Y(b[0]) - Y(b[0] + b[1]) - 1); st.hits.push({ x: x + bw / 2, y: Y(b[0] + b[1]), r: Math.max(10, bw / 2), html: `score ${(k / NB).toFixed(2)}–${((k + 1) / NB).toFixed(2)}<br>${b[0]} correct · ${b[1]} wrong` }); });
      ctx.globalAlpha = 1; ctx.strokeStyle = css('--text'); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(X(thr), box.t); ctx.lineTo(X(thr), box.b); ctx.stroke();
    }
  });
  const cb = T.calibration;
  canvasPlot($('calPlot'), {
    aspect: 0.7, minH: 230, maxH: 340, draw(ctx, w, h, st) {
      const box = { l: 50, t: 10, r: w - 10, b: h - 46 }, X = linear(0, 1, box.l, box.r), Y = linear(0, 1, box.b, box.t);
      axes(ctx, box, X, Y, { xlabel: 'Mean score in bin', ylabel: 'Fraction correct', xticks: [0, 0.2, 0.4, 0.6, 0.8, 1], yticks: [0, 0.2, 0.4, 0.6, 0.8, 1] });
      ctx.strokeStyle = css('--ref'); ctx.setLineDash([5, 4]); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(X(0), Y(0)); ctx.lineTo(X(1), Y(1)); ctx.stroke(); ctx.setLineDash([]);
      cb.bin.forEach((b, i) => { dot(ctx, X(cb.mean[i]), Y(cb.obs[i]), 6, css('--accent'), css('--surface')); st.hits.push({ x: X(cb.mean[i]), y: Y(cb.obs[i]), html: `scores ${b}: mean ${cb.mean[i].toFixed(2)}<br><b>${pct(cb.obs[i])}</b> correct · ${cb.N[i]} asteroids` }); });
    }
  });
  const nWrong = ids.filter(i => L.cls[i] !== 1).length, nOK = ids.length - nWrong;
  bindRange($('sThr'), $('sThrOut'), v => v.toFixed(2), v => {
    thr = v; const k = ids.filter(i => L.s[i] >= v), kOK = k.filter(i => L.cls[i] === 1).length;
    const row = (a, b) => `<div><dt>${a}</dt><dd>${b}</dd></div>`;
    $('scoreOut').innerHTML = row('Periods kept', `${pct(k.length / ids.length, 0)} (${k.length.toLocaleString('en')})`) + row('Precision', k.length ? pct(kOK / k.length) : '–') +
      row('Wrong periods removed', pct((nWrong - (k.length - kOK)) / nWrong, 0)) + row('Correct periods lost', pct((nOK - kOK) / nOK, 0));
    hist.redraw();
  });
}

// ======================================================================= look-up
function lookup(T) {
  let C = null, pending = null;
  const inp = $('lkIn'), sug = $('lkSuggest'), out = $('lkOut');
  const ensure = () => pending || (pending = load('catalog.json').then(c => { C = c; C.lname = c.name.map(n => n.toLowerCase()); return c; }));
  inp.addEventListener('focus', ensure, { once: true });
  const cb = T.calibration;
  function show(i) {
    sug.innerHTML = '';
    const P = Math.abs(C.P[i]), useOof = C.oof[i] != null, s = useOof ? C.oof[i] : C.s[i];
    const bi = cb.bin.findIndex(b => { const [lo, hi] = b.split('-').map(Number); return s >= lo && (s < hi || hi === 1); });
    const items = [];
    items.push(C.flags[i] ? `DR4 set quality flags for this solution (value ${C.flags[i]}); unflagged solutions are right more often.` : 'DR4 set no quality flags for this solution.');
    if (C.ba[i] != null && C.ba[i] > 0.85) items.push(`The fitted shape is nearly round (b/a = ${C.ba[i].toFixed(2)}), where doubling is most common: the true period may be ${fmtP(P / 2)}.`);
    if (P > 200) items.push('Periods above 200 h get low scores, although about a fifth of them are correct.');
    if (P < 6) {
      const F = 48 / P, al = [12 + F, 16 + F, 12 - F, 16 - F, 28 - F].filter(f => f > 0 && f <= 20).map(f => fmtP(48 / f));
      if (al.length) items.push(`If this period were an alias of Gaia’s spin, the true period could be one of: ${al.join(', ')}.`);
    }
    let lc = '';
    if (C.PL[i] != null) { const rel = relation(P, C.PL[i]); lc = `<p class="sans" style="margin:.6rem 0 0">Ground-based (LCDB) period: <b>${fmtP(C.PL[i])}</b>, quality U = ${C.U[i]}. The DR4 period ${rel.text}.</p>`; }
    out.innerHTML = `<div class="result">
      <h3>(${C.num[i]}) ${C.name[i]}</h3>
      <p class="sans muted" style="margin:0 0 .6rem">DR4 period <b style="color:var(--text)">${fmtP(P)}</b> · ${C.P[i] < 0 ? 'retrograde' : 'prograde'} rotation${C.ba[i] != null ? ` · b/a ${C.ba[i].toFixed(2)}` : ''}</p>
      <div class="sans small muted">Reliability score${useOof ? ' (out-of-fold)' : ''}</div>
      <div class="score-big">${s.toFixed(2)}</div>
      <div class="meter" aria-hidden="true"><i style="width:${(100 * s).toFixed(0)}%"></i></div>
      <p class="sans small muted" style="margin:.2rem 0 0">${bi >= 0 ? `Among the asteroids with reliable ground-based periods and scores of ${cb.bin[bi].replace('-', '–')}, ${pct(cb.obs[bi], 0)} of DR4 periods were correct.` : ''}</p>
      ${lc}
      <ul class="tight">${items.map(t => `<li>${t}</li>`).join('')}</ul>
    </div>`;
  }
  inp.addEventListener('input', async () => {
    await ensure(); const q = inp.value.trim().toLowerCase(); out.innerHTML = ''; sug.innerHTML = '';
    if (!q) return;
    const hits = [];
    if (/^\d+$/.test(q)) { const k = C.num.indexOf(+q); if (k >= 0) hits.push(k); }
    for (let i = 0; i < C.lname.length && hits.length < 8; i++) if (C.lname[i].startsWith(q) && !hits.includes(i)) hits.push(i);
    if (!hits.length) { out.innerHTML = '<p class="note" style="margin-top:1rem">No asteroid with a DR4 period matches. DR4 gives periods for about 55,500 of the asteroids it observed.</p>'; return; }
    if (hits.length === 1 || C.lname[hits[0]] === q || String(C.num[hits[0]]) === q) show(hits[0]);
    if (hits.length > 1) hits.forEach(i => { const b = document.createElement('button'); b.className = 'chip'; b.type = 'button'; b.textContent = `(${C.num[i]}) ${C.name[i]}`; b.addEventListener('click', () => { inp.value = C.name[i]; show(i); }); sug.appendChild(b); });
  });
}

// ======================================================================= start
hero();
Promise.all(['examples.json', 'tables.json', 'labeled.json'].map(load)).then(([ex, T, L]) => {
  folding(ex);
  doubling(T);
  aliases(T, L);
  ratios(L);
  scoring(L, T);
  lookup(T);
}).catch(err => { console.error(err); document.querySelectorAll('.widget').forEach(w => w.insertAdjacentHTML('afterbegin', '<p class="note">The data for this figure could not be loaded. Please reload the page.</p>')); });
