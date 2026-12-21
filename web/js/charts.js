// Hand-made SVG charts: no libraries, crisp at any size, themed with CSS vars.
import { raw } from './util.js';

let gid = 0;

/** Circular progress ring. */
export function ring(pct, { size = 120, stroke = 12, color = 'url(#g-accent)', track = 'var(--track)', label = '', sub = '' } = {}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const off = c * (1 - Math.max(0, Math.min(1, pct)));
  const id = `rg${++gid}`;
  return raw(`<svg class="ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="${Math.round(pct * 100)}%">
    <defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="var(--accent)"/><stop offset="1" stop-color="var(--accent2)"/></linearGradient></defs>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${track}" stroke-width="${stroke}"/>
    <circle class="ring-val" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color === 'url(#g-accent)' ? `url(#${id})` : color}" stroke-width="${stroke}" stroke-linecap="round"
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
    if (c.v === 'skip') { fill = 'var(--muted)'; op = 0.25; }
    else if (c.v === 'off' || c.v === undefined) { fill = 'var(--track)'; op = 0.45; }
    else if (c.v === 'future') { fill = 'transparent'; }
    else if (typeof c.v === 'number' && c.v > 0) { fill = color; op = 0.25 + 0.75 * c.v; }
    if (c.today) extra = ` stroke="var(--text)" stroke-width="1.5"`;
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
  const id = ++gid;
  return raw(`<svg class="chart compound" viewBox="0 0 ${width} ${height}" width="100%" role="img">
    <defs>
      <linearGradient id="cl${id}" x1="0" x2="1"><stop offset="0" stop-color="var(--accent)"/><stop offset="1" stop-color="var(--accent2)"/></linearGradient>
      <linearGradient id="ca${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--accent)" stop-opacity=".35"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></linearGradient>
    </defs>
    <line x1="${pad.l}" x2="${width - pad.r}" y1="${Y(1)}" y2="${Y(1)}" class="baseline"/>
    <path d="${curve((i) => Math.pow(1.01, i))}" class="ideal up"/>
    <path d="${curve((i) => Math.pow(0.99, i))}" class="ideal down"/>
    <text x="${width - pad.r}" y="${Y(best) - 6}" text-anchor="end" class="chart-note up">${labels.up || '+1%'}</text>
    <text x="${width - pad.r}" y="${Math.min(height - 4, Y(worst) + 14)}" text-anchor="end" class="chart-note down">${labels.down || '-1%'}</text>
    ${area ? `<path d="${area}" fill="url(#ca${id})" class="area"/>` : ''}
    ${line ? `<path d="${line}" stroke="url(#cl${id})" class="actual draw"/>` : ''}
    <circle cx="${last[0]}" cy="${last[1]}" r="5.5" class="dot"/>
    <circle cx="${last[0]}" cy="${last[1]}" r="11" class="dot-pulse"/>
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
  const id = ++gid;
  const me = [X(repCount), Y(f(repCount))];
  const done = pts.filter(([x]) => x <= me[0]);
  done.push(me);
  return raw(`<svg class="chart habitline" viewBox="0 0 ${width} ${height}" width="100%" role="img">
    <defs><linearGradient id="hl${id}" x1="0" x2="1"><stop offset="0" stop-color="var(--accent)"/><stop offset="1" stop-color="var(--accent2)"/></linearGradient></defs>
    <line x1="${X(threshold)}" x2="${X(threshold)}" y1="${pad.t}" y2="${pad.t + H}" class="threshold"/>
    <text x="${X(threshold) + 4}" y="${pad.t + 10}" class="chart-note">${label}</text>
    <path d="${pathFrom(pts)}" class="ideal"/>
    <path d="${pathFrom(done)}" stroke="url(#hl${id})" class="actual draw"/>
    <circle cx="${me[0]}" cy="${me[1]}" r="5" class="dot"/>
  </svg>`);
}

/** The plateau of latent potential, for the learn/insights screens. */
export function plateauChart({ width = 320, height = 150, labels = {} } = {}) {
  const pad = 12;
  const W = width - pad * 2, H = height - pad * 2;
  const exp = Array.from({ length: 50 }, (_, j) => { const x = j / 49; return [pad + x * W, pad + H - Math.pow(x, 3.2) * H]; });
  const lin = [[pad, pad + H], [pad + W, pad + H * 0.15]];
  const id = ++gid;
  return raw(`<svg class="chart plateau" viewBox="0 0 ${width} ${height}" width="100%" role="img">
    <defs><linearGradient id="pl${id}" x1="0" x2="1"><stop offset="0" stop-color="var(--accent)"/><stop offset="1" stop-color="var(--accent2)"/></linearGradient></defs>
    <path d="M${lin[0]} L${lin[1]}" class="ideal"/>
    <path d="${pathFrom(exp)}" stroke="url(#pl${id})" class="actual draw"/>
    <text x="${pad + W * 0.42}" y="${pad + H * 0.62}" class="chart-note" text-anchor="middle">${labels.valley || ''}</text>
    <text x="${pad + W - 4}" y="${pad + 12}" class="chart-note" text-anchor="end">${labels.results || ''}</text>
    <text x="${pad + W - 4}" y="${pad + H * 0.15 + 18}" class="chart-note muted" text-anchor="end">${labels.expect || ''}</text>
  </svg>`);
}

export function sparkDots(results) {
  return raw(`<span class="dots">${results.map((r) => `<i class="d ${r}"></i>`).join('')}</span>`);
}
