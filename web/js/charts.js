// Hand-made SVG charts: no libraries, crisp at any size, themed with CSS vars.
import { raw } from './util.js';

const safeColor = (c) => (/^#[0-9a-f]{3,8}$/i.test(c) || /^var\(--[\w-]+\)$/.test(c) ? c : 'var(--accent)');

/**
 * The mark: an "h" whose arch is a doorway, with the sun coming up behind it.
 * Keep in sync with web/icons/favicon.svg and tools/iconsgen.
 */
export function logoSVG(size = 28) {
  const line = 'fill="none" stroke="#FFF6E9" stroke-width="4.6" stroke-linecap="round" pathLength="1"';
  return `<svg viewBox="0 0 32 32" width="${size}" height="${size}" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#E8512F"/>`
    + `<path class="lm" d="M9.2 6.5V25.5" ${line}/><path class="lm late" d="M9.2 25.5V19.2a6.8 6.8 0 0 1 13.6 0V25.5" ${line}/><circle class="lsun" cx="22.4" cy="7.6" r="2.9" fill="#FFC24B"/></svg>`;
}

/**
 * The day as nested arches, one per habit, outermost first.
 * items: [{color, v: 0 | 0.5 | 1, pop}]; 0.5 (two-minute version) draws half an arch.
 */
export function arches(items) {
  const n = items.length;
  const outer = 98, inner = 16;
  const pitch = Math.min(27, (outer - inner) / n);
  const w = pitch * 0.8;
  let s = '';
  items.forEach(({ color, v, pop }, i) => {
    const r = +(outer - w / 2 - i * pitch).toFixed(2);
    const base = +(170 - w / 2).toFixed(2);
    const d = `M${+(100 - r).toFixed(2)} ${base}V100a${r} ${r} 0 0 1 ${2 * r} 0V${base}`;
    const attr = `d="${d}" fill="none" stroke-width="${w.toFixed(2)}" stroke-linecap="round"`;
    s += `<path class="ar-bg" ${attr}/>`;
    if (v) s += `<path class="ar${pop ? ' pop' : ''}" ${attr} pathLength="100" stroke="${safeColor(color)}" stroke-dasharray="${v < 1 ? 50 : 100} 200"/>`;
  });
  return raw(`<svg class="arches" viewBox="0 0 200 172" aria-hidden="true">${s}</svg>`);
}

/** Solid arch, used behind numbers (perfect days, total votes). */
export function arch() {
  return raw('<svg class="arch" viewBox="0 0 100 100" aria-hidden="true"><path d="M8 88V46a42 42 0 0 1 84 0V88a10 10 0 0 1-10 10H18A10 10 0 0 1 8 88Z"/></svg>');
}

/** Circular progress ring. */
export function ring(pct, { size = 120, stroke = 12, color = 'var(--ink)', track = 'var(--track)', label = '', sub = '' } = {}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const off = c * (1 - Math.max(0, Math.min(1, pct)));
  return raw(`<svg class="ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="${Math.round(pct * 100)}%">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${track}" stroke-width="${stroke}"/>
    <circle class="ring-val" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round"
      stroke-dasharray="${c}" stroke-dashoffset="${off}" style="--c:${c}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
    ${label ? `<text x="50%" y="${sub ? '47%' : '50%'}" text-anchor="middle" dominant-baseline="middle" class="ring-label" font-size="${size / 4.4}">${label}</text>` : ''}
    ${sub ? `<text x="50%" y="66%" text-anchor="middle" dominant-baseline="middle" class="ring-sub" font-size="${size / 10}">${sub}</text>` : ''}
  </svg>`);
}

/**
 * Calendar heatmap. cells: [{key, v: 0..1 | null, title}] ordered by day,
 * starting on the week start. Columns are weeks.
 */
export function heatmap(cells, { color = 'var(--accent)', cell = 13, gap = 3, monthLabels = [] } = {}) {
  color = safeColor(color);
  const weeks = Math.ceil(cells.length / 7);
  const top = monthLabels.length ? 16 : 0;
  const w = weeks * (cell + gap);
  const h = top + 7 * (cell + gap);
  let s = `<svg class="heatmap" viewBox="0 0 ${w} ${h}" width="100%" preserveAspectRatio="xMinYMin meet" role="img">`;
  for (const m of monthLabels) s += `<text x="${m.col * (cell + gap)}" y="10" class="hm-month">${m.label}</text>`;
  cells.forEach((c, i) => {
    const x = Math.floor(i / 7) * (cell + gap);
    const y = top + (i % 7) * (cell + gap);
    let fill = 'var(--track)', op = 1, extra = '';
    if (c.v === 'skip') { fill = 'transparent'; extra = ' stroke="var(--line2)" stroke-width="1"'; }
    else if (c.v === 'off' || c.v === undefined) { fill = 'var(--track)'; op = 0.45; }
    else if (c.v === 'future') { fill = 'transparent'; }
    else if (typeof c.v === 'number' && c.v > 0) { fill = color; op = 0.25 + 0.75 * c.v; }
    if (c.today) extra = ` stroke="var(--accent)" stroke-width="1.5"`;
    s += `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="3.5" fill="${fill}" fill-opacity="${op}"${extra}><title>${c.title || c.key}</title></rect>`;
  });
  return raw(s + '</svg>');
}

function pathFrom(points) {
  if (!points.length) return '';
  let d = `M${points[0][0].toFixed(1)},${points[0][1].toFixed(1)}`;
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1];
    const [x1, y1] = points[i];
    const cx = (x0 + x1) / 2;
    d += ` C${cx.toFixed(1)},${y0.toFixed(1)} ${cx.toFixed(1)},${y1.toFixed(1)} ${x1.toFixed(1)},${y1.toFixed(1)}`;
  }
  return d;
}

