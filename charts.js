// Gráficos SVG simples (série única), com tooltip ao tocar/passar o dedo.
const W = 340, H = 170, PAD = { l: 40, r: 12, t: 12, b: 26 };

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function scaleY(values, extra = []) {
  const all = [...values, ...extra].filter((v) => Number.isFinite(v));
  let min = Math.min(...all), max = Math.max(...all);
  if (min === max) { min -= 1; max += 1; }
  const span = max - min;
  min -= span * 0.1; max += span * 0.1;
  const y = (v) => PAD.t + (1 - (v - min) / (max - min)) * (H - PAD.t - PAD.b);
  return { y, min, max };
}

function axes(min, max, fmt, xLabels) {
  const ticks = [min + (max - min) * 0.1, (min + max) / 2, max - (max - min) * 0.1];
  const yPos = (v) => PAD.t + (1 - (v - min) / (max - min)) * (H - PAD.t - PAD.b);
  let s = '';
  for (const t of ticks) {
    s += `<line x1="${PAD.l}" x2="${W - PAD.r}" y1="${yPos(t)}" y2="${yPos(t)}" class="grid"/>`;
    s += `<text x="${PAD.l - 6}" y="${yPos(t) + 4}" text-anchor="end" class="ax">${esc(fmt(t))}</text>`;
  }
  for (const [x, label, anchor] of xLabels) {
    s += `<text x="${x}" y="${H - 8}" text-anchor="${anchor}" class="ax">${esc(label)}</text>`;
  }
  return s;
}

/**
 * points: [{label, value, detail?}]
 * Retorna {html, bind(el)} — chame bind() após inserir o HTML no DOM.
 */
export function lineChart(points, { unit = '', fmt = (v) => v.toFixed(1), ariaLabel = 'Gráfico' } = {}) {
  if (points.length === 0) return { html: '<p class="muted">Sem dados ainda.</p>', bind() {} };
  const vals = points.map((p) => p.value);
  const { y, min, max } = scaleY(vals);
  const innerW = W - PAD.l - PAD.r;
  const x = (i) => PAD.l + (points.length === 1 ? innerW / 2 : (i / (points.length - 1)) * innerW);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  const xl = [[x(0), points[0].label, points.length === 1 ? 'middle' : 'start']];
  if (points.length > 1) xl.push([x(points.length - 1), points.at(-1).label, 'end']);
  const marks = points.length <= 40
    ? points.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.value)}" r="4" class="dot"/>`).join('')
    : '';
  const html = `
    <svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(ariaLabel)}">
      ${axes(min, max, fmt, xl)}
      <path d="${d}" class="line"/>
      ${marks}
      <line class="cross" y1="${PAD.t}" y2="${H - PAD.b}" x1="0" x2="0" visibility="hidden"/>
      <circle class="hl" r="6" visibility="hidden"/>
      <rect class="hit" x="${PAD.l - 10}" y="0" width="${innerW + 20}" height="${H}"/>
    </svg>`;
  return {
    html,
    bind(root) {
      const svg = root.querySelector('svg.chart');
      if (!svg) return;
      const cross = svg.querySelector('.cross'), hl = svg.querySelector('.hl');
      hover(svg, (svgX) => {
        let best = 0;
        points.forEach((_, i) => { if (Math.abs(x(i) - svgX) < Math.abs(x(best) - svgX)) best = i; });
        const p = points[best];
        cross.setAttribute('x1', x(best)); cross.setAttribute('x2', x(best));
        cross.setAttribute('visibility', 'visible');
        hl.setAttribute('cx', x(best)); hl.setAttribute('cy', y(p.value));
        hl.setAttribute('visibility', 'visible');
        return `<b>${esc(p.label)}</b><br>${esc(fmt(p.value))}${unit}${p.detail ? '<br>' + esc(p.detail) : ''}`;
      }, () => { cross.setAttribute('visibility', 'hidden'); hl.setAttribute('visibility', 'hidden'); });
    },
  };
}

/** Barras com linha de meta opcional (mesma escala — um único eixo).
 *  Cada ponto pode ter `cls` (classe da barra: ok/under/over) e `detail` (texto extra no tooltip). */
