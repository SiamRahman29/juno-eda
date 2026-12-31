// The night sky and the planet, drawn with WebGL2. The planet's outline comes
// from a small texture (one texel per degree of latitude), so any shape can
// morph smoothly into another.
(() => {
  const ROWS = 181, COLS = 193;
  const SATURN_KM = 60330; // ring radii below are in units of this

  const COMMON = `#version 300 es
    precision highp float;
    uniform mat3 view;        // world to camera
    uniform vec4 frame;       // planet center (clip space) and radius scale
    uniform float saturn;     // 0 Jupiter, 1 Saturn
    uniform float dataView;   // 0 natural colors, 1 data colors
    uniform vec2 axes;        // equatorial and polar radius, for shadows
    const float D = 7.0;      // camera distance in planet radii
    const vec3 SUN = normalize(vec3(-0.72, 0.40, 0.62));
    vec4 project(vec3 world) {
      vec3 v = view * world;
      float w = (D - v.z) / D, n = 0.3, f = 1.8;
      return vec4(v.xy * frame.zw + frame.xy * w, ((f + n) * w - 2.0 * f * n) / (f - n), w);
    }
    vec3 eye() { return transpose(view) * vec3(0.0, 0.0, D); }
    // Fades paths out above and below the planet, clear of the page's text.
    float offstage(vec4 p) { return smoothstep(1.35, 1.75, abs(p.y / p.w - frame.y) / frame.w); }
    float hash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
    float noise(vec3 p) {
      vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
                 mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
    }
    float band(float r, float a, float b) { return smoothstep(a - 0.004, a + 0.004, r) * (1.0 - smoothstep(b - 0.004, b + 0.004, r)); }
    float ringlets(float r) { return 0.6 * noise(vec3(r * 90.0, 1.5, 2.5)) + 0.4 * noise(vec3(r * 260.0, 7.5, 3.5)); }
    // C, B and A rings with the Cassini Division and Encke Gap at their real radii.
    float ringOpacity(float r) {
      float t = ringlets(r);
      float a = band(r, 1.237, 1.525) * (0.08 + 0.16 * t) + band(r, 1.525, 1.949) * (0.66 + 0.32 * t)
              + band(r, 1.949, 2.025) * 0.09 + band(r, 2.025, 2.267) * (0.46 + 0.18 * t);
      return a * (1.0 - 0.85 * band(r, 2.211, 2.217));
    }`;

  const PLANET_VS = `
    layout(location=0) in vec2 cell; // latitude row, longitude in radians
    uniform sampler2D profile; uniform float spin, grow;
    out vec3 vWorld, vNormal; out vec2 vPlace; out vec2 vData;
    vec2 outline(int i) {
      i = clamp(i, 0, ${ROWS - 1});
      float lat = radians(float(i) - 90.0);
      return texelFetch(profile, ivec2(i, 0), 0).r * vec2(cos(lat), sin(lat));
    }
    void main() {
      int i = int(cell.x);
      vec2 p = outline(i) * grow, t = normalize(outline(i + 1) - outline(i - 1));
      float lon = cell.y + spin;
      vec3 around = vec3(sin(lon), 0.0, cos(lon));
      vWorld = around * p.x + vec3(0.0, p.y, 0.0);
      vNormal = around * t.y - vec3(0.0, t.x, 0.0);
      vPlace = vec2(cell.x - 90.0, degrees(cell.y));
      vData = texelFetch(profile, ivec2(i, 0), 0).gb;
      gl_Position = project(vWorld);
    }`;

  const PLANET_FS = `
    in vec3 vWorld, vNormal; in vec2 vPlace, vData; out vec4 color;
    uniform sampler2D bands, ramps; uniform float gravity;
    float gridLine(float value, float every) {
      float d = abs(fract(value / every + 0.5) - 0.5) * every;
      return 1.0 - smoothstep(0.4, 1.4, d / max(fwidth(value), 1e-4));
    }
    vec3 natural() {
      float lat = vPlace.x, lon = radians(vPlace.y);
      vec3 q = vec3(cos(lon), sin(lon), 0.0) * cos(radians(lat));
      float swirl = noise(vec3(q.xy * 5.0, lat * 0.22)) + 0.5 * noise(vec3(q.xy * 13.0, lat * 0.5)) + 0.25 * noise(vec3(q.xy * 30.0, lat * 1.1)) - 0.875;
      float streak = noise(vec3(q.xy * 3.0, lat * 1.7)) + 0.5 * noise(vec3(q.xy * 9.0, lat * 2.6)) - 0.75;
      float warped = (lat + swirl * mix(3.4, 0.5, saturn) + 90.0) / 180.0;
      vec3 c = mix(texture(bands, vec2(warped, 0.25)).rgb, texture(bands, vec2(warped, 0.75)).rgb, saturn);
      c *= 1.0 + streak * mix(0.13, 0.05, saturn);
      vec2 spot = vec2((mod(vPlace.y + 48.0 + 180.0, 360.0) - 180.0) / 9.5, (lat + 22.0) / 5.6);
      float s = length(spot) + swirl * 0.12;
      float isSpot = 1.0 - saturn;
      c = mix(c, vec3(0.88, 0.76, 0.62), isSpot * 0.75 * (smoothstep(1.55, 1.15, s)));
      c = mix(c, mix(vec3(0.62, 0.27, 0.17), vec3(0.76, 0.42, 0.28), smoothstep(0.15, 0.9, s + 0.5 * swirl)) * (1.0 + 0.5 * streak), isSpot * smoothstep(1.08, 0.72, s));
      return c;
    }
    void main() {
      vec3 n = normalize(vNormal), v = normalize(eye() - vWorld);
      float facing = max(dot(n, v), 0.0), sun = dot(n, SUN);
      float day = smoothstep(-0.10, 0.95, sun);
      float t = -vWorld.y / SUN.y;
      if (t > 0.0) day *= 1.0 - saturn * (1.0 - dataView) * 0.8 * ringOpacity(length((vWorld + SUN * t).xz));
      vec3 base = pow(natural(), vec3(2.2));
      vec3 lit = base * (day * 1.25 * mix(0.45, 1.0, pow(facing, 0.5)) + vec3(0.006, 0.009, 0.020));
      vec3 rim = mix(vec3(0.75, 0.55, 0.42), vec3(0.85, 0.72, 0.45), saturn);
      lit = lit * (1.0 + lit * 0.12) / (1.0 + lit * 0.62); // soften the highlights
      lit += rim * pow(1.0 - facing, 4.0) * day * 0.22;
      vec3 value = pow(texture(ramps, vec2(mix(vData.x, vData.y, gravity), mix(0.25, 0.75, gravity))).rgb, vec3(2.2));
      float lines = max(gridLine(vPlace.x, 30.0) * 0.45, gridLine(vPlace.y, 30.0) * 0.28 * step(abs(vPlace.x), 75.0));
      value *= (0.16 + 0.95 * smoothstep(-0.5, 0.95, sun)) * (1.0 - lines);
      color = vec4(pow(mix(lit, value, dataView), vec3(1.0 / 2.2)), 1.0);
    }`;

  const GLOW_FS = `
    in vec3 vWorld, vNormal; in vec2 vPlace, vData; out vec4 color;
    void main() {
      float edge = abs(dot(normalize(vNormal), normalize(eye() - vWorld)));
      float day = smoothstep(-0.35, 0.8, dot(normalize(vNormal), SUN));
      vec3 tint = mix(vec3(0.95, 0.66, 0.48), vec3(0.98, 0.84, 0.56), saturn);
      color = vec4(tint * pow(smoothstep(0.0, 0.30, edge), 3.0) * day * 0.34 * (1.0 - 0.6 * dataView), 0.0);
    }`;

  const RING_VS = `
    layout(location=0) in vec2 cell; // radius, angle
    out vec3 vWorld;
    void main() { vWorld = vec3(sin(cell.y), 0.0, cos(cell.y)) * cell.x; gl_Position = project(vWorld); }`;

  const RING_FS = `
    in vec3 vWorld; out vec4 color;
    void main() {
      float r = length(vWorld.xz), a = ringOpacity(r) * saturn;
      vec3 p = vWorld / axes.xyx, d = SUN / axes.xyx;
      float along = -dot(p, d) / dot(d, d);
      float miss = length(p + d * along);
      float shade = along > 0.0 ? smoothstep(0.985, 1.015, miss) : 1.0;
      float side = sign(SUN.y) * eye().y > 0.0 ? 1.0 : 0.35;
      vec3 tone = mix(vec3(0.62, 0.52, 0.40), vec3(0.93, 0.82, 0.64), smoothstep(1.4, 1.75, r) * (0.55 + 0.45 * ringlets(r)));
      a *= mix(1.0, 0.22, dataView) * mix(0.55, 1.0, shade);
      color = vec4(tone * mix(0.035, side, shade) * a, a);
    }`;

  // A line of constant width on screen, for flight paths and the radio beam.
  const LINE_VS = `
    layout(location=0) in vec3 point; layout(location=1) in vec3 ahead;
    layout(location=2) in vec2 edge; // side of the line, position along it from 0 to 1
    uniform vec2 size; uniform float width;
    out float vSide, vAlong, vFar;
    void main() {
      vec4 a = project(point), b = project(point + ahead * 0.01);
      vec2 along = normalize((b.xy / b.w - a.xy / a.w) * size + 1e-6);
      a.xy += vec2(-along.y, along.x) * edge.x * width / size * a.w;
      gl_Position = a; vSide = edge.x; vAlong = edge.y;
      vFar = offstage(a);
    }`;
  const LINE_FS = `
    in float vSide, vAlong, vFar; out vec4 color;
    uniform vec4 tint; uniform float reveal, pulse;
    void main() {
      float soft = 1.0 - smoothstep(0.35, 1.0, abs(vSide));
      float a = pulse < 0.0
        ? tint.a * (vAlong < reveal ? 1.0 : 0.28) * (1.0 - vFar)
        : tint.a * (1.0 - vAlong) * (0.25 + 0.75 * pow(0.5 + 0.5 * sin((vAlong * 9.0 - pulse) * 6.2832), 6.0));
      color = vec4(tint.rgb * a * soft, a * soft * 0.6);
    }`;
  const CRAFT_VS = `
    uniform vec3 craft; uniform float dot;
    out float vFar;
    void main() { gl_Position = project(craft); gl_PointSize = dot; vFar = offstage(gl_Position); }`;
  const CRAFT_FS = `
    in float vFar; out vec4 color;
    void main() {
      float d = length(gl_PointCoord - 0.5) * 2.0;
      float glow = pow(max(0.0, 1.0 - d), 2.5) * 0.7 + smoothstep(0.24, 0.16, d);
      glow *= 1.0 - vFar;
      color = vec4(vec3(1.0, 0.96, 0.88) * glow, min(1.0, glow));
    }`;

  const STAR_VS = `
    layout(location=0) in vec4 star; // direction, size
    layout(location=1) in vec4 tint;
    uniform vec3 lens; // focal x, focal y, pixel ratio
    out vec4 vTint;
    void main() {
      vec3 v = view * star.xyz;
      gl_Position = v.z < -0.02 ? vec4(v.xy * lens.xy, 0.0, -v.z) : vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = star.w * lens.z; vTint = tint;
    }`;
  const STAR_FS = `
    in vec4 vTint; out vec4 color;
    void main() {
      float d = length(gl_PointCoord - 0.5) * 2.0;
      color = vec4(vTint.rgb * vTint.a * pow(max(0.0, 1.0 - d), 1.6), 0.0);
    }`;

  const SKY_VS = `void main() { gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0, 0.0, 1.0); }`;
  const SKY_FS = `
    out vec4 color; uniform vec2 size; uniform vec3 lens;
    void main() {
      vec2 p = gl_FragCoord.xy / size;
      vec3 c = mix(vec3(0.030, 0.043, 0.105), vec3(0.012, 0.018, 0.048), smoothstep(0.0, 0.9, p.y));
      c += vec3(0.030, 0.036, 0.095) * exp(-5.0 * dot(p - vec2(0.82, 0.30), p - vec2(0.82, 0.30)));
      c += vec3(0.034, 0.018, 0.060) * exp(-7.0 * dot(p - vec2(0.12, 0.72), p - vec2(0.12, 0.72)));
      // The Milky Way's glow, along the same great circle as the faint stars.
      vec3 dir = normalize(transpose(view) * vec3((p * 2.0 - 1.0) / lens.xy, -1.0));
      float off = dot(dir, normalize(vec3(0.5658, -0.7906, 0.2452)));
      float cloud = 0.55 * noise(dir * 5.0) + 0.30 * noise(dir * 12.0) + 0.15 * noise(dir * 27.0);
      float dust = 1.0 - 0.75 * exp(-pow((off + 0.05 * (noise(dir * 6.0 + 9.0) - 0.5)) / 0.028, 2.0)) * smoothstep(0.3, 0.6, noise(dir * 8.0 + 3.0));
      c += vec3(0.115, 0.108, 0.165) * exp(-pow(off / 0.15, 2.0)) * smoothstep(0.15, 0.85, cloud) * dust;
      color = vec4(c, 1.0);
    }`;
  // Enlarges the quarter-size sky, with a little grain so the gradients don't band.
  const COPY_FS = `
    out vec4 color; uniform vec2 size; uniform sampler2D small;
    void main() { color = vec4(texture(small, gl_FragCoord.xy / size).rgb + (hash(vec3(gl_FragCoord.xy, 1.0)) - 0.5) / 160.0, 1.0); }`;

  // Cloud-band colors by latitude. An artist's impression, not data.
  const BANDS = {
    jupiter: [[-90, "#6f665f"], [-68, "#8c7c6e"], [-56, "#a89078"], [-48, "#c5ad8f"], [-41, "#a27f63"], [-36, "#d8c3a2"], [-29, "#e6d6b9"], [-22, "#c79a73"], [-18, "#93573a"], [-12, "#a5633f"], [-8, "#c9956b"], [-5, "#ecdcbd"], [2, "#f3e7cd"], [6, "#dcb990"], [9, "#8c4a2d"], [15, "#99563a"], [19, "#d8b990"], [24, "#eadabc"], [28, "#b48460"], [33, "#d2b892"], [42, "#b0957a"], [52, "#9a8775"], [66, "#7f7369"], [90, "#655e5a"]],
    saturn: [[-90, "#8d8465"], [-72, "#a89a72"], [-58, "#bfa877"], [-46, "#cfb582"], [-38, "#c2a573"], [-28, "#dcc392"], [-18, "#d1b581"], [-9, "#e9d5a6"], [0, "#f3e4bb"], [9, "#ead7a9"], [18, "#d3b886"], [27, "#dfc897"], [38, "#c6ab7a"], [48, "#cfb98a"], [60, "#b3a57c"], [73, "#96957b"], [82, "#7c8781"], [90, "#66757a"]],
  };

  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  function sample(stops, x) {
    let i = 0;
    while (i < stops.length - 2 && x > stops[i + 1][0]) i++;
    const [a, b] = [stops[i], stops[i + 1]], t = Math.min(1, Math.max(0, (x - a[0]) / (b[0] - a[0])));
    const [p, q] = [rgb(a[1]), rgb(b[1])];
    return p.map((v, k) => v + (q[k] - v) * t);
  }
  const even = (colors) => colors.map((c, i) => [i / (colors.length - 1), c]);

  function starField() {
    let seed = 7;
    const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const gauss = () => Math.sqrt(-2 * Math.log(random() + 1e-9)) * Math.cos(2 * Math.PI * random());
    const out = [];
    const add = (x, y, z, size, tint, alpha) => { const l = Math.hypot(x, y, z); out.push(x / l, y / l, z / l, size, ...tint, alpha); };
    const TINTS = [[0.72, 0.82, 1], [0.88, 0.93, 1], [1, 0.98, 0.94], [1, 0.87, 0.70]];
    for (let i = 0; i < 5200; i++) {
      const m = random() ** 9;
      add(gauss(), gauss(), gauss(), 2.0 + 5.5 * m, TINTS[Math.floor(random() * 4)], 0.30 + 0.70 * Math.max(m, random() * 0.6));
    }
    // The Milky Way: thousands of faint stars around a tilted great circle.
    const u = [0.82, 0.50, -0.28], w = [0.10, 0.36, 0.93], n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    for (let i = 0; i < 17000; i++) {
      const a = 2 * Math.PI * random(), clump = 0.7 + 0.3 * Math.sin(a * 5) * Math.sin(a * 11 + 1);
      const off = gauss() * 0.13 * clump;
      const dust = Math.abs(off + 0.02 * Math.sin(a * 9)) < 0.016 ? 0.35 : 1;
      add(...[0, 1, 2].map((k) => Math.cos(a) * u[k] + Math.sin(a) * w[k] + off * n[k]), 1.6 + random() * 1.4, TINTS[Math.floor(random() * 4)], (0.10 + 0.34 * random()) * dust);
    }
    return new Float32Array(out);
  }

  function create(canvas, stage, ramps) {
    const gl = canvas.getContext("webgl2", { antialias: true, alpha: false, powerPreference: "high-performance" });
    if (!gl) return null;

    function program(vs, fs) {
      const p = gl.createProgram();
      for (const [type, source] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
        const s = gl.createShader(type);
        gl.shaderSource(s, COMMON + source); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        gl.attachShader(p, s);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const at = {};
      return { p, at: (name) => (name in at ? at[name] : (at[name] = gl.getUniformLocation(p, name))) };
    }
    const planet = program(PLANET_VS, PLANET_FS), glow = program(PLANET_VS, GLOW_FS);
    const ring = program(RING_VS, RING_FS), stars = program(STAR_VS, STAR_FS), sky = program(SKY_VS, SKY_FS), copy = program(SKY_VS, COPY_FS);
    const line = program(LINE_VS, LINE_FS), craftDot = program(CRAFT_VS, CRAFT_FS);

    function mesh(rows, cols, point) {
      const vao = gl.createVertexArray(), data = [], index = [];
      for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) data.push(...point(i, j / (cols - 1) * 2 * Math.PI));
      for (let i = 0; i < rows - 1; i++) for (let j = 0; j < cols - 1; j++) {
        const a = i * cols + j, b = a + cols;
        index.push(a, a + 1, b, b, a + 1, b + 1);
      }
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(index), gl.STATIC_DRAW);
      return { vao, count: index.length };
    }
    const globe = mesh(ROWS, COLS, (i, lon) => [i, lon]);
    const disk = mesh(2, 257, (i, angle) => [i ? 2.30 : 1.20, angle]);
    const field = starField(), fieldVao = gl.createVertexArray(), emptyVao = gl.createVertexArray();
    gl.bindVertexArray(fieldVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, field, gl.STATIC_DRAW);
    for (const slot of [0, 1]) { gl.enableVertexAttribArray(slot); gl.vertexAttribPointer(slot, 4, gl.FLOAT, false, 32, slot * 16); }

    function texture(unit, filter) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, filter);
      for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    }
    function colorRows(unit, rows) {
      texture(unit, gl.LINEAR);
      const data = rows.flatMap(([stops, low, high]) => Array.from({ length: 512 }, (_, i) => [...sample(stops, low + (high - low) * i / 511), 255]).flat());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 512, rows.length, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(data));
    }
    colorRows(1, [[BANDS.jupiter, -90, 90], [BANDS.saturn, -90, 90]]);
    colorRows(2, [[even(ramps.height), 0, 1], [even(ramps.gravity), 0, 1]]);
    texture(0, gl.NEAREST);
    // Half-float sky where supported; plain 8-bit otherwise.
    const deep = !!gl.getExtension("EXT_color_buffer_float");
    texture(3, gl.LINEAR);
    const skyTexture = gl.getParameter(gl.TEXTURE_BINDING_2D), skyBuffer = gl.createFramebuffer();
    let skySize = "";

    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    const now = { profile: null, saturn: 1, dataView: 0, gravity: 0, size: 1 };
    let paths = [], beam = null, craft = null, clock = 0;
    let quality = 1, slow = 0;
    let goal = null, running = 0, last = 0, spin = 0.6, turning = true, period = 38018;
    let yaw = 0, tilt = 0, yawSpeed = 0, tiltSpeed = 0, lean = [0, 0], leanGoal = [0, 0], dragging = false;

    function draw() {
      const ratio = Math.min(2, devicePixelRatio || 1) * quality;
      const W = Math.round(innerWidth * ratio), H = Math.round(innerHeight * ratio);
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
      gl.viewport(0, 0, W, H);

      const cam = tilt + 0.10 + 0.20 * now.saturn + lean[1], turn = yaw + lean[0], roll = -0.05 - 0.15 * now.saturn;
      const [cy, sy, ct, st, cr, sr] = [Math.cos(turn), Math.sin(turn), Math.cos(cam), Math.sin(cam), Math.cos(roll), Math.sin(roll)];
      const rows = [[cy, 0, sy], [st * sy, ct, -st * cy], [-ct * sy, st, ct * cy]];
      const x = rows[0].map((v, k) => cr * v - sr * rows[1][k]), y = rows[0].map((v, k) => sr * v + cr * rows[1][k]), z = rows[2];
      const view = [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]];

      const box = stage.getBoundingClientRect();
      const fit = (wide, tall) => Math.min(box.width * wide, box.height * tall);
      const near = fit(0.33, 0.39) + (fit(box.width < 700 ? 0.215 : 0.158, 0.36) - fit(0.33, 0.39)) * now.saturn;
      // Pull back when looking down on the rings, so they stay in frame.
      const radius = near * now.size * (1 - 0.42 * now.saturn * Math.sin(cam) ** 4);
      const frame = [(box.left + box.width / 2) / innerWidth * 2 - 1, 1 - (box.top + box.height / 2) / innerHeight * 2, 2 * radius / innerWidth, 2 * radius / innerHeight];

      const use = (prog) => {
        gl.useProgram(prog.p);
        gl.uniformMatrix3fv(prog.at("view"), false, view);
        gl.uniform4fv(prog.at("frame"), frame);
        gl.uniform1f(prog.at("saturn"), now.saturn);
        gl.uniform1f(prog.at("dataView"), now.dataView);
      };
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      const lens = [2.2 * Math.max(1, H / W), 2.2 * Math.max(W / H, 1), ratio];
      const w = Math.ceil(innerWidth / 4), h = Math.ceil(innerHeight / 4);
      gl.activeTexture(gl.TEXTURE3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, skyBuffer);
      if (skySize !== `${w}x${h}`) {
        skySize = `${w}x${h}`;
        if (deep) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
        else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, skyTexture, 0);
      }
      gl.viewport(0, 0, w, h);
      gl.bindVertexArray(emptyVao);
      use(sky); gl.uniform2f(sky.at("size"), w, h); gl.uniform3fv(sky.at("lens"), lens);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, W, H);
      use(copy); gl.uniform2f(copy.at("size"), W, H); gl.uniform1i(copy.at("small"), 3);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      use(stars); gl.uniform3fv(stars.at("lens"), lens);
      gl.bindVertexArray(fieldVao); gl.drawArrays(gl.POINTS, 0, field.length / 8);

      if (!now.profile || box.bottom < -radius || !goal) return;
      const shape = (prog, grow) => {
        use(prog);
        gl.uniform1i(prog.at("profile"), 0); gl.uniform1i(prog.at("bands"), 1); gl.uniform1i(prog.at("ramps"), 2);
        gl.uniform1f(prog.at("spin"), spin); gl.uniform1f(prog.at("grow"), grow); gl.uniform1f(prog.at("gravity"), now.gravity);
        gl.bindVertexArray(globe.vao); gl.drawElements(gl.TRIANGLES, globe.count, gl.UNSIGNED_SHORT, 0);
      };
      gl.activeTexture(gl.TEXTURE0);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, ROWS, 1, 0, gl.RGBA, gl.FLOAT, now.profile);
      gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE);
      gl.disable(gl.BLEND); gl.cullFace(gl.BACK); shape(planet, 1);
      gl.enable(gl.BLEND); gl.depthMask(false);
      gl.cullFace(gl.FRONT); shape(glow, 1.045);
      gl.disable(gl.CULL_FACE);
      if (now.saturn > 0.01) {
        use(ring); gl.uniform2f(ring.at("axes"), now.profile[90 * 4], now.profile[180 * 4]);
        gl.bindVertexArray(disk.vao); gl.drawElements(gl.TRIANGLES, disk.count, gl.UNSIGNED_SHORT, 0);
      }
      if (paths.length) {
        use(line); gl.uniform2f(line.at("size"), W, H); gl.uniform1f(line.at("pulse"), -1);
        for (const p of paths) {
          gl.uniform1f(line.at("width"), p.width * ratio); gl.uniform1f(line.at("reveal"), p.current && craft ? craft.reveal : 1);
          gl.uniform4fv(line.at("tint"), p.tint);
          gl.bindVertexArray(p.vao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, p.count);
        }
      }
      if (craft) {
        if (craft.toEarth) {
          beam = ribbon(beam, [craft.position, craft.position.map((v, i) => v + 5 * craft.toEarth[i])]);
          use(line); gl.uniform2f(line.at("size"), W, H); gl.uniform1f(line.at("width"), 2.2 * ratio);
          gl.uniform1f(line.at("pulse"), calm.matches ? 0 : clock % 1000); gl.uniform4f(line.at("tint"), 0.55, 0.78, 1, 0.8);
          gl.bindVertexArray(beam.vao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, beam.count);
        }
        use(craftDot); gl.uniform3fv(craftDot.at("craft"), craft.position); gl.uniform1f(craftDot.at("dot"), 34 * ratio);
        gl.bindVertexArray(emptyVao); gl.drawArrays(gl.POINTS, 0, 1);
      }
      gl.depthMask(true);
    }

    // Load a line's points into a triangle strip, reusing its buffers if it has any.
    function ribbon(old, points) {
      const data = [], last = points.length - 1;
      points.forEach((p, i) => {
        const a = points[Math.max(0, i - 1)], b = points[Math.min(last, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1;
        for (const side of [-1, 1]) data.push(...p, (b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[2] - a[2]) / l, side, i / last);
      });
      const strip = old ?? { vao: gl.createVertexArray(), buffer: gl.createBuffer() };
      gl.bindVertexArray(strip.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, strip.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.DYNAMIC_DRAW);
      [[0, 3, 0], [1, 3, 12], [2, 2, 24]].forEach(([slot, size, offset]) => {
        gl.enableVertexAttribArray(slot); gl.vertexAttribPointer(slot, size, gl.FLOAT, false, 32, offset);
      });
      return { vao: strip.vao, buffer: strip.buffer, count: 2 * points.length };
    }

    // Move everything toward its goal; true while something is still moving.
    function advance(dt) {
      const k = calm.matches ? 1 : 1 - Math.exp(-dt * 6);
      let moving = false;
      const ease = (a, b, tolerance) => { if (Math.abs(b - a) > tolerance) { moving = true; return a + (b - a) * k; } return b; };
      if (goal) {
        if (!now.profile) now.profile = goal.profile.slice();
        for (let i = 0; i < now.profile.length; i++) now.profile[i] = ease(now.profile[i], goal.profile[i], 1e-5);
        for (const key of ["saturn", "dataView", "gravity", "size"]) now[key] = ease(now[key], goal[key], 1e-3);
      }
      lean = lean.map((v, i) => ease(v, leanGoal[i], 1e-4));
      if (!dragging && Math.abs(yawSpeed) + Math.abs(tiltSpeed) > 0.01) {
        yaw += yawSpeed * dt; setTilt(tilt + tiltSpeed * dt);
        const fade = Math.exp(-dt * 3); yawSpeed *= fade; tiltSpeed *= fade; moving = true;
      }
      if (turning && stage.getBoundingClientRect().bottom > 0) { spin += dt * 2 * Math.PI * 1800 / period; moving = true; }
      return moving;
    }
    function tick(time) {
      const dt = Math.min(0.05, (time - last) / 1000); last = time;
      // On a slow machine, trade sharpness for smooth motion.
      slow = dt > 0.040 ? slow + 1 : Math.max(0, slow - 1);
      if (slow > 40 && quality > 0.55) { quality *= 0.8; slow = 0; }
      clock += dt;
      const moving = advance(dt);
      draw();
      running = moving ? requestAnimationFrame(tick) : 0;
    }
    function wake() { if (!running) { last = performance.now(); running = requestAnimationFrame(tick); } }
    function setTilt(v) { tilt = Math.max(-1.6, Math.min(1.2, v)); }
    function turnBy(dx, dy) { yaw -= dx; setTilt(tilt + dy); wake(); }

    let grabbed = null;
    stage.addEventListener("pointerdown", (e) => {
      if (e.button) return;
      stage.setPointerCapture(e.pointerId); dragging = true; yawSpeed = tiltSpeed = 0;
      grabbed = { x: e.clientX, y: e.clientY, t: e.timeStamp };
    });
    stage.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      const dx = (e.clientX - grabbed.x) * 0.006, dy = (e.clientY - grabbed.y) * 0.006, dt = Math.max(8, e.timeStamp - grabbed.t) / 1000;
      if (!calm.matches) { yawSpeed = -dx / dt * 0.6; tiltSpeed = dy / dt * 0.6; }
      grabbed = { x: e.clientX, y: e.clientY, t: e.timeStamp };
      turnBy(dx, dy);
    });
    const release = (e) => { dragging = false; if (grabbed && e.timeStamp - grabbed.t > 80) yawSpeed = tiltSpeed = 0; wake(); };
    stage.addEventListener("pointerup", release);
    stage.addEventListener("pointercancel", release);
    stage.addEventListener("keydown", (e) => {
      const step = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1] }[e.key];
      if (step) { e.preventDefault(); turnBy(...step); }
    });
    addEventListener("pointermove", (e) => {
      if (calm.matches || dragging || e.pointerType === "touch") return;
      leanGoal = [(0.5 - e.clientX / innerWidth) * 0.10, (e.clientY / innerHeight - 0.5) * 0.06];
      wake();
    });
    addEventListener("resize", wake);
    addEventListener("scroll", wake, { passive: true });

    return {
      // rows: 181 entries of { radius, height, gravity }; radius in planet radii, the others 0 to 1.
      show({ rows, saturn, view, dayLength, size = 1 }) {
        period = dayLength;
        goal = rows && {
          profile: Float32Array.from(rows.flatMap((r) => [r.radius, r.height, r.gravity, 0])),
          size, saturn: saturn ? 1 : 0, dataView: view === "natural" ? 0 : 1,
          gravity: view === "natural" ? now.gravity : view === "gravity" ? 1 : 0,
        };
        wake();
      },
      // Lines in planet radii with y along the spin axis: [{ points, tint: [r, g, b, a], width, current }].
      setPaths(list) {
        const spare = paths;
        paths = list.map((p) => ({ ...p, ...ribbon(spare.shift(), p.points) }));
        for (const s of spare) { gl.deleteVertexArray(s.vao); gl.deleteBuffer(s.buffer); }
        wake();
      },
      // { position, reveal: how much of the current path is flown, toEarth: beam direction }, or null.
      setCraft(next) { craft = next; wake(); },
      turn(on) { turning = on; wake(); },
      recenter() { yaw = tilt = yawSpeed = tiltSpeed = 0; wake(); },
    };
  }

  globalThis.Scene = { create, ROWS, SATURN_KM };
})();
