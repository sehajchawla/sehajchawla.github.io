# sehajchawla.github.io

Research website of Sehaj Hitesh Chawla, served by GitHub Pages at https://sehajchawla.github.io.

Plain HTML, CSS and JavaScript, with no build step and no external libraries. Every page works on phones and desktops and in light and dark themes.

## Layout

| Path | What it is |
|---|---|
| `index.html` | Home page: the list of papers |
| `assets/css/site.css` | Styles shared by every page |
| `assets/js/site.js` | Light/dark theme toggle |
| `assets/js/plot.js` | Small canvas plotting helpers (scales, axes, tooltips) |
| `assets/js/ellipsoid.js` | Shaded 3-D ellipsoid renderer |
| `research/<paper>/` | One folder per paper: `index.html`, `page.css`, `app.js` and `data/` |
| `tools/` | Scripts that build each paper's `data/` files from its public repository |

## Asteroid shapes page

`research/asteroid-shapes/data/*.json` are built from the public repository
[gaia-dr4-asteroid-shapes](https://github.com/sehajchawla/gaia-dr4-asteroid-shapes):

```
git clone https://github.com/sehajchawla/gaia-dr4-asteroid-shapes
python3 tools/build_asteroid_data.py gaia-dr4-asteroid-shapes
```

## Adding a paper

Copy `research/asteroid-shapes/` to `research/<new-paper>/`, replace its content, and add a card for it to `index.html`.

## Previewing locally

```
python3 -m http.server 8000
```

then open http://localhost:8000. (Opening the files directly does not work, because browsers block loading the data files from `file://`.)

## Licence

Code: MIT. Text, figures and data: CC BY 4.0.
