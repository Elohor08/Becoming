import { useEffect, useRef, useState } from "react";

const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const label = (iso) => DAY.format(new Date(`${iso}T00:00:00`));

// The top of the scale is four whole, round steps (4, 8, 20, 40, 200…) so
// every tick label is an exact number and none gets skipped.
function niceMax(value) {
  const raw = Math.max(1, value / 4);
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * power).find((s) => s >= raw);
  return Math.max(1, Math.round(step)) * 4;
}

/**
 * A small line chart (AdminOverview.html). `lines`: [{ key, label, color,
 * dashed }]; `data`: [{ date, [key]: number }]. Hover or focus shows the
 * values for that day; a hidden table carries the same numbers for screen
 * readers.
 */
export default function LineChart({ title, lines, data, height = 240, labelOf = label, max = null, unit = "" }) {
  const box = useRef(null);
  const [width, setWidth] = useState(600);
  const [hover, setHover] = useState(null);

  useEffect(() => {
    if (!box.current) return undefined;
    const watch = new ResizeObserver(([entry]) => setWidth(Math.max(260, entry.contentRect.width)));
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);

  const pad = { left: 40, right: 12, top: 10, bottom: 26 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const top = max ?? niceMax(Math.max(1, ...data.flatMap((d) => lines.map((l) => d[l.key] ?? 0))));
  const x = (i) => pad.left + (data.length < 2 ? innerW / 2 : (i / (data.length - 1)) * innerW);
  const y = (v) => pad.top + innerH - (v / top) * innerH;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(top * f));
  const every = Math.max(1, Math.ceil(data.length / (width < 500 ? 3 : width < 800 ? 6 : 10)));

  function move(event) {
    const rect = event.currentTarget.getBoundingClientRect();
    const px = ((event.clientX - rect.left) / rect.width) * width;
    const i = Math.round(((px - pad.left) / innerW) * (data.length - 1));
    setHover(Math.min(data.length - 1, Math.max(0, i)));
  }

  const shown = hover ?? null;
  return (
    <div className="flex flex-col gap-3">
      {lines.length > 1 && (
        <ul className="m-0 flex list-none flex-wrap gap-4 p-0 text-xs text-ink-2">
          {lines.map((l) => (
            <li key={l.key} className="flex items-center gap-1.5">
              <svg width="16" height="4" aria-hidden="true">
                <line x1="0" y1="2" x2="16" y2="2" stroke={l.color} strokeWidth="3" strokeDasharray={l.dashed ? "4 3" : undefined} strokeLinecap="round" />
              </svg>
              {l.label}
            </li>
          ))}
        </ul>
      )}
      <div ref={box} className="relative">
        <svg
          width="100%"
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={title}
          tabIndex={0}
          onMouseMove={move}
          onMouseLeave={() => setHover(null)}
          onFocus={() => setHover(data.length - 1)}
          onBlur={() => setHover(null)}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") setHover((h) => Math.max(0, (h ?? data.length - 1) - 1));
            if (e.key === "ArrowRight") setHover((h) => Math.min(data.length - 1, (h ?? 0) + 1));
          }}
          className="block outline-none focus-visible:ring-2 focus-visible:ring-coral"
        >
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.left} x2={width - pad.right} y1={y(t)} y2={y(t)} stroke="#EFE6DC" strokeWidth="1" />
              <text x={pad.left - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#6B6776">
                {t.toLocaleString()}
              </text>
            </g>
          ))}
          {data.map((d, i) =>
            (i % every === 0 && data.length - 1 - i >= Math.ceil(every / 2)) || i === 0 || i === data.length - 1 ? (
              <text key={d.date} x={x(i)} y={height - 6} textAnchor={i === 0 ? "start" : i === data.length - 1 ? "end" : "middle"} fontSize="11" fill="#6B6776">
                {labelOf(d.date)}
              </text>
            ) : null
          )}
          {lines.map((l) => (
            <polyline
              key={l.key}
              fill="none"
              stroke={l.color}
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
              strokeDasharray={l.dashed ? "5 4" : undefined}
              points={data.map((d, i) => `${x(i)},${y(d[l.key] ?? 0)}`).join(" ")}
            />
          ))}
          {lines
            .filter((l) => !l.dashed)
            .map((l) => (
              <circle key={l.key} cx={x(data.length - 1)} cy={y(data.at(-1)?.[l.key] ?? 0)} r="4" fill={l.color} stroke="#fff" strokeWidth="2" />
            ))}
          {shown !== null && (
            <g>
              <line x1={x(shown)} x2={x(shown)} y1={pad.top} y2={pad.top + innerH} stroke="#14213D" strokeOpacity="0.25" />
              {lines.map((l) => (
                <circle key={l.key} cx={x(shown)} cy={y(data[shown][l.key] ?? 0)} r="4" fill={l.color} stroke="#fff" strokeWidth="2" />
              ))}
            </g>
          )}
        </svg>
        {shown !== null && (
          <div
            className="pointer-events-none absolute top-0 z-10 rounded-xl bg-navy px-3 py-2 text-xs text-cream shadow-card"
            style={{ left: Math.min(Math.max(x(shown) - 70, 0), width - 150) }}
            aria-hidden="true"
          >
            <div className="font-semibold">{labelOf(data[shown].date)}</div>
            {lines.map((l) => (
              <div key={l.key} className="flex justify-between gap-3">
                <span className="text-cream/80">{l.label}</span>
                <span className="font-semibold">
                  {(data[shown][l.key] ?? 0).toLocaleString()}
                  {unit}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
      <table className="sr-only">
        <caption>{title}</caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            {lines.map((l) => (
              <th key={l.key} scope="col">
                {l.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.map((d) => (
            <tr key={d.date}>
              <th scope="row">{labelOf(d.date)}</th>
              {lines.map((l) => (
                <td key={l.key}>
                  {d[l.key] ?? 0}
                  {unit}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
