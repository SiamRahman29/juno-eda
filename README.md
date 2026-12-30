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
```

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

## Known problems in the source data

- Saturn's `.bds` radii differ from the table's wind-adjusted radii (column 4)
  by up to 31 km at the equator. The cause is unknown. Jupiter's match.
- The source README gives Jupiter's polar radius as 66,864 km; the table uses
  66,854 km.
- Saturn's table ends with 1,440 empty rows, which `load` drops.
- No uncertainties are given, and the catalog lists no license.
