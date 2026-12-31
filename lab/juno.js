(() => {
  const { DEGREES, TRUTH, START, TIMES, STEP, HALF_SPAN, R } = Flyby;
  const { number, signed, drawChart, dressSlider } = UI;
  const $ = (id) => document.getElementById(id);
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const MOST = 8, FLIGHT_SECONDS = 9;
  const MILLION = 1e6;

  // Sliders for height and noise run on a log scale from 0 to 100.
  const log = (low, high) => ({ from: (v) => low * (high / low) ** (v / 100), to: (x) => 100 * Math.log(x / low) / Math.log(high / low) });
  const HEIGHT = log(1000, 100000), NOISE = log(0.003, 3);
  const JUNO = { height: HEIGHT.to(4200), latitude: 5, noise: NOISE.to(0.015) };
  const round2 = (x) => Number(x.toPrecision(2));

  const plan = { height: HEIGHT.to(50000), latitude: 20, noise: NOISE.to(0.1), view: 60 }; // a weak first pass, with room to improve
  let passes = [], result = null, path = [], flight = null, voice = null;
  const settings = () => ({ height: round2(HEIGHT.from(plan.height)), latitude: plan.latitude, view: plan.view, noise: round2(NOISE.from(plan.noise)) });

  // ---- Scene: Earth lies near the Sun's direction, as it always does from Jupiter ----
  const EARTH = [-0.7578, 0, 0.6525], SIDE = [0.6525, 0, 0.7578];
  const place = ([x, y, z]) => EARTH.map((e, i) => (x * e + y * SIDE[i] + (i === 1 ? z : 0)) / R);
  const scene = Scene.create($("sky"), $("stage"), { height: ["#000000", "#ffffff"], gravity: ["#000000", "#ffffff"] });
  $("message").hidden = !!scene;

  function showPlanet() {
    const shape = Physics.solve(Physics.PLANETS.jupiter);
    scene?.show({
      saturn: false, view: "natural", dayLength: Physics.PLANETS.jupiter.period, size: 0.72,
      rows: Array.from({ length: Scene.ROWS }, (_, i) => ({ radius: shape.radius[i * 2] / R, height: 0, gravity: 0 })),
    });
  }

  const thin = (points) => points.filter((_, i) => i % 4 === 0).map(place);
  function showPaths() {
    scene?.setPaths([
      ...passes.filter((p) => p !== flight?.pass).map((p) => ({ points: p.line, tint: [0.95, 0.74, 0.60, 0.34], width: 1.6 })),
      { points: thin(path), tint: [0.62, 0.82, 1, 0.95], width: 2.4, current: true },
    ]);
  }
  function showCraft(index, talking) {
    const i = Math.min(path.length - 2, Math.floor(index)), t = index - i;
    const now = path[i].map((v, k) => v + (path[i + 1][k] - v) * t);
    scene?.setCraft({ position: place(now), reveal: index / (path.length - 1), toEarth: talking ? EARTH : null });
    const time = (index - (path.length - 1) / 2) * STEP, away = -now[3];
    const clock = `${Math.floor(Math.abs(time) / 3600)}h ${String(Math.floor(Math.abs(time) % 3600 / 60)).padStart(2, "0")}m`;
    $("readout").innerHTML = [
      [time < 0 ? "Until closest" : "Since closest", clock],
      ["Height", `${number(Math.round((Math.hypot(now[0], now[1], now[2]) - R) / 100) * 100)} km`],
      ["Speed", `${number(Math.hypot(now[3], now[4], now[5]), 1)} km/s`],
      [away < 0 ? "Toward Earth" : "Away from Earth", `${number(Math.abs(away), 1)} km/s`],
    ].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("");
    return away;
  }

  // The signal arriving, as a small trace beside the readout.
  function showTrace(share) {
    const heard = (flight?.pass ?? passes.at(-1))?.heard;
    if (!heard) { $("trace").innerHTML = ""; return; }
    const low = Math.min(...heard), high = Math.max(...heard), count = Math.max(2, Math.round(share * heard.length));
    const at = (v, i) => `${(i / (heard.length - 1) * 250).toFixed(1)},${(50 - (v - low) / (high - low || 1) * 44).toFixed(1)}`;
    const shown = Array.from(heard.slice(0, count), at);
    $("trace").innerHTML = `<svg viewBox="0 0 250 56"><path d="M${shown.join("L")}" fill="none" stroke="#9fd0ff" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
  }

  // ---- Flying ----
  function replan() {
    if (flight) return;
    path = Flyby.path(settings());
    showPaths();
    showCraft(0, false);
  }

  function fly() {
    if (flight || passes.length >= MOST) return;
    const pass = Flyby.fly(settings());
    pass.line = thin(path);
    const work = Flyby.fit([...passes, pass], result?.gravity ?? START);
    flight = { pass, work, began: performance.now(), answer: null };
    startVoice();
    showControls();
    if (calm.matches) { finish(); return; }
    requestAnimationFrame(advance);
  }

  function solveFor(milliseconds) {
    const until = performance.now() + milliseconds;
    while (!flight.answer && performance.now() < until) {
      const next = flight.work.next();
      if (next.done) flight.answer = next.value;
    }
  }

  function advance(now) {
    if (!flight) return;
    const share = Math.min(1, Math.max(0, (now - flight.began) / (FLIGHT_SECONDS * 1000)));
    // Linger near closest approach, where everything happens.
    const u = 2 * share - 1, eased = Math.sign(u) * Math.abs(u) ** 1.7;
    const along = (eased + 1) / 2;
    const away = showCraft(along * (path.length - 1), true);
    showTrace(along);
    if (voice) voice.pitch.frequency.setTargetAtTime(330 * 2 ** (-away / 40), voice.audio.currentTime, 0.03);
    solveFor(5);
    if (share < 1) requestAnimationFrame(advance); else finish();
  }

  function finish() {
    solveFor(Infinity);
    result = flight.answer;
    passes.push(flight.pass);
    flight = null;
    stopVoice();
    showPaths();
    showCraft(path.length - 1, false);
    showTrace(1);
    showControls();
    showResults();
  }

  function startVoice() {
    if (!$("sound").checked) return;
    const audio = new AudioContext(), pitch = audio.createOscillator(), level = audio.createGain();
    level.gain.setValueAtTime(0, audio.currentTime);
    level.gain.linearRampToValueAtTime(0.06, audio.currentTime + 0.4);
    pitch.connect(level).connect(audio.destination);
    pitch.start();
    voice = { audio, pitch, level };
  }
  function stopVoice() {
    if (!voice) return;
    const { audio, pitch, level } = voice;
    level.gain.setTargetAtTime(0, audio.currentTime, 0.12);
    pitch.stop(audio.currentTime + 0.8);
    pitch.onended = () => audio.close();
    voice = null;
  }

  // ---- Results ----
  const measured = (i) => Math.abs(result.gravity[i]) > 2 * result.sigma[i];
  const millionths = (v, digits = 3) => number(v * MILLION, digits);
  // Only as many decimals as the uncertainty supports.
  const yours = (i) => millionths(result.gravity[i], Math.min(3, Math.max(0, Math.ceil(-Math.log10(result.sigma[i] * MILLION)))));
  function uncertainty(v) {
    const m = v * MILLION;
    return m >= 100 ? number(m) : String(Number(m.toPrecision(2)));
  }

  // Largest distance between the shape from this gravity and the published one, in km.
  function shapeError() {
    const planet = Physics.PLANETS.jupiter;
    const yours = Physics.solve({ ...planet, GM: result.gravity[0], J: Object.fromEntries(DEGREES.map((n, k) => [n, result.gravity[k + 1] * MILLION])) });
    return yours && Physics.mismatch(yours.radius, Physics.solve(planet).radius).max;
  }

  function advice(known) {
    const last = passes.at(-1).settings;
    if (known === 9) return "That's all of them.";
    if (last.view > 75) return "Earth barely hears a face-on orbit, so turn it.";
    if (last.height > 6000) return "Fly lower to see finer detail.";
    return last.noise > 0.02 ? "Cut the noise, or fly again." : "Fly again to add evidence.";
  }

  function showResults() {
    const known = result ? DEGREES.filter((_, k) => measured(k + 1)).length : 0;
    $("terms").innerHTML = `<tr><th>Millionths</th><th>You</th><th>Juno</th></tr>` + [2, 4, 6].map((n) => {
      const i = n - 1;
      return `<tr><td>J${n}</td><td>${!result ? "?" : measured(i) ? yours(i) : "too faint"}</td><td>${millionths(TRUTH[i])}</td></tr>`;
    }).join("");
    $("verdict").textContent = !result ? "Find Jupiter's shape from its pull on a passing spacecraft."
      : `${passes.length === 1 ? "After 1 pass" : `After ${passes.length} passes`}, you can measure ${known} of 9 gravity terms. ${advice(known)}`;
    $("signal-charts").hidden = $("reach").hidden = !result;
    if (!result) { $("signal-note").textContent = "Fly a pass, and its signal appears here."; return; }

    const off = shapeError();
    $("signal-note").textContent = "Your latest pass, from two hours before closest approach to two hours after. Each step digs out a much fainter signal.";
    $("reach-note").textContent = `A term is measured when your uncertainty falls below half its size. You have ${known} of 9.`
      + (off === null ? "" : ` Your gravity places Jupiter's 1-bar level within ${off < 1 ? `${number(Math.max(1, off * 1000))} m` : `${number(off, off < 100 ? 1 : 0)} km`} of the published shape.`);
    $("numbers").innerHTML = "<tr><th>Term, in millionths</th><th>You</th><th>Uncertainty</th><th>Juno</th></tr>" + DEGREES.map((n, k) =>
      `<tr><td>J${n}</td><td>${yours(k + 1)}</td><td>± ${uncertainty(result.sigma[k + 1])}</td><td>${millionths(TRUTH[k + 1])}</td></tr>`).join("");
    drawCharts();
  }

  function drawCharts() {
    if (!result) return;
    const pass = passes.at(-1), heard = Array.from(pass.heard);
    const roundPlanet = Flyby.signal(pass.state, START), model = Flyby.signal(result.states.at(-1), result.gravity);
    const hours = TIMES.map((t) => t / 3600), edge = HALF_SPAN / 3600;
    const axis = { at: hours, marks: [[-edge, "−2 h"], [-1, "−1 h"], [0, "Closest"], [1, "+1 h"], [edge, "+2 h"]], title: "Time" };
    const chart = (id, values, unit, digits, minSpan) => drawChart($(id), [{ values, color: "--yours" }], axis, {
      minSpan,
      readout: (i) => [`${signed(TIMES[i] / 60, 0)} min`, `${signed(values[i], digits)} ${unit}`],
    });
    chart("chart-all", heard, "km/s", 2, 1);
    chart("chart-round", heard.map((v, i) => (v - roundPlanet[i]) * 1e3), "m/s", 1, 1e-3);
    chart("chart-left", heard.map((v, i) => (v - model[i]) * 1e6), "mm/s", 3, 1e-3);
    drawReach();
  }

  // Each term's size against the uncertainty, on a log scale.
  function drawReach() {
    const host = $("chart-reach"), width = host.clientWidth, height = 330, left = 66, right = 12, top = 12, bottom = 34;
    if (!width) return;
    const low = -4, high = 5;
    const x = (k) => left + (k + 0.5) / DEGREES.length * (width - left - right);
    const y = (v) => top + (high - Math.min(high, Math.max(low, Math.log10(v * MILLION)))) / (high - low) * (height - top - bottom);
    const grid = [-4, -2, 0, 2, 4].map((e) => `<line x1="${left}" x2="${width - right}" y1="${y(10 ** (e - 6))}" y2="${y(10 ** (e - 6))}" stroke="var(--grid)"/>
      <text x="${left - 10}" y="${y(10 ** (e - 6)) + 4}" text-anchor="end">${number(10 ** e, Math.max(0, -e))}</text>`).join("");
    const marks = DEGREES.map((n, k) => {
      const size = Math.abs(TRUTH[k + 1]), doubt = result.sigma[k + 1], clear = measured(k + 1);
      return `<g><title>J${n}: size ${number(size * MILLION, 3)}, uncertainty ${uncertainty(doubt)} millionths</title>
        <rect x="${x(k) - 18}" y="${top}" width="36" height="${height - top - bottom}" fill="transparent"/>
        ${clear ? `<line x1="${x(k)}" x2="${x(k)}" y1="${y(size)}" y2="${y(doubt)}" stroke="var(--axis)" stroke-width="1.5"/>` : ""}
        <circle cx="${x(k)}" cy="${y(size)}" r="6" fill="var(--nasa)"/>
        <circle cx="${x(k)}" cy="${y(doubt)}" r="5" fill="${clear ? "var(--yours)" : "var(--night)"}" stroke="var(--yours)" stroke-width="2"/>
        <text x="${x(k)}" y="${height - 10}" text-anchor="middle" ${clear ? 'style="fill:var(--ink)"' : ""}>J${n}</text></g>`;
    }).join("");
    host.innerHTML = `<svg viewBox="0 0 ${width} ${height}" style="height:${height}px" role="img" aria-label="Size of each gravity term compared with your uncertainty, in millionths">${grid}${marks}</svg>`;
  }

  // ---- Controls ----
  function showControls() {
    const s = settings(), busy = !!flight;
    dressSlider($("height"), plan.height, JUNO.height);
    dressSlider($("latitude"), plan.latitude, JUNO.latitude);
    dressSlider($("view"), plan.view);
    dressSlider($("noise"), plan.noise, JUNO.noise);
    const texts = {
      height: `${number(s.height)} km`,
      latitude: s.latitude ? `${Math.abs(s.latitude)}° ${s.latitude < 0 ? "S" : "N"}` : "the equator",
      view: s.view < 15 ? "edge-on" : s.view > 80 ? "face-on" : `at ${s.view}°`,
      noise: `${s.noise} mm/s`,
    };
    for (const [id, text] of Object.entries(texts)) {
      $(`${id}-out`).textContent = text; $(id).setAttribute("aria-valuetext", text); $(id).disabled = busy;
    }
    $("fly").disabled = busy || passes.length >= MOST;
    $("fly").textContent = busy ? "Listening…" : passes.length >= MOST ? "All 8 passes flown" : passes.length ? "Fly another pass" : "Fly";
    $("reset").disabled = busy || !passes.length;
  }
  for (const id of ["height", "latitude", "view", "noise"]) {
    $(id).oninput = (e) => { plan[id] = Number(e.target.value); showControls(); if (id !== "noise") replan(); };
  }
  $("fly").onclick = fly;
  $("reset").onclick = () => { passes = []; result = null; showTrace(0); replan(); showControls(); showResults(); };
  $("sound").onchange = () => { if (!$("sound").checked) stopVoice(); else if (flight) startVoice(); };
  new ResizeObserver(drawCharts).observe(document.querySelector("main"));

  showPlanet();
  scene?.turn(!calm.matches);
  showControls();
  replan();
  showResults();
})();
