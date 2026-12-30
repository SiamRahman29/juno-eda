"""Load the Jupiter and Saturn 1-bar equipotential shape tables."""

from pathlib import Path

import pandas as pd

RAW = Path(__file__).resolve().parent / "data" / "raw"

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


def load(planet: str) -> pd.DataFrame:
    """Return one planet's table, indexed by geocentric latitude in degrees.

    Columns: ellipsoid_km, geopotential_km, isobaric_km (geopotential plus the
    preferred wind height), wind_<profile>_km (three heights), gravity_ms2.
    """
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
    return df.set_index("latitude_deg")
