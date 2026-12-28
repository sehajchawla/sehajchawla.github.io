// Shaded triaxial ellipsoid rendered on a 2-D canvas. View frame: x right, y up, z toward the viewer.
// The body is convex, so back-face culling alone gives a correct picture (no depth sorting needed).
// Shading follows the Lommel–Seeliger law, the scattering law of the Gaia DR4 size model.

export const mat = {
  rx: t => [[1, 0, 0], [0, Math.cos(t), -Math.sin(t)], [0, Math.sin(t), Math.cos(t)]],
  ry: t => [[Math.cos(t), 0, Math.sin(t)], [0, 1, 0], [-Math.sin(t), 0, Math.cos(t)]],
  rz: t => [[Math.cos(t), -Math.sin(t), 0], [Math.sin(t), Math.cos(t), 0], [0, 0, 1]],
  mul: (A, B) => A.map(r => [0, 1, 2].map(j => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j])),
  app: (A, v) => [A[0][0] * v[0] + A[0][1] * v[1] + A[0][2] * v[2], A[1][0] * v[0] + A[1][1] * v[1] + A[1][2] * v[2], A[2][0] * v[0] + A[2][1] * v[1] + A[2][2] * v[2]],
  T: A => [0, 1, 2].map(i => [0, 1, 2].map(j => A[j][i])),
};
const norm = v => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };

const NLAT = 28, NLON = 56;
const UNIT = (() => {   // unit-sphere grid: points and quads
  const P = [];
  for (let i = 0; i <= NLAT; i++) { const th = Math.PI * i / NLAT; for (let j = 0; j < NLON; j++) { const ph = 2 * Math.PI * j / NLON; P.push([Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th)]); } }
  const Q = [];
  for (let i = 0; i < NLAT; i++) for (let j = 0; j < NLON; j++) { const j2 = (j + 1) % NLON; Q.push([i * NLON + j, i * NLON + j2, (i + 1) * NLON + j2, (i + 1) * NLON + j]); }
  return { P, Q };
})();

function rgb(hex) { const h = hex.replace('#', ''); const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }

/**
 * Draw the ellipsoid with semi-axes [a, b, c] (any units) rotated by R (body -> view), centred at (cx, cy)
 * with `scale` px per unit. sun: unit vector toward the Sun in the view frame.
 * opts.axis: draw the spin (body z) axis; opts.color: base tint; opts.axisColor.
 */
export function drawEllipsoid(ctx, cx, cy, scale, [a, b, c], R, sun, opts = {}) {
  const base = rgb(opts.color || '#b9ad9a');
  const V = UNIT.P.map(p => { const v = mat.app(R, [a * p[0], b * p[1], c * p[2]]); return [cx + scale * v[0], cy - scale * v[1], v[2]]; });
  const N = UNIT.P.map(p => norm(mat.app(R, [p[0] / a, p[1] / b, p[2] / c])));
  const axisEnds = opts.axis ? [mat.app(R, [0, 0, c * (opts.axisLen || 1.45)]), mat.app(R, [0, 0, -c * (opts.axisLen || 1.45)])] : null;
  const ac = opts.axisColor || '#444';
  const seg = (p, q) => { ctx.beginPath(); ctx.moveTo(cx + scale * p[0], cy - scale * p[1]); ctx.lineTo(cx + scale * q[0], cy - scale * q[1]); ctx.stroke(); };
  if (axisEnds) {   // far half first: the body hides what lies behind it
    ctx.save(); ctx.strokeStyle = ac; ctx.lineWidth = 2; ctx.lineCap = 'round';
    const far = axisEnds[0][2] < axisEnds[1][2] ? axisEnds[0] : axisEnds[1]; seg([0, 0, 0], far); ctx.restore();
  }
  ctx.save(); ctx.lineJoin = 'round'; ctx.lineWidth = 0.75;
  const amb = opts.ambient ?? 0.26;
  for (const q of UNIT.Q) {
    let n = [0, 0, 0]; for (const k of q) { n[0] += N[k][0]; n[1] += N[k][1]; n[2] += N[k][2]; }
    n = norm(n);
    const mu = n[2]; if (mu <= 0) continue;
    const mu0 = n[0] * sun[0] + n[1] * sun[1] + n[2] * sun[2];
    const ls = mu0 > 0 ? 2 * mu0 / (mu0 + mu) : 0;            // Lommel–Seeliger, 1 at zero phase
    const s = Math.min(1.15, amb + (1 - amb) * 0.85 * ls);
    const col = `rgb(${Math.round(base[0] * s)},${Math.round(base[1] * s)},${Math.round(base[2] * s)})`;
    ctx.fillStyle = col; ctx.strokeStyle = col;
    ctx.beginPath(); ctx.moveTo(V[q[0]][0], V[q[0]][1]); for (let i = 1; i < 4; i++) ctx.lineTo(V[q[i]][0], V[q[i]][1]); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
  if (axisEnds) {   // near half, from the surface outward
    ctx.save(); ctx.strokeStyle = ac; ctx.lineWidth = 2; ctx.lineCap = 'round';
    const near = axisEnds[0][2] >= axisEnds[1][2] ? axisEnds[0] : axisEnds[1];
    const f = 1 / (opts.axisLen || 1.45); seg([near[0] * f, near[1] * f, near[2] * f], near);
    ctx.fillStyle = ac; ctx.beginPath(); ctx.arc(cx + scale * near[0], cy - scale * near[1], 3, 0, 2 * Math.PI); ctx.fill();
    ctx.restore();
  }
}

// Half-width of the projected ellipsoid along the unit sky-plane direction s (view frame): the support function.
export function halfWidth([a, b, c], R, s) {
  const u = mat.app(mat.T(R), s);
  return Math.sqrt(a * a * u[0] * u[0] + b * b * u[1] * u[1] + c * c * u[2] * u[2]);
}

// Drag-to-rotate for a canvas: calls onDrag(dx, dy) in px.
export function dragRotate(el, onDrag, onStart) {
  let last = null;
  el.addEventListener('pointerdown', e => { last = [e.clientX, e.clientY]; el.setPointerCapture(e.pointerId); onStart && onStart(); });
  el.addEventListener('pointermove', e => { if (!last) return; onDrag(e.clientX - last[0], e.clientY - last[1]); last = [e.clientX, e.clientY]; });
  const end = () => { last = null; };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
}