export function barChart(points, { target, unit = '', fmt = (v) => Math.round(v), ariaLabel = 'Gráfico' } = {}) {
  if (points.length === 0) return { html: '<p class="muted">Sem dados ainda.</p>', bind() {} };
  const vals = points.map((p) => p.value);
  const maxV = Math.max(...vals, target || 0) * 1.1 || 1;
  const y = (v) => PAD.t + (1 - v / maxV) * (H - PAD.t - PAD.b);
  const innerW = W - PAD.l - PAD.r;
  const slot = innerW / points.length;
  const bw = Math.max(4, slot - 2); // 2px de espaço entre barras
  const base = H - PAD.b;
  const bars = points.map((p, i) => {
    const x0 = PAD.l + i * slot + 1, top = y(p.value), h = base - top;
    if (h <= 0) return '';
    const r = Math.min(4, h, bw / 2);
    const cls = p.cls ? ' ' + p.cls : (target && p.value > target * 1.1 ? ' over' : '');
    const d = `M${x0},${base} V${top + r} Q${x0},${top} ${x0 + r},${top} H${x0 + bw - r} Q${x0 + bw},${top} ${x0 + bw},${top + r} V${base} Z`;
    // Listras nas barras "abaixo da meta": não depende só da cor (daltonismo/impressão).
    return `<path class="bar${cls}" d="${d}"/>${p.cls === 'under' ? `<path class="hatch" d="${d}" fill="url(#bar-hatch)"/>` : ''}`;
  }).join('');
  const xl = [[PAD.l, points[0].label, 'start']];
  if (points.length > 1) xl.push([W - PAD.r, points.at(-1).label, 'end']);
  const tLine = target
    ? `<line x1="${PAD.l}" x2="${W - PAD.r}" y1="${y(target)}" y2="${y(target)}" class="target"/>
       <text x="${W - PAD.r}" y="${y(target) - 4}" text-anchor="end" class="ax">meta ${esc(fmt(target))}</text>`
    : '';
  const html = `
    <svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(ariaLabel)}">
      <defs><pattern id="bar-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <line x1="0" y1="0" x2="0" y2="6" class="hatch-line"/></pattern></defs>
      ${axes(0, maxV, fmt, xl)}
      <line x1="${PAD.l}" x2="${W - PAD.r}" y1="${base}" y2="${base}" class="baseline"/>
      ${bars}${tLine}
      <rect class="hit" x="${PAD.l}" y="0" width="${innerW}" height="${H}"/>
    </svg>`;
  return {
    html,
    bind(root) {
      const svg = root.querySelector('svg.chart');
      if (!svg) return;
      const els = [...svg.querySelectorAll('.bar')];
      hover(svg, (svgX) => {
        const i = Math.min(points.length - 1, Math.max(0, Math.floor((svgX - PAD.l) / slot)));
        els.forEach((e) => e.classList.remove('active'));
        const p = points[i];
        const idx = points.slice(0, i + 1).filter((q) => base - y(q.value) > 0).length - 1;
        if (base - y(p.value) > 0 && els[idx]) els[idx].classList.add('active');
        return `<b>${esc(p.label)}</b><br>${esc(fmt(p.value))}${unit}${target ? ` / meta ${esc(fmt(target))}${unit}` : ''}${p.detail ? '<br>' + esc(p.detail) : ''}`;
      }, () => els.forEach((e) => e.classList.remove('active')));
    },
  };
}

function hover(svg, onMove, onLeave) {
  const tip = document.getElementById('tip');
  const move = (ev) => {
    const r = svg.getBoundingClientRect();
    const svgX = ((ev.clientX - r.left) / r.width) * W;
    tip.innerHTML = onMove(svgX);
    tip.hidden = false;
    const tw = tip.offsetWidth;
    tip.style.left = Math.min(window.innerWidth - tw - 8, Math.max(8, ev.clientX - tw / 2)) + 'px';
    tip.style.top = (r.top + window.scrollY - tip.offsetHeight - 8) + 'px';
  };
  const leave = () => { tip.hidden = true; onLeave(); };
  svg.addEventListener('pointermove', move);
  svg.addEventListener('pointerdown', move);
  svg.addEventListener('pointerleave', leave);
}

export function dataTable(headers, rows) {
  if (!rows.length) return '';
  return `<details class="table-view"><summary>Ver dados em tabela</summary>
    <table><thead><tr>${headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></details>`;
}
