(() => {
  const { PLANETS, LATITUDES, hms, solve, respondToSpin, ellipsoid, mismatch } = Physics;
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
      { name: "Saturn as documented", note: "Published spin and gravity" },
      { name: "Match NASA's binary file", note: "Day of 10h 33m 37s", period: hms(10, 33, 37), ref: 60268 },
      { name: "Match NASA's table", note: "Day of 10h 31m 49s", period: hms(10, 31, 49), ref: 60268, target: "table" },
      { name: "Saturn with an 8-hour day", note: "Watch it flatten", period: hms(8, 0, 0), follow: true },
    ],
  };
  const SLIDERS = ["period", "j2", "j4", "j6", "strength", "exaggeration"];

  const state = { planet: "saturn", view: "natural", tab: "spin", exaggeration: 40, turning: !matchMedia("(prefers-reduced-motion: reduce)").matches };
  let result = null;

  const km = (v, digits = 0) => v.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits }).replace("-", "−");
  const signed = (v, digits = 1) => (v > 0 ? "+" : "") + km(Math.abs(v) < 0.5 * 10 ** -digits ? 0 : v, digits);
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
  function ticks(low, high) {
    const raw = (high - low) / 4, power = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 5, 10].map((m) => m * power).find((s) => s >= raw);
    const list = [];
    for (let i = Math.floor(low / step); i <= Math.ceil(high / step); i++) list.push(i * step);
    return { list, digits: Math.max(0, -Math.floor(Math.log10(step) + 1e-9)) };
  }

  function drawChart(host, series, minSpan) {
    const width = host.clientWidth, height = 280, left = 46, right = 4, top = 10, bottom = 44;
    const all = series.flatMap((s) => s.values).concat(0);
    let low = Math.min(...all), high = Math.max(...all);
    if (high - low < minSpan) { const pad = (minSpan - high + low) / 2; low -= pad; high += pad; }
    const { list, digits } = ticks(low, high);
    low = list[0]; high = list.at(-1);
    const x = (lat) => left + (lat + 90) / 180 * (width - left - right);
    const y = (v) => top + (high - v) / (high - low) * (height - top - bottom);
    const grid = list.map((v) => `<line x1="${left}" x2="${width - right}" y1="${y(v)}" y2="${y(v)}" stroke="var(${Math.abs(v) < 1e-9 ? "--axis" : "--grid"})"/>
      <text x="${left - 8}" y="${y(v) + 4}" text-anchor="end">${km(Math.abs(v) < 1e-9 ? 0 : v, digits)}</text>`).join("");
    const labels = [-90, -45, 0, 45, 90].map((v) => `<text x="${x(v)}" y="${height - 22}" text-anchor="${v === 90 ? "end" : v === -90 ? "start" : "middle"}">${v ? `${Math.abs(v)}° ${v < 0 ? "S" : "N"}` : "Equator"}</text>`).join("");
    const lines = series.map((s) => `<path d="M${s.values.map((v, i) => `${x(LATITUDES[i]).toFixed(1)},${y(v).toFixed(1)}`).join("L")}" fill="none" stroke="var(${s.color})" stroke-width="${s.width ?? 2}" stroke-linejoin="round" stroke-linecap="round"/>`).join("");
    host.innerHTML = `<svg viewBox="0 0 ${width} ${height}" aria-hidden="true">${grid}${labels}
      <text x="${(left + width - right) / 2}" y="${height - 4}" text-anchor="middle">Latitude</text>${lines}
      <line class="cross" y1="${top}" y2="${height - bottom}" stroke="var(--muted)" visibility="hidden"/></svg><div class="tip" hidden></div>`;
    const cross = host.querySelector(".cross"), tip = host.querySelector(".tip");
    host.onpointermove = (e) => {
      const px = e.clientX - host.getBoundingClientRect().left;
      const i = Math.max(0, Math.min(360, Math.round((px - left) / (width - left - right) * 360)));
      cross.setAttribute("x1", x(LATITUDES[i])); cross.setAttribute("x2", x(LATITUDES[i]));
      cross.setAttribute("visibility", "visible");
      tip.hidden = false;
      tip.innerHTML = `Latitude ${km(LATITUDES[i], 1)}°<br>` + series.map((s) => `${s.name}: ${signed(s.values[i], 2)} km`).join("<br>");
      tip.style.left = `${Math.max(0, Math.min(width - tip.offsetWidth, px < width / 2 ? px + 14 : px - tip.offsetWidth - 14))}px`;
    };
    host.onpointerleave = () => { tip.hidden = true; cross.setAttribute("visibility", "hidden"); };
  }

  const targetName = () => state.planet === "jupiter" ? "NASA" : state.target === "table" ? "NASA's text table" : "NASA's binary file";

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

  // Fill the slider up to the thumb and notch it at the real planet's value.
  function dressSlider(id) {
    const input = $(id), place = (v) => (v - input.min) / (input.max - input.min);
    input.style.setProperty("--at", place(state[id]));
    input.parentElement.style.setProperty("--mark", place(id === "period" ? PLANETS[state.planet].period : 100));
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
    for (const id of SLIDERS) { $(id).value = state[id]; dressSlider(id); }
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
    $("legend-nasa").textContent = targetName();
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
