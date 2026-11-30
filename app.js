(function () {
  'use strict';
  const D = window.PARCELS_DATA;
  const W = D.W, H = D.H, ORIGIN_X = D.ORIGIN_X, ORIGIN_Y_MAX = D.ORIGIN_Y_MAX, parcels = D.parcels;
  const COLORS = { 'גד"ש': '#d9b44a', 'מטעים': '#5f9e6e', 'ירקות': '#e07b39', 'שונות': '#8b7fb8', 'לא מעובד': '#a8a4a6' };
  const BRANCH_LABEL = { 'גד"ש': 'גידולי שדה', 'מטעים': 'מטעים', 'ירקות': 'ירקות', 'שונות': 'שונות', 'לא מעובד': 'לא מעובד' };
  const BRANCHES = Object.keys(COLORS);
  const PAD = 150;
  const FULL = { x: -PAD, y: -PAD, w: W + 2 * PAD, h: H + 2 * PAD };
  const MAXM = 20037508.342789244;
  const WORLD = 2 * MAXM;
  const tileUrl = (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
  const LS_KEY = 'gadash-overrides-v1';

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

  // ---- user overrides (persist on this device) ----
  function loadOverrides() {
    try { return JSON.parse(localStorage.getItem(LS_KEY)) || {}; } catch (e) { return {}; }
  }
  function saveOverrides() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(overrides)); } catch (e) { /* storage full/blocked */ }
  }
  const overrides = loadOverrides(); // { [n]: {name?, crop?, branch?, history?: [{year, crop}]} }

  function getName(p) { const o = overrides[p.n]; return (o && o.name) || ''; }
  function getCrop(p) { const o = overrides[p.n]; return (o && o.crop) || p.crop; }
  function getBranch(p) { const o = overrides[p.n]; return (o && o.branch) || p.branch; }
  function getHistory(p) {
    const o = overrides[p.n];
    if (o && Array.isArray(o.history)) return o.history;
    return [{ year: new Date(p.upd || Date.now()).getFullYear(), crop: p.crop, src: 'משרד החקלאות' }];
  }
  function hasEdits() { return Object.keys(overrides).length > 0; }

  let view = { ...FULL };
  let sel = null;
  let hidden = [];
  let editing = false;
  let drag = null;
  const centers = parcels.map((p) => bbox(p.d));
  const total = parcels.reduce((s, p) => s + p.dunam, 0);
  const branches = BRANCHES.filter((b) => parcels.some((p) => p.branch === b));

  const svg = document.getElementById('map');
  const mapWrap = document.getElementById('mapwrap');
  const legend = document.getElementById('legend');
  const callout = document.getElementById('callout');
  const rows = document.getElementById('rows');

  function renderLegend() {
    legend.innerHTML = branches.map((b) => {
      const off = hidden.includes(b);
      return `<button type="button" class="hs-chip" data-branch="${esc(b)}" data-off="${off}"><i style="background:${COLORS[b]}"></i>${esc(BRANCH_LABEL[b])} (${parcels.filter((p) => getBranch(p) === b).length})</button>`;
    }).join('');
  }

  function renderMap() {
    const fs = view.w / 110;
    const halo = `paint-order:stroke;stroke:rgba(0,0,0,0.8);stroke-width:${fs / 4};stroke-linejoin:round`;
    let s = '';
    for (const t of tilesFor(view))
      s += `<image href="${t.url}" x="${t.x}" y="${t.y}" width="${t.s}" height="${t.s}" preserveAspectRatio="none"/>`;
    for (const p of parcels) {
      const br = getBranch(p);
      if (hidden.includes(br)) continue;
      const isSel = sel === p.n;
      s += `<path data-n="${p.n}" d="${p.d}" fill="${COLORS[br] || '#999'}" fill-opacity="${isSel ? 0.55 : 0.35}" stroke="${isSel ? '#ffd60a' : '#ffffff'}" stroke-opacity="${isSel ? 1 : 0.9}" stroke-width="${isSel ? view.w / 220 : view.w / 600}" stroke-linejoin="round" style="cursor:pointer"/>`;
    }
    for (const p of parcels) {
      if (hidden.includes(getBranch(p))) continue;
      if (!(p.dunam >= 80 * (view.w / FULL.w) || sel === p.n)) continue;
      const c = centers[p.n - 1];
      const nm = getName(p);
      s += `<text x="${c.cx}" y="${c.cy}" font-size="${fs}" text-anchor="middle" dominant-baseline="central" fill="#ffffff" pointer-events="none" style="font-weight:700;${halo}">${p.n}</text>`;
      if (nm && view.w < FULL.w * 0.5)
        s += `<text x="${c.cx}" y="${c.cy + fs * 1.15}" font-size="${fs * 0.85}" text-anchor="middle" dominant-baseline="central" fill="#ffffff" pointer-events="none" style="${halo}">${esc(nm)}</text>`;
    }
    s += `<g transform="translate(${view.x + view.w * 0.04} ${view.y + view.h * 0.96})" pointer-events="none">
      <line x1="0" y1="0" x2="1000" y2="0" stroke="rgba(0,0,0,0.8)" stroke-width="${view.w / 180}"/>
      <line x1="0" y1="0" x2="1000" y2="0" stroke="#ffffff" stroke-width="${view.w / 400}"/>
      <text x="0" y="${-view.w / 120}" font-size="${fs * 0.8}" fill="#ffffff" style="${halo}">1 ק"מ</text></g>`;
    svg.setAttribute('viewBox', `${view.x} ${view.y} ${view.w} ${view.h}`);
    svg.innerHTML = s;
  }

  // ---- parcel identity card ----
  function renderCallout() {
    const p = parcels.find((x) => x.n === sel);
    if (!p) { callout.innerHTML = ''; callout.hidden = true; editing = false; return; }
    callout.hidden = false;
    const nm = getName(p);
    const crop = getCrop(p);
    const br = getBranch(p);
    const hist = getHistory(p).slice().sort((a, b) => b.year - a.year);

    if (!editing) {
      const items = [
        ['ענף', BRANCH_LABEL[br] || br],
        ['שטח', `${fmt(p.dunam)} דונם`],
        ['השקיה', p.water || 'לא צוין'],
        ['כיסוי', p.cover || 'לא צוין'],
        ['סוג חלקה', p.ptype || 'לא צוין'],
        ['עונה', p.type || 'לא צוין'],
        ['שנת נטיעה', p.year ? String(p.year) : 'לא צוין'],
        ['מזהה חלקה', String(p.id)],
      ];
      callout.innerHTML = `
        <div class="id-head">
          <h2>חלקה ${p.n}${nm ? ` · ${esc(nm)}` : ''}</h2>
          <button type="button" class="btn" id="editBtn">✏️ עריכה</button>
        </div>
        <p class="id-crop">גידול נוכחי: <strong>${esc(crop)}</strong></p>
        <dl>${items.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
        <h3>היסטוריית גידולים</h3>
        <table class="hist"><tbody>${hist.map((h) => `<tr><td class="yr">${h.year}</td><td>${esc(h.crop)}</td><td class="src">${h.src ? esc(h.src) : ''}</td></tr>`).join('')}</tbody></table>
        <p class="hint">מקור שכבת המקור: משרד החקלאות, עדכון ${p.upd ? new Date(p.upd).toLocaleDateString('he-IL') : 'לא ידוע'}. נתונים שערכת נשמרים במכשיר הזה.</p>`;
      document.getElementById('editBtn').addEventListener('click', () => { editing = true; renderCallout(); });
    } else {
      const o = overrides[p.n] || {};
      const histRows = hist.map((h, i) => `
        <tr data-i="${i}">
          <td><input type="number" class="h-year" value="${h.year}" min="1990" max="2100"></td>
          <td><input type="text" class="h-crop" value="${esc(h.crop)}"></td>
          <td><button type="button" class="btn small danger h-del" data-i="${i}" title="מחיקה">✕</button></td>
        </tr>`).join('');
      callout.innerHTML = `
        <div class="id-head"><h2>עריכת חלקה ${p.n}</h2></div>
        <label class="fld">שם החלקה (אצלך)
          <input type="text" id="f-name" value="${esc(nm)}" placeholder="למשל: החלקה מעל הבריכה"></label>
        <label class="fld">גידול נוכחי
          <input type="text" id="f-crop" value="${esc(crop)}"></label>
        <label class="fld">ענף
          <select id="f-branch">${BRANCHES.map((b) => `<option value="${esc(b)}" ${b === br ? 'selected' : ''}>${esc(BRANCH_LABEL[b])}</option>`).join('')}</select></label>
        <h3>היסטוריית גידולים</h3>
        <table class="hist edit"><tbody id="histBody">${histRows}</tbody></table>
        <button type="button" class="btn small" id="histAdd">+ הוסף שנת גידול</button>
        <div class="edit-actions">
          <button type="button" class="btn primary" id="saveBtn">שמור</button>
          <button type="button" class="btn" id="cancelBtn">בטל</button>
        </div>`;
      const body = document.getElementById('histBody');
      document.getElementById('histAdd').addEventListener('click', () => {
        const tr = document.createElement('tr');
        tr.innerHTML = `<td><input type="number" class="h-year" value="${new Date().getFullYear()}" min="1990" max="2100"></td>
          <td><input type="text" class="h-crop" placeholder="גידול"></td>
          <td><button type="button" class="btn small danger h-del" title="מחיקה">✕</button></td>`;
        body.appendChild(tr);
      });
      body.addEventListener('click', (e) => { const b = e.target.closest('.h-del'); if (b) b.closest('tr').remove(); });
      document.getElementById('cancelBtn').addEventListener('click', () => { editing = false; renderCallout(); });
      document.getElementById('saveBtn').addEventListener('click', () => {
        const name = document.getElementById('f-name').value.trim();
        const cropV = document.getElementById('f-crop').value.trim();
        const branchV = document.getElementById('f-branch').value;
        const history = Array.from(body.querySelectorAll('tr')).map((tr) => ({
          year: Number(tr.querySelector('.h-year').value) || new Date().getFullYear(),
          crop: tr.querySelector('.h-crop').value.trim(),
        })).filter((h) => h.crop);
        const entry = {};
        if (name) entry.name = name;
        if (cropV && cropV !== p.crop) entry.crop = cropV;
        if (branchV !== p.branch) entry.branch = branchV;
        entry.history = history;
        if (Object.keys(entry).length) overrides[p.n] = entry; else delete overrides[p.n];
        saveOverrides();
        editing = false;
        renderLegend(); renderMap(); renderCallout(); renderRows();
      });
    }
  }

  function renderRows() {
    rows.innerHTML = parcels.map((p) => {
      const nm = getName(p);
      return `<tr data-n="${p.n}"><td class="num">${p.n}</td><td>${esc(getCrop(p))}${nm ? `<span class="rname">${esc(nm)}</span>` : ''}</td><td>${esc(BRANCH_LABEL[getBranch(p)] || getBranch(p))}${p.water ? ' · ' + esc(p.water) : ''}</td><td class="area">${fmt(p.dunam)} דונם</td></tr>`;
    }).join('');
  }

  function zoom(f, cx, cy) {
    cx = cx === undefined ? view.x + view.w / 2 : cx;
    cy = cy === undefined ? view.y + view.h / 2 : cy;
    const w = Math.min(Math.max(view.w * f, 150), FULL.w), h = w * (FULL.h / FULL.w);
    view = { x: cx - ((cx - view.x) / view.w) * w, y: cy - ((cy - view.y) / view.h) * w, w, h };
    renderMap();
  }

  function pick(n) { if (!drag || !drag.moved) { sel = sel === n ? null : n; editing = false; renderMap(); renderCallout(); } }

  // ---- fullscreen ----
  const fsBtn = document.getElementById('fsbtn');
  function isFs() { return document.fullscreenElement === mapWrap || mapWrap.classList.contains('fs-fallback'); }
  function setFsBtn() { fsBtn.textContent = isFs() ? '✕ צא ממסך מלא' : '⛶ מסך מלא'; }
  fsBtn.addEventListener('click', () => {
    if (isFs()) {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      mapWrap.classList.remove('fs-fallback');
    } else if (mapWrap.requestFullscreen) {
      mapWrap.requestFullscreen().catch(() => mapWrap.classList.add('fs-fallback'));
    } else {
      mapWrap.classList.add('fs-fallback');
    }
  });
  document.addEventListener('fullscreenchange', setFsBtn);
  setFsBtn();

  // ---- export / import overrides ----
  document.getElementById('exportBtn').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(overrides, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'gadash-hasolelim-edits.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  });
  const importFile = document.getElementById('importFile');
  document.getElementById('importBtn').addEventListener('click', () => importFile.click());
  importFile.addEventListener('change', () => {
    const f = importFile.files[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      try {
        const data = JSON.parse(r.result);
        if (data && typeof data === 'object' && !Array.isArray(data)) {
          Object.keys(overrides).forEach((k) => delete overrides[k]);
          Object.assign(overrides, data);
          saveOverrides();
          renderLegend(); renderMap(); renderCallout(); renderRows();
          alert('הנתונים יובאו בהצלחה');
        } else { alert('קובץ לא תקין'); }
      } catch (e) { alert('קובץ לא תקין'); }
      importFile.value = '';
    };
    r.readAsText(f);
  });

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
    editing = false;
    renderMap(); renderCallout();
    callout.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });

  document.getElementById('zin').addEventListener('click', () => zoom(0.6));
  document.getElementById('zout').addEventListener('click', () => zoom(1.6));
  document.getElementById('zreset').addEventListener('click', () => { view = { ...FULL }; sel = null; editing = false; renderMap(); renderCallout(); });

  document.getElementById('fact').textContent = `${parcels.length} חלקות, כ-${Math.round(total).toLocaleString('he-IL')} דונם`;
  renderLegend(); renderMap(); renderRows();

  // deep link: #p=12 selects parcel 12, #p=12,e opens its edit form
  const m = location.hash.match(/p=(\d+)(,e)?/);
  if (m && parcels.some((x) => x.n === Number(m[1]))) {
    sel = Number(m[1]);
    editing = !!m[2];
    renderMap(); renderCallout();
  }
})();
