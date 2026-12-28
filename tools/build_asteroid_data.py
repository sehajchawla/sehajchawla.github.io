"""Build the data files of the asteroid-shapes page from the public repository.

Usage (from the website repository):
    python3 tools/build_asteroid_data.py /path/to/gaia-dr4-asteroid-shapes
Writes research/asteroid-shapes/data/{catalog,fits,null,validation}.json.
Everything is computed from files committed in github.com/sehajchawla/gaia-dr4-asteroid-shapes
(the same calculations as make_figures3.py and final_catalog3.py there)."""
import sys, os, json, glob
import numpy as np, pandas as pd

SRC = os.path.abspath(sys.argv[1])
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'research', 'asteroid-shapes', 'data')
os.chdir(SRC); sys.path.insert(0, SRC)

def r(x, n=4):
    """Round for JSON; NaN -> None."""
    if isinstance(x, (list, tuple, np.ndarray, pd.Series)): return [r(v, n) for v in x]
    if x is None or (isinstance(x, float) and not np.isfinite(x)): return None
    if isinstance(x, (bool, np.bool_)): return bool(x)
    if isinstance(x, (int, np.integer)): return int(x)
    return float(('%.' + str(n) + 'g') % x)

def dump(name, obj):
    with open(os.path.join(OUT, name), 'w') as f: json.dump(obj, f, separators=(',', ':'), allow_nan=False)
    print(name, os.path.getsize(os.path.join(OUT, name)) // 1024, 'kB')

F = pd.read_csv('gaia_dr4_angular_size_shapes.csv')

# ---- catalog (all objects, a compact column store)
cols = ['number_mp', 'name', 'n', 'rho_med', 'P_h', 'P_source', 'D_eq', 'e_Deq_cal', 'D_sph', 'ba', 'ca', 'lam', 'bet',
        'dchi2', 'fap', 'significant', 'size_ok', 'shape_ok', 'D_SPHERE', 'D_NEOWISE', 'D_AKARI', 'sep_LCDB', 'sep_DR4']
cat = {}
for c in cols:
    v = F[c]
    if c == 'name': cat[c] = [s.title() for s in v]
    elif c == 'P_source': cat[c] = list(v.fillna(''))
    elif v.dtype == bool: cat[c] = [bool(x) for x in v]
    else: cat[c] = r(v.values, 4)
dump('catalog.json', {'columns': cols, 'data': cat, 'n': len(F)})

# ---- per-transit fits of the shape sample (observed and model half-widths, as in Fig. 3 of the paper)
import shapefit3 as S
L = pd.read_csv('lcdb_sidereal.csv').set_index('number_mp')
SP = pd.read_csv('spins_full.csv').drop_duplicates('number_mp').set_index('number_mp')
def ev(l, b): l, b = np.radians(l), np.radians(b); return np.array([np.cos(b) * np.cos(l), np.cos(b) * np.sin(l), np.sin(b)])
def nearest(lam, bet, cands):
    """Reference pole closest to our axis (axes are undirected)."""
    k = ev(lam, bet); best = None
    for l, b in cands:
        if not (np.isfinite(l) and np.isfinite(b)): continue
        d = np.degrees(np.arccos(min(1, abs(k @ ev(l, b)))))
        if best is None or d < best[2]: best = (l, b, d)
    return best
objs = []
for _, q in F[F.shape_ok].sort_values('number_mp').iterrows():
    n = int(q.number_mp); o = S.T[S.T.number_mp == n].sort_values('ep')
    P = q.P_h / 24; t = o.ep.values - o.Delta.values / S.C_AU_D; U = S.scan_vectors(o); g = 1 / (o.Delta.values * S.AU) / S.PIX
    m = S.model([q.a, q.ba, q.cb, q.phi0, np.radians(q.lam), np.radians(q.bet)], t, U, P, g) / g if 'phi0' in q else None
    if m is None:
        fq = pd.read_csv('fits3.csv').set_index('number_mp').loc[n]
        m = S.model([fq.a, fq.ba, fq.cb, fq.phi0, np.radians(fq.lam), np.radians(fq.bet)], t, U, P, g) / g
    G_ = o.g.values; cf = np.polyfit(G_, np.log(o.rho_err.values), 1) if np.ptp(G_) > 0.3 else [0, np.log(np.median(o.rho_err))]
    R0 = np.median(o.rho.values / g); y = o.rho.values / g
    ey = np.sqrt(np.exp(np.polyval(cf, G_)) ** 2 + (q.sys_floor * R0 * g) ** 2) / g       # errors used in the fit
    lc = nearest(q.lam, q.bet, [(L.loc[n]['L%d' % i], L.loc[n]['B%d' % i]) for i in (1, 2, 3, 4)]) if n in L.index else None
    dr = nearest(q.lam, q.bet, [(SP.loc[n].pole_long, SP.loc[n].pole_lat), (SP.loc[n].pole_long2, SP.loc[n].pole_lat2)]) if n in SP.index else None
    objs.append(dict(num=n, name=q['name'].title(), P=r(q.P_h, 7), a=r(q.a), b=r(q.b), c=r(q.c), Deq=r(q.D_eq), eDeq=r(q.e_Deq_cal),
                     Rsph=r(q.D_sph / 2), lam=r(q.lam), bet=r(q.bet), dchi2=r(q.dchi2), fap=r(q.fap), rho=r(q.rho_med, 3),
                     DS=r(q.D_SPHERE), lcdb=None if lc is None else r(list(lc), 4), dr4=None if dr is None else r(list(dr), 4),
                     t=r(t - t.min(), 6), obs=r(y, 4), err=r(ey, 3), mod=r(m, 4)))
dump('fits.json', {'objects': objs})

# ---- significance test: null (simulated spheres) and data dchi2 in the 8 bins of final_catalog3.py
RB = [0, 0.25, 0.35, 0.5, 10]; NB = [0, 35, 10000]
N = pd.concat([pd.read_csv(f) for f in sorted(glob.glob('null3_*.csv'))]); N = N[N.number_mp.isin(F.number_mp)]
for X in (F, N): X['rbin'] = pd.cut(X.rho_med, RB, labels=False); X['nbin'] = pd.cut(X.n, NB, labels=False, right=False)
bins = []
for rb in range(4):
    for nb in range(2):
        d = np.sort(N[(N.rbin == rb) & (N.nbin == nb)].dchi2.dropna().values); f = F[(F.rbin == rb) & (F.nbin == nb)]
        K = int(np.floor(0.002 * (len(d) + 1))) - 1; thr = float(d[len(d) - 1 - K]) if K >= 0 else None
        bins.append(dict(rho=[RB[rb], RB[rb + 1]], n=[NB[nb], NB[nb + 1]], M=int(len(d)), N=int(len(f)),
                         null=r(d, 7), data=r(np.sort(f.dchi2.values), 7), thr002=r(thr, 7), nsig=int(f.significant.sum())))
dump('null.json', {'bins': bins})

# ---- validation: SPHERE asteroids and planetary satellites (Fig. 1 of the paper)
V = F.dropna(subset=['D_SPHERE']).copy(); q = V.D_eq / V.D_SPHERE
e = q * np.sqrt((V.e_Deq_cal / V.D_eq) ** 2 + (V.e_D_SPHERE / V.D_SPHERE) ** 2) if 'e_D_SPHERE' in V else None
if e is None:
    C3 = pd.read_csv('catalog3.csv').set_index('number_mp').loc[V.number_mp]
    e = q * np.sqrt((V.e_Deq_cal.values / V.D_eq.values) ** 2 + (C3.e_D_SPHERE.values / V.D_SPHERE.values) ** 2)
T = pd.read_csv('transits_with_radius.csv')
true = {'ariel': 578.9, 'umbriel': 584.7, 'titania': 788.9, 'oberon': 761.4, 'iapetus': 734.5, 'himalia': 67.0, 'hyperion': 135.0, 'phoebe': 106.5}
sat = []
for k, rt in true.items():
    o = T[(T.type == 2) & (T.name == k)]; rr = o.R_km; se = 1.2533 * 1.4826 * np.median(np.abs(rr - rr.median())) / np.sqrt(len(rr))
    sat.append(dict(name=k.title(), rho=r(o.rho.median()), ratio=r(rr.median() / rt), err=r(se / rt, 3), Rref=rt, R=r(rr.median()), n=int(len(o))))
dump('validation.json', {'sphere': dict(num=r(V.number_mp.values), name=[s.title() for s in V['name']], D=r(V.D_SPHERE.values),
                                        ratio=r(q.values, 7), err=r(np.asarray(e), 3), ratio_sph=r((V.D_sph / V.D_SPHERE).values, 7)),
                         'satellites': sat})
