(() => {
  const { PLANETS, LATITUDES, hms, solve, respondToSpin, ellipsoid, mismatch } = Physics;
  const $ = (id) => document.getElementById(id);
  const RAD = Math.PI / 180;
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
      { name: "Saturn as documented", note: "Spin from the README, gravity as published" },
      { name: "Match NASA's table", note: "Day of 10h 31m 49s", period: hms(10, 31, 49), ref: 60268 },
      { name: "Match NASA's binary file", note: "Day of 10h 33m 37s", period: hms(10, 33, 37), ref: 60268, target: "binary" },
      { name: "Saturn with an 8-hour day", note: "Watch it flatten", period: hms(8, 0, 0), follow: true },
    ],
  };
  const SLIDERS = ["period", "j2", "j4", "j6", "strength", "exaggeration"];

  const state = { planet: "saturn", color: "height", exaggeration: 20, turning: !matchMedia("(prefers-reduced-motion: reduce)").matches };
  let result = null;

  const km = (v, digits = 0) => v.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits }).replace("-", "−");
  const signed = (v, digits = 1) => (v > 0 ? "+" : "") + km(Math.abs(v) < 0.5 * 10 ** -digits ? 0 : v, digits);
  const duration = (t) => `${Math.floor(t / 3600)}h ${String(Math.floor(t % 3600 / 60)).padStart(2, "0")}m ${String(Math.round((t % 60) * 10) / 10).padStart(2, "0")}s`;
  const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

  function applyPreset(planet, preset) {
    const p = PLANETS[planet];
    Object.assign(state, {
      planet, period: preset.period ?? p.period, ref: preset.ref ?? p.refRadius, follow: preset.follow ?? false,
      j2: 100, j4: 100, j6: 100, wind: NASA[planet].preferredWind, strength: 100, target: preset.target ?? "table",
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

  // ---- Colors ----
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const BLUES = ["#cce3fd", "#84b9f3", "#338ced", "#1b64be", "#0e3d7e"].map(hex);
  const DIVERGING = ["#1b64be", "#84b9f3", "#efefef", "#f29a9a", "#dc3c3d"].map(hex);
  const ramp = (stops, t) => {
    const x = Math.min(0.99999, Math.max(0, t)) * (stops.length - 1), i = Math.floor(x);
    return stops[i].map((v, k) => v + (stops[i + 1][k] - v) * (x - i));
  };
  const gradient = (stops) => `linear-gradient(90deg, ${stops.map((c) => `rgb(${c.map((v) => Math.round(v * 255))})`)})`;

  // ---- 3D view ----
  const canvas = $("globe");
  const gl = canvas.getContext("webgl2", { antialias: true, alpha: true });
  const ROWS = 181, COLS = 145;
  let program, uniforms, buffer, yaw = 0.4, tilt = 0.35, drawnAt = 0;

  function initGlobe() {
    const compile = (type, source) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source); gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      return shader;
    };
    program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, `#version 300 es
      layout(location=0) in vec3 position; layout(location=1) in vec3 normal;
      layout(location=2) in vec3 color; layout(location=3) in vec2 place;
      uniform mat3 turn; uniform vec2 scale;
      out vec3 vNormal; out vec3 vColor; out vec2 vPlace;
      void main() {
        vec3 p = turn * position;
        gl_Position = vec4(p.xy * scale, -p.z * 0.4, 1.0);
        vNormal = turn * normal; vColor = color; vPlace = place;
      }`));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, `#version 300 es
      precision highp float;
      in vec3 vNormal; in vec3 vColor; in vec2 vPlace; out vec4 outColor;
      float line(float value, float width) {
        float d = abs(fract(value / 30.0 + 0.5) - 0.5) * 30.0;
        return 1.0 - smoothstep(0.0, 1.0, d / max(fwidth(value), 1e-4) - width);
      }
      void main() {
        float light = 0.45 + 0.6 * max(0.0, dot(normalize(vNormal), normalize(vec3(-0.45, 0.45, 0.8))));
        float grid = max(line(vPlace.x, 0.4) * 0.35, line(vPlace.y, 0.4) * 0.2 * step(abs(vPlace.x), 75.0));
        float equator = 1.0 - smoothstep(0.0, 1.0, abs(vPlace.x) / fwidth(vPlace.x) - 0.9);
        outColor = vec4(vColor * light * (1.0 - max(grid, equator * 0.65)), 1.0);
      }`));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    uniforms = { turn: gl.getUniformLocation(program, "turn"), scale: gl.getUniformLocation(program, "scale") };
    buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    [[0, 3, 0], [1, 3, 12], [2, 3, 24], [3, 2, 36]].forEach(([slot, size, offset]) => {
      gl.enableVertexAttribArray(slot);
      gl.vertexAttribPointer(slot, size, gl.FLOAT, false, 44, offset);
    });
    const index = [];
    for (let i = 0; i < ROWS - 1; i++) for (let j = 0; j < COLS - 1; j++) {
      const a = i * COLS + j, b = a + COLS;
      index.push(a, a + 1, b, b, a + 1, b + 1);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(index), gl.STATIC_DRAW);
    gl.enable(gl.DEPTH_TEST);
  }

  function buildMesh() {
    const size = PLANETS[state.planet].refRadius;
    const profile = [];
    for (let i = 0; i < ROWS; i++) {
      const k = i * 2;
      const r = Math.max(0.15, (result.base[k] + state.exaggeration * result.height[k]) / size);
      profile.push([r * Math.cos(LATITUDES[k] * RAD), r * Math.sin(LATITUDES[k] * RAD)]);
    }
    const limit = Math.max(...result.height.map(Math.abs));
    const low = Math.min(...result.gravity), high = Math.max(...result.gravity);
    const vertices = new Float32Array(ROWS * COLS * 11);
    let at = 0;
    for (let i = 0; i < ROWS; i++) {
      const a = profile[Math.max(0, i - 1)], b = profile[Math.min(ROWS - 1, i + 1)];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const out = (b[1] - a[1]) / length, up = -(b[0] - a[0]) / length;
      const color = state.color === "height"
        ? ramp(DIVERGING, 0.5 + 0.5 * result.height[i * 2] / (limit || 1))
        : ramp(BLUES, (result.gravity[i * 2] - low) / (high - low || 1));
      for (let j = 0; j < COLS; j++) {
        const lon = 2 * Math.PI * j / (COLS - 1), c = Math.cos(lon), s = Math.sin(lon);
        vertices.set([profile[i][0] * s, profile[i][1], profile[i][0] * c, out * s, up, out * c,
          ...color, LATITUDES[i * 2], lon / RAD], at);
        at += 11;
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.DYNAMIC_DRAW);
  }

  function drawGlobe() {
    if (!gl) return;
    const ratio = Math.min(2, devicePixelRatio || 1);
    const w = Math.round(canvas.clientWidth * ratio), h = Math.round(canvas.clientHeight * ratio);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (!result) return;
    const widest = Math.max(...result.radius) / PLANETS[state.planet].refRadius;
    const zoom = Math.min(0.88, 1.15 / widest * 0.88) * Math.min(w, h);
    const cy = Math.cos(yaw), sy = Math.sin(yaw), ct = Math.cos(tilt), st = Math.sin(tilt);
    gl.useProgram(program);
    gl.uniformMatrix3fv(uniforms.turn, false, [cy, st * sy, -ct * sy, 0, ct, st, sy, -st * cy, ct * cy]);
    gl.uniform2f(uniforms.scale, zoom / w, zoom / h);
    gl.drawElements(gl.TRIANGLES, (ROWS - 1) * (COLS - 1) * 6, gl.UNSIGNED_SHORT, 0);
  }

  function frame(now) {
    if (!state.turning) return;
    // One hour on the planet passes each second.
    yaw += Math.min(0.1, (now - drawnAt) / 1000) * 2 * Math.PI * 3600 / state.period;
    drawnAt = now;
    drawGlobe();
    requestAnimationFrame(frame);
  }
  function startTurning() { drawnAt = performance.now(); requestAnimationFrame(frame); }

  canvas.addEventListener("pointerdown", (e) => canvas.setPointerCapture(e.pointerId));
  canvas.addEventListener("pointermove", (e) => {
    if (!canvas.hasPointerCapture(e.pointerId)) return;
    yaw += e.movementX * 0.008;
    tilt = Math.max(-1.55, Math.min(1.55, tilt + e.movementY * 0.008));
    if (!state.turning) drawGlobe();
  });

  // ---- Charts ----
  function ticks(low, high) {
    const raw = (high - low) / 4, power = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 5, 10].map((m) => m * power).find((s) => s >= raw);
    const list = [];
    for (let i = Math.floor(low / step); i <= Math.ceil(high / step); i++) list.push(i * step);
    return { list, digits: Math.max(0, -Math.floor(Math.log10(step) + 1e-9)) };
  }

  function drawChart(host, series, minSpan) {
    const width = host.clientWidth, height = 260, left = 58, right = 12, top = 10, bottom = 42;
    const all = series.flatMap((s) => s.values).concat(0);
    let low = Math.min(...all), high = Math.max(...all);
    if (high - low < minSpan) { const pad = (minSpan - high + low) / 2; low -= pad; high += pad; }
    const { list, digits } = ticks(low, high);
    low = list[0]; high = list.at(-1);
    const x = (lat) => left + (lat + 90) / 180 * (width - left - right);
    const y = (v) => top + (high - v) / (high - low) * (height - top - bottom);
    const grid = list.map((v) => `<line x1="${left}" x2="${width - right}" y1="${y(v)}" y2="${y(v)}" stroke="var(${Math.abs(v) < 1e-9 ? "--axis" : "--grid"})"/>
      <text x="${left - 8}" y="${y(v) + 4}" text-anchor="end">${km(Math.abs(v) < 1e-9 ? 0 : v, digits)}</text>`).join("");
    const labels = [-90, -45, 0, 45, 90].map((v) => `<text x="${x(v)}" y="${height - 22}" text-anchor="${v === 90 ? "end" : "middle"}">${v ? `${Math.abs(v)}° ${v < 0 ? "S" : "N"}` : "Equator"}</text>`).join("");
    const lines = series.map((s) => `<path d="M${s.values.map((v, i) => `${x(LATITUDES[i]).toFixed(1)},${y(v).toFixed(1)}`).join("L")}" fill="none" stroke="var(${s.color})" stroke-width="${s.width ?? 2}" stroke-linejoin="round"/>`).join("");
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

  function drawCharts() {
    if (!result) return;
    const name = state.target === "table" ? "NASA's table" : "NASA's binary file";
    drawChart($("shape-chart"), [
      { name, values: result.nasa, color: "--series-2", width: 6 },
      { name: "Your planet", values: result.yours, color: "--series-1" },
    ], 1);
    drawChart($("error-chart"), [{ name: "Difference", values: result.error, color: "--series-1" }], 1);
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

  function update() {
    const saturn = state.planet === "saturn";
    for (const id of SLIDERS) $(id).value = state[id];
    $("period-out").textContent = duration(state.period);
    for (const id of ["j2", "j4", "j6", "strength"]) $(`${id}-out`).textContent = `${state[id]}%`;
    $("exaggeration-out").textContent = `${state.exaggeration}×`;
    $("follow").checked = state.follow;
    $("ref").value = state.ref;
    $("ref-field").hidden = $("target").hidden = $("mystery").hidden = !saturn;
    $("mission").textContent = saturn ? "Cassini" : "Juno";
    $("wind").replaceChildren(...Object.keys(NASA[state.planet].winds).map((key) =>
      new Option(WIND_LABELS[key] + (key === NASA[state.planet].preferredWind ? " (NASA's choice)" : ""), key, false, key === state.wind)));
    $("legend-nasa").textContent = state.target === "table" ? "NASA's table" : "NASA's binary file";
    $("spin-toggle").textContent = state.turning ? "Pause" : "Spin";
    press("planet", state.planet); press("color", state.color); press("target", state.target);
    document.querySelectorAll("#presets button").forEach((b, i) => {
      if (b.dataset.for === state.planet) b.setAttribute("aria-pressed", matchesPreset(PRESETS[state.planet][i]));
    });

    result = compute();
    $("message").hidden = !!result && !!gl;
    $("message").textContent = !result
      ? "No stable shape: at this spin and gravity, the equator would fly apart. Slow the spin or choose a preset."
      : "Your browser can't draw the 3D view, but the charts and numbers still work.";
    document.querySelector(".charts").hidden = !result;
    if (!result) { $("stats").replaceChildren(); $("numbers").replaceChildren(); $("scale-low").textContent = $("scale-high").textContent = ""; drawGlobe(); return; }

    const equator = result.radius[180], pole = result.radius[360];
    const limit = Math.max(...result.height.map(Math.abs));
    const height = state.color === "height";
    $("scale-title").textContent = height ? "Height from a smooth ellipsoid" : "Gravity";
    $("scale-bar").style.background = gradient(height ? DIVERGING : BLUES);
    $("scale-low").textContent = height ? `${signed(-limit, 0)} km` : `${Math.min(...result.gravity).toFixed(1)} m/s²`;
    $("scale-high").textContent = height ? `${signed(limit, 0)} km` : `${Math.max(...result.gravity).toFixed(1)} m/s²`;
    $("stats").innerHTML = [
      ["Center to equator", `${km(equator)} km`], ["Center to north pole", `${km(pole)} km`],
      ["Squashed by", `${((1 - pole / equator) * 100).toFixed(2)}%`],
      ["Gravity at equator", `${result.gravity[180].toFixed(2)} m/s²`], ["Gravity at poles", `${result.gravity[360].toFixed(2)} m/s²`],
    ].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("");
    const { max } = mismatch(result.radius, result.target);
    $("match").textContent = `Largest gap: ${max < 1 ? `${km(max * 1000)} m` : `${km(max, 1)} km`}`;
    $("numbers").innerHTML = "<tr><th>Latitude</th><th>Your radius (km)</th><th>NASA's radius (km)</th><th>Difference (km)</th><th>Gravity (m/s²)</th></tr>"
      + LATITUDES.map((lat, i) => lat % 15 ? "" : `<tr><td>${km(lat)}°</td><td>${km(result.radius[i], 2)}</td><td>${km(result.target[i], 2)}</td><td>${signed(result.error[i], 2)}</td><td>${result.gravity[i].toFixed(3)}</td></tr>`).join("");
    if (gl) buildMesh();
    if (!state.turning) drawGlobe();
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
  }

  for (const id of SLIDERS) $(id).oninput = (e) => { state[id] = Number(e.target.value); update(); };
  $("follow").onchange = (e) => { state.follow = e.target.checked; update(); };
  $("ref").onchange = (e) => { state.ref = Number(e.target.value); update(); };
  $("wind").onchange = (e) => { state.wind = e.target.value; update(); };
  $("spin-toggle").onclick = () => { state.turning = !state.turning; update(); if (state.turning) startTurning(); };
  document.querySelectorAll("[data-planet]").forEach((b) => { b.onclick = () => choosePlanet(b.dataset.planet); });
  document.querySelectorAll("[data-color]").forEach((b) => { b.onclick = () => { state.color = b.dataset.color; update(); }; });
  document.querySelectorAll("[data-target]").forEach((b) => { b.onclick = () => { state.target = b.dataset.target; update(); }; });
  document.querySelectorAll("[data-nudge]").forEach((b) => {
    b.onclick = () => { state.period = Math.max(28800, Math.min(57600, state.period + Number(b.dataset.nudge))); update(); };
  });
  new ResizeObserver(() => { drawCharts(); drawGlobe(); }).observe(document.querySelector("main"));

  if (gl) initGlobe();
  choosePlanet("saturn");
  if (state.turning) startTurning();
})();
