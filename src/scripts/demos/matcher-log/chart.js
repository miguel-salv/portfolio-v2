// Draws the chamber log as SVG markup, at build time.
const fixed = value => Math.round(value * 10) / 10;
const scale = (from, to, a, b) => value => fixed(a + ((value - from) / (to - from)) * (b - a));
const text = (x, y, label, anchor = "start", extra = "") => `<text x="${fixed(x)}" y="${fixed(y)}" text-anchor="${anchor}" ${extra}>${label}</text>`;
const line = (x1, y1, x2, y2, name) => `<line class="${name}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;

/** VSWR from the moment the plasma lit, one point per 10 seconds plus the peak of any jump. */
export function overviewChart({ lit, rest, events, overview }, { width, height }) {
  const narrow = width < 500;
  const left = 34, right = width - 8, top = 34, bottom = height - 30;
  const x = scale(0, lit.minutes, left, right), v = scale(1, 1.8, bottom, top);
  const since = minute => Math.max(0, minute - lit.startMinute);
  const points = overview.filter(([minute]) => minute <= lit.endMinute).flatMap(([minute, , median, high]) => {
    const at = x(since(minute));
    return high - median > 0.03 ? [[at, v(median)], [at, v(high)], [at, v(median)]] : [[at, v(median)]];
  });
  const middle = since((rest.startMinute + rest.endMinute) / 2);
  const took = events.map(event => (event.recoveryMs / 1000).toFixed(2));
  return `${text(0, 14, "VSWR", "start", 'class="log-strong"')}
${[1.2, 1.4, 1.6, 1.8].map(value => line(left, v(value), right, v(value), "log-grid")).join("")}
${[1, 1.2, 1.4, 1.6, 1.8].map(value => text(left - 8, v(value) + 4, value.toFixed(1), "end")).join("")}
<path class="log-vswr" d="M${points.map(point => point.join(" ")).join("L")}"/>
${text(x(narrow ? middle - 2 : middle), v(1.2) - 18, `Motors still for ${Math.round(rest.minutes)} min`, "middle", 'class="log-strong"')}
${text(x(since(events[0].minute)) - 10, v(1.56), narrow ? "Two jumps, fixed" : `Two jumps, fixed in ${took.join(" s and ")} s`, "end", 'class="log-strong"')}
${narrow ? text(x(since(events[0].minute)) - 10, v(1.56) + 17, `in ${took.join(" s and ")} s`, "end", 'class="log-strong"') : ""}
${line(left, bottom, right, bottom, "log-base")}
${[0, 15, 30, 45].map(minute => line(x(minute), bottom, x(minute), bottom + 5, "log-base") + text(x(minute), bottom + 20, minute === 45 ? "45 min" : minute, minute === 45 ? "end" : "middle", minute === 45 ? 'dx="8"' : "")).join("")}`;
}
