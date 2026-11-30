(function () {
  'use strict';
  const D = window.PARCELS_DATA;
  const W = D.W, H = D.H, ORIGIN_X = D.ORIGIN_X, ORIGIN_Y_MAX = D.ORIGIN_Y_MAX, parcels = D.parcels;
  const COLORS = { 'גד"ש': '#d9b44a', 'מטעים': '#5f9e6e', 'ירקות': '#e07b39', 'שונות': '#8b7fb8', 'לא מעובד': '#a8a4a6' };
  const BRANCH_LABEL = { 'גד"ש': 'גידולי שדה', 'מטעים': 'מטעים', 'ירקות': 'ירקות', 'שונות': 'שונות', 'לא מעובד': 'לא מעובד' };
  const PAD = 150;
  const FULL = { x: -PAD, y: -PAD, w: W + 2 * PAD, h: H + 2 * PAD };
  const MAXM = 20037508.342789244;
  const WORLD = 2 * MAXM;
  const tileUrl = (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;

  function tilesFor(view) {
    const z = Math.min(19, Math.max(3, Math.ceil(Math.log2((WORLD * 6) / view.w))));
    const S = WORLD / Math.pow(2, z);
    const x0 = view.x + ORIGIN_X, x1 = x0 + view.w;
    const y1 = ORIGIN_Y_MAX - view.y, y0 = y1 - view.h;
    const tx0 = Math.floor((x0 + MAXM) / S), tx1 = Math.floor((x1 + MAXM) / S);
    const ty0 = Math.floor((MAXM - y1) / S), ty1 = Math.floor((MAXM - y0) / S);
    const out = [];
    for (let tx = tx0; tx <= tx1; tx++)
      for (let ty = ty0; ty <= ty1; ty++)
        out.push({ k: z + '/' + tx + '/' + ty, x: tx * S - MAXM - ORIGIN_X, y: ORIGIN_Y_MAX - MAXM + ty * S, s: S, url: tileUrl(z, tx, ty) });
    return out;
  }

  function bbox(d) {
    const nums = d.match(/-?\d+\.?\d*,-?\d+\.?\d*/g).map((s) => s.split(',').map(Number));
    const xs = nums.map((n) => n[0]), ys = nums.map((n) => n[1]);
    return { cx: (Math.min(...xs) + Math.max(...xs)) / 2, cy: (Math.min(...ys) + Math.max(...ys)) / 2 };
  }
  const fmt = (n) => n.toLocaleString('he-IL', { maximumFractionDigits: 1 });
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  let view = { ...FULL };
  let sel = null;
  let hidden = [];
  let drag = null;
  const centers = parcels.map((p) => bbox(p.d));
  const total = parcels.reduce((s, p) => s + p.dunam, 0);
  const branches = Object.keys(COLORS).filter((b) => parcels.some((p) => p.branch === b));

  const svg = document.getElementById('map');
  const legend = document.getElementById('legend');
  const callout = document.getElementById('callout');
  const rows = document.getElementById('rows');

  function renderLegend() {
    legend.innerHTML = branches.map((b) => {
      const off = hidden.includes(b);
      return `<button type="button" class="hs-chip" data-branch="${esc(b)}" data-off="${off}"><i style="background:${COLORS[b]}"></i>${esc(BRANCH_LABEL[b])} (${parcels.filter((p) => p.branch === b).length})</button>`;
    }).join('');
  }

  function renderMap() {
    const fs = view.w / 110;
    const halo = `paint-order:stroke;stroke:rgba(0,0,0,0.8);stroke-width:${fs / 4};stroke-linejoin:round`;
    let s = '';
    for (const t of tilesFor(view))
      s += `<image href="${t.url}" x="${t.x}" y="${t.y}" width="${t.s}" height="${t.s}" preserveAspectRatio="none"/>`;
    for (const p of parcels) {
      if (hidden.includes(p.branch)) continue;
      const isSel = sel === p.n;
      s += `<path data-n="${p.n}" d="${p.d}" fill="${COLORS[p.branch] || '#999'}" fill-opacity="${isSel ? 0.55 : 0.35}" stroke="${isSel ? '#ffd60a' : '#ffffff'}" stroke-opacity="${isSel ? 1 : 0.9}" stroke-width="${isSel ? view.w / 220 : view.w / 600}" stroke-linejoin="round" style="cursor:pointer"/>`;
    }
    for (const p of parcels) {
      if (hidden.includes(p.branch)) continue;
      if (!(p.dunam >= 80 * (view.w / FULL.w) || sel === p.n)) continue;
      const c = centers[p.n - 1];
      s += `<text x="${c.cx}" y="${c.cy}" font-size="${fs}" text-anchor="middle" dominant-baseline="central" fill="#ffffff" pointer-events="none" style="font-weight:700;${halo}">${p.n}</text>`;
    }
    s += `<g transform="translate(${view.x + view.w * 0.04} ${view.y + view.h * 0.96})" pointer-events="none">
      <line x1="0" y1="0" x2="1000" y2="0" stroke="rgba(0,0,0,0.8)" stroke-width="${view.w / 180}"/>
      <line x1="0" y1="0" x2="1000" y2="0" stroke="#ffffff" stroke-width="${view.w / 400}"/>
      <text x="0" y="${-view.w / 120}" font-size="${fs * 0.8}" fill="#ffffff" style="${halo}">1 ק"מ</text></g>`;
    svg.setAttribute('viewBox', `${view.x} ${view.y} ${view.w} ${view.h}`);
    svg.innerHTML = s;
  }

  function renderCallout() {
    const p = parcels.find((x) => x.n === sel);
    if (!p) { callout.innerHTML = ''; callout.hidden = true; return; }
    callout.hidden = false;
    const items = [
      ['ענף', p.branch],
      ['שטח', `${fmt(p.dunam)} דונם`],
      ['השקיה', p.water || 'לא צוין'],
      ['כיסוי', p.cover || 'לא צוין'],
      ['סוג חלקה', p.ptype || 'לא צוין'],
      ['שנת נטיעה', p.year ? String(p.year) : 'לא צוין'],
      ['עדכון אחרון', p.upd ? new Date(p.upd).toLocaleDateString('he-IL') : 'לא צוין'],
      ['מזהה חלקה', String(p.id)],
    ];
    callout.innerHTML = `<h2>חלקה ${p.n}: ${esc(p.crop)}</h2><dl>${items.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`;
  }

  function renderRows() {
    rows.innerHTML = parcels.map((p) =>
      `<tr data-n="${p.n}"><td class="num">${p.n}</td><td>${esc(p.crop)}</td><td>${esc(p.branch)}${p.water ? ' · ' + esc(p.water) : ''}</td><td class="area">${fmt(p.dunam)} דונם</td></tr>`).join('');
  }

  function render() { renderLegend(); renderMap(); renderCallout(); }

  function zoom(f, cx, cy) {
    cx = cx === undefined ? view.x + view.w / 2 : cx;
    cy = cy === undefined ? view.y + view.h / 2 : cy;
    const w = Math.min(Math.max(view.w * f, 150), FULL.w), h = w * (FULL.h / FULL.w);
    view = { x: cx - ((cx - view.x) / view.w) * w, y: cy - ((cy - view.y) / view.h) * w, w, h };
    renderMap();
  }

  function pick(n) { if (!drag || !drag.moved) { sel = sel === n ? null : n; renderMap(); renderCallout(); } }

  svg.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, moved: false }; svg.setPointerCapture(e.pointerId); });
  svg.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    drag.moved = true; drag.x = e.clientX; drag.y = e.clientY;
    const r = svg.getBoundingClientRect();
    view = { ...view, x: view.x - (dx / r.width) * view.w, y: view.y - (dy / r.width) * view.w };
    renderMap();
  });
  const endDrag = () => { setTimeout(() => { drag = null; }, 0); };
  svg.addEventListener('pointerup', endDrag);
  svg.addEventListener('pointerleave', endDrag);
  svg.addEventListener('click', (e) => { const t = e.target.closest('path[data-n]'); if (t) pick(Number(t.dataset.n)); });
  svg.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = svg.getBoundingClientRect();
    zoom(e.deltaY > 0 ? 1.15 : 0.87, view.x + ((e.clientX - r.left) / r.width) * view.w, view.y + ((e.clientY - r.top) / r.height) * view.h);
  }, { passive: false });

  legend.addEventListener('click', (e) => {
    const chip = e.target.closest('.hs-chip');
    if (!chip) return;
    const b = chip.dataset.branch;
    hidden = hidden.includes(b) ? hidden.filter((x) => x !== b) : hidden.concat(b);
    renderLegend(); renderMap();
  });

  rows.addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-n]');
    if (!tr) return;
    sel = Number(tr.dataset.n);
    renderMap(); renderCallout();
    callout.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });

  document.getElementById('zin').addEventListener('click', () => zoom(0.6));
  document.getElementById('zout').addEventListener('click', () => zoom(1.6));
  document.getElementById('zreset').addEventListener('click', () => { view = { ...FULL }; sel = null; renderMap(); renderCallout(); });

  document.getElementById('fact').textContent = `${parcels.length} חלקות, כ-${Math.round(total).toLocaleString('he-IL')} דונם`;
  renderLegend(); renderMap(); renderRows();
})();
