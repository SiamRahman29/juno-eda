// The guided story: one flyby, three questions, one control each.
(() => {
  const { DEGREES, TRUTH, TIMES, R } = Flyby;
  const { number, signed, drawChart, dressSlider } = UI;
  const $ = (id) => document.getElementById(id);
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const JUPITER = Physics.PLANETS.jupiter;
  const EARTH_GM = 398600.4418; // km^3/s^2
  const PLAY_SECONDS = 7;

  // The flyby every step listens to, as Earth records it.
  const PASS = { height: 4200, latitude: 5, view: 20, noise: 0.015 };
  const recorded = Flyby.fly(PASS);

  // ---- The two guesses a reader can make ----
  const withMass = (earths) => [earths * EARTH_GM, ...TRUTH.slice(1)];

  // A Jupiter squashed by `amount`: 0 is a ball, 1 is the real one. Squashing comes
  // from spin, so spin and the gravity terms it causes grow together.
  const squashedJ = (amount) => DEGREES.map((n, k) => TRUTH[k + 1] * amount ** (n % 2 ? 1 : n / 2));
  function squashedShape(amount) {
    const J = Object.fromEntries(DEGREES.map((n, k) => [n, squashedJ(amount)[k] * 1e6]));
    const period = JUPITER.period / Math.sqrt(Math.max(amount, 1e-9));
    let polarRadius = JUPITER.polarRadius, shape;
    // Keep the equator the same size while the poles move.
    for (let i = 0; i < 5; i++) {
      shape = Physics.solve({ ...JUPITER, J, period, polarRadius });
      polarRadius *= R / shape.radius[180];
    }
    return shape;
  }
  const bulge = (shape) => shape.radius[180] - shape.radius[0];

  // ---- Steps ----
  const HOURS = TIMES.map((t) => t / 3600);
  const AXIS = { at: HOURS, marks: [[-2, "−2 h"], [0, "Closest"], [2, "+2 h"]], title: "Time" };
  const seen = { start: false, end: false };

  const STEPS = {
    hear: {
      label: "Spacecraft", min: 0, max: 1000, step: 1, start: 0, value: 0,
      question: "How do you measure a planet you can't touch?",
      chart: "Speed away from Earth, in km/s", range: [-40, 40],
      gravity: () => TRUTH,
      series: () => [{ values: recorded.heard, color: "--yours" }],
      readout: (v) => { const away = speedAt(v / 1000); return `${number(Math.abs(away), 1)} km/s ${away < 0 ? "toward" : "away from"} Earth`; },
      tip: (i) => [`${signed(recorded.heard[i], 1)} km/s`],
      solved: () => seen.start && seen.end,
      words: (done) => done
        ? "The pitch falls as the spacecraft swings from approaching to leaving, like a passing siren. So a radio signal tells us its speed. And only gravity is changing that speed."
        : "Listen to a spacecraft falling past it. Drag the spacecraft along its path and hear its radio signal change.",
      next: ["#weigh", "Next: weigh it"],
    },
    weigh: {
      label: "Jupiter's mass", min: 160, max: 480, step: 1, start: 200, value: 200,
      question: "How heavy is Jupiter?",
      chart: "Speed away from Earth, in km/s", range: [-40, 40], compare: true,
      gravity: (v) => withMass(v),
      series: (v) => [{ values: recorded.heard, color: "--nasa", width: 4 }, { values: modelSignal(v), color: "--yours" }],
      readout: (v) => `${number(v)} Earths`,
      tip: (i, v, model) => [`Recorded ${signed(recorded.heard[i], 1)} km/s`, `Yours ${signed(model[i], 1)} km/s`],
      solved: (v) => Math.abs(v * EARTH_GM / TRUTH[0] - 1) < 0.01,
      words: (done, v) => done
        ? "A match. Jupiter has the mass of about 318 Earths, and you weighed it by listening."
        : `A heavier planet pulls harder, so the spacecraft moves faster and the pitch swings further. ${v === 200 ? "Change the mass until your curve covers the recorded one." : v * EARTH_GM < TRUTH[0] ? "Yours swings too little." : "Yours swings too far."}`,
      next: ["#shape", "Next: shape it"],
    },
    shape: {
      label: "Squash", min: 0, max: 150, step: 1, start: 0, value: 0,
      question: "Is Jupiter a perfect ball?",
      chart: "Recorded minus yours, in m/s", range: [-300, 300],
      gravity: (v) => [TRUTH[0], ...squashedJ(v / 100)],
      series: (v) => [{ values: leftover(v), color: "--yours" }],
      readout: (v) => v ? `${number(Math.round(bulge(squashedShape(v / 100)) / 10) * 10)} km bulge` : "a perfect ball",
      tip: (i, v) => [`${signed(leftover(v)[i], 1)} m/s`],
      solved: (v) => Math.abs(v - 100) <= 1,
      words: (done, v) => done
        ? "Flat. Jupiter spins so fast that its middle bulges: from center to equator is about 4,600 km farther than from center to pole. The signal gave that away."
        : v === 0 ? "The mass is right, but this ball leaves a wiggle that it can't explain. Squash Jupiter until the wiggle is flat."
          : `Still off by up to ${number(Math.max(...leftover(v).map(Math.abs)))} m/s. ${v < 100 ? "Jupiter needs more squash." : "That's too much squash."}`,
      next: ["juno.html", "Now fly your own"],
    },
  };

  const memo = new Map();
  function modelSignal(v) {
    const key = `${name}:${v}`;
    if (!memo.has(key)) {
      const g = step.gravity(v);
      memo.set(key, Array.from(Flyby.signal(Flyby.closestApproach(PASS, g[0]), g)));
    }
    return memo.get(key);
  }
  const leftover = (v) => modelSignal(v).map((m, i) => (recorded.heard[i] - m) * 1e3);

  // ---- State ----
  let name = "hear", step = STEPS.hear, path = [], moment = 0, mark = () => {}, playing = null, voice = null, quietTimer = 0;
  const finished = new Set();
  const speedAt = (share) => -Flight.at(path, share * (path.length - 1))[3];

  const scene = Scene.create($("sky"), $("stage"), { height: ["#000000", "#ffffff"], gravity: ["#000000", "#ffffff"] });
  $("message").hidden = !!scene;

  function sing(share) {
    if (!$("sound").checked) return;
    voice ??= Flight.createVoice();
    voice.sing(speedAt(share));
    clearTimeout(quietTimer);
    quietTimer = setTimeout(() => voice.hush(), 350);
  }

  function moveTo(share) {
    moment = share;
    scene?.setCraft({ position: Flight.place(Flight.at(path, share * (path.length - 1))), reveal: share, toEarth: Flight.EARTH });
    mark(Math.round(share * (TIMES.length - 1)));
    if (name !== "hear") return;
    if (share < 0.2) seen.start = true;
    if (share > 0.8) seen.end = true;
    step.value = Math.round(share * 1000);
  }

  // Redraw everything that depends on the reader's guess.
  function update() {
    path = Flyby.path(PASS, step.gravity(step.value));
    scene?.setPaths([{ points: Flight.line(path), tint: [0.62, 0.82, 1, 0.95], width: 2.4, current: true }]);
    showShape();
    chart();
    moveTo(moment);
    write();
  }

  let shown = null;
  function showShape() {
    const amount = name === "shape" ? step.value / 100 : 1;
    if (shown === amount) return;
    shown = amount;
    const shape = squashedShape(amount);
    scene?.show({
      saturn: false, view: "natural", dayLength: JUPITER.period, size: 0.72,
      rows: Array.from({ length: Scene.ROWS }, (_, i) => ({ radius: shape.radius[i * 2] / R, height: 0, gravity: 0 })),
    });
  }

  function chart() {
    const v = step.value, series = step.series(v);
    mark = drawChart($("chart"), series, AXIS, {
      range: step.range, height: innerWidth <= 480 ? 165 : innerWidth <= 1060 ? 190 : 230,
      readout: (i) => [`${signed(TIMES[i] / 60, 0)} min`, ...step.tip(i, v, series.at(-1).values)],
    });
  }

  function say(id, text) { if ($(id).textContent !== text) $(id).textContent = text; }
  function write() {
    const v = step.value, done = step.solved(v), text = step.readout(v);
    if (done) finished.add(name);
    dressSlider($("control"), v);
    $("control").setAttribute("aria-valuetext", text);
    say("value", text);
    say("words", step.words(done, v));
    $("next").classList.toggle("go", finished.has(name));
    $("play").classList.toggle("go", !finished.has(name));
  }

  function open() {
    stop();
    name = STEPS[location.hash.slice(1)] ? location.hash.slice(1) : "hear";
    step = STEPS[name];
    moment = name === "hear" ? step.value / 1000 : 0.6;
    for (const a of $("steps").children) {
      if (a.hash === `#${name}`) a.setAttribute("aria-current", "step"); else a.removeAttribute("aria-current");
    }
    say("question", step.question); say("label", step.label); say("chart-title", step.chart);
    $("keys").hidden = !step.compare;
    Object.assign($("control"), { min: step.min, max: step.max, step: step.step });
    [$("next").href, $("next").textContent] = step.next;
    update();
  }

  // ---- Playing the whole flyby ----
  function stop() {
    if (!playing) return;
    cancelAnimationFrame(playing.frame);
    playing = null;
    voice?.hush();
    $("play").textContent = "Play";
  }
  function play() {
    if (playing) { stop(); return; }
    $("play").textContent = "Stop";
    playing = { began: performance.now() };
    const tick = (now) => {
      const share = Math.min(1, Math.max(0, (now - playing.began) / (PLAY_SECONDS * 1000)));
      const along = Flight.pace(share);
      moveTo(along);
      sing(along);
      if (name === "hear") write();
      if (share < 1) playing.frame = requestAnimationFrame(tick); else stop();
    };
    playing.frame = requestAnimationFrame(tick);
  }

  $("play").onclick = play;
  $("control").oninput = (e) => {
    stop();
    const v = Number(e.target.value);
    if (name === "hear") { moveTo(v / 1000); write(); sing(moment); return; }
    step.value = v;
    update();
    if (name === "weigh") sing(moment);
  };
  $("sound").onchange = () => { if (!$("sound").checked) voice?.hush(); };
  addEventListener("hashchange", open);
  let width = 0;
  new ResizeObserver(() => {
    if ($("chart").clientWidth === width) return;
    width = $("chart").clientWidth;
    chart(); moveTo(moment);
  }).observe($("chart"));

  scene?.turn(!calm.matches);
  open();
})();
