// Number formats, charts and controls shared by the lab's pages.
(() => {
  const number = (v, digits = 0) => v.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits }).replace("-", "−");
  const signed = (v, digits = 1) => (v > 0 ? "+" : "") + number(Math.abs(v) < 0.5 * 10 ** -digits ? 0 : v, digits);

  function ticks(low, high) {
    const raw = (high - low) / 4, power = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 5, 10].map((m) => m * power).find((s) => s >= raw);
    const list = [];
    for (let i = Math.floor(low / step); i <= Math.ceil(high / step); i++) list.push(i * step);
    return { list, digits: Math.max(0, -Math.floor(Math.log10(step) + 1e-9)) };
  }

  // Line chart with a crosshair readout.
  // series: [{ name, values, color, width }]; axis: { at: x values, marks: [[x, label]], title };
  // readout(i) returns the tooltip's lines; range fixes the vertical scale.
  // Returns mark(i), which moves a dot along the last series.
  function drawChart(host, series, axis, { minSpan = 0, range, height = 280, readout }) {
    const width = host.clientWidth, left = 46, right = 4, top = 10, bottom = 44;
    if (!width) return () => {};
    const all = series.flatMap((s) => Array.from(s.values)).concat(0);
    let [low, high] = range ?? [Math.min(...all), Math.max(...all)];
    if (high - low < minSpan) { const pad = (minSpan - high + low) / 2; low -= pad; high += pad; }
    const { list, digits } = ticks(low, high);
    low = list[0]; high = list.at(-1);
    const first = axis.at[0], last = axis.at.at(-1), count = axis.at.length;
    const x = (v) => left + (v - first) / (last - first) * (width - left - right);
    const y = (v) => top + (high - v) / (high - low) * (height - top - bottom);
    const grid = list.map((v) => `<line x1="${left}" x2="${width - right}" y1="${y(v)}" y2="${y(v)}" stroke="var(${Math.abs(v) < 1e-9 ? "--axis" : "--grid"})"/>
      <text x="${left - 8}" y="${y(v) + 4}" text-anchor="end">${number(Math.abs(v) < 1e-9 ? 0 : v, digits)}</text>`).join("");
    const labels = axis.marks.map(([v, label]) => `<text x="${x(v)}" y="${height - 22}" text-anchor="${v === last ? "end" : v === first ? "start" : "middle"}">${label}</text>`).join("");
    const lines = series.map((s) => `<path d="M${Array.from(s.values, (v, i) => `${x(axis.at[i]).toFixed(1)},${y(v).toFixed(1)}`).join("L")}" fill="none" stroke="var(${s.color})" stroke-width="${s.width ?? 2}" stroke-linejoin="round" stroke-linecap="round"/>`).join("");
    host.innerHTML = `<svg viewBox="0 0 ${width} ${height}" style="height:${height}px" aria-hidden="true">${grid}${labels}
      <text x="${(left + width - right) / 2}" y="${height - 4}" text-anchor="middle">${axis.title}</text>${lines}
      <circle class="now" r="5.5" fill="var(--ink)" visibility="hidden"/>
      <line class="cross" y1="${top}" y2="${height - bottom}" stroke="var(--muted)" visibility="hidden"/></svg><div class="tip" hidden></div>`;
    const cross = host.querySelector(".cross"), tip = host.querySelector(".tip");
    host.onpointermove = (e) => {
      const px = e.clientX - host.getBoundingClientRect().left;
      const i = Math.max(0, Math.min(count - 1, Math.round((px - left) / (width - left - right) * (count - 1))));
      cross.setAttribute("x1", x(axis.at[i])); cross.setAttribute("x2", x(axis.at[i]));
      cross.setAttribute("visibility", "visible");
      tip.hidden = false;
      tip.innerHTML = readout(i).join("<br>");
      tip.style.left = `${Math.max(0, Math.min(width - tip.offsetWidth, px < width / 2 ? px + 14 : px - tip.offsetWidth - 14))}px`;
    };
    host.onpointerleave = () => { tip.hidden = true; cross.setAttribute("visibility", "hidden"); };
    const dot = host.querySelector(".now"), track = series.at(-1).values;
    return (i) => {
      dot.setAttribute("cx", x(axis.at[i])); dot.setAttribute("cy", y(track[i]));
      dot.setAttribute("visibility", "visible");
    };
  }

  // Fill a slider up to its thumb, and notch it at `mark` if given.
  function dressSlider(input, value, mark) {
    const place = (v) => (v - input.min) / (input.max - input.min);
    input.value = value;
    input.style.setProperty("--at", place(value));
    if (mark !== undefined) input.parentElement.style.setProperty("--mark", place(mark));
  }

  globalThis.UI = { number, signed, drawChart, dressSlider };
})();
