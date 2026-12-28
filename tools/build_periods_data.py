"""Build the data files of the asteroid-periods page from the public repository.

Usage (from the website repository):
    python3 tools/build_periods_data.py /path/to/gaia-dr4-period-reliability
Writes research/asteroid-periods/data/*.json, all computed from files committed in
github.com/sehajchawla/gaia-dr4-period-reliability (data/*.csv; the light-curve processing repeats
scripts/19_example_lightcurves.py there)."""
import sys, os, json
import numpy as np, pandas as pd

SRC = os.path.abspath(sys.argv[1]); D = os.path.join(SRC, 'data')
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'research', 'asteroid-periods', 'data')

def r(x, n=5):
    if isinstance(x, (list, tuple, np.ndarray, pd.Series)): return [r(v, n) for v in x]
    if x is None or (isinstance(x, float) and not np.isfinite(x)): return None
    if isinstance(x, (bool, np.bool_)): return bool(x)
    if isinstance(x, (int, np.integer)): return int(x)
    return float(('%.' + str(n) + 'g') % x)

def dump(name, obj):
    p = os.path.join(OUT, name)
    with open(p, 'w') as f: json.dump(obj, f, separators=(',', ':'), allow_nan=False)
    print(name, os.path.getsize(p) // 1024, 'kB')

# ---------------------------------------------------------------- labeled sample (U >= 2), with out-of-fold scores
O = pd.read_csv(os.path.join(D, 'reliability_oof.csv'))
X = pd.read_csv(os.path.join(D, 'xmatch_classes.csv'))[['number_mp', 'PERIOD', 'R']]
L = O.merge(X, on='number_mp', how='left')
assert len(L) == 15568 and L.PERIOD.notna().all()
CL = {'1': 1, '2': 2, '1/2': 3, 'other': 0}
cls = [CL.get(c, 4) for c in L.cls]                       # 4 = other simple ratio (3/2, 2/3, 3, 1/3, 4)
AM = pd.read_csv(os.path.join(D, 'alias_members.csv')); AM = set(AM.number_mp[AM.alias == True])
cls = [5 if n in AM else c for c, n in zip(cls, L.number_mp)]   # 5 = member of one of the five significant alias families
dump('labeled.json', dict(
    num=r(L.number_mp.values), name=[s.strip().title() for s in L.denomination],
    P=r(L.spin_period.abs().values, 6), PL=r(L.PERIOD.values, 6), U=r(L.Unum.astype(int).values), A=r(L.AMAX.values, 3),
    ba=r(L.ba_ratio.values, 3), flags=r(L.phot_inversion_flags.astype(int).values), s=r(L.p_correct_oof.values, 3), cls=cls))

# ---------------------------------------------------------------- whole catalog with scores (for the look-up)
V = pd.read_csv(os.path.join(D, 'dr4_period_vac.csv'))
lab = dict(zip(L.number_mp, zip(L.PERIOD, L.Unum.astype(int))))
dump('catalog.json', dict(
    num=r(V.number_mp.values), name=[s.strip().title() for s in V.denomination], P=r(V.spin_period.values, 7),
    ba=r(V.ba_ratio.values, 3), flags=r(V.phot_inversion_flags.astype(int).values),
    s=r(V.p_correct.values, 3), oof=r(V.p_correct_oof.values, 3),
    PL=[r(lab[n][0], 6) if n in lab else None for n in V.number_mp], U=[lab[n][1] if n in lab else None for n in V.number_mp]))

# ---------------------------------------------------------------- small tables
cb = pd.read_csv(os.path.join(D, 'calibration_bins.csv'))
amp3 = pd.read_csv(os.path.join(D, 'amp_trend_U3.csv'))
sat = pd.read_csv(os.path.join(D, 'satellites.csv'))
sw = pd.read_csv(os.path.join(D, 'spectral_window.csv'))
dump('tables.json', dict(
    calibration=dict(bin=list(cb.bin), N=r(cb.N_U3.values), mean=r(cb.mean_score_U3.values, 3), obs=r(cb.obs_U3.values, 3)),
    amp=dict(bin=list(amp3.Amax), n=r(amp3.n.values), correct=r(amp3.correct.values, 4), c_lo=r(amp3.c_lo.values, 4), c_hi=r(amp3.c_hi.values, 4),
             dshare=r(amp3.dshare.values, 4), d_lo=r(amp3.d_lo.values, 4), d_hi=r(amp3.d_hi.values, 4)),
    satellites=dict(name=[s.title() for s in sat.name], Pref=r(sat.P_ref.values, 7), P=r(sat.P_DR4.values, 7), ratio=r(sat.ratio.values, 5)),
    window=dict(f=r(sw.f.values, 6), W=r(sw.W.values, 3))))

# ---------------------------------------------------------------- example light curves (as scripts/19_example_lightcurves.py)
C_AU_PER_DAY = 173.144633
E = pd.read_csv(os.path.join(D, 'examples', 'epochs_examples_v4.csv')); E['number_mp'] = E.number_mp.astype(str)
G = pd.read_csv(os.path.join(D, 'dr4_spin.csv'))
OBJ = [('4954', 'Eric', '(4954) Eric', 12.056, 'LCDB'), ('10', 'Hygiea', '(10) Hygiea', 13.828, 'LCDB'),
       ('5186', 'Donalu', '(5186) Donalu', 3.153, 'LCDB'), ('rhea', 'Rhea', 'Rhea (moon of Saturn)', 24 * 4.518212, 'orbital')]
def delta_au(e):
    k = 10 ** ((e.g_mag.values - e.g_mag_reduced.values) / 5)
    ra, de = np.radians(e.ra.values), np.radians(e.dec.values)
    u = np.c_[np.cos(de) * np.cos(ra), np.cos(de) * np.sin(ra), np.sin(de)]; Gp = e[['x_gaia', 'y_gaia', 'z_gaia']].values
    lo, hi = np.full(len(e), 1e-3), np.full(len(e), 100.0)
    for _ in range(80):
        Dd = 0.5 * (lo + hi); big = Dd * np.linalg.norm(Gp + Dd[:, None] * u, axis=1) > k
        hi = np.where(big, Dd, hi); lo = np.where(big, lo, Dd)
    return Dd
def var_grid(t, y, P):
    """Variance explained by a two-harmonic Fourier series, for an array of periods P (h)."""
    out = np.empty(len(P)); yc = y - y.mean(); v0 = (yc ** 2).sum()
    for i0 in range(0, len(P), 4000):
        ph = 2 * np.pi * np.outer(24 / P[i0:i0 + 4000], t)
        A = np.stack([np.ones_like(ph), np.cos(ph), np.sin(ph), np.cos(2 * ph), np.sin(2 * ph)], -1)
        AtA = np.einsum('kni,knj->kij', A, A); Aty = np.einsum('kni,n->ki', A, y)
        c = np.linalg.solve(AtA, Aty[..., None])[..., 0]; res = y[None, :] - np.einsum('kni,ki->kn', A, c)
        out[i0:i0 + 4000] = 1 - ((res - res.mean(1, keepdims=True)) ** 2).sum(1) / v0
    return out
ex = []
for key, name, label, Pref, kind in OBJ:
    e = E[E.number_mp == key].sort_values('epoch_utc')
    gg = G[G.denomination.str.strip().str.lower() == name.lower()]; row = (gg[gg.type == 2] if key == 'rhea' else gg[gg.number_mp == int(key)]).iloc[0]
    Pd = abs(row.spin_period)
    t = e.epoch_utc.values - delta_au(e) / C_AU_PER_DAY; a = e.phase_angle.values
    y = e.g_mag_reduced.values; y = y - np.polyval(np.polyfit(a, y, 1), a)
    t = t - t.min(); T = t.max() * 24
    f = np.arange(1 / 500, 1 / 2, 1 / (8 * T))                 # rotation frequency (1/h), step 1/(8T)
    v = var_grid(t, y, 1 / f)
    # keep the maximum in each of 1500 bins of log P, with the period where it occurs
    lp = np.log10(1 / f); edges = np.linspace(np.log10(2), np.log10(500), 1501); idx = np.digitize(lp, edges) - 1
    pk = pd.DataFrame(dict(i=idx, v=v, P=1 / f)).sort_values('v').groupby('i').tail(1).sort_values('P')
    ex.append(dict(key=key, label=label, kind=kind, Pref=Pref, Pdr4=r(Pd, 7), t=r(t, 9), y=r(y, 4),
                   pgP=r(pk.P.values, 7), pgV=r(pk.v.values, 3)))
    print(label, 'transits', len(t), 'best period in periodogram %.4f h' % pk.P.values[np.argmax(pk.v.values)])
dump('examples.json', ex)

# ---------------------------------------------------------------- checks against the paper
u3 = L[L.Unum == 3]
print('U=3 N', len(u3), 'correct %.3f' % (u3.cls == '1').mean(), 'alias members', u3.number_mp.isin(AM).sum(), 'U>=2', L.number_mp.isin(AM).sum())
s = u3[u3.p_correct_oof >= 0.8]; print('score>=0.8 kept %.3f precision %.3f' % (len(s) / len(u3), (s.cls == '1').mean()))
print('U=3 A>0.5 correct %.3f, A<=0.15 correct %.3f' % ((u3[u3.AMAX > 0.5].cls == '1').mean(), (u3[u3.AMAX <= 0.15].cls == '1').mean()))
