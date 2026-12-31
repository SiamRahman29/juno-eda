// Check that the flyby solver recovers gravity it was never told, across every
// slider's range. Run: node lab/check-flyby.js
require("./physics.js");
require("./flyby.js");
const assert = require("node:assert");
const { TRUTH, fly, signal, fitNow } = Flyby;

// Repeatable noise, so a failure can be reproduced.
let seed = 20261231;
Math.random = () => ((seed = (seed * 48271) % 2147483647) - 1) / 2147483646;

let worstFit = 0, squares = 0, terms = 0, slowest = 0, runs = 0;
function check(passes, name) {
  const began = performance.now(), result = fitNow(passes);
  slowest = Math.max(slowest, performance.now() - began);
  passes.forEach((pass, k) => {
    const model = signal(result.states[k], result.gravity);
    const misfit = Math.sqrt(pass.heard.reduce((sum, v, i) => sum + ((v - model[i]) / pass.sigma) ** 2, 0) / model.length);
    worstFit = Math.max(worstFit, misfit);
    assert(misfit < 1.25, `${name}: leftover signal is ${misfit.toFixed(2)} times the noise`);
  });
  result.gravity.forEach((v, i) => {
    const z = (v - TRUTH[i]) / result.sigma[i];
    assert(Math.abs(z) < 5, `${name}: term ${i} is ${z.toFixed(1)} sigma from the truth`);
    if (i) { squares += z * z; terms++; }
  });
  runs++;
  return result;
}

for (const height of [1000, 4200, 20000, 100000])
  for (const latitude of [-60, 0, 5, 60])
    for (const view of [5, 45, 90])
      for (const noise of [0.003, 0.015, 3])
        check([fly({ height, latitude, view, noise })], `height ${height}, latitude ${latitude}, view ${view}, noise ${noise}`);

const juno = (latitude) => fly({ height: 4200, latitude, view: 20, noise: 0.015 });
const one = check([juno(5)], "one Juno pass");
const many = check([0, 5, 10, 15, 20, 25, 30, 35].map(juno), "eight Juno passes");
assert(many.sigma[1] < one.sigma[1], "more passes should measure J2 better");
check([fly({ height: 4200, latitude: 5, view: 90, noise: 0.015 }), juno(5), fly({ height: 100000, latitude: -40, view: 45, noise: 3 })], "mixed passes");

console.log(`${runs} fits recovered the gravity field from a round starting guess`);
console.log(`Leftover signal: at most ${worstFit.toFixed(2)} times the noise`);
console.log(`Errors relative to their stated uncertainty: ${Math.sqrt(squares / terms).toFixed(2)} (1 is ideal, lower is cautious)`);
console.log(`Slowest fit: ${slowest.toFixed(0)} ms`);