/**
 * The compounding chart: your actual curve against the +1%/day and -1%/day
 * trajectories. series: [{v}], one per day.
 */
export function compoundChart(series, { width = 640, height = 240, labels = {} } = {}) {
  const n = Math.max(series.length, 30);
  const pad = { l: 8, r: 8, t: 18, b: 22 };
  const W = width - pad.l - pad.r, H = height - pad.t - pad.b;
  const best = Math.pow(1.01, n - 1);
  const worst = Math.pow(0.99, n - 1);
  const maxV = Math.max(best, ...series.map((p) => p.v));
  const minV = Math.min(worst, ...series.map((p) => p.v));
  const X = (i) => pad.l + (i / (n - 1)) * W;
  const Y = (v) => pad.t + H - ((v - minV) / (maxV - minV || 1)) * H;
  const curve = (f) => pathFrom(Array.from({ length: 40 }, (_, j) => { const i = (j / 39) * (n - 1); return [X(i), Y(f(i))]; }));
  const pts = series.map((p, i) => [X(i), Y(p.v)]);
  const line = pathFrom(pts);
  const last = pts[pts.length - 1] || [X(0), Y(1)];
  const area = line ? `${line} L${last[0].toFixed(1)},${(pad.t + H).toFixed(1)} L${X(0).toFixed(1)},${(pad.t + H).toFixed(1)} Z` : '';
  return raw(`<svg class="chart compound" viewBox="0 0 ${width} ${height}" width="100%" role="img">
    <line x1="${pad.l}" x2="${width - pad.r}" y1="${Y(1)}" y2="${Y(1)}" class="baseline"/>
    <path d="${curve((i) => Math.pow(1.01, i))}" class="ideal up"/>
    <path d="${curve((i) => Math.pow(0.99, i))}" class="ideal down"/>
    <text x="${width - pad.r}" y="${Y(best) - 6}" text-anchor="end" class="chart-note up">${labels.up || '+1%'}</text>
    <text x="${width - pad.r}" y="${Math.min(height - 4, Y(worst) + 14)}" text-anchor="end" class="chart-note down">${labels.down || '-1%'}</text>
    ${area ? `<path d="${area}" class="area"/>` : ''}
    ${line ? `<path d="${line}" class="actual draw"/>` : ''}
    <circle cx="${last[0]}" cy="${last[1]}" r="5.5" class="dot"/>
  </svg>`);
}

