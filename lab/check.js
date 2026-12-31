// Check the lab's physics against NASA's files. Run: node lab/check.js
require("./physics.js");
require("./data.js");
const assert = require("node:assert");
const { PLANETS, hms, solve, respondToSpin, mismatch } = Physics;

function check(name, actual, limit, unit) {
  console.log(`${name}: ${actual.toFixed(4)} ${unit} (limit ${limit})`);
  assert(actual <= limit, name);
}

const jupiter = solve(PLANETS.jupiter);
check("Jupiter radius vs table", mismatch(jupiter.radius, NASA.jupiter.geopotential).max, 0.01, "km");
check("Jupiter gravity vs table", mismatch(jupiter.radial, NASA.jupiter.gravity).max, 0.002, "m/s2");

const saturn = (period) => solve({ ...PLANETS.saturn, refRadius: 60268, period });
const table = saturn(hms(10, 31, 49));
check("Saturn radius vs table", mismatch(table.radius, NASA.saturn.geopotential).max, 0.01, "km");
check("Saturn gravity vs table", mismatch(table.radial, NASA.saturn.gravity).max, 0.02, "m/s2");
const wind = NASA.saturn.winds[NASA.saturn.preferredWind];
const binary = saturn(hms(10, 33, 37)).radius.map((r, i) => r + wind[i]);
check("Saturn radius vs binary", mismatch(binary, NASA.saturn.binary).max, 0.1, "km");

// Every slider position must give a surface or a clean null.
let solved = 0, none = 0;
for (const p of Object.values(PLANETS))
  for (let h = 8; h <= 16; h += 0.5)
    for (const follow of [false, true])
      for (const j2 of [0, 1, 1.5]) {
        const J = follow ? respondToSpin(p.J, p.period / (h * 3600)) : { ...p.J };
        const out = solve({ ...p, period: h * 3600, J: { ...J, 2: J[2] * j2 } });
        if (out) { assert(out.radius.every(Number.isFinite)); solved++; } else none++;
      }
console.log(`Slider sweep: ${solved} shapes, ${none} with no closed surface`);
