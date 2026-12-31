"""Load the Jupiter and Saturn 1-bar equipotential shape tables."""

from pathlib import Path

import pandas as pd

DATA = Path(__file__).resolve().parent / "data"
RAW = DATA / "raw"

# Saturn's .bds radii, extracted by build_lab_data.py. NASA's two Saturn files
# disagree; the .bds is the one that fits the documented spin (see README.md).
SATURN_BINARY = DATA / "saturn-binary-radii.csv"

FILES = {
    "jupiter": "jupiter-juno-iess2018-1bar-equipotential.txt",
    "saturn": "saturn-cassini-iess2019-1bar-equipotential.txt",
}

# Wind profile behind each dynamic-height column, in file order (columns 5-7).
WIND_PROFILES = {
    "jupiter": ["hubble2016", "cassini2000", "voyager1979"],
    "saturn": ["cassini2004_2009", "cassini2004_2008", "voyager1981"],
}

# Wind profile already included in isobaric_km (column 4).
PREFERRED_WIND = {"jupiter": "cassini2000", "saturn": "cassini2004_2008"}


def load(planet: str, saturn_source: str = "binary") -> pd.DataFrame:
    """Return one planet's table, indexed by geocentric latitude in degrees.

    Columns: ellipsoid_km, geopotential_km, isobaric_km (geopotential plus the
    preferred wind height), wind_<profile>_km (three heights), gravity_ms2.

    Saturn's radii come from NASA's binary file. Pass saturn_source="table" for
    the text table's radii, which are up to 31 km larger. The ellipsoid, winds
    and gravity exist only in the text table, so they always come from there.
    """
    if saturn_source not in ("binary", "table"):
        raise ValueError(f"saturn_source must be 'binary' or 'table', not {saturn_source!r}")
    columns = [
        "latitude_deg",
        "ellipsoid_km",
        "geopotential_km",
        "isobaric_km",
        *(f"wind_{name}_km" for name in WIND_PROFILES[planet]),
        "gravity_ms2",
    ]
    df = pd.read_csv(RAW / FILES[planet], header=0, names=columns)
    # The Saturn file ends with 1,440 rows that contain only commas.
    df = df.dropna(how="all")
    if len(df) != 361 or df.isna().any(axis=None):
        raise ValueError(f"{FILES[planet]}: expected 361 complete rows, got {len(df)}")
    df = df.set_index("latitude_deg")
    if planet == "saturn" and saturn_source == "binary":
        radii = pd.read_csv(SATURN_BINARY, index_col="latitude_deg").radius_km
        if not radii.index.equals(df.index):
            raise ValueError(f"{SATURN_BINARY.name}: latitudes do not match the table")
        df["isobaric_km"] = radii
        # The .bds includes the winds, so remove them to get the gravity + spin shape.
        df["geopotential_km"] = radii - df[f"wind_{PREFERRED_WIND[planet]}_km"]
    return df
