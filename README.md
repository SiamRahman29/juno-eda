# Gas giant equipotential shapes

1-bar shape models of Jupiter (Juno gravity) and Saturn (Cassini Grand Finale
gravity), from the NASA Open Data Portal:
<https://data.nasa.gov/dataset/equipotential-shape-models-for-the-gas-giants>

## Use

```sh
uv venv && uv pip install -r requirements.txt
uv run plots.py          # writes figures/*.png
```

```python
from shapes import load
jupiter = load("jupiter")   # 361 rows, indexed by latitude
saturn = load("saturn")     # radii from NASA's binary file, not its text table
```

## Planet shape lab

Live at <https://siamrahman29.github.io/juno-eda/>, or open `lab/index.html` in a
browser (no server or install needed). Change a
planet's spin, gravity and winds, and compare the result with NASA's files.

```sh
xdg-open lab/index.html
node lab/check.js        # check the physics against NASA's files
node lab/check-flyby.js  # check that the flyby solver recovers Jupiter's gravity
uv run --with spiceypy build_lab_data.py   # rebuild lab/data.js (needs the .bds)
```

## Measure a planet by radio

<https://siamrahman29.github.io/juno-eda/learn.html> (or `lab/learn.html`) is a
guided story for newcomers. In three steps you hear a flyby, weigh Jupiter, and
find its bulge from a simulated radio signal.

## Fly past Jupiter

<https://siamrahman29.github.io/juno-eda/juno.html> (or `lab/juno.html`) simulates
a spacecraft passing Jupiter and the speed Earth hears in its radio signal, then
solves for the gravity terms J2 to J10 from a perfectly round starting guess. The
signal is simulated from Juno's published gravity (Iess et al. 2018), not
recorded data, and leaves out moons, tides and the media the signal crosses.

## Data

`data/raw/` holds the original files, unmodified; `data/SHA256SUMS` has their
checksums (run `sha256sum -c ../SHA256SUMS` from `data/raw`). The two `.bds`
SPICE meshes are gitignored. To get them again:

```sh
cd data/raw
base=https://data.nasa.gov/docs/datasets/public/gas-giant-equipotential-dataset
curl -fL --retry 5 --retry-all-errors --connect-timeout 10 \
  -O $base/jupiter-juno-iess2018-1bar-equipotential.bds \
  -O $base/saturn-cassini-iess2019-1bar-equipotential.bds
```

## Saturn: use the binary file

NASA's two Saturn files disagree, and this project uses the `.bds`. It fits the
documented spin. Its spin also misses the five Pioneer 11 and Voyager radius
measurements listed in [Galanti et al. (2023)](https://arxiv.org/abs/2305.02647)
by about 10 km (RMS, at 0.1 bar), against 27 km for the text table's spin.

`data/saturn-binary-radii.csv` holds the radii extracted from the `.bds`.
`load("saturn", saturn_source="table")` returns the text table's radii instead.
The ellipsoid, wind heights and gravity exist only in the text table, so they
come from there either way.

## Known problems in the source data

- Saturn's `.bds` radii differ from the table's wind-adjusted radii (column 4)
  by up to 31 km at the equator. Jupiter's match. The lab's model reproduces the
  table with a spin of 10h 31m 49s and the `.bds` with 10h 33m 37s; the source
  README says 10h 33m 38s. Both fit best with the J values scaled to 60,268 km,
  not the 60,330 km the paper defines them at. This is inferred from the
  numbers, not confirmed by the authors.
- The gravity column is the pull toward the center only, not the full pull.
- The source README gives Jupiter's polar radius as 66,864 km; the table uses
  66,854 km.
- Saturn's table ends with 1,440 empty rows, which `load` drops.
- No uncertainties are given, and the catalog lists no license.
