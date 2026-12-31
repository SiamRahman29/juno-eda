// Shape of a rotating planet: the level surface of gravity plus spin that
// passes through a chosen polar radius. Units: km, seconds. Loaded by
// index.html and by check.js.
(() => {
  const hms = (h, m, s) => h * 3600 + m * 60 + s;

  // Gravity: Iess et al. 2018 (Jupiter) and Iess et al. 2019 (Saturn), J values x 1e-6.
  // Spin and polar radius: the dataset README and tables.
  const PLANETS = {
    jupiter: {
      GM: 126686533, refRadius: 71492, polarRadius: 66854, period: hms(9, 55, 29.7),
      J: { 2: 14696.572, 3: -0.042, 4: -586.609, 5: -0.069, 6: 34.198, 7: 0.124, 8: -2.426, 9: -0.106, 10: 0.172 },
    },
    saturn: {
      GM: 37931207, refRadius: 60330, polarRadius: 54364, period: hms(10, 33, 38),
      J: { 2: 16290.573, 3: 0.059, 4: -935.314, 5: -0.224, 6: 86.34, 7: 0.108, 8: -14.624, 9: 0.369, 10: 4.672 },
    },
  };

  const LATITUDES = Array.from({ length: 361 }, (_, i) => -90 + i / 2);
  const RAD = Math.PI / 180;

  // Potential and its derivatives with radius and latitude, at sin/cos latitude s, c.
  function field(m, r, s, c) {
    let p0 = 1, p1 = s, d0 = 0, d1 = 1; // Legendre P and dP/ds
    let sum = 0, sumR = 0, sumS = 0;
    let scale = m.refRadius / r;
    for (let n = 2; n <= 10; n++) {
      const p = ((2 * n - 1) * s * p1 - (n - 1) * p0) / n;
      const d = d0 + (2 * n - 1) * p1;
      p0 = p1; p1 = p; d0 = d1; d1 = d;
      scale *= m.refRadius / r;
      const j = m.J[n] * 1e-6 * scale;
      sum += j * p; sumR += (n + 1) * j * p; sumS += j * d;
    }
    const w2 = (2 * Math.PI / m.period) ** 2;
    return {
      U: m.GM / r * (1 - sum) + 0.5 * w2 * r * r * c * c,
      dr: -m.GM / (r * r) * (1 - sumR) + w2 * r * c * c,
      dlat: -m.GM / r * sumS * c - w2 * r * r * c * s,
    };
  }

  // Returns { radius, gravity, radial } at LATITUDES (radial is the pull toward the
  // center only, which is what NASA's gravity column holds), or null if no closed surface exists.
  function solve(m) {
    const target = field(m, m.polarRadius, -1, 0).U;
    const radius = [], gravity = [], radial = [];
    let r = m.polarRadius;
    for (const lat of LATITUDES) {
      const s = Math.sin(lat * RAD), c = Math.cos(lat * RAD);
      let f, step = Infinity;
      for (let i = 0; i < 30 && Math.abs(step) > 1e-7; i++) {
        f = field(m, r, s, c);
        if (!(f.dr < 0)) return null; // spin beats gravity: material would fly off
        step = (f.U - target) / f.dr;
        r -= step;
      }
      if (!(Math.abs(step) <= 1e-7) || r <= 0) return null;
      f = field(m, r, s, c);
      if (!(f.dr < 0)) return null;
      radius.push(r);
      gravity.push(Math.hypot(f.dr, f.dlat / r) * 1000);
      radial.push(-f.dr * 1000);
    }
    return { radius, gravity, radial };
  }

  // First-order response of a fluid planet: J2 grows as spin^2, J4 as spin^4, and so on.
  function respondToSpin(J, spinRatio) {
    return Object.fromEntries(Object.entries(J).map(([n, j]) =>
      [n, n % 2 ? j : j * spinRatio ** Number(n)]));
  }

  // Ellipsoid radius at geocentric latitude, from equatorial and polar radii.
  function ellipsoid(equator, pole) {
    return LATITUDES.map((lat) =>
      1 / Math.hypot(Math.cos(lat * RAD) / equator, Math.sin(lat * RAD) / pole));
  }

  function mismatch(a, b) {
    let max = 0, sum = 0;
    a.forEach((v, i) => { const d = v - b[i]; max = Math.max(max, Math.abs(d)); sum += d * d; });
    return { max, rms: Math.sqrt(sum / a.length) };
  }

  globalThis.Physics = { PLANETS, LATITUDES, hms, solve, respondToSpin, ellipsoid, mismatch };
})();
