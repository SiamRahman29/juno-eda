(() => {
  const { PLANETS, LATITUDES, hms, solve, respondToSpin, ellipsoid, mismatch } = Physics;
  const { number: km, signed, dressSlider } = UI;
  const $ = (id) => document.getElementById(id);
  const WIND_LABELS = {
    hubble2016: "Hubble 2016", cassini2000: "Cassini 2000", voyager1979: "Voyager 1979",
    cassini2004_2009: "Cassini 2004–2009", cassini2004_2008: "Cassini 2004–2008", voyager1981: "Voyager 1981",
  };
  const PRESETS = {
    jupiter: [
      { name: "The real Jupiter", note: "Measured gravity and spin" },
      { name: "Jupiter with Saturn's spin", note: "A day 38 minutes longer", period: PLANETS.saturn.period, follow: true },
      { name: "Jupiter with an 8-hour day", note: "Watch it flatten", period: hms(8, 0, 0), follow: true },
    ],
    saturn: [
      { name: "The real Saturn", note: "Published spin and gravity" },
      { name: "Match data source 1", note: "Day of 10h 33m 37s", period: hms(10, 33, 37), ref: 60268 },
      { name: "Match data source 2", note: "Day of 10h 31m 49s", period: hms(10, 31, 49), ref: 60268, target: "table" },
      { name: "Saturn with an 8-hour day", note: "Watch it flatten", period: hms(8, 0, 0), follow: true },
    ],
  };
  const SLIDERS = ["period", "j2", "j4", "j6", "strength", "exaggeration"];

  const state = { planet: "saturn", view: "natural", tab: "spin", exaggeration: 40, turning: !matchMedia("(prefers-reduced-motion: reduce)").matches };
  let result = null;

  const duration = (t) => `${Math.floor(t / 3600)}h ${String(Math.floor(t % 3600 / 60)).padStart(2, "0")}m ${String(Math.round((t % 60) * 10) / 10).padStart(2, "0")}s`;
  const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

  function applyPreset(planet, preset) {
    const p = PLANETS[planet];
    Object.assign(state, {
      planet, period: preset.period ?? p.period, ref: preset.ref ?? p.refRadius, follow: preset.follow ?? false,
      j2: 100, j4: 100, j6: 100, wind: NASA[planet].preferredWind, strength: 100, target: preset.target ?? (planet === "saturn" ? "binary" : "table"),
    });
    update();
  }

  function compute() {
    const p = PLANETS[state.planet], nasa = NASA[state.planet];
    const J = state.follow ? respondToSpin(p.J, p.period / state.period) : { ...p.J };
    for (const n of [2, 4, 6]) J[n] *= state[`j${n}`] / 100;
    const level = solve({ ...p, J, period: state.period, refRadius: state.ref });
    if (!level) return null;
    const wind = nasa.winds[state.wind];
    const radius = level.radius.map((r, i) => r + wind[i] * state.strength / 100);
    // Bumps and dips are measured from the ellipsoid through this planet's own equator and pole.
    const base = ellipsoid(level.radius[180], p.polarRadius);
    return {
      radius, base, gravity: level.gravity,
      height: radius.map((r, i) => r - base[i]),
      target: nasa[state.target],
      yours: radius.map((r, i) => r - nasa.ellipsoid[i]),
      nasa: nasa[state.target].map((r, i) => r - nasa.ellipsoid[i]),
      error: radius.map((r, i) => r - nasa[state.target][i]),
    };
  }

  // ---- 3D view ----
  const RAMPS = {
    height: ["#1b64be", "#84b9f3", "#efefef", "#f29a9a", "#dc3c3d"],
    gravity: ["#cce3fd", "#84b9f3", "#338ced", "#1b64be", "#0e3d7e"],
  };
  const scene = Scene.create($("sky"), $("stage"), RAMPS);

  function showPlanet() {
    if (!scene) return;
    const size = PLANETS[state.planet].refRadius;
    const limit = result && (Math.max(...result.height.map(Math.abs)) || 1);
    const low = result && Math.min(...result.gravity), high = result && Math.max(...result.gravity);
    const stretch = state.view === "height" ? state.exaggeration : 1;
    scene.show({
      saturn: state.planet === "saturn", view: state.view, dayLength: state.period,
      rows: result && Array.from({ length: Scene.ROWS }, (_, i) => i * 2).map((k) => ({
        radius: Math.max(0.15, (result.base[k] + stretch * result.height[k]) / size),
        height: 0.5 + 0.5 * result.height[k] / limit,
        gravity: (result.gravity[k] - low) / (high - low || 1),
      })),
    });
  }

  // ---- Charts ----
  const LATITUDE_AXIS = { at: LATITUDES, marks: [[-90, "90° S"], [-45, "45° S"], [0, "Equator"], [45, "45° N"], [90, "90° N"]], title: "Latitude" };
  function drawChart(host, series, minSpan) {
    UI.drawChart(host, series, LATITUDE_AXIS, {
      minSpan,
      readout: (i) => [`Latitude ${km(LATITUDES[i], 1)}°`, ...series.map((s) => `${s.name}: ${signed(s.values[i], 2)} km`)],
    });
  }

  const targetName = () => state.planet === "jupiter" ? "NASA" : state.target === "table" ? "data source 2" : "data source 1";

  function drawCharts() {
    if (!result) return;
    const name = targetName();
    drawChart($("shape-chart"), [
      { name, values: result.nasa, color: "--nasa", width: 8 },
      { name: "Your planet", values: result.yours, color: "--yours" },
    ], 1);
    drawChart($("error-chart"), [{ name: "Difference", values: result.error, color: "--yours" }], 1);
  }

  // ---- Page ----
  function press(attribute, value) {
    document.querySelectorAll(`[data-${attribute}]`).forEach((b) => b.setAttribute("aria-pressed", b.dataset[attribute] === value));
  }

  function matchesPreset(preset) {
    const p = PLANETS[state.planet];
    return state.period === (preset.period ?? p.period) && state.ref === (preset.ref ?? p.refRadius)
      && state.follow === (preset.follow ?? false) && [state.j2, state.j4, state.j6, state.strength].every((v) => v === 100)
      && state.wind === NASA[state.planet].preferredWind;
  }

  function chooseTab(tab) {
    state.tab = tab;
    document.querySelectorAll("[data-tab]").forEach((b) => {
      const on = b.dataset.tab === tab;
      b.setAttribute("aria-selected", on); b.tabIndex = on ? 0 : -1;
      $(`pane-${b.dataset.tab}`).hidden = !on;
      if (on) {
        const pill = document.querySelector(".tabs i");
        pill.style.width = `${b.offsetWidth}px`; pill.style.transform = `translateX(${b.offsetLeft}px)`;
      }
    });
  }

  function update() {
    const saturn = state.planet === "saturn";
    document.body.dataset.world = state.planet;
    for (const id of SLIDERS) dressSlider($(id), state[id], id === "period" ? PLANETS[state.planet].period : 100);
    $("period-out").textContent = duration(state.period);
    $("period").setAttribute("aria-valuetext", duration(state.period));
    for (const id of ["j2", "j4", "j6", "strength"]) $(`${id}-out`).textContent = `${state[id]}%`;
    $("exaggeration-out").textContent = `${state.exaggeration}×`;
    $("follow").checked = state.follow;
    $("ref").value = state.ref;
    $("ref-field").hidden = $("target").hidden = $("mystery").hidden = !saturn;
    $("mission").textContent = saturn ? "Cassini" : "Juno";
    $("wind").replaceChildren(...Object.keys(NASA[state.planet].winds).map((key) =>
      new Option(WIND_LABELS[key] + (key === NASA[state.planet].preferredWind ? " (NASA's choice)" : ""), key, false, key === state.wind)));
    $("legend-nasa").textContent = saturn ? `Data source ${state.target === "table" ? 2 : 1}` : "NASA";
    $("turning").textContent = state.turning ? "Pause the spin" : "Let it spin";
    press("planet", state.planet); press("view", state.view); press("target", state.target);
    document.querySelectorAll("#presets button").forEach((b, i) => {
      if (b.dataset.for === state.planet) b.setAttribute("aria-pressed", matchesPreset(PRESETS[state.planet][i]));
    });

    result = compute();
    $("message").hidden = !!result && !!scene;
    $("message").textContent = !result
      ? "No stable shape: at this spin and gravity, the equator would fly apart. Slow the spin or choose a preset."
      : "Your browser can't draw the 3D view, but the numbers and charts still work.";
    document.querySelector(".charts").hidden = !result;
    $("scale").hidden = !result || state.view === "natural";
    $("exaggeration-field").hidden = state.view !== "height";
    showPlanet();
    if (!result) { $("stats").replaceChildren(); $("numbers").replaceChildren(); $("match").textContent = ""; return; }

    const equator = result.radius[180], pole = result.radius[360];
    if (state.view !== "natural") {
      const limit = Math.max(...result.height.map(Math.abs)), height = state.view === "height";
      $("scale-title").textContent = height ? "Height from a smooth ellipsoid" : "Strength of gravity";
      $("scale-bar").style.background = `linear-gradient(90deg, ${RAMPS[state.view].join(", ")})`;
      $("scale-low").textContent = height ? `${signed(-limit, 0)} km` : `${Math.min(...result.gravity).toFixed(1)} m/s²`;
      $("scale-high").textContent = height ? `${signed(limit, 0)} km` : `${Math.max(...result.gravity).toFixed(1)} m/s²`;
    }
    const { max } = mismatch(result.radius, result.target);
    const gap = max < 1 ? `${km(max * 1000)} m` : `${km(max, max < 100 ? 1 : 0)} km`;
    $("stats").innerHTML = [
      ["Center to equator", `${km(equator)} km`], ["Center to pole", `${km(pole)} km`],
      ["Squashed by", `${((1 - pole / equator) * 100).toFixed(2)}%`], ["Gap from NASA", gap],
      ["Equator gravity", `${result.gravity[180].toFixed(2)} m/s²`], ["Polar gravity", `${result.gravity[360].toFixed(2)} m/s²`],
    ].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("");
    $("match").textContent = `Your planet is within ${gap} of ${targetName()} at every latitude.`;
    $("numbers").innerHTML = "<tr><th>Latitude</th><th>Your radius (km)</th><th>NASA's radius (km)</th><th>Difference (km)</th><th>Gravity (m/s²)</th></tr>"
      + LATITUDES.map((lat, i) => lat % 15 ? "" : `<tr><td>${km(lat)}°</td><td>${km(result.radius[i], 2)}</td><td>${km(result.target[i], 2)}</td><td>${signed(result.error[i], 2)}</td><td>${result.gravity[i].toFixed(3)}</td></tr>`).join("");
    drawCharts();
  }

  function showPresets() {
    $("presets").replaceChildren(...PRESETS[state.planet].map((preset) => {
      const button = document.createElement("button");
      button.dataset.for = state.planet;
      button.innerHTML = `${preset.name}<small>${preset.note}</small>`;
      button.onclick = () => applyPreset(state.planet, preset);
      return button;
    }));
  }
  function choosePlanet(planet) {
    state.planet = planet;
    showPresets();
    applyPreset(planet, PRESETS[planet][0]);
    scene?.recenter();
  }

  for (const id of SLIDERS) $(id).oninput = (e) => { state[id] = Number(e.target.value); update(); };
  $("follow").onchange = (e) => { state.follow = e.target.checked; update(); };
  $("ref").onchange = (e) => { state.ref = Number(e.target.value); update(); };
  $("wind").onchange = (e) => { state.wind = e.target.value; update(); };
  $("turning").onclick = () => { state.turning = !state.turning; scene?.turn(state.turning); update(); };
  document.querySelectorAll("[data-planet]").forEach((b) => { b.onclick = () => choosePlanet(b.dataset.planet); });
  document.querySelectorAll("[data-view]").forEach((b) => { b.onclick = () => { state.view = b.dataset.view; update(); }; });
  document.querySelectorAll("[data-target]").forEach((b) => { b.onclick = () => { state.target = b.dataset.target; update(); }; });
  document.querySelectorAll("[data-nudge]").forEach((b) => {
    b.onclick = () => { state.period = Math.max(28800, Math.min(57600, state.period + Number(b.dataset.nudge))); update(); };
  });
  const tabs = [...document.querySelectorAll("[data-tab]")];
  tabs.forEach((b, i) => {
    b.onclick = () => chooseTab(b.dataset.tab);
    b.onkeydown = (e) => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (step) { const next = tabs[(i + step + tabs.length) % tabs.length]; chooseTab(next.dataset.tab); next.focus(); }
    };
  });
  new ResizeObserver(() => { drawCharts(); chooseTab(state.tab); }).observe(document.querySelector("main"));
  document.fonts?.ready.then(() => chooseTab(state.tab));

  scene?.turn(state.turning);
  choosePlanet("saturn");
  chooseTab("spin");
})();
