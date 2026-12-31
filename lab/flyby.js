// Simulate a spacecraft flying past Jupiter, the speed Earth measures from its
// radio signal, and the least-squares fit that turns that signal into gravity
// terms. Units: km, seconds. The planet's spin axis is z. Used by juno.html and
// check-flyby.js.
(() => {
  const JUPITER = Physics.PLANETS.jupiter;
  const R = JUPITER.refRadius;
  const DEGREES = [2, 3, 4, 5, 6, 7, 8, 9, 10];
  const TRUTH = [JUPITER.GM, ...DEGREES.map((n) => JUPITER.J[n] * 1e-6)];
  const SEMI_MAJOR = 4.09e6;   // Juno's original 53-day orbit
  const HALF_SPAN = 7200;      // track from 2 hours before closest approach to 2 hours after
  const STEP = 15, SAMPLE = 2; // integration step; one measurement every SAMPLE steps
  const RAD = Math.PI / 180;

  // What is assumed before any flyby: GM from the moons' orbits, and only a rough
  // ceiling on each gravity term. The starting guess is a perfectly round planet.
  const START = [JUPITER.GM, ...DEGREES.map(() => 0)];
  const LIMIT = [2, 2e-2, 1e-4, 2e-3, 2e-5, 2e-4, 2e-5, 2e-5, 2e-5, 2e-5];
  const STATE_LIMIT = [10, 10, 10, 0.01, 0.01, 0.01]; // 10 km and 10 m/s at closest approach

  // Acceleration at y = [position, velocity] for gravity g = [GM, J2..J10].
  function derivative(y, g, out) {
    const [px, py, pz] = y;
    const r2 = px * px + py * py + pz * pz, r = Math.sqrt(r2), s = pz / r;
    let p0 = 1, p1 = s, d0 = 0, d1 = 1, scale = R / r, radial = 1, axial = 0;
    for (let n = 2; n <= 10; n++) {
      const p = ((2 * n - 1) * s * p1 - (n - 1) * p0) / n, d = d0 + (2 * n - 1) * p1;
      p0 = p1; p1 = p; d0 = d1; d1 = d;
      scale *= R / r;
      const j = g[n - 1] * scale;
      radial -= j * ((n + 1) * p + s * d);
      axial += j * d;
    }
    const a = -g[0] / (r2 * r) * radial;
    out[0] = y[3]; out[1] = y[4]; out[2] = y[5];
    out[3] = a * px; out[4] = a * py; out[5] = a * pz - g[0] / r2 * axial;
  }

  // Runge-Kutta steps outward from closest approach; calls visit(step index, state).
  function integrate(state, g, visit) {
    const steps = HALF_SPAN / STEP, k = [0, 1, 2, 3].map(() => new Float64Array(6)), t = new Float64Array(6);
    visit(0, state);
    for (const sign of [-1, 1]) {
      const h = sign * STEP, y = Float64Array.from(state);
      for (let i = 1; i <= steps; i++) {
        derivative(y, g, k[0]);
        for (let c = 0; c < 6; c++) t[c] = y[c] + h / 2 * k[0][c];
        derivative(t, g, k[1]);
        for (let c = 0; c < 6; c++) t[c] = y[c] + h / 2 * k[1][c];
        derivative(t, g, k[2]);
        for (let c = 0; c < 6; c++) t[c] = y[c] + h * k[2][c];
        derivative(t, g, k[3]);
        for (let c = 0; c < 6; c++) y[c] += h / 6 * (k[0][c] + 2 * k[1][c] + 2 * k[2][c] + k[3][c]);
        visit(sign * i, y);
      }
    }
  }

  const COUNT = 2 * Math.floor(HALF_SPAN / STEP / SAMPLE) + 1;
  const TIMES = Array.from({ length: COUNT }, (_, i) => (i - (COUNT - 1) / 2) * STEP * SAMPLE);

  // Speed along the line to Earth (positive: moving away), at TIMES. Earth is along +x.
  function signal(state, g) {
    const out = new Float64Array(COUNT), middle = (COUNT - 1) / 2;
    integrate(state, g, (i, y) => { if (i % SAMPLE === 0) out[middle + i / SAMPLE] = -y[3]; });
    return out;
  }

  // Closest approach at a height (km) over a latitude, on a north-to-south polar
  // path whose plane is turned `view` degrees from the line to Earth.
  function closestApproach({ height, latitude, view }, gm = JUPITER.GM) {
    const r = R + height, v = Math.sqrt(gm * (2 / r - 1 / SEMI_MAJOR));
    const s = Math.sin(latitude * RAD), c = Math.cos(latitude * RAD);
    const ax = Math.cos(view * RAD), ay = Math.sin(view * RAD);
    return [r * c * ax, r * c * ay, r * s, v * s * ax, v * s * ay, -v * c];
  }

  // The whole path as [position, velocity] at every step, for gravity g.
  function path(settings, g = TRUTH) {
    const steps = HALF_SPAN / STEP, points = new Array(2 * steps + 1);
    integrate(closestApproach(settings, g[0]), g, (i, y) => { points[steps + i] = Array.from(y); });
    return points;
  }

  function gaussian() {
    return Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
  }

  // One pass: what Earth records, with noise in mm/s on every measurement.
  function fly(settings) {
    const state = closestApproach(settings), clean = signal(state, TRUTH);
    const sigma = settings.noise * 1e-6;
    return { settings, state, sigma, heard: clean.map((v) => v + sigma * gaussian()) };
  }

  // Householder QR of rows [A | b]; returns the upper triangle, rows*(cols+1).
  function triangle(rows, cols) {
    for (let k = 0; k < cols; k++) {
      let norm = 0;
      for (let i = k; i < rows.length; i++) norm += rows[i][k] ** 2;
      norm = Math.sqrt(norm);
      if (!norm) continue;
      if (rows[k][k] > 0) norm = -norm;
      const v = [];
      for (let i = k; i < rows.length; i++) v.push(rows[i][k]);
      v[0] -= norm;
      const size = v.reduce((a, x) => a + x * x, 0);
      if (!size) continue;
      for (let j = k; j <= cols; j++) {
        let dot = 0;
        for (let i = 0; i < v.length; i++) dot += v[i] * rows[k + i][j];
        dot *= 2 / size;
        for (let i = 0; i < v.length; i++) rows[k + i][j] -= dot * v[i];
      }
    }
    return rows.slice(0, cols);
  }

  // One pass's constraint on gravity, once its own position and velocity are fitted out.
  function* condense(pass, guess, g) {
    const predicted = signal(guess, g), columns = [];
    const difference = (make, step) => {
      const up = signal(...make(step)), down = signal(...make(-step));
      return up.map((v, i) => (v - down[i]) / (2 * step));
    };
    for (let c = 0; c < 6; c++) {
      const step = c < 3 ? 0.5 : 5e-4;
      columns.push(difference((h) => [guess.map((v, i) => i === c ? v + h : v), g], step).map((v) => v * STATE_LIMIT[c]));
      yield;
    }
    for (let c = 0; c < g.length; c++) {
      const step = c ? 1e-5 : 5;
      columns.push(difference((h) => [guess, g.map((v, i) => i === c ? v + h : v)], step).map((v) => v * LIMIT[c]));
      yield;
    }
    const width = columns.length, rows = [];
    for (let i = 0; i < COUNT; i++) rows.push([...columns.map((a) => a[i] / pass.sigma), (pass.heard[i] - predicted[i]) / pass.sigma]);
    // The spacecraft's position and speed are known beforehand to within STATE_LIMIT.
    for (let c = 0; c < 6; c++) {
      const row = new Array(width + 1).fill(0);
      row[c] = 1; row[width] = (pass.state[c] + pass.slip[c] - guess[c]) / STATE_LIMIT[c];
      rows.push(row);
    }
    return triangle(rows, width);
  }

  function backSolve(top, from, to, known) {
    const x = known;
    for (let i = to - 1; i >= from; i--) {
      let v = top[i][top[i].length - 1];
      for (let j = i + 1; j < top[i].length - 1; j++) v -= top[i][j] * x[j];
      x[i] = v / top[i][i];
    }
    return x;
  }

  // Fit all passes together. A generator, so a page can spread the work over frames;
  // it returns { gravity, sigma, states }.
  function* fit(passes, start = START) {
    let g = start.slice();
    for (const pass of passes) pass.slip ??= STATE_LIMIT.map((s) => 0.3 * s * gaussian());
    const states = passes.map((p) => (p.fitted ?? p.state.map((v, i) => v + p.slip[i])).slice());
    const size = g.length;
    for (let round = 0; round < 12; round++) {
      const tops = [], rows = [];
      for (let k = 0; k < passes.length; k++) {
        const top = yield* condense(passes[k], states[k], g);
        tops.push(top);
        for (let i = 6; i < 6 + size; i++) rows.push(top[i].slice(6));
      }
      for (let c = 0; c < size; c++) {
        const row = new Array(size + 1).fill(0);
        row[c] = 1; row[size] = (START[c] - g[c]) / LIMIT[c];
        rows.push(row);
      }
      const top = triangle(rows, size), step = backSolve(top, 0, size, new Array(size));
      g = g.map((v, i) => v + step[i] * LIMIT[i]);
      states.forEach((s, k) => {
        const x = backSolve(tops[k], 0, 6, [...new Array(6), ...step]);
        for (let c = 0; c < 6; c++) s[c] += x[c] * STATE_LIMIT[c];
      });
      // Uncertainty: row lengths of the inverse triangle.
      const sigma = new Array(size).fill(0);
      for (let c = 0; c < size; c++) {
        const unit = top.map((row, i) => [...row.slice(0, size), i === c ? 1 : 0]);
        backSolve(unit, 0, size, new Array(size)).forEach((v, i) => { sigma[i] += v * v; });
      }
      const error = sigma.map((v, i) => Math.sqrt(v) * LIMIT[i]);
      if (step.every((v, i) => Math.abs(v * LIMIT[i]) < 0.02 * error[i]) || round === 11) {
        passes.forEach((p, k) => { p.fitted = states[k]; });
        return { gravity: g, sigma: error, states, rounds: round + 1 };
      }
    }
  }
  function fitNow(passes, start) {
    const work = fit(passes, start);
    let next;
    do next = work.next(); while (!next.done);
    return next.value;
  }

  globalThis.Flyby = { DEGREES, TRUTH, START, TIMES, STEP, HALF_SPAN, R, closestApproach, path, fly, signal, fit, fitNow };
})();