/** Vertical bars, values 0..1 or null. */
export function bars(values, labels, { width = 320, height = 140, highlight = -1 } = {}) {
  const n = values.length;
  const gap = 10;
  const bw = (width - gap * (n - 1)) / n;
  const H = height - 22;
  let s = `<svg class="chart bars" viewBox="0 0 ${width} ${height}" width="100%" role="img">`;
  values.forEach((v, i) => {
    const x = i * (bw + gap);
    const h = v === null ? 0 : Math.max(4, v * H);
    s += `<rect x="${x}" y="${H - (v === null ? 4 : h)}" width="${bw}" height="${v === null ? 4 : h}" rx="7" class="bar ${i === highlight ? 'hi' : ''} ${v === null ? 'empty' : ''}" style="--d:${i * 50}ms"><title>${v === null ? '–' : Math.round(v * 100) + '%'}</title></rect>`;
    s += `<text x="${x + bw / 2}" y="${height - 4}" text-anchor="middle" class="bar-label">${labels[i]}</text>`;
  });
  return raw(s + '</svg>');
}

/**
 * The habit line: automaticity grows with repetitions, not time.
 * Shows where you are on the curve.
 */
export function habitLine(repCount, { width = 320, height = 130, threshold = 66, label = '' } = {}) {
  const maxR = Math.max(threshold * 1.6, repCount * 1.1);
  const pad = { l: 6, r: 6, t: 14, b: 18 };
  const W = width - pad.l - pad.r, H = height - pad.t - pad.b;
  const f = (r) => 1 - Math.exp(-r / (threshold / 3));
  const X = (r) => pad.l + (r / maxR) * W;
  const Y = (v) => pad.t + H - v * H;
  const pts = Array.from({ length: 50 }, (_, j) => { const r = (j / 49) * maxR; return [X(r), Y(f(r))]; });
  const me = [X(repCount), Y(f(repCount))];
  const done = pts.filter(([x]) => x <= me[0]);
  done.push(me);
  return raw(`<svg class="chart habitline" viewBox="0 0 ${width} ${height}" width="100%" role="img">
    <line x1="${X(threshold)}" x2="${X(threshold)}" y1="${pad.t}" y2="${pad.t + H}" class="threshold"/>
    <text x="${X(threshold) + 4}" y="${pad.t + 10}" class="chart-note">${label}</text>
    <path d="${pathFrom(pts)}" class="ideal"/>
    <path d="${pathFrom(done)}" class="actual draw"/>
    <circle cx="${me[0]}" cy="${me[1]}" r="5" class="dot"/>
  </svg>`);
}

/** The plateau of latent potential, for the learn/insights screens. */
export function plateauChart({ width = 320, height = 150, labels = {} } = {}) {
  const pad = 12;
  const W = width - pad * 2, H = height - pad * 2;
  const exp = Array.from({ length: 50 }, (_, j) => { const x = j / 49; return [pad + x * W, pad + H - Math.pow(x, 3.2) * H]; });
  const lin = [[pad, pad + H], [pad + W, pad + H * 0.15]];
  return raw(`<svg class="chart plateau" viewBox="0 0 ${width} ${height}" width="100%" role="img">
    <path d="M${lin[0]} L${lin[1]}" class="ideal"/>
    <path d="${pathFrom(exp)}" class="actual draw"/>
    <text x="${pad + W * 0.42}" y="${pad + H * 0.62}" class="chart-note" text-anchor="middle">${labels.valley || ''}</text>
    <text x="${pad + W - 4}" y="${pad + 12}" class="chart-note" text-anchor="end">${labels.results || ''}</text>
    <text x="${pad + W - 4}" y="${pad + H * 0.15 + 18}" class="chart-note muted" text-anchor="end">${labels.expect || ''}</text>
  </svg>`);
}

export function sparkDots(results) {
  return raw(`<span class="dots">${results.map((r) => `<i class="d ${r}"></i>`).join('')}</span>`);
}
