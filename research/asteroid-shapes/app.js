// Interactive parts of the asteroid-shapes page. Data files are built by tools/build_asteroid_data.py
// from the public repository github.com/sehajchawla/gaia-dr4-asteroid-shapes.
import { css, canvasPlot, linear, logScale, axes, dot, clip, bindRange, fmt, reducedMotion, niceTicks } from '../../assets/js/plot.js';
import { mat, drawEllipsoid, halfWidth, dragRotate } from '../../assets/js/ellipsoid.js';

const $ = id => document.getElementById(id);
const PIX_MAS = 58.933, AU_KM = 1.495978707e8, PIX_RAD = PIX_MAS / 1000 / 206264.806;
const D2R = Math.PI / 180;
const SUN = (() => { const v = [-0.55, 0.5, 0.67]; const l = Math.hypot(...v); return v.map(x => x / l); })();
const load = f => fetch('data/' + f).then(r => { if (!r.ok) throw new Error(f); return r.json(); });
const tag = (num, name) => `(${num}) ${name}`;

// Runs an animation loop only while the element is on screen (saves battery on phones).
function animate(el, step) {
  let on = false, raf = 0, last = 0;
  const loop = t => { const dt = last ? Math.min(0.1, (t - last) / 1000) : 0; last = t; step(dt); if (on) raf = requestAnimationFrame(loop); };
  new IntersectionObserver(es => {
    const vis = es[0].isIntersecting;
    if (vis && !on) { on = true; last = 0; raf = requestAnimationFrame(loop); }
    if (!vis && on) { on = false; cancelAnimationFrame(raf); }
  }).observe(el);
}

// ======================================================================= hero
function hero(fits) {
  const k = fits.objects.find(o => o.num === 216);
  const ax = [k.a, k.b, k.c];
  $('heroCap').innerHTML = `${tag(216, 'Kleopatra')} as fitted from its ${k.t.length} <i>Gaia</i> widths: an ellipsoid of ${Math.round(2 * k.a)} × ${Math.round(2 * k.b)} × ${Math.round(2 * k.c)} km. Drag to turn it.`;
  let phase = 0.6, tilt = 68 * D2R, spinning = !reducedMotion();
  const host = $('hero3d');
  const P = canvasPlot(host, {
    aspect: 0.78, minH: 240, maxH: 440, draw(ctx, w, h) {
      const R = mat.mul(mat.rx(-tilt), mat.rz(phase));
      const sc = Math.min(w, h) * 0.46 / ax[0];
      drawEllipsoid(ctx, w / 2, h / 2, sc, ax, R, SUN, { color: css('--body'), axis: true, axisColor: css('--accent'), axisLen: 1.9 });
    }
  });
  dragRotate(P.cv, (dx, dy) => { phase += dx * 0.012; tilt = Math.max(0, Math.min(Math.PI, tilt + dy * 0.01)); P.redraw(); }, () => { spinning = false; setTimeout(() => spinning = !reducedMotion(), 4000); });
  animate(host, dt => { if (spinning) { phase += dt * 0.5; P.redraw(); } });
}

