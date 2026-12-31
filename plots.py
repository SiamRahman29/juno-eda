"""Draw the shape, wind-height and gravity profiles into figures/."""

from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt

from shapes import PREFERRED_WIND, WIND_PROFILES, load

OUT = Path(__file__).resolve().parent / "figures"
BLUE, ORANGE, AQUA = "#257de0", "#f47230", "#00b894"
INK, MUTED, GRID = "#191919", "#666666", "#e4e4e4"
WIND_LABELS = {
    "hubble2016": "Hubble 2016",
    "cassini2000": "Cassini 2000",
    "voyager1979": "Voyager 1979",
    "cassini2004_2009": "Cassini 2004–2009",
    "cassini2004_2008": "Cassini 2004–2008",
    "voyager1981": "Voyager 1981",
}

plt.rcParams.update({
    "font.size": 10, "text.color": INK, "axes.labelcolor": MUTED,
    "xtick.color": MUTED, "ytick.color": MUTED, "axes.edgecolor": GRID,
    "axes.spines.top": False, "axes.spines.right": False,
    "axes.grid": True, "grid.color": GRID, "grid.linewidth": 0.8,
    "axes.axisbelow": True, "axes.titlelocation": "left",
    "lines.linewidth": 2, "lines.solid_capstyle": "round",
    "legend.frameon": False,
})


def panels(title, **kwargs):
    fig, axes = plt.subplots(1, 2, figsize=(11, 4.6), layout="constrained", **kwargs)
    fig.suptitle(title, x=0.01, ha="left", fontsize=13, fontweight="bold")
    for ax in axes:
        ax.set_xlim(-90, 90)
        ax.set_xticks(range(-90, 91, 30))
        ax.set_xlabel("Geocentric latitude (degrees)")
    return fig, axes


def save(fig, name):
    OUT.mkdir(exist_ok=True)
    fig.savefig(OUT / name, dpi=160)
    plt.close(fig)
    print(f"Saved {OUT / name}")


def main():
    data = {planet: load(planet) for planet in ("jupiter", "saturn")}

    fig, axes = panels("Radius and gravity at the 1-bar level")
    for (planet, df), color in zip(data.items(), (BLUE, ORANGE)):
        axes[0].plot(df.index, df.geopotential_km, color=color, label=planet.title())
        axes[1].plot(df.index, df.gravity_ms2, color=color, label=planet.title())
    axes[0].set(title="Geopotential radius", ylabel="km")
    axes[0].yaxis.set_major_formatter("{x:,.0f}")
    axes[1].set(title="Surface gravity", ylabel="m/s²", ylim=(0, 30))
    for ax in axes:
        ax.legend(loc="center right")
    save(fig, "radius_gravity.png")

    fig, axes = panels("Difference from the reference ellipsoid", sharey=True)
    for ax, (planet, df) in zip(axes, data.items()):
        wind = WIND_LABELS[PREFERRED_WIND[planet]]
        ax.plot(df.index, df.geopotential_km - df.ellipsoid_km, color=BLUE,
                label="Gravity + rotation")
        ax.plot(df.index, df.isobaric_km - df.ellipsoid_km, color=ORANGE,
                label=f"With winds ({wind})")
        ax.set_title(planet.title())
        ax.legend(loc="upper left")
    axes[0].set(ylabel="Radius minus ellipsoid (km)", ylim=(-120, 60))
    save(fig, "ellipsoid_difference.png")

    fig, axes = panels("Height added by the winds, for three wind profiles", sharey=True)
    for ax, (planet, df) in zip(axes, data.items()):
        for name, color in zip(WIND_PROFILES[planet], (BLUE, ORANGE, AQUA)):
            suffix = " (used in shape)" if name == PREFERRED_WIND[planet] else ""
            ax.plot(df.index, df[f"wind_{name}_km"], color=color,
                    label=WIND_LABELS[name] + suffix)
        ax.set_title(planet.title())
        ax.legend(loc="upper left")
    axes[0].set(ylabel="Dynamic height (km)", ylim=(-8, 30))
    save(fig, "wind_heights.png")


if __name__ == "__main__":
    main()