// ======================================================================= step 1: image profile
function profile() {
  const sig = 1.8 / 2.3548, X0 = -5, X1 = 5, DX = 0.01;
  const xs = []; for (let x = X0; x <= X1 + 1e-9; x += DX) xs.push(+x.toFixed(4));
  const gauss = xs.map(x => Math.exp(-x * x / (2 * sig * sig)));
  const gsum = gauss.reduce((a, b) => a + b, 0);
  function prof(rho) {   // 1-D projection of a uniform disk (a semicircle), convolved with the Gaussian blur; unit area
    if (rho < 0.005) return gauss.map(g => g / gsum / DX);
    const disk = xs.map(x => Math.abs(x) < rho ? Math.sqrt(rho * rho - x * x) : 0);
    const out = xs.map((x, i) => { let s = 0; for (let j = 0; j < xs.length; j++) if (disk[j]) { const d = x - xs[j]; s += disk[j] * Math.exp(-d * d / (2 * sig * sig)); } return s; });
    const sum = out.reduce((a, b) => a + b, 0); return out.map(v => v / sum / DX);
  }
  const fwhm = p => { const m = Math.max(...p); let i = p.findIndex(v => v >= m / 2); return 2 * Math.abs(xs[i]); };
  const star = prof(0), starPeak = Math.max(...star), starW = fwhm(star);
  let rho = 0.5, obj = prof(rho);
  const P = canvasPlot($('profilePlot'), {
    aspect: 0.5, minH: 230, maxH: 380, draw(ctx, w, h, st) {
      const box = { l: 50, t: 10, r: w - 12, b: h - 46 };
      const X = linear(-4, 4, box.l, box.r), Y = linear(0, 1.05, box.b, box.t);
      axes(ctx, box, X, Y, { xlabel: 'Position along the scan (pixels)', ylabel: 'Brightness', yfmt: v => v.toFixed(1) });
      clip(ctx, box);
      ctx.fillStyle = css('--accent-2'); ctx.globalAlpha = 0.28; ctx.fillRect(X(-rho), box.b - 10, X(rho) - X(-rho), 10); ctx.globalAlpha = 1;
      const line = (p, col, dash) => { ctx.beginPath(); p.forEach((v, i) => { const x = X(xs[i]), y = Y(v / starPeak); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.setLineDash(dash || []); ctx.stroke(); ctx.setLineDash([]); };
      line(star, css('--ref'), [5, 4]); line(obj, css('--accent'));
      ctx.restore();
    }
  });
  bindRange($('rhoIn'), $('rhoOut'), v => v.toFixed(2) + ' px', v => {
    rho = v; obj = prof(v); P.redraw();
    $('widthOut').textContent = '× ' + (fwhm(obj) / starW).toFixed(3);
    $('masOut').textContent = (v * PIX_MAS).toFixed(1) + ' mas';
  });
}

// ======================================================================= step 2: pixels to km
function kilometres(cat) {
  const d = cat.data, ok = [];
  for (let i = 0; i < cat.n; i++) if (d.size_ok[i] && d.D_eq[i]) ok.push([d.D_eq[i], d.number_mp[i], d.name[i]]);
  ok.sort((a, b) => a[0] - b[0]);
  let rho = 0.6, dist = 1.8;
  function upd() {
    const R = rho * PIX_RAD * dist * AU_KM;
    $('kmR').textContent = Math.round(R) + ' km'; $('kmD').textContent = Math.round(2 * R) + ' km';
    let best = ok[0]; for (const o of ok) if (Math.abs(o[0] - 2 * R) < Math.abs(best[0] - 2 * R)) best = o;
    $('kmCmp').textContent = `${tag(best[1], best[2])}, ${Math.round(best[0])} km`;
  }
  bindRange($('kmRho'), $('kmRhoOut'), v => v.toFixed(2) + ' px', v => { rho = v; upd(); });
  bindRange($('kmDist'), $('kmDistOut'), v => v.toFixed(2) + ' au', v => { dist = v; upd(); });
}

// ======================================================================= step 3: widths reveal shape
function shapeDemo() {
  const S = { ba: 0.6, cb: 0.85, asp: 70, psi: 20, ph: 0, play: !reducedMotion() };
  const axesOf = () => [1, S.ba, S.ba * S.cb];
  const rot = ph => mat.mul(mat.rx(-S.asp * D2R), mat.rz(ph * D2R));
  const scan = () => [Math.cos(S.psi * D2R), Math.sin(S.psi * D2R), 0];
  const view = canvasPlot($('shapeView'), {
    aspect: narrow(0.85, 0.62), minH: 200, maxH: 400, draw(ctx, w, h) {
      const ax = axesOf(), R = rot(S.ph), s = scan(), cx = w / 2, cy = h / 2 - 8;
      const sc = Math.min(w, h) * 0.3;
      drawEllipsoid(ctx, cx, cy, sc, ax, R, SUN, { color: css('--body'), axis: true, axisColor: css('--text-2'), axisLen: 1.6 });
      const hw = halfWidth(ax, R, s) * sc, p = [-s[1], s[0]], L = Math.min(w, h) * 0.42;
      ctx.save(); ctx.strokeStyle = css('--accent-2'); ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
      for (const sg of [-1, 1]) { const ex = cx + sg * hw * s[0], ey = cy - sg * hw * s[1]; ctx.beginPath(); ctx.moveTo(ex - L * p[0], ey + L * p[1]); ctx.lineTo(ex + L * p[0], ey - L * p[1]); ctx.stroke(); }
      ctx.setLineDash([]);
      // scan-direction arrow below the body
      const ay = h - 22, al = Math.min(w * 0.36, 110);
      ctx.strokeStyle = css('--text-2'); ctx.fillStyle = css('--text-2'); ctx.lineWidth = 2;
      const x0 = cx - al * s[0] / 2, y0 = ay + al * s[1] / 2 * 0.35, x1 = cx + al * s[0] / 2, y1 = ay - al * s[1] / 2 * 0.35;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      const an = Math.atan2(y1 - y0, x1 - x0); ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1 - 9 * Math.cos(an - 0.45), y1 - 9 * Math.sin(an - 0.45)); ctx.lineTo(x1 - 9 * Math.cos(an + 0.45), y1 - 9 * Math.sin(an + 0.45)); ctx.closePath(); ctx.fill();
      ctx.font = `12px ${css('--sans')}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText('scan', Math.max(x0, x1) + 8, (y0 + y1) / 2);
      ctx.restore();
    }
  });
  const curve = canvasPlot($('shapeCurve'), {
    aspect: narrow(0.85, 0.6), minH: 200, maxH: 400, draw(ctx, w, h, st) {
      const ax = axesOf(), s = scan(), box = { l: 48, t: 12, r: w - 22, b: h - 46 };
      const X = linear(0, 360, box.l, box.r), Y = linear(0, 1.08, box.b, box.t);
      axes(ctx, box, X, Y, { xlabel: 'Rotation phase (degrees)', ylabel: 'Half-width / a', xticks: [0, 90, 180, 270, 360], yfmt: v => v.toFixed(1) });
      ctx.save(); ctx.font = `11px ${css('--sans')}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
      for (const [v, l] of [[ax[0], 'a'], [ax[1], 'b'], [ax[2], 'c']]) {
        ctx.strokeStyle = css('--ref'); ctx.setLineDash([2, 3]); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(box.l, Y(v)); ctx.lineTo(box.r, Y(v)); ctx.stroke();
        ctx.fillStyle = css('--text-3'); ctx.fillText(l, box.r + 5, Y(v));
      }
      ctx.setLineDash([]);
      ctx.beginPath(); for (let p = 0; p <= 360; p += 2) { const y = Y(halfWidth(ax, rot(p), s)); p ? ctx.lineTo(X(p), y) : ctx.moveTo(X(p), y); }
      ctx.strokeStyle = css('--accent'); ctx.lineWidth = 2; ctx.stroke();
      const cur = halfWidth(ax, rot(S.ph), s);
      dot(ctx, X(S.ph), Y(cur), 6, css('--accent-2'), css('--surface'));
      st.hits.push({ x: X(S.ph), y: Y(cur), html: `phase ${Math.round(S.ph)}° · half-width <b>${cur.toFixed(3)}</b> a` });
      ctx.restore();
    }
  });
  const both = () => { view.redraw(); curve.redraw(); };
  const btn = $('playBtn'), setPlay = v => { S.play = v; btn.textContent = v ? 'Pause rotation' : 'Play rotation'; };
  setPlay(S.play);
  btn.addEventListener('click', () => setPlay(!S.play));
  bindRange($('baIn'), $('baOut'), v => v.toFixed(2), v => { S.ba = v; both(); });
  bindRange($('cbIn'), $('cbOut'), v => v.toFixed(2), v => { S.cb = v; both(); });
  bindRange($('aspIn'), $('aspOut'), v => v + '°' + (v === 0 ? ' (pole-on)' : v === 90 ? ' (equator-on)' : ''), v => { S.asp = v; both(); });
  bindRange($('psiIn'), $('psiOut'), v => v + '°', v => { S.psi = v; both(); });
  const phIn = $('phIn'), phOut = $('phOut');
  const setPh = v => { S.ph = ((v % 360) + 360) % 360; phIn.value = Math.round(S.ph); phOut.textContent = Math.round(S.ph) + '°'; both(); };
  phIn.addEventListener('input', () => { setPlay(false); setPh(+phIn.value); });
  setPh(0);
  dragRotate(view.cv, dx => { setPlay(false); setPh(S.ph + dx * 0.8); });
  animate($('shapeView'), dt => { if (S.play) setPh(S.ph + dt * 45); });
}

// ======================================================================= step 4: fit explorer
const NOTES = {
  216: 'Kleopatra is a bilobed, dog-bone-shaped body. The widths measure its convex hull, so the ellipsoid overestimates its volume: the diameter is 17% above the SPHERE value.',
  624: 'Hektor is a bilobed Jupiter Trojan with a small moon; the ellipsoid describes the convex hull of its two lobes.',
};
const narrow = (wide, nar) => w => (w < 600 ? nar : wide);
function explorer(fits, onSelectRef) {
  const objs = fits.objects, byNum = new Map(objs.map(o => [o.num, o]));
  const sel = $('objSel');
  for (const o of objs) { const op = document.createElement('option'); op.value = o.num; op.textContent = tag(o.num, o.name); sel.appendChild(op); }
  const FEAT = [216, 624, 87, 45, 2, 16].filter(n => byNum.has(n));
  const chips = $('featured');
  for (const n of FEAT) { const b = document.createElement('button'); b.className = 'chip'; b.type = 'button'; b.dataset.n = n; b.textContent = byNum.get(n).name; b.setAttribute('aria-pressed', 'false'); b.addEventListener('click', () => select(n, true)); chips.appendChild(b); }
  let cur = byNum.get(216), phase = 0, tilt = 70 * D2R, spinning = !reducedMotion();

  const fitP = canvasPlot($('fitPlot'), {
    aspect: 0.62, minH: 250, maxH: 400, draw(ctx, w, h, st) {
      const o = cur, n = o.t.length, box = { l: 54, t: 10, r: w - 10, b: h - 46 };
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < n; i++) { lo = Math.min(lo, o.obs[i] - o.err[i], o.mod[i]); hi = Math.max(hi, o.obs[i] + o.err[i], o.mod[i]); }
      const pad = (hi - lo) * 0.08; lo = Math.max(0, lo - pad); hi += pad;
      const X = linear(0.3, n + 0.7, box.l, box.r), Y = linear(lo, hi, box.b, box.t);
      axes(ctx, box, X, Y, { xlabel: 'Transit number (in time order)', ylabel: 'Radius (km)', xticks: niceTicks(1, n, Math.max(3, Math.round(w / 90))).filter(v => v >= 1 && Number.isInteger(v)) });
      clip(ctx, box);
      ctx.strokeStyle = css('--ref'); ctx.setLineDash([5, 4]); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(box.l, Y(o.Rsph)); ctx.lineTo(box.r, Y(o.Rsph)); ctx.stroke(); ctx.setLineDash([]);
      const r = n > 70 ? 3 : 4, ac = css('--accent'), a2 = css('--accent-2'), surf = css('--surface');
      ctx.strokeStyle = ac; ctx.globalAlpha = 0.45; ctx.lineWidth = 1;
      for (let i = 0; i < n; i++) { const x = X(i + 1); ctx.beginPath(); ctx.moveTo(x, Y(o.obs[i] - o.err[i])); ctx.lineTo(x, Y(o.obs[i] + o.err[i])); ctx.stroke(); }
      ctx.globalAlpha = 1;
      for (let i = 0; i < n; i++) dot(ctx, X(i + 1), Y(o.obs[i]), r, ac, surf);
      for (let i = 0; i < n; i++) { ctx.beginPath(); ctx.arc(X(i + 1), Y(o.mod[i]), r + 1, 0, 2 * Math.PI); ctx.lineWidth = 2; ctx.strokeStyle = a2; ctx.stroke(); }
      for (let i = 0; i < n; i++) st.hits.push({ x: X(i + 1), y: Y(o.obs[i]), r: 12, html: `Transit ${i + 1} · day ${Math.round(o.t[i])}<br>measured <b>${o.obs[i].toFixed(1)} ± ${o.err[i].toFixed(1)} km</b><br>model ${o.mod[i].toFixed(1)} km` });
      ctx.font = `11px ${css('--sans')}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; { const tw = ctx.measureText('best sphere').width; ctx.fillStyle = css('--surface'); ctx.globalAlpha = 0.85; ctx.fillRect(box.l + 4, Y(o.Rsph) - 8, tw + 8, 16); ctx.globalAlpha = 1; ctx.fillStyle = css('--text-2'); ctx.fillText('best sphere', box.l + 8, Y(o.Rsph)); }
      ctx.restore();
    }
  });
  const shapeP = canvasPlot($('fitShape'), {
    aspect: narrow(0.85, 0.62), minH: 200, maxH: 380, draw(ctx, w, h) {
      const o = cur, ax = [o.a, o.b, o.c], R = mat.mul(mat.rx(-tilt), mat.rz(phase));
      const sc = Math.min(w, h - 30) * 0.4 / o.a, cx = w / 2, cy = (h - 30) / 2 + 4;
      drawEllipsoid(ctx, cx, cy, sc, ax, R, SUN, { color: css('--body'), axis: true, axisColor: css('--accent'), axisLen: 1.7 });
      // scale bar
      const nice = [10, 20, 50, 100, 200, 500][[10, 20, 50, 100, 200, 500].findIndex(v => v * sc > w * 0.18)] || 500;
      const bx = 14, by = h - 14; ctx.strokeStyle = css('--text-2'); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(bx, by - 5); ctx.lineTo(bx, by); ctx.lineTo(bx + nice * sc, by); ctx.lineTo(bx + nice * sc, by - 5); ctx.stroke();
      ctx.fillStyle = css('--text-2'); ctx.font = `12px ${css('--sans')}`; ctx.textBaseline = 'bottom'; ctx.textAlign = 'left'; ctx.fillText(nice + ' km', bx + nice * sc + 6, by + 1);
    }
  });
  dragRotate(shapeP.cv, (dx, dy) => { phase += dx * 0.012; tilt = Math.max(0, Math.min(Math.PI, tilt + dy * 0.01)); shapeP.redraw(); }, () => { spinning = false; setTimeout(() => spinning = !reducedMotion(), 4000); });
  animate($('fitShape'), dt => { if (spinning) { phase += dt * 0.6; shapeP.redraw(); } });

  // Hammer projection, ecliptic longitude increasing to the right, centred on 180°
  function hammer(lam, bet) {
    const l = ((lam - 180 + 540) % 360 - 180) * D2R, b = bet * D2R, z = Math.sqrt(1 + Math.cos(b) * Math.cos(l / 2));
    return [2 * Math.SQRT2 * Math.cos(b) * Math.sin(l / 2) / z, Math.SQRT2 * Math.sin(b) / z];
  }
  const poleP = canvasPlot($('polePlot'), {
    aspect: 0.52, minH: 180, maxH: 330, draw(ctx, w, h, st) {
      const o = cur, pad = 18, sx = (w - 2 * pad - 20) / (4 * Math.SQRT2), sy = (h - 2 * pad - 12) / (2 * Math.SQRT2), s = Math.min(sx, sy);
      const cx = w / 2 + 10, cy = h / 2 - 4, P = (l, b) => { const [x, y] = hammer(l, b); return [cx + s * x, cy - s * y]; };
      ctx.save(); ctx.strokeStyle = css('--grid'); ctx.lineWidth = 1; ctx.fillStyle = css('--surface-2');
      ctx.beginPath(); ctx.ellipse(cx, cy, 2 * Math.SQRT2 * s, Math.SQRT2 * s, 0, 0, 2 * Math.PI); ctx.fill();
      ctx.strokeStyle = css('--border');
      for (let b = -60; b <= 60; b += 30) { ctx.beginPath(); for (let l = 0.01; l <= 359.99; l += 3) { const [x, y] = P(l, b); l < 1 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); } ctx.stroke(); }
      for (let l = 0.01; l < 360; l += 60) { ctx.beginPath(); for (let b = -90; b <= 90; b += 3) { const [x, y] = P(l === 0.01 ? 0.01 : l, b); b === -90 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); } ctx.stroke(); }
      ctx.strokeStyle = css('--axis'); ctx.beginPath(); ctx.ellipse(cx, cy, 2 * Math.SQRT2 * s, Math.SQRT2 * s, 0, 0, 2 * Math.PI); ctx.stroke();
      ctx.fillStyle = css('--text-3'); ctx.font = `10px ${css('--sans')}`; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      for (const l of [60, 120, 180, 240, 300]) { const [x, y] = P(l, 0); ctx.fillText(l + '°', x, y + 3); }
      ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      for (const b of [-60, -30, 30, 60]) { const [x, y] = P(0.01, b); ctx.fillText((b > 0 ? '+' : '') + b + '°', x - 4, y); }
      const ac = css('--accent'), a2 = css('--accent-2'), rf = css('--ref'), surf = css('--surface');
      if (o.dr4) { const [x, y] = P(o.dr4[0], o.dr4[1]); dot(ctx, x, y, 9, null, rf); st.hits.push({ x, y, html: `<i>Gaia</i> DR4 pole λ ${o.dr4[0].toFixed(0)}°, β ${o.dr4[1].toFixed(0)}°<br>${o.dr4[2].toFixed(1)}° from this fit` }); }
      for (const [l, b] of [[o.lam, o.bet], [(o.lam + 180) % 360, -o.bet]]) { const [x, y] = P(l, b); dot(ctx, x, y, 5.5, ac, surf); st.hits.push({ x, y, html: `This fit: λ ${l.toFixed(0)}°, β ${b.toFixed(0)}°` }); }
      if (o.lcdb) { const [x, y] = P(o.lcdb[0], o.lcdb[1]); ctx.strokeStyle = a2; ctx.lineWidth = 2; ctx.strokeRect(x - 7, y - 7, 14, 14); st.hits.push({ x, y, html: `Published pole (LCDB) λ ${o.lcdb[0].toFixed(0)}°, β ${o.lcdb[1].toFixed(0)}°<br>${o.lcdb[2].toFixed(1)}° from this fit` }); }
      ctx.restore();
    }
  });

  function facts(o) {
    const row = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
    const fap = o.fap.toPrecision(2);
    $('fitFacts').innerHTML = [
      row('Diameter (volume-equivalent)', `${Math.round(o.Deq)} ± ${Math.round(o.eDeq)} km`),
      row('Axes 2a × 2b × 2c', `${Math.round(2 * o.a)} × ${Math.round(2 * o.b)} × ${Math.round(2 * o.c)} km`),
      row('Axis ratios b/a, c/a', `${(o.b / o.a).toFixed(2)}, ${(o.c / o.a).toFixed(2)}`),
      row('Rotation period', `${o.P.toFixed(3)} h`),
      row('Spin axis λ, β', `${o.lam.toFixed(0)}°, ${o.bet >= 0 ? '+' : ''}${o.bet.toFixed(0)}°`),
      row('Δχ² (sphere − ellipsoid)', o.dchi2.toFixed(0)),
      row('False-alarm probability', fap),
      row('Median apparent radius', `${o.rho.toFixed(2)} px`),
      o.DS ? row('SPHERE diameter', `${Math.round(o.DS)} km (ratio ${(o.Deq / o.DS).toFixed(3)})`) : '',
    ].join('');
    const notes = [];
    if (o.lcdb) notes.push(`The fitted axis lies ${o.lcdb[2].toFixed(0)}° from the published pole in the Asteroid Lightcurve Database.`);
    else notes.push('There is no published pole in the Asteroid Lightcurve Database to compare with.');
    if (o.dr4) notes.push(`It lies ${o.dr4[2].toFixed(0)}° from the pole fitted to the <i>Gaia</i> DR4 brightness measurements.`);
    if (NOTES[o.num]) notes.push(NOTES[o.num]);
    $('fitNote').innerHTML = notes.join(' ');
  }
  function select(n, scroll) {
    if (!byNum.has(n)) return;
    cur = byNum.get(n); sel.value = n;
    chips.querySelectorAll('.chip').forEach(c => c.setAttribute('aria-pressed', String(+c.dataset.n === n)));
    facts(cur); fitP.redraw(); shapeP.redraw(); poleP.redraw();
    const u = new URL(location.href); u.searchParams.set('asteroid', n); history.replaceState(null, '', u);
    if (scroll) $('w-explore').scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
  }
  sel.addEventListener('change', () => select(+sel.value));
  const q = +new URLSearchParams(location.search).get('asteroid');
  select(byNum.has(q) ? q : 216);
  if (byNum.has(q)) setTimeout(() => $('explore').scrollIntoView(), 50);
  onSelectRef.fn = n => select(n, true);
  return byNum;
}

// ======================================================================= step 5: significance
function significance(nul) {
  const bins = nul.bins, sel = $('binSel');
  const lab = b => {
    const r = b.rho[1] > 5 ? `apparent radius above ${b.rho[0]} px` : b.rho[0] === 0 ? `apparent radius below ${b.rho[1]} px` : `apparent radius ${b.rho[0]}–${b.rho[1]} px`;
    return `${r}, ${b.n[0] === 0 ? '15–34' : '35 or more'} transits (${b.N} asteroids)`;
  };
  bins.forEach((b, i) => { const o = document.createElement('option'); o.value = i; o.textContent = lab(b); sel.appendChild(o); });
  let bi = bins.findIndex(b => b.rho[1] > 5 && b.n[0] > 0), thr = 30;
  sel.value = bi;
  const above = (arr, t) => { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; arr[m] >= t ? hi = m : lo = m + 1; } return arr.length - lo; };
  const T0 = 1, T1 = 3000, inp = $('thrIn');
  inp.min = 0; inp.max = 1000; inp.step = 1;
  const toT = v => 10 ** (Math.log10(T0) + v / 1000 * Math.log10(T1 / T0)), toV = t => Math.round(1000 * Math.log10(t / T0) / Math.log10(T1 / T0));
  const P = canvasPlot($('nullPlot'), {
    aspect: 0.55, minH: 240, maxH: 400, draw(ctx, w, h, st) {
      const b = bins[bi], box = { l: 56, t: 10, r: w - 12, b: h - 46 };
      const X = logScale(T0, T1, box.l, box.r), Y = logScale(1e-4, 1, box.b, box.t);
      axes(ctx, box, X, Y, { xlabel: 'Δχ² (sphere minus ellipsoid)', ylabel: 'Fraction at or above', yfmt: v => v >= 0.01 ? String(v) : fmt(v) });
      clip(ctx, box);
      const curve = (arr, M, col, wdt) => {
        ctx.beginPath(); let started = false;
        for (let i = 0; i <= 300; i++) { const t = 10 ** (i / 300 * Math.log10(T1)); const k = above(arr, t); if (!k) break; const x = X(t), y = Y(k / M); started ? ctx.lineTo(x, y) : ctx.moveTo(x, y); started = true; }
        ctx.strokeStyle = col; ctx.lineWidth = wdt; ctx.stroke();
      };
      ctx.strokeStyle = css('--text-3'); ctx.setLineDash([3, 3]); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(box.l, Y(0.002)); ctx.lineTo(box.r, Y(0.002)); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = css('--text-3'); ctx.font = `11px ${css('--sans')}`; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom'; ctx.fillText('0.002', box.l + 4, Y(0.002) - 2);
      curve(b.null, b.M, css('--ref'), 2.5); curve(b.data, b.N, css('--accent'), 2.5);
      const x = X(thr); ctx.strokeStyle = css('--accent-2'); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, box.t); ctx.lineTo(x, box.b); ctx.stroke();
      ctx.restore();
    }
  });
  function upd() {
    const b = bins[bi], kn = above(b.null, thr), kd = above(b.data, thr);
    $('thrOut').textContent = thr < 10 ? thr.toFixed(1) : thr.toFixed(0);
    $('nullAbove').textContent = `${kn} of ${b.M}`;
    $('fapOut').textContent = ((kn + 1) / (b.M + 1)).toFixed(4);
    $('dataAbove').textContent = `${kd} of ${b.N}`;
    $('expOut').textContent = (b.N * kn / b.M).toFixed(1);
    P.redraw();
  }
  inp.addEventListener('input', () => { thr = toT(+inp.value); upd(); });
  sel.addEventListener('change', () => { bi = +sel.value; upd(); });
  $('thrSnap').addEventListener('click', () => { thr = bins[bi].thr002 * (1 + 1e-9); inp.value = toV(thr); upd(); });
  inp.value = toV(thr); upd();
}

// ======================================================================= step 6: validation
function validation(val) {
  let mode = 'ell';
  const sp = val.sphere, sat = val.satellites;
  const P = canvasPlot($('valPlot'), {
    aspect: 0.55, minH: 250, maxH: 420, draw(ctx, w, h, st) {
      const box = { l: 52, t: 10, r: w - 12, b: h - 46 };
      let xs, ys, es, names, X, Y;
      if (mode === 'sat') { xs = sat.map(s => s.rho); ys = sat.map(s => s.ratio); es = sat.map(s => s.err); names = sat.map(s => s.name); X = logScale(0.1, 3, box.l, box.r); Y = linear(0.85, 1.3, box.b, box.t); }
      else { xs = sp.D; ys = mode === 'ell' ? sp.ratio : sp.ratio_sph; es = mode === 'ell' ? sp.err : sp.err.map(() => 0); names = sp.name.map((n, i) => tag(sp.num[i], n)); X = logScale(80, 1100, box.l, box.r); Y = linear(0.6, 1.5, box.b, box.t); }
      axes(ctx, box, X, Y, { xlabel: mode === 'sat' ? 'Median apparent radius (pixels)' : 'SPHERE diameter (km)', ylabel: mode === 'sat' ? 'Gaia radius / spacecraft radius' : 'Gaia diameter / SPHERE diameter', yfmt: v => v.toFixed(1) });
      clip(ctx, box);
      ctx.strokeStyle = css('--text-2'); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(box.l, Y(1)); ctx.lineTo(box.r, Y(1)); ctx.stroke();
      const col = mode === 'sph' ? css('--accent-2') : css('--accent'), surf = css('--surface');
      ctx.strokeStyle = col; ctx.globalAlpha = 0.5; ctx.lineWidth = 1;
      xs.forEach((x, i) => { if (es[i]) { ctx.beginPath(); ctx.moveTo(X(x), Y(ys[i] - es[i])); ctx.lineTo(X(x), Y(ys[i] + es[i])); ctx.stroke(); } });
      ctx.globalAlpha = 1;
      xs.forEach((x, i) => { dot(ctx, X(x), Y(ys[i]), 5, col, surf); st.hits.push({ x: X(x), y: Y(ys[i]), html: `<b>${names[i]}</b><br>ratio ${ys[i].toFixed(3)}` + (mode === 'sat' ? `<br>${sat[i].R.toFixed(0)} km vs ${sat[i].Rref} km` : `<br>SPHERE ${xs[i].toFixed(0)} km`) }); });
      if (mode === 'sat') { ctx.fillStyle = css('--text-2'); ctx.font = `11px ${css('--sans')}`; ctx.textBaseline = 'middle'; const URA = ['Ariel', 'Umbriel', 'Titania', 'Oberon'];
        xs.forEach((x, i) => { if (URA.includes(names[i])) return; const right = X(x) < box.r - 70; ctx.textAlign = right ? 'left' : 'right'; ctx.fillText(names[i], X(x) + (right ? 9 : -9), Y(ys[i])); });
        const ui = names.map((n, i) => URA.includes(n) ? i : -1).filter(i => i >= 0);
        const ux = ui.reduce((t, i) => t + X(xs[i]), 0) / ui.length, uy = Math.max(...ui.map(i => Y(ys[i])));
        ctx.textAlign = 'center'; ctx.fillText('4 moons of Uranus', ux, uy + 16); }
      ctx.restore();
    }
  });
  const med = a => { const s = [...a].sort((x, y) => x - y), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
  const rms = a => Math.sqrt(a.reduce((t, v) => t + (v - 1) ** 2, 0) / a.length);
  function upd() {
    document.querySelectorAll('#valMode .chip').forEach(c => c.setAttribute('aria-pressed', String(c.dataset.mode === mode)));
    const row = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
    if (mode === 'sat') {
      const u = sat.filter(s => ['Ariel', 'Umbriel', 'Titania', 'Oberon'].includes(s.name)).map(s => Math.abs(s.ratio - 1));
      $('valStats').innerHTML = row('Moons', sat.length) + row('Uranian moons, largest offset', (100 * Math.max(...u)).toFixed(1) + '%');
      $('valCaption').innerHTML = 'Median <i>Gaia</i> radius of each moon divided by its size from spacecraft imaging. The four large moons of Uranus agree within about 2%. Hyperion is very irregular, and the small moons are close to the resolution limit.';
    } else {
      const r = mode === 'ell' ? sp.ratio : sp.ratio_sph;
      $('valStats').innerHTML = row('Asteroids', r.length) + row('Median ratio', med(r).toFixed(3)) + row('Rms scatter', (100 * rms(r)).toFixed(1) + '%');
      $('valCaption').innerHTML = mode === 'ell'
        ? 'Volume-equivalent diameter of the fitted ellipsoid divided by the diameter from SPHERE adaptive-optics imaging. Error bars include a 2.2% calibration term.'
        : 'The same asteroids fitted as spheres. The median is about right, but the scatter is three times larger: the average width of an elongated body seen from many angles is not a measure of its volume.';
    }
    P.redraw();
  }
  document.querySelectorAll('#valMode .chip').forEach(c => c.addEventListener('click', () => { mode = c.dataset.mode; upd(); }));
  upd();
}

// ======================================================================= catalog table
function catalog(cat, shapeNums, onSelectRef) {
  const d = cat.data, N = cat.n, rows = [];
  for (let i = 0; i < N; i++) rows.push(i);
  const COLS = [
    ['number_mp', 'No.', v => v], ['name', 'Name', v => v], ['n', 'Transits', v => v], ['rho_med', 'ρ (px)', v => v.toFixed(2)],
    ['D_eq', 'D (km)', (v, i) => v == null ? '–' : (d.size_ok[i] ? `${Math.round(v)} ± ${Math.round(d.e_Deq_cal[i])}` : `<span class="muted" title="Size not usable">${Math.round(v)}*</span>`)],
    ['ba', 'b/a', (v, i) => d.shape_ok[i] ? v.toFixed(2) : '–'], ['ca', 'c/a', (v, i) => d.shape_ok[i] ? v.toFixed(2) : '–'],
    ['lam', 'Pole λ, β', (v, i) => d.shape_ok[i] ? `${Math.round(v)}°, ${Math.round(d.bet[i])}°` : '–'],
    ['fap', 'FAP', v => v == null ? '–' : v.toPrecision(2)],
    ['flags', 'Flags', (v, i) => (d.size_ok[i] ? '<span class="badge ok">size</span>' : '') + (d.shape_ok[i] ? '<span class="badge ok">shape</span>' : '')],
  ];
  let filt = 'size', q = '', sortK = 'number_mp', dir = 1, page = 0;
  const PER = 20, tbl = $('catTable');
  tbl.innerHTML = '<thead><tr>' + COLS.map(c => `<th scope="col" data-k="${c[0]}">${c[1]}</th>`).join('') + '</tr></thead><tbody></tbody>';
  const tb = tbl.querySelector('tbody');
  function view() {
    const ql = q.trim().toLowerCase();
    let r = rows.filter(i => (filt === 'all' || (filt === 'size' ? d.size_ok[i] : d.shape_ok[i])) && (!ql || d.name[i].toLowerCase().includes(ql) || String(d.number_mp[i]) === ql));
    const key = sortK === 'flags' ? 'shape_ok' : sortK;
    r.sort((a, b) => { let x = d[key][a], y = d[key][b]; if (x == null) return 1; if (y == null) return -1; if (typeof x === 'string') return dir * x.localeCompare(y); return dir * (x - y); });
    return r;
  }
  function render() {
    const r = view(), pages = Math.max(1, Math.ceil(r.length / PER)); page = Math.min(page, pages - 1);
    tb.innerHTML = r.slice(page * PER, page * PER + PER).map(i => {
      const click = shapeNums.has(d.number_mp[i]);
      return `<tr${click ? ` class="clickable" tabindex="0" data-n="${d.number_mp[i]}"` : ''}>` + COLS.map(c => `<td>${c[2](d[c[0]] ? d[c[0]][i] : null, i)}</td>`).join('') + '</tr>';
    }).join('') || `<tr><td colspan="${COLS.length}" style="text-align:center">No asteroid matches.</td></tr>`;
    $('pgInfo').textContent = `${r.length ? page * PER + 1 : 0}–${Math.min(r.length, page * PER + PER)} of ${r.length}`;
    $('pgPrev').disabled = page === 0; $('pgNext').disabled = page >= pages - 1;
    tbl.querySelectorAll('th').forEach(th => th.setAttribute('aria-sort', th.dataset.k === sortK ? (dir > 0 ? 'ascending' : 'descending') : 'none'));
    document.querySelectorAll('#catFilter .chip').forEach(c => c.setAttribute('aria-pressed', String(c.dataset.f === filt)));
  }
  tbl.querySelector('thead').addEventListener('click', e => { const k = e.target.closest('th')?.dataset.k; if (!k) return; if (k === sortK) dir = -dir; else { sortK = k; dir = ['number_mp', 'name'].includes(k) ? 1 : -1; } page = 0; render(); });
  const open = e => { const tr = e.target.closest('tr.clickable'); if (tr) onSelectRef.fn(+tr.dataset.n); };
  tb.addEventListener('click', open);
  tb.addEventListener('keydown', e => { if (e.key === 'Enter') open(e); });
  $('catSearch').addEventListener('input', e => { q = e.target.value; page = 0; render(); });
  document.querySelectorAll('#catFilter .chip').forEach(c => c.addEventListener('click', () => { filt = c.dataset.f; page = 0; render(); }));
  $('pgPrev').addEventListener('click', () => { page--; render(); });
  $('pgNext').addEventListener('click', () => { page++; render(); });
  render();
}

// ======================================================================= start
profile();
shapeDemo();
Promise.all(['catalog.json', 'fits.json', 'null.json', 'validation.json'].map(load)).then(([cat, fits, nul, val]) => {
  hero(fits);
  kilometres(cat);
  const ref = {};
  const byNum = explorer(fits, ref);
  significance(nul);
  validation(val);
  catalog(cat, byNum, ref);
}).catch(err => {
  console.error(err);
  document.querySelectorAll('.widget').forEach(w => { if (!w.querySelector('canvas')) w.insertAdjacentHTML('afterbegin', '<p class="note">The data for this figure could not be loaded. Please reload the page.</p>'); });
});
