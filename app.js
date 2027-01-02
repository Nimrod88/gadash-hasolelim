(function () {
  'use strict';
  const D = window.PARCELS_DATA;
  const W = D.W, H = D.H, ORIGIN_X = D.ORIGIN_X, ORIGIN_Y_MAX = D.ORIGIN_Y_MAX, parcels = D.parcels;
  const parcelByN = new Map(parcels.map((p) => [p.n, p]));
  // שטח היסטורי משמש רק לחלוקת מסמכים קיימים; לא מציג חלקה שהוצאה מהיישום.
  const archivedParcelAreas = new Map([[55, 2.3]]);
  const COLORS = { 'גד"ש': '#d9b44a', 'מטעים': '#5f9e6e', 'ירקות': '#e07b39', 'שונות': '#8b7fb8', 'לא מעובד': '#a8a4a6' };
  const BRANCH_LABEL = { 'גד"ש': 'גידולי שדה', 'מטעים': 'מטעים', 'ירקות': 'ירקות', 'שונות': 'שונות', 'לא מעובד': 'לא מעובד' };
  const BRANCHES = Object.keys(COLORS);
  // Custom per-parcel fields. Adding a field later = one line here; it shows up
  // in the edit form, in the ID card, and persists via overrides.
  // Stage-2 note: 'emergence' + 'pheno' should feed NDVI alert logic
  // (low NDVI is expected before emergence / at sowing).
  const CUSTOM_FIELDS = [
    { key: 'variety', label: 'זן (לכל החלקה, בלי תת־חלקה)', type: 'text', placeholder: 'למשל: ליטל, דניאלה, C9' },
    { key: 'sowing', label: 'תאריך זריעה', type: 'date' },
    { key: 'germination', label: 'תאריך השקיית הנבטה', type: 'date' },
    { key: 'emergence', label: 'תאריך הצצה', type: 'date' },
    { key: 'pheno', label: 'שלב פנולוגי (מתעדכן שבועית)', type: 'text', placeholder: 'למשל: נביטה, שני עלים, שיבולת' },
    { key: 'note', label: 'הערה לחלקה', type: 'text', placeholder: 'הערה קבועה לחלקה' },
  ];

  // פלטה בטוחה לעיוורון צבעים (בסיס Okabe-Ito), מוסיפה ירוקים/סגול למטעים
  const FAMILY = [
    { key: 'חיטה', re: /חיטה/, color: '#E69F00' },
    { key: 'תירס', re: /תירס/, color: '#0072B2' },
    { key: 'בקיה', re: /בקיה/, color: '#009E73' },
    { key: 'קצח', re: /קצח/, color: '#CC79A7' },
    { key: 'שיבולת שועל', re: /שיבולת|שעורה/, color: '#56B4E9' },
    { key: 'אבטיח / מללי', re: /אבטיח|מללי/, color: '#D55E00' },
    { key: 'זית', re: /זית/, color: '#B8D437' },
    { key: 'אבוקדו', re: /אבוקדו/, color: '#1B5E20' },
    { key: 'כרם', re: /ענב|עינב|כרם/, color: '#7B1FA2' },
  ];
  const EXTRA = ['#E7298A', '#1F78B4', '#A6761D', '#FB9A99', '#33A02C', '#6A3D9A', '#B15928'];
  const CEREAL_ONLY = ['טרם נבט', 'נביטה', 'ייצוב', 'אביב: התארכות גבעול', 'הצצת שיבולת', 'מילוי גרגר'];
  const PHENO_STAGES = ['טרם נבט', 'נביטה', 'ייצוב', 'עלים', 'התפתחות / עיצוב', 'אביב: התארכות גבעול', 'הצצת שיבולת', 'פריחה', 'מילוי גרגר', 'התבגרות', 'קציר'];

  // ---- grow log (יומן גידול): operations + money per parcel ----
  const LS_LOG = 'gadash-log-v1';
  function loadLog() { try { const d = JSON.parse(localStorage.getItem(LS_LOG)); return d && typeof d === 'object' && !Array.isArray(d) ? d : {}; } catch (e) { return {}; } }
  function saveLog() { try { setTimeout(() => { try { renderAlerts(); } catch (e) { /* not ready */ } }, 0); } catch (e) { /* */ } try { localStorage.setItem(LS_LOG, JSON.stringify(log)); } catch (e) { /* storage full/blocked */ } if (window.GadashSync) window.GadashSync.touch(); }
  const log = loadLog(); // { [n]: [{id, date, op, note?, cost?, income?}] }
  const DEFAULT_OPS = ['חריש', 'זריעה', 'פריסת טפטוף', 'השקיה', 'דישון', 'ריסוס קוטלי עשבים', 'ריסוס קוטלי מחלות', 'ריסוס קוטלי מזיקים', 'קטיף', 'איסוף'];

  // ---- תוכנית גד"ש 2027 (מתוך "תכנית גד.ש 2027 17.11.2026.xlsx" שיור שלח למייל, 20.11.2026) ----
  // profitDunam = רווח נקי לדונם לפי התוכנית (אחרי הנהלה, מכירה ומימון). sub = פירוט פנימי של חיטה.
  const PLAN27 = {
    updated: '17.11.2026',
    crops: [
      { crop: 'חיטה', dunam: 1510, yieldT: 0.85, price: 950, profitDunam: 397 },
      { crop: 'חיטה תחמיץ', dunam: 1000, yieldT: 1.1, price: 900, profitDunam: 369, sub: true },
      { crop: 'חיטה שחת', dunam: 200, yieldT: 0.7, price: 1000, profitDunam: 102, sub: true },
      { crop: 'חיטה גרעינים', dunam: 300, yieldT: 0.65, price: 1160, profitDunam: -288, sub: true },
      { crop: 'שיבולת שועל', dunam: 560, yieldT: 0.9, price: 900, profitDunam: 76 },
      { crop: 'בקיה', dunam: 435, yieldT: 0.6, price: 1200, profitDunam: 1 },
      { crop: 'קצח', dunam: 200, yieldT: 0.15, price: 10000, profitDunam: 390 },
      { crop: 'תירס', dunam: 905, yieldT: 1.85, price: 1000, profitDunam: 592 },
      { crop: 'מללי', dunam: 690, yieldT: 0.15, price: 10000, profitDunam: 385 },
      { crop: 'כרם (ממוצע)', dunam: 220, yieldT: null, price: null, profitDunam: 480 },
    ],
  };
  // מתאים שם גידול (של המשרד או ידני) לשורת תוכנית
  function planFor(cropName) {
    const c = cropName || '';
    if (/חיטה/.test(c) && /תחמיץ/.test(c)) return PLAN27.crops[1];
    if (/חיטה/.test(c) && /שחת/.test(c)) return PLAN27.crops[2];
    if (/חיטה/.test(c) && /גרעינים/.test(c)) return PLAN27.crops[3];
    if (/חיטה/.test(c)) return PLAN27.crops[0];
    if (/תירס/.test(c)) return PLAN27.crops[7];
    if (/בקיה/.test(c)) return PLAN27.crops[5];
    if (/קצח/.test(c)) return PLAN27.crops[6];
    if (/שיבולת|שעורה/.test(c)) return PLAN27.crops[4];
    if (/אבטיח|מללי/.test(c)) return PLAN27.crops[8];
    if (/ענב|עינב|כרם/.test(c)) return PLAN27.crops[9];
    return null;
  }
  // גידולים לשיוך מהיר בכרטיס (צ'יפ אחד = גידול 2027)
  const PLAN_CHIPS = ['חיטה תחמיץ', 'חיטה שחת', 'חיטה גרעינים', 'תירס', 'בקיה', 'קצח', 'שיבולת שועל', 'מללי'];
  // גידולים מותאמים אישית מעבר לתוכנית 2027 (למשל בוטנים/כותנה/עגבניות לתעשייה בעונות הבאות) - נשמרים במכשיר ובייצוא JSON
  const LS_CROPS = 'gadash-crops-v1';
  let customCrops = [];
  try { const c = JSON.parse(localStorage.getItem(LS_CROPS)); if (Array.isArray(c)) customCrops = c.filter((x) => typeof x === 'string' && x.trim()); } catch (e) { /* fresh */ }
  function saveCrops() { try { localStorage.setItem(LS_CROPS, JSON.stringify(customCrops)); } catch (e) { /* storage blocked */ } if (window.GadashSync) window.GadashSync.touch(); }
  function cropPool() { return PLAN_CHIPS.concat(customCrops.filter((c) => !PLAN_CHIPS.includes(c))); }
  const ANNUAL_BRANCHES = ['גד"ש', 'ירקות', 'שונות', 'לא מעובד'];
  function logOf(n) { return log[n] || []; }
  // ---- ספר רווחיות: חשבוניות (expenses.json) + יומן (עלות/הכנסה) + הכנסות (incomes.json) ----
  // הוצאה: {id, date, vendor, category, amount (₪ לפני מע"מ), parcels:[n..] (פיצול לפי דונם) או alloc:[{n, amount}], covers?:["חלקה:מזהה-יומן"]}
  // הכנסה (תעודת שקילה / מכירה): {id, date, buyer, crop, tons, amount, parcels:[n..] או alloc:[{n, amount, tons}], ticket?, note?}
  // מניעת כפל: רשומת יומן עם שדה inv = מזהה חשבונית קיימת, או הוצאה עם covers, לא נספרת פעמיים (נספרת החשבונית).
  // הקבצים בריפו ציבוריים: רק נתוני דמה. נתוני אמת מגיעים מהענן המוגן (טבלת records, מפתחות exp:/inc:) רק אחרי התחברות.
  let expenses = [];
  let incomes = [];
  let fileExp = [], fileInc = [];
  const LS_EXP = 'gadash-expenses-cache-v1';
  const LS_INC = 'gadash-incomes-cache-v1';
  const LS_FIN = 'gadash-fin-cloud-v1';
  let cloudFin = { exp: {}, inc: {} };
  try { const c = JSON.parse(localStorage.getItem(LS_EXP)); if (Array.isArray(c)) fileExp = c; } catch (e) { /* none */ }
  try { const c = JSON.parse(localStorage.getItem(LS_INC)); if (Array.isArray(c)) fileInc = c; } catch (e) { /* none */ }
  try { const c = JSON.parse(localStorage.getItem(LS_FIN)); if (c && c.exp && c.inc) cloudFin = c; } catch (e) { /* none */ }
  function mergeFin() {
    const ce = Object.values(cloudFin.exp), ci = Object.values(cloudFin.inc);
    const ei = new Set(ce.map((x) => x.id)), ii = new Set(ci.map((x) => x.id));
    expenses = fileExp.filter((x) => !ei.has(x.id)).concat(ce);
    incomes = fileInc.filter((x) => !ii.has(x.id)).concat(ci);
  }
  function saveFin() { try { localStorage.setItem(LS_FIN, JSON.stringify(cloudFin)); } catch (e) { /* full */ } }
  mergeFin();
  function refreshAfterData() { try { if (sel) renderCallout(); renderSeason(); } catch (e) { /* not ready */ } }
  fetch('expenses.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).then((d) => {
    if (d && Array.isArray(d.expenses)) {
      fileExp = d.expenses;
      try { localStorage.setItem(LS_EXP, JSON.stringify(fileExp)); } catch (e) { /* ignore */ }
      mergeFin(); refreshAfterData();
    }
  }).catch(() => {});
  fetch('incomes.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).then((d) => {
    if (d && Array.isArray(d.incomes)) {
      fileInc = d.incomes;
      try { localStorage.setItem(LS_INC, JSON.stringify(fileInc)); } catch (e) { /* ignore */ }
      mergeFin(); refreshAfterData();
    }
  }).catch(() => {});
  // חלק הגוש ברשומה (amount או tons), מפוצל לפי דונם אם לא צוין אחרת
  function shareOf(x, n, field) {
    if (Array.isArray(x.alloc)) { const a = x.alloc.find((y) => Number(y.n) === n); return a ? Number(a[field]) || 0 : 0; }
    const ps = Array.isArray(x.parcels) ? x.parcels.map(Number) : [];
    if (!ps.includes(n)) return 0;
    const tot = ps.reduce((sum, k) => sum + (parcelByN.get(k)?.dunam ?? archivedParcelAreas.get(k) ?? 0), 0);
    const me = parcelByN.get(n);
    return tot > 0 && me ? (Number(x[field]) || 0) * me.dunam / tot : 0;
  }
  const expShare = (x, n) => shareOf(x, n, 'amount');
  // רשומות יומן שהעלות שלהן כבר נספרת דרך חשבונית
  function logCostCovered(n, e) {
    if (e.inv && expenses.some((x) => x.id === e.inv)) return true;
    return expenses.some((x) => Array.isArray(x.covers) && x.covers.includes(`${n}:${e.id}`));
  }
  // כל מה שנספר לחלקה: מקורות, קטגוריות, הכנסות, תפוקה
  function ledger(n) {
    const costItems = [], incItems = [];
    for (const x of expenses) { const v = expShare(x, n); if (v > 0) costItems.push({ src: 'inv', date: x.date || '', label: x.vendor || '', note: x.note || '', cat: x.category || 'אחר', v, part: (Array.isArray(x.parcels) ? x.parcels.length : Array.isArray(x.alloc) ? x.alloc.length : 1) > 1 }); }
    for (const e of logOf(n)) {
      if (e.cost > 0 && !logCostCovered(n, e)) costItems.push({ src: 'log', date: e.date || '', label: e.op || '', note: e.note || '', cat: e.op || 'יומן', v: e.cost });
      if (e.income > 0) incItems.push({ src: 'log', date: e.date || '', label: e.op || '', note: e.note || '', v: e.income, tons: 0 });
    }
    for (const x of incomes) { const v = shareOf(x, n, 'amount'); const t = shareOf(x, n, 'tons'); if (v > 0 || t > 0) incItems.push({ src: 'inc', date: x.date || '', label: x.buyer || x.crop || 'מכירה', note: x.note || '', v, tons: t }); }
    const sum = (arr, f) => arr.reduce((t, i) => t + f(i), 0);
    const cost = sum(costItems, (i) => i.v), income = sum(incItems, (i) => i.v), tons = sum(incItems, (i) => i.tons);
    return { costItems, incItems, cost, income, profit: income - cost, tons, invCost: sum(costItems.filter((i) => i.src === 'inv'), (i) => i.v), logCost: sum(costItems.filter((i) => i.src === 'log'), (i) => i.v) };
  }
  function logSums(n) { const l = ledger(n); return { cost: l.cost, income: l.income, profit: l.profit, tons: l.tons }; }
  const fmtIls = (v) => `${v < 0 ? '\u2212' : ''}${Math.abs(Math.round(v)).toLocaleString('he-IL')} \u20aa`;
  const todayStr = () => new Date().toLocaleDateString('en-CA');
  // תאריכים ישראליים DD/MM/YYYY בכל מכשיר ודפדפן (לא תלוי בלוקאל)
  const SVG_BELL = '<svg class="ic" viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M8 2a4 4 0 0 0-4 4v2.5L2.5 11h11L12 8.5V6a4 4 0 0 0-4-4zM6.5 13a1.5 1.5 0 0 0 3 0" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round"/></svg>';
  const SVG_DROP = '<svg class="ic" viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M8 2C6 5 4 7 4 9.5a4 4 0 0 0 8 0C12 7 10 5 8 2z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>';
  const SVG_WR = '<svg class="ic" viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M10.5 2.5a3 3 0 0 0-2.7 4L2.5 11.8a1.3 1.3 0 0 0 1.8 1.8L9.6 8.3a3 3 0 0 0 4-2.7L12 7.2 9.8 6 8.8 3.8z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></svg>';
  const SVG_SUN = '<svg class="ic" viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><circle cx="8" cy="8" r="3" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M12.6 3.4l-1.4 1.4M4.8 11.2l-1.4 1.4" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>';
  const SVG_STOP = '<svg class="ic" viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M4 12L12 4" stroke="currentColor" stroke-width="1.4"/></svg>';
  const SVG_OK = '<svg class="ic" viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M5 8.2l2 2 4-4.2" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const SVG_X = '<svg class="ic" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/></svg>';
  const SVG_FS = '<svg class="ic" viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>';
  const SVG_SUB = '<svg class="ic sub-ic" viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M13 2v7a2 2 0 0 1-2 2H3M6 8l-3 3 3 3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" fill="none" transform="translate(16 0) scale(-1 1)"/></svg>';
  const p2 = (n) => String(n).padStart(2, '0');
  const dateIL = (d, short) => (d instanceof Date && !isNaN(d) ? `${p2(d.getDate())}/${p2(d.getMonth() + 1)}${short ? '' : '/' + d.getFullYear()}` : '');
  const isoIL = (iso) => { const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1]}` : String(iso || ''); };
  function seasonAgg() {
    const byCrop = {};
    let any = false;
    for (const p of parcels) {
      const s = logSums(p.n);
      if (!logOf(p.n).length && !s.cost && !s.income) continue;
      any = true;
      const led = ledger(p.n);
      for (const sh of cropShares(p)) { // חלקה מפוצלת: דונם לפי גידול כל תת-חלקה, עלות והכנסה יחסית לדונם
        const c = sh.crop || UNASSIGNED;
        const g = byCrop[c] = byCrop[c] || { n: 0, dunam: 0, cost: 0, income: 0, tons: 0, byCat: {} };
        g.n++; g.dunam += sh.dunam; g.cost += s.cost * sh.f; g.income += s.income * sh.f; g.tons += s.tons * sh.f;
        for (const i of led.costItems) g.byCat[i.cat] = (g.byCat[i.cat] || 0) + i.v * sh.f;
      }
    }
    return { byCrop, any };
  }
  // ---- ריסוס: PHI (ימי המתנה) ומניעת עמידות ----
  const isSpray = (op) => /ריסוס/.test(op || '');
  const isWaterOp = (op) => (op || '').trim() === 'השקיה';
  const fmtDate = (d) => dateIL(d);
  function activePhi(n) {
    const t = new Date(); t.setHours(0, 0, 0, 0);
    const out = [];
    for (const e of logOf(n)) {
      const phi = Number(e.phi);
      if (!(phi > 0) || !e.date) continue;
      const rel = new Date(e.date + 'T00:00:00'); rel.setDate(rel.getDate() + phi);
      const left = Math.round((rel - t) / 864e5);
      if (left > 0) out.push({ chem: e.chem || e.op, rel, left });
    }
    return out.sort((a, b) => b.left - a.left);
  }
  function phiBanner(p) {
    const act = activePhi(p.n);
    if (!act.length) return '';
    return `<div class="phi-banner" role="alert">${act.map((a) => `<div>${SVG_STOP} בהמתנה מריסוס (${esc(a.chem)}) עד ${esc(fmtDate(a.rel))} (עוד ${a.left} ${a.left === 1 ? 'יום' : 'ימים'})</div>`).join('')}</div>`;
  }
  const normMoa = (m) => (m || '').trim().toUpperCase().replace(/\s+/g, ' ');
  function prevMoa(n, date, excludeId) {
    const list = logOf(n).filter((e) => e.moa && isSpray(e.op) && e.id !== excludeId && e.date <= date)
      .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
    return list[0] || null;
  }
  function moaWarnText(n, date, moa) {
    const m = normMoa(moa);
    if (!m) return '';
    const prev = prevMoa(n, date);
    if (prev && normMoa(prev.moa) === m)
      return `שים לב: אותה קבוצת מנגנון (${prev.moa}) כמו הריסוס האחרון (${dateIL(new Date(prev.date + 'T00:00:00'), true)}${prev.chem ? ', ' + prev.chem : ''}). כדאי להחליף קבוצה כדי למנוע עמידות.`;
    return '';
  }
  let moaNotice = null; // {n, text}: אזהרה שמוצגת אחרי שמירה
  function renderLogSection(p) {
    const entries = logOf(p.n).slice().sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
    const s = logSums(p.n);
    const perDunam = p.dunam ? Math.round(s.profit / p.dunam) : 0;
    const pl = planFor(getCrop27(p));
    const planLine = pl
      ? `<div class="logplan">צפי 2027 · ${esc(pl.crop)}: <b class="${pl.profitDunam < 0 ? 'neg' : ''}">${fmtIls(pl.profitDunam)}</b> לדונם <span class="nw">· לחלקה <b class="${pl.profitDunam < 0 ? 'neg' : ''}">${fmtIls(Math.round(pl.profitDunam * p.dunam))}</b></span></div>`
      : '';
    return `
    <details class="acc" id="logAcc"${entries.length ? ' open' : ''}>
      <summary>יומן גידול${entries.length ? ` (${entries.length})` : ''}</summary>
      <div class="logsum">
        <span>הוצאות <b>${fmtIls(s.cost)}</b></span>
        <span>הכנסות <b>${fmtIls(s.income)}</b></span>
        <span class="${s.profit < 0 ? 'neg' : 'pos'}">רווח <b>${fmtIls(s.profit)}</b> (${fmtIls(perDunam)} לדונם)</span>
      </div>
      ${planLine}
      ${moaNotice && moaNotice.n === p.n ? `<p class="moawarn live">${esc(moaNotice.text)}</p>` : ''}
      <div class="logadd">
        <input type="date" id="log-date" value="${todayStr()}">
        <input list="opslist" id="log-op" placeholder="פעולה (למשל חריש)">
        <datalist id="opslist">${DEFAULT_OPS.map((o) => `<option value="${esc(o)}">`).join('')}</datalist>
        <div class="logspray" id="log-spray" hidden>
          <input type="text" id="log-chem" placeholder="תכשיר / חומר פעיל">
          <input type="text" id="log-moa" placeholder="קבוצת מנגנון (HRAC / FRAC / IRAC), רשות" list="moalist">
          <datalist id="moalist"><option value="HRAC 1"><option value="HRAC 2"><option value="HRAC 4"><option value="HRAC 9"><option value="FRAC 3"><option value="FRAC 7"><option value="FRAC 11"><option value="IRAC 3A"><option value="IRAC 4A"></datalist>
          <input type="number" id="log-phi" placeholder="PHI: ימי המתנה ל${PERENNIAL_BRANCHES.includes(p.branch) ? 'קטיף' : 'קציר'} (רשות)" min="0" max="365" inputmode="numeric">
          <p class="hint moawarn" id="log-moawarn" hidden></p>
        </div>
        <input type="number" id="log-water" placeholder="כמות (מ&quot;ק), רשות" min="0" step="any" inputmode="decimal" hidden>
        <input type="text" id="log-note" placeholder="הערה (רשות)">
        <div class="logmoney">
          <input type="number" id="log-cost" placeholder="הוצאה \u20aa" min="0" inputmode="decimal">
          <input type="number" id="log-income" placeholder="הכנסה \u20aa" min="0" inputmode="decimal">
          <button type="button" class="btn primary" id="log-add">+ רשום</button>
        </div>
      </div>
      ${entries.length ? `<div class="loglist">${entries.map((e) => `
        <div class="logrow">
          <span class="ld">${dateIL(new Date(e.date + 'T00:00:00'), true)}</span>
          <span class="lo">${esc(e.op)}</span>
          ${e.note ? `<span class="ln">${esc(e.note)}</span>` : ''}
          ${e.waterM3 ? `<span class="ls">${SVG_DROP} ${esc(e.waterM3)} מ"ק</span>` : ''}
          ${e.chem || e.moa || e.phi ? `<span class="ls">${[e.chem ? esc(e.chem) : '', e.moa ? esc(e.moa) : '', e.phi ? 'PHI ' + esc(e.phi) + ' ימים' : ''].filter(Boolean).join(' · ')}</span>` : ''}
          <span class="lm">${e.cost ? '\u2212' + fmtIls(e.cost) : ''}${e.cost && e.income ? ' · ' : ''}${e.income ? '+' + fmtIls(e.income) : ''}</span>
          <button type="button" class="log-del" data-id="${e.id}" title="מחיקה" aria-label="מחיקה">${SVG_X}</button>
        </div>`).join('')}</div>` : '<p class="hint">אין עדיין רשומות. רושמים כל פעולה בשטח ברגע שהיא קורית.</p>'}
    </details>`;
  }
  const MINW = 100; // מטר מינימלי בחלון (זום מקסימלי)
  const PAD = 150;
  const FULL = { x: -500, y: -PAD, w: W + 500 + PAD, h: H + 2 * PAD };
  const MAXM = 20037508.342789244;
  const WORLD = 2 * MAXM;
  // תצלום אוויר: Esri World Imagery Wayback. מהדורת נוב׳ 2024 חדה בהרבה באזור מהמהדורה העדכנית (ינו׳ 2026).
  // ברירת המחדל חדה; ניתן להחליף ל"עדכני". זום מקורי מקסימלי באזור: 18 (מעבר לכך מוגדל, ללא ריבועים אפורים).
  const BASEMAPS = {
    sharp: { label: 'תצלום חד (נוב׳ 2024)', url: (z, x, y) => `https://wayback.maptiles.arcgis.com/arcgis/rest/services/world_imagery/mapserver/tile/49849/${z}/${y}/${x}` },
    recent: { label: 'תצלום עדכני (ינו׳ 2026)', url: (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}` },
  };
  let baseKey = (function () { try { const k = localStorage.getItem('gadash-basemap-v1'); return BASEMAPS[k] ? k : 'sharp'; } catch (e) { return 'sharp'; } })();
  const tileUrl = (z, x, y) => BASEMAPS[baseKey].url(z, x, y);
  const LS_KEY = 'gadash-overrides-v1';

  function tilesFor(view) {
    // רמת זום לפי צפיפות פיקסלים אמיתית של המסך (לא 6 אריחים לרוחב בכל מצב): פחות אריחים, טעינה מהירה
    const cssW = (svg && svg.getBoundingClientRect().width) || 400;
    const across = Math.max(1.5, (cssW * Math.min(window.devicePixelRatio || 1, 1.6)) / 256);
    const z = Math.min(18, Math.max(3, Math.ceil(Math.log2((WORLD * across) / view.w))));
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
    setTimeout(() => { try { renderAlerts(); renderLegend(); renderMap(); } catch (e) { /* not ready */ } }, 0);
    try { localStorage.setItem(LS_KEY, JSON.stringify(overrides)); } catch (e) { /* storage full/blocked */ }
    if (window.GadashSync) window.GadashSync.touch();
  }
  const overrides = loadOverrides(); // { [n]: {name?, crop?, branch?, history?: [{year, crop}], geom?, dunam?} }
  // גבול ערוך ידנית (עורך הגבולות) גובר על גאומטריית המקור בכל מקום
  function geomOf(p) { const o = overrides[p.n]; return (o && typeof o.geom === 'string' && o.geom.length > 10) ? o.geom : p.d; }
  const hasGeomEdit = (p) => !!(overrides[p.n] && overrides[p.n].geom);

  function getName(p) { const o = overrides[p.n]; return (o && o.name) || ''; }
  function displayName(p) { const o = overrides[p.n]; return (o && o.label) || p.label || String(p.n); }
  function getCrop(p) { const o = overrides[p.n]; return (o && o.crop) || p.crop; }
  function getBranch(p) { const o = overrides[p.n]; return (o && o.branch) || p.branch; }
  // גידול עונת 2027: למטעים (כרם/זית/אבוקדו) נתון המשרד תקף; לענפים שנתיים נתון המשרד הוא היסטוריית רוטציה בלבד - ממתין לשיוך של נמרוד
  const PERENNIAL_BRANCHES = ['מטעים'];
  const UNASSIGNED = 'טרם שויך';
  function getCrop27(p) {
    const o = overrides[p.n];
    if (o && o.crop) return o.crop;
    return PERENNIAL_BRANCHES.includes(p.branch) ? p.crop : '';
  }
  function getHistory(p) {
    const o = overrides[p.n];
    if (o && Array.isArray(o.history) && o.history.length) return o.history;
    if (o && o.crop) return [{ year: 2027, crop: o.crop, src: o.cropSrc === 'plan27' ? 'תוכנית 2027' : 'עודכן ידנית' }];
    return [{ year: new Date(p.upd || Date.now()).getFullYear(), crop: p.crop, src: 'משרד החקלאות' }];
  }
  function hasEdits() { return Object.keys(overrides).length > 0; }

  function getWater(p) { const o = overrides[p.n]; return (o && o.water) || p.water; }
  // הבחנה (21.12.2026, נמרוד): שדה water מתאר את תשתית החלקה (טפטוף/קונוע/בעל),
  // לא שהגידול הנוכחי מושקה. חיטה לא מושקית ולא פורסים לה צינורות טפטוף,
  // חוץ מחלקה 132 (חיטה C9) שייתכן שתקבל השקיית עזר.
  const isWheat = (p) => /חיטה/.test(getCrop27(p) || '');
  function cropIrrigated(p) {
    if (p.inactive) return false;
    const w = getWater(p);
    if (!w || w === 'בעל') return false;
    if (isWheat(p) && p.n !== 3) return false;
    return true;
  }
  function wheatIrrigationNote(p) {
    if (!isWheat(p)) return '';
    const w = getWater(p);
    if (!w || w === 'בעל') return '';
    return p.n === 3
      ? 'חיטה C9 — ייתכן השקיית עזר (תשתית קונוע בחלקה)'
      : `חיטה — לא מושקית (תשתית ${w} בחלקה, לא פורסים צינורות)`;
  }

  // עדכון חד-פעמי (30.11.2026, נמרוד): חלקות הזית עוקרו ונזרעה חיטה בעל לעונת 2027
  const SEED_KEY = 'gadash-seed-v1';
  const SEED_OLIVES = { 9: 2024, 23: 2019, 27: 2024, 35: 2026, 47: 2026, 52: 2013, 54: 2024, 57: 2024 };
  (function applySeed() {
    try {
      if (localStorage.getItem(SEED_KEY)) return;
      let changed = false;
      for (const [n, yr] of Object.entries(SEED_OLIVES)) {
        const p = parcels.find((x) => x.n === Number(n));
        if (!p || !/זית/.test(p.crop)) continue;
        const o = overrides[n] = overrides[n] || {};
        if (o.crop) continue;
        o.crop = 'חיטה';
        o.cropSrc = 'manual';
        o.water = 'בעל';
        o.branch = 'גד"ש';
        if (!Array.isArray(o.history) || !o.history.length)
          o.history = [
            { year: 2027, crop: 'חיטה', src: 'עודכן ידנית - הזיתים עוקרו' },
            { year: yr, crop: p.crop, src: 'משרד החקלאות' },
          ];
        changed = true;
      }
      if (changed) saveOverrides();
      localStorage.setItem(SEED_KEY, '1');
    } catch (e) { /* storage blocked */ }
  })();

  // תיקון חד-פעמי (20.12.2026, נמרוד): 201 מחולקת צפון-דרום; המפתחות הפנימיים נשמרים לרשומות קיימות, בתצוגה רק 201 צפון/דרום
  const SEED_201_KEY = 'gadash-seed-201-v1';
  (function applySeed201() {
    try {
      if (localStorage.getItem(SEED_201_KEY)) return;
      const fixed = [[5, 'חיטה'], [26, 'אבטיח לגרעינים']];
      for (const [n, crop] of fixed) {
        const o = overrides[n] = overrides[n] || {};
        if (o.crop && o.crop !== crop) continue; // עריכה חדשה יותר ממכשיר אחר - לא דורסים
        o.crop = crop;
        o.cropSrc = 'manual';
        o.branch = 'גד"ש';
        o.water = 'טפטוף';
        delete o.name;
        delete o.splits;
        delete o.variety;
        delete o.sowing;
        delete o.germination;
        delete o.emergence;
        delete o.pheno;
        delete o.phenoAt;
        const older = Array.isArray(o.history) ? o.history.filter((h) => h && Number(h.year) !== 2027) : [];
        o.history = [{ year: 2027, crop, src: 'עודכן ידנית - תיקון 201' }, ...older];
      }
      saveOverrides();
      localStorage.setItem(SEED_201_KEY, '1');
    } catch (e) { /* storage blocked */ }
  })();

  // מיפוי חלקות (20.12.2026, נמרוד): שם חלקה אמיתי + גידול/השקיה לפי הקראה, חלקה-חלקה
  const SEED_MAP_KEY = 'gadash-seed-map-20261220-v1';
  const SEED_MAP = { 1: { crop: 'תירס תחמיץ', water: 'טפטוף' }, 2: { crop: 'אבטיח לגרעינים', water: 'טפטוף' }, 3: { crop: 'חיטה', water: 'קונוע', variety: 'C9' }, 4: { crop: 'שיבולת שועל', water: 'טפטוף' }, 6: { crop: 'תירס תחמיץ', water: 'טפטוף' }, 7: { crop: 'אבטיח לגרעינים', water: 'טפטוף' }, 8: { crop: 'קצח', water: 'קונוע' }, 9: { crop: 'חיטה', water: 'טפטוף' }, 23: { crop: 'לא מוכשר', water: '' }, 58: { crop: 'לא מוכשר', water: '' }, 10: { crop: 'תירס תחמיץ', water: 'טפטוף' }, 12: { crop: 'בקיה ותלתן', water: 'בעל' }, 13: { crop: 'חיטה', water: 'טפטוף' }, 19: { crop: 'אבוקדו', water: '', branch: 'מטעים' }, 11: { crop: 'אבוקדו', water: '', branch: 'מטעים' } };
  (function applySeedMap() {
    try {
      if (localStorage.getItem(SEED_MAP_KEY)) return;
      for (const [n, f] of Object.entries(SEED_MAP)) {
        const o = overrides[n] = overrides[n] || {};
        if (o.crop) continue; // כבר יש גידול (עריכה/סנכרון) - seed לא דורס
        o.crop = f.crop;
        o.cropSrc = 'manual';
        o.branch = f.branch || 'גד"ש';
        o.water = f.water;
        delete o.name;
        if (f.variety) o.variety = f.variety; else delete o.variety;
        delete o.sowing;
        delete o.germination;
        delete o.emergence;
        delete o.pheno;
        delete o.phenoAt;
        const older = Array.isArray(o.history) ? o.history.filter((h) => h && Number(h.year) !== 2027) : [];
        o.history = [{ year: 2027, crop: f.crop, src: 'עודכן ידנית - מיפוי חלקות 20.12.2026' }, ...older];
      }
      saveOverrides();
      localStorage.setItem(SEED_MAP_KEY, '1');
    } catch (e) { /* storage blocked */ }
  })();

  // מיפוי חלקות המשך (21.12.2026, נמרוד): דירוג 14-30, כולל איחודים, חלוקת 215/216 וחלקה מושכרת
  const SEED_MAP2_KEY = 'gadash-seed-map-20261221-v1';
  const SEED_MAP2 = {
    14: { crop: 'כרם קברנה סוביניון', water: 'טפטוף', branch: 'מטעים' },
    15: { crop: 'חיטה', water: 'טפטוף' },
    16: { crop: 'שיבולת שועל', water: 'בעל' },
    17: { crop: 'בקיה ותלתן', water: 'בעל', name: 'ואדי לאשרד' },
    38: { crop: 'חיטה', water: 'בעל' },
    20: { crop: 'חיטה', water: 'טפטוף' },
    21: { crop: 'חיטה', water: 'טפטוף', note: 'קרובה מאוד לצינור המוביל: בהשקיית תירס בקולחין לשמור מרחק ולהיזהר מהצינור; מותר להשקות בתחילת האביב, לתוך הקיץ משתדלים לא להשקות' },
    22: { crop: 'תירס תחמיץ', water: 'טפטוף' },
    23: { note: 'לא מעובד כרגע, אבל יש תשתית השקיה' },
    24: { crop: 'חיטה', water: 'בעל' },
    59: { crop: 'חיטה', water: 'בעל' },
    25: { crop: 'כרם', water: 'טפטוף', branch: 'מטעים', note: '60 דונם מרלו + 10 דונם קריניאן בצד המערבי; חלקה אחת, לא לחלק' },
    27: { crop: 'תירס תחמיץ', water: 'טפטוף' },
    28: { crop: 'בקיה ותלתן', water: 'טפטוף', name: 'נקניק' },
    30: { crop: 'חיטה', water: 'בעל', note: 'מושכרת לנתיבי ישראל לשטח תפעולי ל-3 שנים וייתכן יותר, כ-3,000 ש"ח/דונם/שנה בלי תשומות; ייתכן קציר החיטה או מסירה מיידית לפי דרישה' },
  };
  (function applySeedMap2() {
    try {
      if (localStorage.getItem(SEED_MAP2_KEY)) return;
      for (const [n, f] of Object.entries(SEED_MAP2)) {
        const o = overrides[n] = overrides[n] || {};
        if (f.note && !o.note) o.note = f.note;
        if (f.name && !o.name) o.name = f.name;
        if (!f.crop || o.crop) continue; // כבר יש גידול (עריכה/סנכרון) - seed לא דורס
        o.crop = f.crop;
        o.cropSrc = 'manual';
        o.branch = f.branch || 'גד"ש';
        o.water = f.water;
        delete o.variety;
        delete o.sowing;
        delete o.germination;
        delete o.emergence;
        delete o.pheno;
        delete o.phenoAt;
        const older = Array.isArray(o.history) ? o.history.filter((h) => h && Number(h.year) !== 2027) : [];
        o.history = [{ year: 2027, crop: f.crop, src: 'עודכן ידנית - מיפוי חלקות 21.12.2026' }, ...older];
      }
      saveOverrides();
      localStorage.setItem(SEED_MAP2_KEY, '1');
    } catch (e) { /* storage blocked */ }
  })();

  // חלקה 213 (21.12.2026, נמרוד): גבול משורטט מצילום, מזרחית ל-214
  const SEED_MAP3_KEY = 'gadash-seed-map-20261221b-v1';
  const SEED_MAP3 = {
    60: { crop: 'חיטה', water: 'בעל', note: 'ואדי באמצע החלקה; גבול משורטט מצילום 21.12.2026, לאמת מול ג׳ימי' },
  };
  (function applySeedMap3() {
    try {
      if (localStorage.getItem(SEED_MAP3_KEY)) return;
      for (const [n, f] of Object.entries(SEED_MAP3)) {
        const o = overrides[n] = overrides[n] || {};
        if (f.note && !o.note) o.note = f.note;
        if (!f.crop || o.crop) continue; // כבר יש גידול (עריכה/סנכרון) - seed לא דורס
        o.crop = f.crop;
        o.cropSrc = 'manual';
        o.branch = f.branch || 'גד"ש';
        o.water = f.water;
        delete o.variety;
        delete o.sowing;
        delete o.germination;
        delete o.emergence;
        delete o.pheno;
        delete o.phenoAt;
        const older = Array.isArray(o.history) ? o.history.filter((h) => h && Number(h.year) !== 2027) : [];
        o.history = [{ year: 2027, crop: f.crop, src: 'עודכן ידנית - מיפוי חלקות 21.12.2026' }, ...older];
      }
      saveOverrides();
      localStorage.setItem(SEED_MAP3_KEY, '1');
    } catch (e) { /* storage blocked */ }
  })();


  // ניקוי חד-פעמי (21.12.2026, נמרוד): הסרת כינוי 'מול אגד' מחלקה 123, הזיהוי לא ודאי
  (function applyCleanup20261221() {
    try {
      if (localStorage.getItem('gadash-cleanup-20261221-v1')) return;
      if (overrides[27] && overrides[27].name === 'מול אגד') {
        delete overrides[27].name;
        saveOverrides();
      }
      localStorage.setItem('gadash-cleanup-20261221-v1', '1');
    } catch (e) { /* storage blocked */ }
  })();

  // ניקוי חד-פעמי (21.12.2026, נמרוד): זרע הזיתים הישן חסם את המיפוי החדש.
  // מתקנים רק ערכים שגויים מדויקים: 123 חיטה/בעל -> תירס תחמיץ/טפטוף,
  // זיתים צפון בעל -> טפטוף, זיתים מזרח חיטה -> לא מוכשר.
  (function applyCleanup20261221b() {
    try {
      if (localStorage.getItem('gadash-cleanup-20261221b-v1')) return;
      let changed = false;
      const fixHistory = (o, crop) => {
        if (Array.isArray(o.history))
          o.history = o.history.map((h) => (h && Number(h.year) === 2027 ? { ...h, crop, src: 'עודכן ידנית - תיקון מיפוי 21.12.2026' } : h));
      };
      const o27 = overrides[27];
      if (o27 && o27.crop === 'חיטה' && o27.water === 'בעל') {
        o27.crop = 'תירס תחמיץ'; o27.water = 'טפטוף'; o27.branch = 'גד"ש'; o27.cropSrc = 'manual';
        fixHistory(o27, 'תירס תחמיץ'); changed = true;
      }
      const o9 = overrides[9];
      if (o9 && o9.water === 'בעל') { o9.water = 'טפטוף'; changed = true; }
      const o23 = overrides[23];
      if (o23 && o23.crop === 'חיטה') {
        o23.crop = 'לא מוכשר'; o23.water = ''; o23.cropSrc = 'manual';
        fixHistory(o23, 'לא מוכשר'); changed = true;
      }
      if (changed) saveOverrides();
      localStorage.setItem('gadash-cleanup-20261221b-v1', '1');
    } catch (e) { /* storage blocked */ }
  })();

  // ניקוי חד-פעמי (21.12.2026, נמרוד): 'ואדי לאשרד' הוא שם חיבה, מספר החלקה 211.
  // רק ערכים ישנים מדויקים: label/name 'ואדי לאשרד החדש' או 'ואדי לאשרד' כ-label.
  (function applyCleanup20261221c() {
    try {
      if (localStorage.getItem('gadash-cleanup-20261221c-v1')) return;
      const o17 = overrides[17];
      if (o17 && (o17.label === 'ואדי לאשרד החדש' || o17.label === 'ואדי לאשרד' || o17.name === 'ואדי לאשרד החדש')) {
        delete o17.label;
        o17.name = 'ואדי לאשרד';
        saveOverrides();
      }
      localStorage.setItem('gadash-cleanup-20261221c-v1', '1');
    } catch (e) { /* storage blocked */ }
  })();

  // זני אבטיח לגרעינים וכינויים (23.12.2026, נמרוד): זן לכל חלקה, בלי תתי-חלקות.
  (function applyVarieties20261223() {
    try {
      if (localStorage.getItem('gadash-varieties-20261223-v1')) return;
      const setVar = (n, variety) => { const o = overrides[n] = overrides[n] || {}; o.variety = variety; delete o.splits; };
      setVar(2, 'ליטל');       // 260 מערב, 300 דונם
      setVar(7, 'דניאלה');     // 134
      setVar(26, 'דניאלה');    // 201 דרום
      const o27 = overrides[27] = overrides[27] || {}; o27.name = 'מול אגד';
      const o60 = overrides[60] = overrides[60] || {};
      o60.name = 'יעור'; o60.crop = 'בקיה ותלתן'; o60.cropSrc = 'manual'; o60.water = 'בעל';
      if (Array.isArray(o60.history)) o60.history = o60.history.map((h) => (h && Number(h.year) === 2027 ? { ...h, crop: 'בקיה ותלתן', src: 'עודכן ידנית - אישור נמרוד 23.12.2026' } : h));
      saveOverrides();
      localStorage.setItem('gadash-varieties-20261223-v1', '1');
    } catch (e) { /* storage blocked */ }
  })();

  // חלקה 117, כינוי זיתים (23.12.2026, נמרוד): המספר 117, הכינוי זיתים, כמו 123 מול אגד.
  (function applyOlives117() {
    try {
      if (localStorage.getItem('gadash-olives117-20261223-v1')) return;
      const o9 = overrides[9] = overrides[9] || {};
      o9.label = '117'; o9.name = 'זיתים';
      saveOverrides();
      localStorage.setItem('gadash-olives117-20261223-v1', '1');
    } catch (e) { /* storage blocked */ }
  })();

  // השלמת מיפוי עם ג׳ימי (31.12.2026, נמרוד): דירוגים 31-57.
  (function applyMapping20261231() {
    try {
      if (localStorage.getItem('gadash-mapping-20261231-v1')) return;
      const set = (n, f) => { const o = overrides[n] = overrides[n] || {}; Object.assign(o, f); };
      set(31, { label: '221', name: 'רימונים חיפה', crop: 'חיטה', water: 'בעל', branch: 'גד"ש', dunam: 75, note: 'יחידה אחת: 31 היסטורית אלון הגליל + 41 + 46 היסטורית טרסות צביקה + משולש חיפה מערבי 12.5 דונם. גבול משולש חיפה הוכנס מ־KML שסימן נמרוד.' });
      set(32, { label: '117', crop: 'חיטה', water: 'בעל', branch: 'גד"ש', dunam: 35, note: 'נפרדת מזיתים צפון, זיתים מזרח וזיתים דרום' });
      set(36, { label: '116', crop: 'חיטה', water: 'בעל', branch: 'גד"ש', dunam: 25 });
      set(22, { note: 'דירוג 42 אוחד לתוך 106, ואדי באמצע; סך כ־100 דונם, למדוד בהזדמנות' });
      const o9 = overrides[9] = overrides[9] || {};
      o9.label = 'זיתים צפון'; o9.name = 'זיתים צפון';
      for (const n of [35, 41, 42, 44, 46, 47, 49, 50, 51, 52, 54, 57]) delete overrides[n];
      for (const n of [37, 39, 40, 43, 48, 53, 56]) set(n, { crop: 'לא מעובד', water: '', branch: 'לא מעובד' });
      set(43, { label: 'משולש טושקו', name: 'משולש טושקו', note: 'מיועדת להשכרה לרשות ניקוז נחלים לנטיעת עצים; גבול נשמר, לא נספרת עד עדכון סטטוס' });
      saveOverrides();
      localStorage.setItem('gadash-mapping-20261231-v1', '1');
    } catch (e) { /* storage blocked */ }
  })();

  (function applyHaifaKml20261231() {
    try {
      if (localStorage.getItem('gadash-haifa-kml-20261231-v1')) return;
      const o31 = overrides[31] = overrides[31] || {};
      o31.note = 'יחידה אחת: 31 היסטורית אלון הגליל + 41 + 46 היסטורית טרסות צביקה + משולש חיפה מערבי 12.5 דונם לפי KML שסימן נמרוד ב־Google Earth.';
      saveOverrides();
      localStorage.setItem('gadash-haifa-kml-20261231-v1', '1');
    } catch (e) { /* storage blocked */ }
  })();

  (function apply208and213v70() {
    try {
      if (localStorage.getItem('gadash-208-213-20270102-v2')) return;
      const set = (n, f) => { const o = overrides[n] = overrides[n] || {}; Object.assign(o, f); };
      set(61, { label: '208 (F8)', crop: 'שיבולת שועל', water: 'בעל', branch: 'גד"ש', dunam: 40, note: 'F8; נמדדה כ־41.8 דונם מהסימון של נמרוד, דונם עבודה 40' });
      set(60, { label: '213', crop: 'בקיה ותלתן', water: 'בעל', branch: 'גד"ש', dunam: 45, note: 'יעור; ואדי באמצע החלקה' });
      saveOverrides();
      localStorage.setItem('gadash-208-213-20270102-v2', '1');
    } catch (e) { /* storage blocked */ }
  })();

  let view = { ...FULL };
  let sel = null;
  let hidden = [];
  let editing = false;
  let drag = null;
  for (const p of parcels) { const od = overrides[p.n] && Number(overrides[p.n].dunam); if (od > 0) p.dunam = od; }
  const centers = new Map(parcels.map((p) => [p.n, bbox(geomOf(p))]));
  let total = 0, inactiveTotal = 0, leasedTotal = 0;
  function recomputeTotals() {
    total = parcels.filter((p) => !p.inactive).reduce((s, p) => s + p.dunam, 0);
    inactiveTotal = parcels.filter((p) => p.inactive && !p.external && !p.leased).reduce((s, p) => s + p.dunam, 0);
    leasedTotal = parcels.filter((p) => p.leased).reduce((s, p) => s + p.dunam, 0);
  }
  recomputeTotals();
  const branches = BRANCHES.filter((b) => parcels.some((p) => p.branch === b));

  // ---- ניווט לחלקה (Waze / Google Maps): מרכז החלקה מ-Web Mercator ל-WGS84, כמו scripts/ndvi.py ----
  const EARTH_R = 6378137;
  const llCache = {};
  function polyPoints(d) { return (d.match(/-?\d+\.?\d*,-?\d+\.?\d*/g) || []).map((s) => s.split(',').map(Number)); }
  function insidePoly(x, y, pts) {
    let ins = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) ins = !ins;
    }
    return ins;
  }
  function parcelLL(p) {
    if (llCache[p.n]) return llCache[p.n];
    const pts = polyPoints(geomOf(p));
    let a = 0, cx = 0, cy = 0;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const f = pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
      a += f; cx += (pts[j][0] + pts[i][0]) * f; cy += (pts[j][1] + pts[i][1]) * f;
    }
    let sx, sy;
    if (Math.abs(a) > 1e-6) { sx = cx / (3 * a); sy = cy / (3 * a); }
    if (sx === undefined || !insidePoly(sx, sy, pts)) { const c = centers.get(p.n); sx = c.cx; sy = c.cy; }
    const xm = sx + ORIGIN_X, ym = ORIGIN_Y_MAX - sy;
    const lon = (xm / EARTH_R) * 180 / Math.PI, lat = Math.atan(Math.sinh(ym / EARTH_R)) * 180 / Math.PI;
    return (llCache[p.n] = { lat: Math.round(lat * 1e6) / 1e6, lon: Math.round(lon * 1e6) / 1e6 });
  }
  const wazeUrl = (p) => { const c = parcelLL(p); return `https://waze.com/ul?ll=${c.lat},${c.lon}&navigate=yes`; };
  const gmapsUrl = (p) => { const c = parcelLL(p); return `https://www.google.com/maps/dir/?api=1&destination=${c.lat},${c.lon}`; };
  function stageLabel(st, p) {
    if (st !== 'קציר' || !PERENNIAL_BRANCHES.includes(getBranch(p))) return st;
    return /ענב|עינב|כרם/.test(getCrop27(p) || p.crop || '') ? 'בציר' : 'קטיף';
  }
  const SVG_NAV = '<svg class="ic" viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M14 2L2 7.2l5 1.8 1.8 5z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>';
  const SVG_CAM = '<svg class="ic" viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M2 5h2.5L6 3h4l1.5 2H14v8H2z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><circle cx="8" cy="8.5" r="2.3" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>';
  const SVG_PIN = '<svg class="ic" viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M8 14s4.5-4.2 4.5-7.5a4.5 4.5 0 0 0-9 0C3.5 9.8 8 14 8 14z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><circle cx="8" cy="6.5" r="1.6" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>';
  const SVG_PRINT = '<svg class="ic" viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M4.5 6V2h7v4M4.5 11.5h-2V6h11v5.5h-2M4.5 9.5h7V14h-7z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>';
  const SVG_EDIT = '<svg class="ic" viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M2.5 13.5l.7-3L10.8 3l2.2 2.2-7.6 7.6z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>';
  const navRow = (p) => `<span class="navrow">${SVG_NAV} <a class="btn small" href="${wazeUrl(p)}" target="_blank" rel="noopener">Waze</a> <a class="btn small" href="${gmapsUrl(p)}" target="_blank" rel="noopener">Google Maps</a></span>`;

  // ---- תצפיות שטח (Scouting): נשמר ב-localStorage + סנכרון (sc:<חלקה>:<מזהה>). תמונות: IndexedDB במכשיר בלבד ----
  const LS_SCOUT = 'gadash-scout-v1';
  let scout = {};
  try { const c = JSON.parse(localStorage.getItem(LS_SCOUT)); if (c && typeof c === 'object' && !Array.isArray(c)) scout = c; } catch (e) { /* none */ }
  const SC_CATS = ['עשבים', 'מזיקים ומחלות', 'נביטה והתבססות', 'עכברים ומכרסמים', 'נזילה והשקיה', 'ניקוז וקרקע', 'וירוס בכרם', 'אחר'];
  function saveScout() { try { localStorage.setItem(LS_SCOUT, JSON.stringify(scout)); } catch (e) { /* full */ } if (window.GadashSync) window.GadashSync.touch(); }
  const scoutOf = (n) => scout[n] || [];
  const hasOpenScout = (n) => scoutOf(n).some((o) => !o.done);
  // זרע יומן שטח (27.12.2026, נמרוד): שני רישומים מהסיור, פעם אחת בלבד.
  // 206 = n12, 260 מזרח = n4 (label הוא מספר החלקה המוצג).
  (function seedFieldJournal20261227() {
    try {
      if (localStorage.getItem('gadash-fieldjournal-seed-20261227-v1')) return;
      const seeds = [
        [12, { id: 2026122701, date: '2026-12-27', cat: 'נביטה והתבססות', note: 'בעיות נביטה. ג׳ימי זרע חלקים מחדש. חורי עכברים בצד הדרומי ליד מאגר אשכול.', treatment: 'מעקב התאוששות', owner: '', due: '' }],
        [4, { id: 2026122702, date: '2026-12-27', cat: 'עשבים', pheno: '3–4 עלים', note: 'עשבים רבים בשוליים ותחילת נביטות בתוך השטח, גדילנים ועוד.', treatment: 'לתכנן טיפול בעשבים', owner: '', due: '' }],
      ];
      for (const [n, o] of seeds) {
        if (!scoutOf(n).some((x) => x.id === o.id)) (scout[n] = scout[n] || []).push(o);
      }
      saveScout();
      localStorage.setItem('gadash-fieldjournal-seed-20261227-v1', '1');
    } catch (e) { /* storage blocked */ }
  })();
  // זרע נוסף (27.12.2026, נמרוד אישר): חלקה 132 = n3, חיטה קשה.
  (function seedFieldJournal20261227b() {
    try {
      if (localStorage.getItem('gadash-fieldjournal-seed-20261227-v2')) return;
      const o = { id: 2026122703, date: '2026-12-27', cat: 'עשבים', pheno: 'כ־5 עלים', note: 'אוריאה פוזרה מהמטוס ונראית על הקרקע. גדילנים כבר לא קטנים בתוך השטח.', treatment: 'לתכנן טיפול בעשבים רחבי עלים מול ג׳ימי/דני לפי תווית', owner: '', due: '' };
      if (!scoutOf(3).some((x) => x.id === o.id)) (scout[3] = scout[3] || []).push(o);
      saveScout();
      localStorage.setItem('gadash-fieldjournal-seed-20261227-v2', '1');
    } catch (e) { /* storage blocked */ }
  })();
  const scoutMeta = (o) => [o.pheno ? 'שלב: ' + o.pheno : '', o.treatment ? 'טיפול נדרש: ' + o.treatment : '', o.owner ? 'אחראי: ' + o.owner : '', o.due ? 'מועד: ' + isoIL(o.due) : ''].filter(Boolean).join(' · ');
  // תמונות: דחיסה בדפדפן (רוחב מקס׳ 800, JPEG 0.65) ושמירה ב-IndexedDB
  let photoDb = null;
  function photoOpen() {
    if (photoDb) return photoDb;
    photoDb = new Promise((res, rej) => {
      try { const r = indexedDB.open('gadash-photos', 1); r.onupgradeneeded = () => r.result.createObjectStore('p'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); } catch (e) { rej(e); }
    });
    return photoDb;
  }
  const photoTx = (mode, fn) => photoOpen().then((db) => new Promise((res, rej) => { const t = db.transaction('p', mode); const rq = fn(t.objectStore('p')); t.oncomplete = () => res(rq && rq.result); t.onerror = () => rej(t.error); }));
  const photoPut = (id, data) => photoTx('readwrite', (s) => s.put(data, String(id)));
  const photoGet = (id) => photoTx('readonly', (s) => s.get(String(id)));
  const photoDel = (id) => photoTx('readwrite', (s) => s.delete(String(id)));
  function compressImage(file) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => {
        const k = Math.min(1, 800 / img.width), c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url); res(c.toDataURL('image/jpeg', 0.65));
      };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('img')); };
      img.src = url;
    });
  }
  function renderScoutSection(p) {
    const list = scoutOf(p.n).slice().sort((a, b) => (!!a.done - !!b.done) || b.date.localeCompare(a.date) || b.id - a.id);
    const open = list.filter((o) => !o.done).length;
    return `<details class="acc" id="scAcc"${open ? ' open' : ''}><summary>יומן שטח — תצפיות ובעיות${list.length ? ` (${open ? open + ' פתוחות' : list.length}` + ')' : ''}</summary>
      <details class="acc sc-new"><summary>+ תצפית חדשה</summary>
        <div class="ord-form">
          <label class="ord-lbl">תאריך <input type="date" id="sc-date" value="${todayStr()}"></label>
          <select id="sc-cat">${SC_CATS.map((c) => `<option>${esc(c)}</option>`).join('')}</select>
          <input type="text" id="sc-pheno" placeholder="שלב פנולוגי (למשל: 3–4 עלים)">
          <input type="text" id="sc-note" placeholder="מה ראיתי / הבעיה">
          <input type="text" id="sc-treatment" placeholder="טיפול נדרש (רשות)">
          <input type="text" id="sc-owner" placeholder="אחראי (רשות)">
          <label class="ord-lbl">מועד לטיפול <input type="date" id="sc-due"></label>
          <div class="sc-btns"><button type="button" class="btn small" id="sc-gps">${SVG_PIN} שמור מיקום נוכחי</button><span class="hint" id="sc-gpsout"></span></div>
          <div class="sc-btns"><label class="btn small sc-photo">${SVG_CAM} צלם / בחר תמונה<input type="file" accept="image/*" capture="environment" id="sc-file" hidden></label><span class="hint" id="sc-fileout"></span></div>
          <button type="button" class="btn primary" id="sc-add">שמור תצפית</button>
          <p class="hint" id="sc-msg"></p>
        </div>
      </details>
      <div class="sc-list">${list.length ? list.map((o) => `<div class="sc-item${o.done ? ' done' : ''}" data-id="${o.id}">
        <div class="sc-head"><b>${esc(o.cat)}</b> <span class="mp-muted">${esc(isoIL(o.date))}${o.done ? ' · טופל' + (o.doneAt ? ' ' + esc(isoIL(o.doneAt)) : '') : ''}</span></div>
        ${o.note ? `<div>${esc(o.note)}</div>` : ''}
        ${scoutMeta(o) ? `<div class="mp-muted">${esc(scoutMeta(o))}</div>` : ''}
        ${o.gps ? `<div class="mp-muted">${SVG_PIN} <a href="https://www.google.com/maps?q=${o.gps.lat},${o.gps.lon}" target="_blank" rel="noopener">מיקום (דיוק ${Math.round(o.gps.acc || 0)} מ׳)</a></div>` : ''}
        ${o.photo ? `<img class="sc-img" data-pid="${o.id}" alt="תמונת תצפית" hidden>` : ''}
        <div class="sc-act"><button type="button" class="btn small" data-act="${o.done ? 'reopen' : 'done'}">${o.done ? 'פתח מחדש' : 'סמן כטופל'}</button><button type="button" class="log-del" data-act="del" aria-label="מחק">${SVG_X}</button></div></div>`).join('') : '<p class="hint">אין תצפיות. לחץ על "+ תצפית חדשה".</p>'}</div>
      <p class="hint">התמונות נשמרות במכשיר הזה בלבד (קטנות, עד 800 פיקסלים). שאר פרטי התצפית מסונכרנים לענן כשמחוברים.</p></details>`;
  }
  function wireScout(p) {
    const acc = callout.querySelector('#scAcc'); if (!acc) return;
    let gps = null, photoData = null;
    const $s = (i) => callout.querySelector('#' + i);
    // תמונות קיימות
    acc.querySelectorAll('.sc-img').forEach((im) => photoGet(im.dataset.pid).then((d) => { if (d) { im.src = d; im.hidden = false; } }).catch(() => {}));
    acc.querySelectorAll('.sc-img').forEach((im) => im.addEventListener('click', () => { const v = document.createElement('div'); v.className = 'sc-zoom'; v.innerHTML = `<img src="${im.src}" alt="">`; v.addEventListener('click', () => v.remove()); document.body.appendChild(v); }));
    $s('sc-gps').addEventListener('click', () => {
      const out = $s('sc-gpsout');
      if (!navigator.geolocation) { out.textContent = 'אין מיקום במכשיר הזה'; return; }
      out.textContent = 'מאתר…';
      navigator.geolocation.getCurrentPosition((pos) => { gps = { lat: Math.round(pos.coords.latitude * 1e6) / 1e6, lon: Math.round(pos.coords.longitude * 1e6) / 1e6, acc: pos.coords.accuracy }; out.textContent = `נשמר (דיוק ${Math.round(gps.acc)} מ׳)`; }, () => { out.textContent = 'לא התקבל מיקום (בדוק הרשאה)'; }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
    });
    $s('sc-file').addEventListener('change', async () => {
      const f = $s('sc-file').files[0]; const out = $s('sc-fileout'); if (!f) return;
      try { photoData = await compressImage(f); out.textContent = `תמונה מוכנה (${Math.round(photoData.length * 0.75 / 1024)} KB)`; } catch (e) { photoData = null; out.textContent = 'לא ניתן לקרוא את התמונה'; }
    });
    $s('sc-add').addEventListener('click', async () => {
      const date = $s('sc-date').value, note = $s('sc-note').value.trim(), msg = $s('sc-msg');
      if (!date) { msg.textContent = 'חסר תאריך'; return; }
      if (!note && !photoData && !gps) { msg.textContent = 'הוסף הערה, תמונה או מיקום'; return; }
      const o = { id: Date.now(), date, cat: $s('sc-cat').value, pheno: $s('sc-pheno').value.trim(), note, treatment: $s('sc-treatment').value.trim(), owner: $s('sc-owner').value.trim(), due: $s('sc-due').value || '' };
      if (gps) o.gps = gps;
      if (photoData) { try { await photoPut(o.id, photoData); o.photo = true; } catch (e) { msg.textContent = 'התמונה לא נשמרה (אחסון מלא?). התצפית נשמרה בלי תמונה.'; } }
      (scout[p.n] = scout[p.n] || []).push(o); saveScout();
      renderCallout(); renderMap(); try { renderJournal(); } catch (e) { /* journal not ready */ }
      const a2 = callout.querySelector('#scAcc'); if (a2) a2.open = true;
    });
    acc.querySelector('.sc-list').addEventListener('click', (ev) => {
      const b = ev.target.closest('button[data-act]'); if (!b) return;
      const it = b.closest('.sc-item'), o = scoutOf(p.n).find((x) => String(x.id) === it.dataset.id); if (!o) return;
      if (b.dataset.act === 'done') { o.done = true; o.doneAt = todayStr(); }
      else if (b.dataset.act === 'reopen') { delete o.done; delete o.doneAt; }
      else if (b.dataset.act === 'del') { if (!confirm('למחוק את התצפית?')) return; scout[p.n] = scoutOf(p.n).filter((x) => x !== o); if (!scout[p.n].length) delete scout[p.n]; if (o.photo) photoDel(o.id).catch(() => {}); }
      saveScout(); renderCallout(); renderMap(); try { renderAlerts(); renderJournal(); } catch (e) { /* ignore */ }
      const a2 = callout.querySelector('#scAcc'); if (a2) a2.open = true;
    });
  }

  // ---- יומן שטח כללי: כל התצפיות, סינון לפי חלקה/גידול/פתוחים, ייצוא CSV ----
  const fjState = { parcel: '', crop: '', openOnly: false };
  function journalRows() {
    const out = [];
    for (const n of Object.keys(scout)) {
      const p = parcelByN.get(Number(n)); if (!p) continue;
      for (const o of scout[n] || []) out.push({ n: Number(n), p, o, crop: getCrop27(p) || '' });
    }
    return out.sort((a, b) => (!!a.o.done - !!b.o.done) || String(b.o.date).localeCompare(String(a.o.date)) || (Number(b.o.id) || 0) - (Number(a.o.id) || 0));
  }
  function journalFiltered() {
    return journalRows().filter((r) =>
      (!fjState.parcel || String(r.n) === fjState.parcel) &&
      (!fjState.crop || r.crop === fjState.crop) &&
      (!fjState.openOnly || !r.o.done));
  }
  function exportJournalCsv() {
    const head = ['תאריך', 'חלקה', 'כינוי', 'גידול', 'קטגוריה', 'שלב פנולוגי', 'תצפית / בעיה', 'טיפול נדרש', 'אחראי', 'מועד לטיפול', 'סטטוס', 'תאריך טיפול'];
    const q = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const lines = [head.map(q).join(',')].concat(journalFiltered().map((r) => [
      isoIL(r.o.date), displayName(r.p), getName(r.p), r.crop, r.o.cat || '', r.o.pheno || '', r.o.note || '',
      r.o.treatment || '', r.o.owner || '', r.o.due ? isoIL(r.o.due) : '', r.o.done ? 'טופל' : 'פתוח', r.o.doneAt ? isoIL(r.o.doneAt) : '',
    ].map(q).join(',')));
    const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'יומן-שטח-' + todayStr() + '.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  function renderJournal() {
    const host = document.getElementById('fjBody'); if (!host) return;
    const rows = journalFiltered(), all = journalRows();
    const open = all.filter((r) => !r.o.done).length;
    const crops = [...new Set(all.map((r) => r.crop).filter(Boolean))].sort();
    const parcelOpts = parcels.filter((p) => !p.inactive && !p.external)
      .slice().sort((a, b) => displayName(a).localeCompare(displayName(b), 'he', { numeric: true }))
      .map((p) => `<option value="${p.n}"${String(p.n) === fjState.parcel ? ' selected' : ''}>${esc(displayName(p))}${getName(p) ? ' · ' + esc(getName(p)) : ''}</option>`).join('');
    host.innerHTML = `
      <p class="hint">${all.length} רישומים · ${open} פתוחים. אותו מקור כמו בכרטיס החלקה, בלי כפילויות.</p>
      <details class="acc" id="fjNewAcc"><summary>+ רישום חדש</summary>
        <div class="ord-form">
          <label class="ord-lbl">חלקה <select id="fj-parcel"><option value="">בחר חלקה</option>${parcelOpts}</select></label>
          <label class="ord-lbl">תאריך <input type="date" id="fj-date" value="${todayStr()}"></label>
          <select id="fj-cat">${SC_CATS.map((c) => `<option>${esc(c)}</option>`).join('')}</select>
          <input type="text" id="fj-pheno" placeholder="שלב פנולוגי (למשל: 3–4 עלים)">
          <input type="text" id="fj-note" placeholder="מה ראיתי / הבעיה">
          <input type="text" id="fj-treatment" placeholder="טיפול נדרש (רשות)">
          <input type="text" id="fj-owner" placeholder="אחראי (רשות)">
          <label class="ord-lbl">מועד לטיפול <input type="date" id="fj-due"></label>
          <button type="button" class="btn primary" id="fj-add">שמור רישום</button>
          <p class="hint" id="fj-msg"></p>
        </div>
      </details>
      <div class="fj-filters">
        <label class="ord-lbl">חלקה <select id="fj-f-parcel"><option value="">כל החלקות</option>${parcelOpts}</select></label>
        <label class="ord-lbl">גידול <select id="fj-f-crop"><option value="">כל הגידולים</option>${crops.map((c) => `<option${c === fjState.crop ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
        <label class="fj-open"><input type="checkbox" id="fj-f-open"${fjState.openOnly ? ' checked' : ''}> רק פתוחים</label>
        <button type="button" class="btn" id="fj-export">ייצוא לאקסל (CSV)</button>
      </div>
      <div class="sc-list">${rows.length ? rows.map((r) => `<div class="sc-item${r.o.done ? ' done' : ''}" data-n="${r.n}" data-id="${r.o.id}">
        <div class="sc-head"><button type="button" class="btn small" data-act="goto">חלקה ${esc(displayName(r.p))}</button><b>${esc(r.o.cat || '')}</b><span class="mp-muted">${esc(isoIL(r.o.date))}${r.crop ? ' · ' + esc(r.crop) : ''} · ${r.o.done ? 'טופל' + (r.o.doneAt ? ' ' + esc(isoIL(r.o.doneAt)) : '') : 'פתוח'}</span></div>
        ${r.o.note ? `<div>${esc(r.o.note)}</div>` : ''}
        ${scoutMeta(r.o) ? `<div class="mp-muted">${esc(scoutMeta(r.o))}</div>` : ''}
        <div class="sc-act"><button type="button" class="btn small" data-act="${r.o.done ? 'reopen' : 'done'}">${r.o.done ? 'פתח מחדש' : 'סמן כטופל'}</button><button type="button" class="log-del" data-act="del" aria-label="מחק">${SVG_X}</button></div></div>`).join('')
        : '<p class="hint">אין רישומים בסינון הזה.</p>'}</div>`;
    const $j = (i) => host.querySelector('#' + i);
    $j('fj-f-parcel').addEventListener('change', () => { fjState.parcel = $j('fj-f-parcel').value; renderJournal(); });
    $j('fj-f-crop').addEventListener('change', () => { fjState.crop = $j('fj-f-crop').value; renderJournal(); });
    $j('fj-f-open').addEventListener('change', () => { fjState.openOnly = $j('fj-f-open').checked; renderJournal(); });
    $j('fj-export').addEventListener('click', exportJournalCsv);
    $j('fj-add').addEventListener('click', () => {
      const n = $j('fj-parcel').value, date = $j('fj-date').value, note = $j('fj-note').value.trim(), msg = $j('fj-msg');
      if (!n) { msg.textContent = 'בחר חלקה'; return; }
      if (!date) { msg.textContent = 'חסר תאריך'; return; }
      if (!note) { msg.textContent = 'כתוב מה ראית'; return; }
      const o = { id: Date.now(), date, cat: $j('fj-cat').value, pheno: $j('fj-pheno').value.trim(), note, treatment: $j('fj-treatment').value.trim(), owner: $j('fj-owner').value.trim(), due: $j('fj-due').value || '' };
      (scout[n] = scout[n] || []).push(o); saveScout();
      renderJournal(); renderMap(); try { renderAlerts(); if (sel === Number(n)) renderCallout(); } catch (e) { /* ignore */ }
    });
    host.querySelector('.sc-list').addEventListener('click', (ev) => {
      const b = ev.target.closest('button[data-act]'); if (!b) return;
      const it = b.closest('.sc-item'), n = it.dataset.n;
      const o = scoutOf(n).find((x) => String(x.id) === it.dataset.id); if (!o) return;
      if (b.dataset.act === 'goto') { sel = Number(n); editing = false; showTab('home'); renderMap(); renderCallout(); return; }
      if (b.dataset.act === 'done') { o.done = true; o.doneAt = todayStr(); }
      else if (b.dataset.act === 'reopen') { delete o.done; delete o.doneAt; }
      else if (b.dataset.act === 'del') { if (!confirm('למחוק את הרישום?')) return; scout[n] = scoutOf(n).filter((x) => x !== o); if (!scout[n].length) delete scout[n]; if (o.photo) photoDel(o.id).catch(() => {}); }
      saveScout(); renderJournal(); renderMap(); try { renderAlerts(); if (sel === Number(n)) renderCallout(); } catch (e) { /* ignore */ }
    });
  }

  // ---- דוח ריסוסים להדפסה / PDF (עקיבות ליקב, קונים, GlobalG.A.P) ----
  function sprayRows(p) { return logOf(p.n).filter((e) => isSpray(e.op)).slice().sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id); }
  function showSprayReport(p) {
    const rows = sprayRows(p), nm = getName(p), crop = getCrop27(p) || p.crop || '';
    const rel = (e) => { const phi = Number(e.phi); if (!(phi > 0) || !e.date) return ''; const d = new Date(e.date + 'T00:00:00'); d.setDate(d.getDate() + phi); return dateIL(d); };
    let host = document.getElementById('printView'); if (!host) { host = document.createElement('div'); host.id = 'printView'; document.body.appendChild(host); }
    host.innerHTML = `<div class="pv-bar"><button type="button" class="btn primary" id="pvPrint">${SVG_PRINT} הדפס / שמור כ-PDF</button><button type="button" class="btn" id="pvClose">סגור</button></div>
      <div class="pv-doc"><h1>דוח ריסוסים · חלקה ${esc(displayName(p))}${nm ? ' · ' + esc(nm) : ''}</h1>
      <p>קיבוץ הסוללים · גידול: <b>${esc(crop || 'לא צוין')}</b>${(overrides[p.n] && overrides[p.n].variety) ? ' · זן: <b>' + esc(overrides[p.n].variety) + '</b>' : ''} · שטח: <b>${fmt(p.dunam)} דונם</b> · הופק ב-${esc(dateIL(new Date()))}</p>
      ${rows.length ? `<table class="pv-t"><thead><tr><th>תאריך</th><th>פעולה</th><th>תכשיר</th><th>קבוצת מנגנון (MOA)</th><th>מינון / הערה</th><th>PHI (ימים)</th><th>תאריך שחרור</th></tr></thead><tbody>${rows.map((e) => `<tr><td>${esc(isoIL(e.date))}</td><td>${esc(e.op || '')}</td><td>${esc(e.chem || '')}</td><td>${esc(e.moa || '')}</td><td>${esc(e.note || '')}</td><td>${e.phi ? esc(e.phi) : ''}</td><td>${esc(rel(e))}</td></tr>`).join('')}</tbody></table>` : '<p>לא נרשמו ריסוסים בחלקה זו.</p>'}
      <p class="pv-foot">נוצר מיומן הגידול של גד״ש נטופה. הנתונים כפי שהוזנו על ידי המשתמש.</p></div>`;
    document.body.classList.add('printing');
    host.querySelector('#pvPrint').addEventListener('click', () => window.print());
    host.querySelector('#pvClose').addEventListener('click', () => { document.body.classList.remove('printing'); host.remove(); });
    window.scrollTo(0, 0);
  }

  // ---- תפעול: מחסן, ציוד, מכסת קולחין, בדיקות מעבדה (שלב B) ----
  const LS_OPS = 'gadash-ops-v1', LS_LABS = 'gadash-labs-v1';
  let ops = { inv: {}, eq: {}, qt: null };
  try { const c = JSON.parse(localStorage.getItem(LS_OPS)); if (c && typeof c === 'object') ops = { inv: c.inv || {}, eq: c.eq || {}, qt: c.qt || null }; } catch (e) { /* none */ }
  let labs = {};
  try { const c = JSON.parse(localStorage.getItem(LS_LABS)); if (c && typeof c === 'object' && !Array.isArray(c)) labs = c; } catch (e) { /* none */ }
  function saveOps() { try { localStorage.setItem(LS_OPS, JSON.stringify(ops)); } catch (e) { /* full */ } if (window.GadashSync) window.GadashSync.touch(); }
  function saveLabs() { try { localStorage.setItem(LS_LABS, JSON.stringify(labs)); } catch (e) { /* full */ } if (window.GadashSync) window.GadashSync.touch(); }
  const INV_CATS = ['דשן', 'חומר הדברה', 'זרעים', 'דלק ושמנים', 'אחר'];
  const INV_UNITS = ['ליטר', 'ק"ג', 'שקים', 'יחידות'];
  const LAB_TYPES = ['קרקע', 'מי קולחין', 'עלים ופטוטרות'];
  const todayISO = () => new Date().toLocaleDateString('en-CA');
  const daysTo = (iso) => Math.round((new Date(iso + 'T00:00:00') - new Date(todayISO() + 'T00:00:00')) / 86400000);
  const numOr = (v) => { const x = Number(String(v).replace(',', '.')); return Number.isFinite(x) ? x : null; };
  function quotaSeason() {
    const q = ops.qt; if (!q || !(Number(q.m3) > 0)) return null;
    const now = new Date(), y = now.getMonth() >= 9 ? now.getFullYear() : now.getFullYear() - 1;
    const from = q.from || `${y}-10-01`;
    let used = 0;
    for (const n of Object.keys(log)) { if (n === 'rain') continue; for (const e of log[n] || []) if (e && e.date >= from && Number(e.waterM3) > 0) used += Number(e.waterM3); }
    return { quota: Number(q.m3), used, pct: used / Number(q.m3) * 100, from };
  }
  function opsAlerts() {
    const out = [];
    for (const it of Object.values(ops.inv)) if (Number(it.min) > 0 && Number(it.qty) <= Number(it.min)) out.push({ sev: 'crit', text: `מלאי נמוך: ${it.name} (${it.qty} ${it.unit}, סף ${it.min})` });
    const lbl = { service: 'טיפול', test: 'טסט', ins: 'ביטוח' };
    for (const e of Object.values(ops.eq)) for (const k of ['service', 'test', 'ins']) { const d = e[k]; if (!d) continue; const l = daysTo(d); if (l <= 14) out.push({ sev: l < 0 ? 'crit' : 'warn', text: `${e.name}: ${lbl[k]} ${l < 0 ? `באיחור ${-l} ימים` : l === 0 ? 'היום' : `בעוד ${l} ימים`} (${isoIL(d)})` }); }
    const q = quotaSeason(); if (q && q.pct >= 80) out.push({ sev: q.pct >= 100 ? 'crit' : 'warn', text: `מכסת קולחין: נוצלו ${Math.round(q.pct)}% (${Math.round(q.used)} מתוך ${Math.round(q.quota)} מ"ק)` });
    return out;
  }
  const opt = (arr, sel) => arr.map((x) => `<option${x === sel ? ' selected' : ''}>${esc(x)}</option>`).join('');
  function renderOps() {
    const el = document.getElementById('opsBody'); if (!el) return;
    const open = {}; el.querySelectorAll('details[data-k]').forEach((d) => { open[d.dataset.k] = d.open; });
    const inv = Object.values(ops.inv).sort((a, b) => a.name.localeCompare(b.name, 'he'));
    const eq = Object.values(ops.eq).sort((a, b) => a.name.localeCompare(b.name, 'he'));
    const q = quotaSeason();
    const eqd = (e, k, l) => e[k] ? `<span class="ops-d${daysTo(e[k]) <= 14 ? ' warn' : ''}">${l}: ${esc(isoIL(e[k]))}</span>` : '';
    el.innerHTML = `
    <details class="acc" data-k="q"${open.q ? ' open' : ''}><summary>מכסת קולחין עונתית${q ? ` · ${Math.round(q.pct)}%` : ''}</summary>
      ${q ? `<div class="ops-bar"><i class="${q.pct >= 100 ? 'crit' : q.pct >= 80 ? 'warn' : ''}" style="width:${Math.min(100, q.pct)}%"></i></div><p class="hint">נוצלו <b>${Math.round(q.used)}</b> מ"ק מתוך <b>${Math.round(q.quota)}</b> (${Math.round(q.pct)}%), לפי כל ההשקיות ביומן מאז ${esc(isoIL(q.from))}.</p>` : '<p class="hint">הגדר מכסה כדי לעקוב אחרי הניצול מול יומן ההשקיות.</p>'}
      <div class="ops-form"><label>מכסה (מ"ק)<input type="number" id="qM3" inputmode="decimal" value="${ops.qt ? esc(ops.qt.m3) : ''}"></label>
      <label>מתחילת עונה<input type="date" id="qFrom" value="${esc(q ? q.from : '')}"></label>
      <button type="button" class="btn small primary" id="qSave">שמור</button></div></details>
    <details class="acc" data-k="inv"${open.inv ? ' open' : ''}><summary>מחסן (${inv.length})</summary>
      ${inv.map((it) => { const low = Number(it.min) > 0 && Number(it.qty) <= Number(it.min); return `<div class="ops-item${low ? ' low' : ''}" data-id="${it.id}"><div><b>${esc(it.name)}</b> <span class="mp-muted">${esc(it.cat)}</span>${low ? ' <span class="badge">מלאי נמוך</span>' : ''}</div><div class="ops-row"><input type="number" class="ops-qty" inputmode="decimal" value="${esc(it.qty)}" aria-label="כמות"> <span>${esc(it.unit)}</span><span class="mp-muted">סף: ${esc(it.min || 0)}</span><button type="button" class="btn small danger" data-act="del-inv">מחק</button></div></div>`; }).join('') || '<p class="hint">אין פריטים עדיין.</p>'}
      <div class="ops-form"><label>שם<input type="text" id="invName"></label><label>קטגוריה<select id="invCat">${opt(INV_CATS)}</select></label>
      <label>כמות<input type="number" id="invQty" inputmode="decimal"></label><label>יחידה<select id="invUnit">${opt(INV_UNITS)}</select></label>
      <label>סף התראה<input type="number" id="invMin" inputmode="decimal"></label><button type="button" class="btn small primary" id="invAdd">הוסף</button></div></details>
    <details class="acc" data-k="eq"${open.eq ? ' open' : ''}><summary>ציוד (${eq.length})</summary>
      ${eq.map((e) => `<div class="ops-item" data-id="${e.id}"><div><b>${esc(e.name)}</b>${e.hours != null && e.hours !== '' ? ` <span class="mp-muted">${esc(e.hours)} שעות מנוע</span>` : ''}</div><div class="ops-row">${eqd(e, 'service', 'טיפול')}${eqd(e, 'test', 'טסט')}${eqd(e, 'ins', 'ביטוח')}</div>${e.note ? `<div class="mp-muted">${esc(e.note)}</div>` : ''}<div class="ops-row"><button type="button" class="btn small" data-act="hrs-eq">עדכן שעות</button><button type="button" class="btn small danger" data-act="del-eq">מחק</button></div></div>`).join('') || '<p class="hint">אין ציוד עדיין.</p>'}
      <div class="ops-form"><label>שם<input type="text" id="eqName"></label><label>שעות מנוע<input type="number" id="eqHrs" inputmode="decimal"></label>
      <label>טיפול הבא<input type="date" id="eqSvc"></label><label>טסט הבא<input type="date" id="eqTest"></label><label>ביטוח עד<input type="date" id="eqIns"></label>
      <label>הערה<input type="text" id="eqNote"></label><button type="button" class="btn small primary" id="eqAdd">הוסף</button></div>
      <p class="hint">התראה במרכז ההתראות 14 יום לפני כל תאריך.</p></details>`;
  }
  function opsChanged() { saveOps(); renderOps(); renderAlerts(); }
  function wireOps() {
    const el = document.getElementById('opsBody'); if (!el) return;
    const v = (id) => document.getElementById(id).value.trim();
    el.addEventListener('click', (ev) => {
      const b = ev.target.closest('button'); if (!b) return;
      const row = b.closest('.ops-item'), id = row && row.dataset.id;
      if (b.id === 'qSave') { const m = numOr(v('qM3')); if (!(m > 0)) return; ops.qt = { m3: m, from: v('qFrom') || '' }; opsChanged(); }
      else if (b.id === 'invAdd') { const name = v('invName'), qty = numOr(v('invQty')); if (!name || qty == null) { alert('חסר שם או כמות'); return; } const nid = String(Date.now()); ops.inv[nid] = { id: nid, name, cat: v('invCat'), qty, unit: v('invUnit'), min: numOr(v('invMin')) || 0 }; opsChanged(); }
      else if (b.id === 'eqAdd') { const name = v('eqName'); if (!name) { alert('חסר שם'); return; } const nid = String(Date.now()); ops.eq[nid] = { id: nid, name, hours: v('eqHrs'), service: v('eqSvc'), test: v('eqTest'), ins: v('eqIns'), note: v('eqNote') }; opsChanged(); }
      else if (b.dataset.act === 'del-inv' && id) { if (confirm('למחוק את הפריט?')) { delete ops.inv[id]; opsChanged(); } }
      else if (b.dataset.act === 'del-eq' && id) { if (confirm('למחוק את הציוד?')) { delete ops.eq[id]; opsChanged(); } }
      else if (b.dataset.act === 'hrs-eq' && id) { const h = prompt('שעות מנוע נוכחיות:', ops.eq[id].hours || ''); const n = h == null ? null : numOr(h); if (n != null) { ops.eq[id] = { ...ops.eq[id], hours: n }; opsChanged(); } }
    });
    el.addEventListener('change', (ev) => { const i = ev.target.closest('.ops-qty'); if (!i) return; const id = i.closest('.ops-item').dataset.id, n = numOr(i.value); if (n != null && ops.inv[id]) { ops.inv[id] = { ...ops.inv[id], qty: n }; opsChanged(); } });
  }
  const labsOf = (n) => labs[n] || (labs[n] = []);
  function renderLabSection(p) {
    const arr = (labs[p.n] || []).slice().sort((a, b) => (a.date < b.date ? 1 : -1));
    return `<details class="acc" id="labAcc"><summary>בדיקות מעבדה${arr.length ? ` (${arr.length})` : ''}</summary>
      ${arr.map((e) => `<div class="sc-item" data-id="${e.id}"><div class="sc-head"><b>${esc(isoIL(e.date))}</b><span>${esc(e.type)}</span></div><div>${esc(e.note || '')}</div><div class="sc-act"><span></span><button type="button" class="btn small danger" data-act="lab-del">מחק</button></div></div>`).join('') || '<p class="hint">אין בדיקות עדיין.</p>'}
      <div class="ops-form"><label>תאריך<input type="date" id="labDate" value="${todayISO()}"></label><label>סוג<select id="labType">${opt(LAB_TYPES)}</select></label>
      <label>תוצאה / הערה<input type="text" id="labNote"></label><button type="button" class="btn small primary" id="labAdd">הוסף בדיקה</button></div></details>`;
  }
  function wireLab(p) {
    const acc = document.getElementById('labAcc'); if (!acc) return;
    acc.addEventListener('click', (ev) => {
      const b = ev.target.closest('button'); if (!b) return;
      if (b.id === 'labAdd') { const date = document.getElementById('labDate').value; if (!date) return; labsOf(p.n).push({ id: Date.now(), date, type: document.getElementById('labType').value, note: document.getElementById('labNote').value.trim() }); saveLabs(); renderCallout(); const a = document.getElementById('labAcc'); if (a) a.open = true; }
      else if (b.dataset.act === 'lab-del') { const id = b.closest('.sc-item').dataset.id; labs[p.n] = labsOf(p.n).filter((e) => String(e.id) !== id); if (!labs[p.n].length) delete labs[p.n]; saveLabs(); renderCallout(); const a = document.getElementById('labAcc'); if (a) a.open = true; }
    });
  }

  // ---- תתי-חלקות / כמה זנים (ov[n].splits = [{id,label,dunam,crop,variety}]) ----
  const subsOf = (p) => { const o = overrides[p.n]; return o && Array.isArray(o.splits) ? o.splits.filter((s) => s && s.id) : []; };
  const subTag = (p, s, i) => `${displayName(p)}${p.label ? ' ' : ''}${s.label || ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח'][i] || i + 1}`;
  // פילוח דונם לפי גידול: כל תת-חלקה לפי הגידול שלה; מה שלא פוצל נשאר בגידול הראשי
  function cropShares(p) {
    if (p.inactive) return [];
    const main = getCrop27(p), subs = subsOf(p);
    if (!subs.length) return [{ crop: main, dunam: p.dunam, f: 1 }];
    const out = []; let used = 0;
    for (const s of subs) { const d = Number(s.dunam) || 0; used += d; out.push({ crop: (s.crop && s.crop.trim()) || main, dunam: d }); }
    if (p.dunam - used > 0.5) out.push({ crop: main, dunam: p.dunam - used });
    const tot = out.reduce((t, x) => t + x.dunam, 0) || 1;
    return out.map((x) => ({ ...x, f: x.dunam / tot }));
  }
  function renderSplitSection(p) {
    const subs = subsOf(p), sum = subs.reduce((t, s) => t + (Number(s.dunam) || 0), 0);
    const diff = Math.round((sum - p.dunam) * 10) / 10;
    const ind = !subs.length ? '' : Math.abs(diff) < 0.5 ? `<p class="hint ok">הסכום תואם: ${fmt(sum)} דונם.</p>` : `<p class="hint split-warn">סכום התתי-חלקות ${fmt(sum)} דונם, שטח החלקה ${fmt(p.dunam)} (${diff > 0 ? 'עודף' : 'חסר'} ${fmt(Math.abs(diff))} דונם).${diff < 0 ? ' היתרה נספרת בגידול הראשי.' : ''}</p>`;
    return `<details class="acc" id="splitAcc"><summary>תתי-חלקות (רק אם החלקה מחולקת)${subs.length ? ` (${subs.length})` : ''}</summary>
      ${subs.map((s, i) => `<div class="split-row" data-id="${esc(s.id)}"><b>${esc(subTag(p, s, i))}</b>
        <label>שם<input type="text" data-f="label" value="${esc(s.label || '')}" placeholder="א'"></label>
        <label>דונם<input type="number" data-f="dunam" inputmode="decimal" value="${esc(s.dunam ?? '')}"></label>
        <label>גידול<input type="text" data-f="crop" list="planlist" value="${esc(s.crop || '')}" placeholder="${esc(getCrop27(p) || '')}"></label>
        <label>זן<input type="text" data-f="variety" value="${esc(s.variety || '')}"></label>
        <button type="button" class="btn small danger" data-act="split-del">מחק</button></div>`).join('')}
      ${ind}
      <button type="button" class="btn small" id="splitAdd">+ חלק לתתי-חלקות / זנים</button>
      <datalist id="planlist">${cropPool().map((c) => `<option value="${esc(c)}">`).join('')}</datalist></details>`;
  }
  function wireSplit(p) {
    const acc = document.getElementById('splitAcc'); if (!acc) return;
    const save = (arr, rerender) => { const o = overrides[p.n] = overrides[p.n] || {}; if (arr.length) o.splits = arr; else delete o.splits; if (!Object.keys(o).length) delete overrides[p.n]; saveOverrides(); if (rerender) { renderCallout(); const a = document.getElementById('splitAcc'); if (a) a.open = true; } renderRows(); try { renderSeason(); } catch (e) { /* not ready */ } };
    acc.addEventListener('click', (ev) => {
      const b = ev.target.closest('button'); if (!b) return;
      const subs = subsOf(p).map((s) => ({ ...s }));
      if (b.id === 'splitAdd') {
        const left = Math.max(0, Math.round((p.dunam - subs.reduce((t, s) => t + (Number(s.dunam) || 0), 0)) * 10) / 10);
        subs.push({ id: String(Date.now()), label: ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח'][subs.length] || String(subs.length + 1), dunam: subs.length ? left : '', crop: '', variety: '' });
        save(subs, true);
      } else if (b.dataset.act === 'split-del') { const id = b.closest('.split-row').dataset.id; save(subs.filter((s) => s.id !== id), true); }
    });
    acc.addEventListener('change', (ev) => {
      const i = ev.target.closest('input[data-f]'); if (!i) return;
      const id = i.closest('.split-row').dataset.id, f = i.dataset.f;
      const subs = subsOf(p).map((s) => (s.id === id ? { ...s, [f]: f === 'dunam' ? (numOr(i.value) ?? '') : i.value.trim() } : { ...s }));
      save(subs, true);
    });
  }

  // ---- NDVI (Sentinel-2, daily pipeline writes ndvi.json / ndvi-history.json) ----
  let ndviData = null;
  let ndviHist = null;
  let histLoading = false;
  fetch('ndvi.json').then((r) => (r.ok ? r.json() : null)).then((d) => {
    ndviData = d; renderMap(); renderCallout(); renderFact();
  }).catch(() => {});
  function loadNdviHist() {
    if (ndviHist || histLoading) return;
    histLoading = true;
    fetch('ndvi-history.json').then((r) => (r.ok ? r.json() : {})).then((h) => {
      ndviHist = h; histLoading = false; renderCallout();
    }).catch(() => { ndviHist = {}; histLoading = false; });
  }
  // ---- שורות שה"מ (פרסומי ההדרכה, pipeline יומי כותב shaham.json) ----
  let shaham = null;
  fetch('shaham.json').then((r) => (r.ok ? r.json() : null)).then((d) => {
    shaham = d; renderCallout();
  }).catch(() => {});
  // מיפוי גידול משויך -> מפתח במקור שה"מ (כולל זנים: 'חיטה תחמיץ' -> 'חיטה', 'ענבי יין' -> 'כרם')
  const SHAHAM_MAP = [
    [/חיטה/, 'חיטה'], [/שיבולת/, 'שיבולת שועל'], [/בקיה/, 'בקיה'], [/תירס/, 'תירס'],
    [/אבוקדו/, 'אבוקדו'], [/ענב|כרם|גפן/, 'כרם'], [/אבטיח|מלון/, 'אבטיח'], [/קצח/, 'קצח'], [/מללי/, 'מללי'],
    [/בוטנ|אגוזי אדמה/, 'אגוזי אדמה'], [/כותנה/, 'כותנה'], [/עגבני/, 'עגבניות'],
  ];
  function shahamKey(crop) {
    if (!crop) return null;
    for (const [re, k] of SHAHAM_MAP) if (re.test(crop)) return k;
    return null;
  }
  function shahamBlock(p) {
    const key = shahamKey(getCrop27(p));
    const pubs = key && shaham && shaham.crops && shaham.crops[key];
    if (!pubs || !pubs.length) return '';
    const fmtD = (iso) => isoIL(iso);
    return `<details class="acc shaham"><summary>מדריך שה״מ · ${esc(key)}</summary>
      <ul class="shaham-list">${pubs.map((pub) => `<li><a href="${esc(pub.url)}" target="_blank" rel="noopener">${esc(pub.title)}</a> <span class="shdate">${esc(fmtD(pub.published))}</span></li>`).join('')}</ul>
      <p class="hint">${esc(shaham.source || 'פרסומי שה"מ')} · הקישורים ישירות לאתר gov.il · עודכן ${esc(fmtD(shaham.updated || ''))}</p>
    </details>`;
  }
  // ---- פרוטוקולים אגרונומיים (protocols.json, נבנה מקבצי ה-DOCX של נמרוד) ----
  let protocols = null;
  fetch('protocols.json').then((r) => (r.ok ? r.json() : null)).then((d) => { protocols = d; }).catch(() => {});
  const HEB_MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
  function sectionIsNow(title) {
    const found = [];
    HEB_MONTHS.forEach((m, i) => { const ix = title.indexOf(m); if (ix >= 0) found.push([ix, i]); });
    if (!found.length) return false;
    found.sort((a, b) => a[0] - b[0]);
    const a = found[0][1], b = found[found.length - 1][1], cur = new Date().getMonth();
    return a <= b ? (cur >= a && cur <= b) : (cur >= a || cur <= b);
  }
  const PROTOCOL_MAP = [
    [/חיטה/, 'חיטה'], [/שיבולת/, 'שיבולת שועל'], [/בקיה|תלתן/, 'בקיה'], [/תירס/, 'תירס'],
    [/ענב|כרם|גפן/, 'כרם'], [/אבטיח|מללי/, 'אבטיח'], [/קצח/, 'קצח'], [/חמני/, 'חמניות'],
    [/בוטנ|אגוזי אדמה/, 'אגוזי אדמה'], [/כותנה/, 'כותנה'],
  ];
  function protocolKey(crop) {
    if (!crop) return null;
    for (const [re, k] of PROTOCOL_MAP) if (re.test(crop)) return k;
    return null;
  }
  function protocolBlock(p) {
    const key = protocolKey(getCrop27(p));
    const pr = key && protocols && protocols.crops && protocols.crops[key];
    if (!pr) return '';
    const ppis = '<p class="proto-ppis">חובה לאמת רישוי עדכני, מינון ו-PHI במאגר PPIS לפני כל ריסוס</p>';
    const links = [pr.docUrl ? `<a href="${esc(pr.docUrl)}" target="_blank" rel="noopener">מסמך אב (Google Docs)</a>` : '', pr.notebookUrl ? `<a href="${esc(pr.notebookUrl)}" target="_blank" rel="noopener">NotebookLM</a>` : ''].filter(Boolean).join(' · ');
    return `<details class="acc proto"><summary>פרוטוקול אגרונומי · ${esc(pr.label)}${pr.status ? ` <span class="nowtag">${esc(pr.status)}</span>` : ''}</summary>
      ${pr.warning ? `<p class="proto-warn">${esc(pr.warning)}</p>` : ''}
      ${links ? `<p class="hint">${links}</p>` : ''}
      <div class="proto-secs">${(pr.sections || []).map((s) => {
        const now = sectionIsNow(s.h);
        const plant = /הגנת הצומח|הדברת|ניטור/.test(s.h);
        return `<details class="proto-sec${now ? ' now' : ''}"${now ? ' open' : ''}><summary>${esc(s.h)}${now ? ' <span class="nowtag">עכשיו</span>' : ''}</summary><div class="proto-body">${plant ? ppis : ''}${s.html}</div></details>`;
      }).join('')}</div>
      <p class="hint">${esc(protocols.source)} · מידע מנחה, לא תחליף לשיקול דעת אגרונומי ולתווית התכשיר</p>
    </details>`;
  }
  // ---- חוקי מחזור זרעים (rotation-rules.json): גידול, מינימום שנות הפסקה, סיבה ----
  let rotRules = { targetYear: 2027, rules: [] };
  fetch('rotation-rules.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).then((d) => {
    if (d && Array.isArray(d.rules)) { rotRules = d; refreshRot(); }
  }).catch(() => {});
  function refreshRot() { try { if (sel) renderCallout(); renderAlerts(); } catch (e) { /* not ready */ } }
  const ruleMatches = (pats, crop) => (pats || []).some((m) => crop && String(crop).toLowerCase().includes(String(m).toLowerCase()));
  // היסטוריית גידולים של חלקה לבדיקת מחזור: רשומות ידניות עם שנה, ונתון המשרד (שנת העדכון, משוערת)
  function rotHistory(p, beforeYear) {
    const o = overrides[p.n] || {};
    const out = [];
    if (Array.isArray(o.history)) for (const h of o.history) { const y = Number(h.year); if (h.crop && y && y < beforeYear) out.push({ year: y, crop: h.crop, src: h.src || 'עודכן ידנית', approx: false }); }
    const my = p.upd ? new Date(p.upd).getFullYear() : null;
    if (p.crop && my && my < beforeYear && !out.some((h) => h.crop === p.crop)) out.push({ year: my, crop: p.crop, src: 'משרד החקלאות', approx: true });
    return out;
  }
  // מחזיר רשימת הפרות לשיוך הגידול crop לחלקה p (בשנת היעד)
  function rotationCheck(p, crop) {
    const Y = rotRules.targetYear || 2027, hist = rotHistory(p, Y), out = [];
    for (const r of rotRules.rules || []) {
      if (!ruleMatches(r.match || [r.crop], crop)) continue;
      const prevPats = r.previous && r.previous.length ? r.previous : (r.match || [r.crop]);
      const hits = hist.filter((h) => ruleMatches(prevPats, h.crop));
      if (!hits.length) continue;
      const last = hits.reduce((a, b) => (b.year > a.year ? b : a));
      const gap = Y - last.year - 1;
      if (gap < r.minBreakYears) out.push({ rule: r, last, gap, ok: last.year + r.minBreakYears + 1 });
    }
    return out;
  }
  function rotText(p, crop, v) {
    const when = v.last.approx ? `${v.last.year} (שנה משוערת לפי עדכון ${v.last.src})` : `${v.last.year} (${v.last.src})`;
    return `חוק מחזור זרעים: ${crop} בחלקה ${displayName(p)}. ${v.last.crop} נרשם בה ב-${when}, הפסקה של ${Math.max(0, v.gap)} שנים בלבד. הכלל: ${v.rule.minBreakYears} שנים לפחות בין שתילות${v.rule.reason ? ', ' + v.rule.reason : ''}. מועד מוקדם מותר: ${v.ok}.`;
  }
  let rotNotice = null; // {n, texts, prev:{crop,cropSrc}}: אזהרה אחרי שיוך, עם ביטול
  function assignCrop(p, crop, src) {
    const o = overrides[p.n] = overrides[p.n] || {};
    const prev = { crop: o.crop, cropSrc: o.cropSrc };
    o.crop = crop; o.cropSrc = src;
    saveOverrides();
    const vs = rotationCheck(p, crop);
    rotNotice = vs.length ? { n: p.n, texts: vs.map((v) => rotText(p, crop, v)), prev } : null;
  }
  function rotBlock(p) {
    const crop = getCrop27(p);
    if (!crop) return '';
    const vs = rotationCheck(p, crop);
    if (!vs.length) return '';
    const undo = rotNotice && rotNotice.n === p.n ? ' <button type="button" class="btn small" id="rotUndo">בטל שיוך</button>' : '';
    return `<div class="rotwarn">${vs.map((v) => esc(rotText(p, crop, v))).join('<br>')}${undo}<div class="rot-note">אפשר להמשיך אם החלטת אחרת, זו אזהרה ולא חסימה. אם הנתון על ההיסטוריה שגוי, תקן בעריכת החלקה.</div></div>`;
  }

  // ---- הזמנות עבודה (log.orders, מסונכרן כמו שאר היומן) ----
  // הזמנה: {id, created, due, type, parcels:[n..], material, dose, who, note, status:'pending'|'done', doneAt?, cost?}
  const ordersOf = () => log.orders || (log.orders = []);
  const ordParcels = (o) => o.parcels.map((n) => parcelByN.get(Number(n))).filter(Boolean);
  const ordArea = (o) => ordParcels(o).reduce((s, p) => s + p.dunam, 0);
  const fmtD = (d) => (d ? isoIL(d) : '');
  function ordText(o) {
    const active = ordParcels(o);
    const ps = active.map((p) => { const nm = getName(p); return nm ? `${displayName(p)} (${nm})` : displayName(p); }).join(', ');
    return [`הזמנת עבודה: ${o.type}`, `חלקות: ${ps} (${fmt(ordArea(o))} דונם)`, o.material ? `חומר: ${o.material}` : '', o.dose ? `מינון: ${o.dose}` : '', o.due ? `מועד רצוי: ${fmtD(o.due)}` : '', o.who ? `מבצע: ${o.who}` : '', o.note ? `הערה: ${o.note}` : '', (() => { const fp = active[0]; return fp ? `ניווט לחלקה ${displayName(fp)}:\nWaze: ${wazeUrl(fp)}\nGoogle Maps: ${gmapsUrl(fp)}` : ''; })()].filter(Boolean).join('\n');
  }
  function ordCard(o) {
    const late = o.status === 'pending' && o.due && o.due < todayStr();
    const ps = ordParcels(o).map((p) => `<button type="button" class="al-p" data-n="${p.n}">${esc(displayName(p))}</button>`).join('');
    const head = `<b>${esc(o.type)}</b> · ${fmt(ordArea(o))} דונם ${ps}`;
    const meta = [o.material ? `חומר: ${esc(o.material)}` : '', o.dose ? `מינון: ${esc(o.dose)}` : '', o.who ? `מבצע: ${esc(o.who)}` : '', o.note ? esc(o.note) : ''].filter(Boolean).join(' · ');
    if (o.status === 'done') return `<div class="ord done" data-id="${o.id}"><div>${head}</div><div class="ord-meta">בוצע ${fmtD(o.doneAt)}${o.cost ? ` · עלות ${fmtIls(o.cost)}` : ''}${meta ? ' · ' + meta : ''}</div><div class="ord-act"><button type="button" class="btn small" data-act="reopen">החזר לממתין</button></div></div>`;
    return `<div class="ord${late ? ' late' : ''}" data-id="${o.id}"><div>${late ? '<b class="late-tag">באיחור</b> ' : ''}${head}</div><div class="ord-meta">${o.due ? `מועד: ${fmtD(o.due)}${late ? ' (עבר)' : ''}` : 'ללא מועד'}${meta ? ' · ' + meta : ''}</div>
      <div class="ord-act"><button type="button" class="btn small primary" data-act="done">בוצע</button><button type="button" class="btn small wa" data-act="wa">שלח בוואטסאפ</button><button type="button" class="btn small" data-act="copy">העתק טקסט</button><button type="button" class="btn small" data-act="del">מחק</button></div>
      <div class="ord-done" hidden><input type="date" class="od-date" value="${todayStr()}"><input type="number" class="od-cost" placeholder="עלות כוללת ₪ (רשות)" min="0" inputmode="decimal">${isSpray(o.type) ? '<input type="number" class="od-phi" placeholder="ימי המתנה PHI (רשות)" min="0" inputmode="numeric">' : ''}<button type="button" class="btn small primary" data-act="confirm">שמור כבוצע</button></div></div>`;
  }
  function renderOrders() {
    const el = document.getElementById('ordList');
    if (!el) return;
    const all = ordersOf().filter((o) => ordParcels(o).length);
    const pend = all.filter((o) => o.status !== 'done').sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
    const done = all.filter((o) => o.status === 'done').sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || ''));
    el.innerHTML = (pend.length ? pend.map(ordCard).join('') : '<p class="mp-muted ord-empty">אין הזמנות ממתינות.</p>')
      + (done.length ? `<details class="acc"><summary>בוצעו (${done.length})</summary>${done.map(ordCard).join('')}</details>` : '');
  }
  function ordersBlock(p) {
    const mine = ordersOf().filter((o) => o.status !== 'done' && ordParcels(o).includes(p));
    const lines = mine.map((o) => `<li>${esc(o.type)}${o.due ? ` · ${fmtD(o.due)}` : ''}${o.material ? ` · ${esc(o.material)}` : ''}${o.who ? ` · ${esc(o.who)}` : ''}</li>`).join('');
    return `<div class="ord-card"><b>${SVG_WR} הזמנות עבודה${mine.length ? ` (${mine.length} ממתינות)` : ''}</b>${lines ? `<ul>${lines}</ul>` : ' <span class="mp-muted">אין</span>'} <button type="button" class="btn small" id="ordForParcel">+ הזמנה לחלקה ${esc(displayName(p))}</button></div>`;
  }
  function markDone(o, date, cost, phi) {
    o.status = 'done'; o.doneAt = date; if (cost > 0) o.cost = cost; else delete o.cost;
    const area = ordArea(o);
    ordParcels(o).forEach((p, i) => {
      const e = { id: Date.now() + i, date, op: o.type, orderId: o.id };
      if (o.material) e.chem = o.material;
      const note = [o.dose ? 'מינון ' + o.dose : '', o.who ? 'מבצע ' + o.who : '', o.note].filter(Boolean).join(' · ');
      if (note) e.note = note;
      if (cost > 0 && area > 0) e.cost = Math.round(cost * p.dunam / area * 100) / 100;
      if (phi > 0 && isSpray(o.type)) e.phi = phi;
      (log[p.n] = log[p.n] || []).push(e);
    });
  }
  function reopenOrder(o) {
    for (const p of ordParcels(o)) if (log[p.n]) log[p.n] = log[p.n].filter((e) => e.orderId !== o.id);
    o.status = 'pending'; delete o.doneAt; delete o.cost;
  }
  function afterOrderChange() { saveLog(); renderOrders(); renderSeason(); if (sel) renderCallout(); }
  // בורר חלקות להזמנה: לחיצה על מספר מוסיפה/מסירה, לחיצה על גידול בוחרת את כל חלקותיו, וסך הדונם מחושב
  let ordSel = [];
  function setOrdSel(ns) { ordSel = [...new Set(ns)].sort((a, b) => a - b); const hid = document.getElementById('ordParcels'); if (hid) hid.value = ordSel.join(','); renderOrdPicker(); }
  function renderOrdPicker() {
    const grid = document.getElementById('ordGrid'); if (!grid) return;
    const fam = new Map();
    for (const p of parcels) { if (p.inactive) continue; const f = cropFam(p); if (f) { const e = fam.get(f.key) || { color: f.color, ns: [] }; e.ns.push(p.n); fam.set(f.key, e); } }
    document.getElementById('ordCrops').innerHTML = [...fam.entries()].map(([k, e]) => { const all = e.ns.every((n) => ordSel.includes(n)); return `<button type="button" class="hs-chip ord-crop" data-crop="${esc(k)}" data-off="${!all}"><i style="background:${e.color}"></i>${esc(k)} (${e.ns.length})</button>`; }).join('');
    grid.innerHTML = parcels.filter((p) => !p.inactive).map((p) => `<button type="button" class="ord-n${p.label ? ' wide' : ''}${ordSel.includes(p.n) ? ' on' : ''}" data-n="${p.n}" title="${fmt(p.dunam)} דונם">${esc(displayName(p))}</button>`).join('');
    const area = ordSel.reduce((t, n) => t + ((parcels.find((p) => p.n === n) || {}).dunam || 0), 0);
    document.getElementById('ordSum').innerHTML = ordSel.length ? `נבחרו <b>${ordSel.length}</b> חלקות · <b>${fmt(area)}</b> דונם` : 'לא נבחרו חלקות. לחץ על מספרי חלקות או על גידול';
  }
  (function initOrders() {
    const list = document.getElementById('ordList'); if (!list) return;
    list.addEventListener('click', (ev) => {
      const al = ev.target.closest('.al-p'); if (al) { showTab('home', false); sel = Number(al.dataset.n); editing = false; renderMap(); renderCallout(); callout.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
      const b = ev.target.closest('button[data-act]'); if (!b) return;
      const card = b.closest('.ord'); const o = ordersOf().find((x) => String(x.id) === card.dataset.id); if (!o) return;
      const act = b.dataset.act;
      if (act === 'done') { card.querySelector('.ord-done').hidden = false; return; }
      if (act === 'confirm') { markDone(o, card.querySelector('.od-date').value || todayStr(), Number(card.querySelector('.od-cost').value) || 0, card.querySelector('.od-phi') ? Math.round(Number(card.querySelector('.od-phi').value)) || 0 : 0); afterOrderChange(); return; }
      if (act === 'reopen') { reopenOrder(o); afterOrderChange(); return; }
      if (act === 'del') { if (confirm('למחוק את ההזמנה?')) { if (o.status === 'done') reopenOrder(o); log.orders = ordersOf().filter((x) => x !== o); afterOrderChange(); } return; }
      if (act === 'wa') { window.open('https://wa.me/?text=' + encodeURIComponent(ordText(o)), '_blank', 'noopener'); return; }
      if (act === 'copy') { const t = ordText(o); (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => { b.textContent = 'הועתק ✓'; }).catch(() => { prompt('העתק:', t); }); }
    });
    document.getElementById('ordGrid').addEventListener('click', (ev) => { const b = ev.target.closest('.ord-n'); if (!b) return; const n = Number(b.dataset.n); setOrdSel(ordSel.includes(n) ? ordSel.filter((x) => x !== n) : ordSel.concat(n)); });
    document.getElementById('ordCrops').addEventListener('click', (ev) => {
      const b = ev.target.closest('.ord-crop'); if (!b) return;
      const ns = parcels.filter((p) => !p.inactive && (() => { const f = cropFam(p); return f && f.key === b.dataset.crop; })()).map((p) => p.n);
      const all = ns.every((n) => ordSel.includes(n));
      setOrdSel(all ? ordSel.filter((n) => !ns.includes(n)) : ordSel.concat(ns));
    });
    renderOrdPicker();
    document.getElementById('ordAdd').addEventListener('click', () => {
      const msg = document.getElementById('ordMsg');
      const type = document.getElementById('ordType').value.trim();
      const ns = ordSel.slice();
      const bad = ns.filter((n) => !parcels.some((p) => p.n === n));
      if (!type) { msg.textContent = 'חסר סוג עבודה'; return; }
      if (!ns.length || bad.length) { msg.textContent = bad.length ? `חלקות לא קיימות: ${bad.join(', ')}` : 'חסרות חלקות'; return; }
      const v = (id) => document.getElementById(id).value.trim();
      ordersOf().push({ id: Date.now(), created: todayStr(), due: document.getElementById('ordDue').value || '', type, parcels: ns, material: v('ordMaterial'), dose: v('ordDose'), who: v('ordWho'), note: v('ordNote'), status: 'pending' });
      ['ordType', 'ordMaterial', 'ordDose', 'ordWho', 'ordDue', 'ordNote'].forEach((id) => { document.getElementById(id).value = ''; }); setOrdSel([]);
      msg.textContent = 'ההזמנה נוצרה';
      afterOrderChange();
    });
  })();

  // ---- סטטוס אגרונומי עכשיו (agronomy-rules.json, נגזר מ-protocols.json) ----
  let agroRules = null;
  fetch('agronomy-rules.json').then((r) => (r.ok ? r.json() : null)).then((d) => { agroRules = d; if (sel) renderCallout(); renderAlerts(); }).catch(() => {});
  const dayDiff = (iso) => { const d = new Date(iso + 'T00:00:00'); const t = new Date(); t.setHours(0, 0, 0, 0); return Math.round((t - d) / 864e5); };
  function agroStage(p) {
    const key = shahamKey(getCrop27(p));
    const rules = key && agroRules && agroRules.crops && agroRules.crops[key];
    if (!rules) return null;
    const ov = overrides[p.n] || {};
    const dSow = ov.sowing ? dayDiff(ov.sowing) : null;
    const dEme = ov.emergence ? dayDiff(ov.emergence) : null;
    const dGerm = ov.germination ? dayDiff(ov.germination) : null;
    const month = new Date().getMonth() + 1;
    let st = null, note = '';
    if (rules.basis === 'emergence') {
      if (dEme != null && dEme >= 0) {
        const L = rules.stages;
        st = L.find((x) => dEme >= x.minDay && dEme < x.maxDay) || (dEme >= L[L.length - 1].maxDay ? { ...L[L.length - 1], past: true } : null);
      } else if (dEme != null && dEme < 0) note = 'תאריך ההצצה עוד לא הגיע';
      else note = dGerm != null ? 'הצצה עוד לא הוזנה. השלב ייקבע לפי ימים מהצצה, הזן תאריך הצצה' : 'הזן תאריך הצצה (בסקשן "זריעה ושלב פנולוגי") לקבלת שלב אוטומטי';
    } else {
      if (ov.pheno) st = rules.stages.find((x) => (x.pheno || []).includes(ov.pheno)) || null;
      if (st) note = 'לפי השלב הפנולוגי שעודכן';
      if (!st) st = rules.stages.find((x) => (x.months || []).includes(month)) || null;
      if (st && !note && rules.note) note = 'לפי חודש (קירוב). עדכן שלב פנולוגי לדיוק';
    }
    return { rules, st, dSow, dEme, dGerm, note, annual: rules.basis === 'emergence' };
  }

  // ---- מזג אוויר (weather.json, Open-Meteo) והשקיה יומית ----
  let weather = null;
  fetch('weather.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).then((d) => {
    if (d && d.today && Array.isArray(d.back)) { weather = d; if (sel) renderCallout(); renderAlerts(); }
  }).catch(() => {});
  // גשם שירד עד עכשיו (מודל, לא מדידה): סכום שעות היום שהסתיימו, מ-Open-Meteo חי; גיבוי: weather.json
  let wxLive = null;
  function sumSoFar(times, vals) {
    const now = new Date(), today = isoLocal(0), h = now.getHours();
    let sum = 0, any = false;
    (times || []).forEach((t, i) => { if (String(t).slice(0, 10) === today && Number(String(t).slice(11, 13)) < h && vals[i] != null) { sum += vals[i]; any = true; } });
    return any ? sum : null;
  }
  fetch('https://api.open-meteo.com/v1/forecast?latitude=32.74&longitude=35.24&timezone=Asia/Jerusalem&hourly=precipitation&daily=precipitation_sum&forecast_days=1')
    .then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (d && d.hourly && d.daily) { wxLive = { total: d.daily.precipitation_sum[0], sofar: sumSoFar(d.hourly.time, d.hourly.precipitation), at: new Date() }; renderAlerts(); }
    }).catch(() => {});
  function rainSoFar() {
    if (wxLive && wxLive.sofar != null) return wxLive.sofar;
    return weather && weather.hourly ? sumSoFar(weather.hourly.time, weather.hourly.precipitation) : null;
  }
  function rainTodayForecast(t) { return wxLive && wxLive.total != null ? wxLive.total : (t.rain || 0); }
  const wxDay = (iso) => weather && ([weather.today].concat(weather.back || [], weather.forecast || []).find((x) => x && x.date === iso) || null);
  const isoLocal = (off) => { const d = new Date(); d.setDate(d.getDate() + (off || 0)); return d.toLocaleDateString('en-CA'); };
  function wxToday() { return wxDay(isoLocal(0)) || (weather && weather.today) || null; }
  function wxStaleDays() { if (!weather || !weather.today) return null; return dayDiff(weather.today.date); }
  // Kc כטקסט ("0.85 – 1.05") -> {lo, hi, mid}; טקסט בלי מספרים/מנות = אין חישוב
  function parseKc(s) {
    if (s == null || /מנות/.test(String(s))) return null;
    const m = String(s).match(/^\s*(\d+(?:\.\d+)?)\s*(?:[–\-]\s*(\d+(?:\.\d+)?))?/);
    if (!m) return null;
    const lo = Number(m[1]), hi = m[2] != null ? Number(m[2]) : lo;
    return { lo, hi, mid: (lo + hi) / 2, txt: m[2] != null && lo !== hi ? `${m[1]}–${m[2]}` : m[1] };
  }
  // גשם יעיל ליום (ורטיסול כבד, עמק יזרעאל): מתחת ל-max(5, ET0) לא נספר; אחרת min(0.7*P, 25) מ"מ
  function effRainDay(P, et0) {
    P = Number(P) || 0;
    if (P < Math.max(5, Number(et0) || 0)) return 0;
    return Math.min(P * 0.7, 25);
  }
  window.__effRainDay = effRainDay;
  const isIrrigated = cropIrrigated; // תשתית בלבד לא מספיקה: חיטה לא מושקית (חוץ מ-132)
  const n1 = (v) => (Math.round(v * 10) / 10).toLocaleString('he-IL', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  function irrigationLine(p, st) {
    if (isWheat(p) && p.n !== 3) {
      const note = wheatIrrigationNote(p);
      return note ? `<div class="ag-water"><div class="ag-wl">${SVG_DROP} ${esc(note)}</div></div>` : '';
    }
    if (!weather || !st || !isIrrigated(p)) return '';
    const kc = parseKc(st.kc);
    if (!kc || kc.mid <= 0) return '';
    const t = wxToday();
    if (!t || t.et0 == null) return '';
    const stale = wxStaleDays();
    const dose = t.et0 * kc.mid;                       // מ"ק לדונם (1 מ"מ = 1 מ"ק/ד')
    const total = dose * p.dunam;
    let sum = 0, effRain = 0;
    for (const d of weather.back || []) { if (d.et0 != null) sum += d.et0 * kc.mid; effRain += effRainDay(measuredRain(d.date) != null ? measuredRain(d.date) : d.rain, d.et0); }
    const week = Math.max(0, sum - effRain);            // גשם יעיל לא יוצר זיכוי: המינימום 0
    const rainNote = effRain > 0 ? ` (בניכוי גשם יעיל ${n1(effRain)} מ"מ)` : '';
    return `<div class="ag-water">
      <div class="ag-wl">${SVG_DROP} ${p.n === 3 && isWheat(p) ? 'השקיית עזר אפשרית (C9), מומלץ היום:' : 'מומלץ היום:'} <b>${n1(dose)} מ"ק/ד'</b> (סה"כ <b>${n1(total)} מ"ק</b> לחלקה) · 7 ימים: <b>${n1(week)} מ"ק/ד'</b>${rainNote}</div>
      <div class="ag-wsub">ET0 ${n1(t.et0)} מ"מ × Kc ${esc(kc.txt)}${kc.lo !== kc.hi ? ` (אמצע ${n1(kc.mid)})` : ''}${t.rain >= 1 ? ` · תחזית גשם להיום ${n1(t.rain)} מ"מ` : ''}${stale != null && stale > 1 ? ` · נתוני מזג אוויר ישנים (${stale} ימים)` : ''}</div>
    </div>`;
  }
  // ---- מרכז התראות ומשימות היום ----
  function phiAlerts() {
    const t = new Date(); t.setHours(0, 0, 0, 0);
    const out = [];
    for (const p of parcels) {
      if (p.inactive) continue;
      for (const e of logOf(p.n)) {
        const phi = Number(e.phi);
        if (!(phi > 0) || !e.date) continue;
        const rel = new Date(e.date + 'T00:00:00'); rel.setDate(rel.getDate() + phi);
        const left = Math.round((rel - t) / 864e5);
        if (left >= 0) out.push({ n: p.n, chem: e.chem || e.op, rel, left });
      }
    }
    return out.sort((a, b) => a.left - b.left);
  }
  function alertData() {
    const phi = phiAlerts();
    const crit = {};
    for (const p of parcels) {
      if (p.inactive) continue;
      const a = agroStage(p);
      if (a && a.st && a.st.critical) {
        const k = a.rules.label + '|' + a.st.stage;
        (crit[k] = crit[k] || { crop: a.rules.label, stage: a.st.stage, ns: [] }).ns.push(p.n);
      }
    }
    const wx = [];
    const t = wxToday();
    if (t) {
      const f = (weather.forecast || []).find((x) => x.date === isoLocal(1)) || null;
      const heavyToday = rainTodayForecast(t) >= 10, heavyTmr = f && (f.rain || 0) >= 10;
      if (heavyToday || heavyTmr) {
        const mm = heavyToday ? rainTodayForecast(t) : f.rain;
        const vines = parcels.filter((p) => !p.inactive && shahamKey(getCrop27(p)) === 'כרם').map((p) => p.n);
        wx.push({ text: `${heavyToday ? `צפויים היום (תחזית) ${n1(mm)} מ"מ` : `צפויים מחר ${n1(mm)} מ"מ`}. בדוק כניסת כלים לקרקע כבדה, ואל תשקה.`, ns: [] });
        if (vines.length) wx.push({ text: `גשם ולחות: סיכון לכימשון (Downy mildew) בכרם. שקול ניטור וטיפול מונע.`, ns: vines });
      }
    }
    const rot = [];
    for (const p of parcels) { if (p.inactive) continue; const c = getCrop27(p); if (!c) continue; for (const v of rotationCheck(p, c)) rot.push({ n: p.n, text: rotText(p, c, v) }); }
    return { phi, crit: Object.values(crit), wx, rot };
  }
  const alertsEl = document.getElementById('alerts');
  // גשם נמדד ידנית (תחנת שכן): נשמר ביומן תחת המפתח 'rain' ולכן מסונכרן כמו שאר הרשומות
  let rainFile = null;
  try { rainFile = JSON.parse(localStorage.getItem('gadash-rainfile-v1')); } catch (e) { /* none */ }
  fetch('rain-measured.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).then((d) => {
    if (d && d.season) { rainFile = d; try { localStorage.setItem('gadash-rainfile-v1', JSON.stringify(d)); } catch (e) { /* ignore */ } try { renderAlerts(); } catch (e) { /* not ready */ } }
  }).catch(() => {});
  function measuredRain(date) {
    const e = logOf('rain').find((x) => x.date === date); if (e) return e.mm;
    const f = rainFile && (rainFile.days || []).find((x) => x.date === date); return f ? f.mm : null;
  }
  // אותה עדיפות כמו בחישוב ההשקיה: הזנה ידנית גוברת על קובץ התחנה לאותו תאריך.
  function rainReadings() {
    const byDate = new Map();
    for (const x of logOf('rain')) if (!byDate.has(x.date)) byDate.set(x.date, x);
    for (const x of rainFile?.days || []) if (!byDate.has(x.date)) byDate.set(x.date, { ...x, file: true });
    return [...byDate.values()];
  }
  function rainSeason(readings) {
    if (!rainFile?.season) return null;
    const { asOf, totalMm } = rainFile.season;
    // הבסיס כבר כולל את היום של asOf; מצרפים קריאה אחת לכל יום מאוחר יותר.
    return totalMm + readings.reduce((total, { date, mm }) => {
      const n = Number(mm);
      return date > asOf && Number.isFinite(n) && n >= 0 ? total + n : total;
    }, 0);
  }
  function addMeasuredRain(date, mm) {
    log.rain = logOf('rain').filter((x) => x.date !== date).concat([{ id: Date.now(), date, mm, src: 'תחנת שכן' }]);
    saveLog();
  }
  function rainMeasBlock() {
    const readings = rainReadings();
    const rows = readings.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 7);
    const list = rows.length ? `<ul class="rm-list">${rows.map((e) => `<li>${esc(isoIL(e.date))} · <b>${n1(e.mm)}</b> מ"מ ${e.file ? '' : `<button type="button" class="rm-del" data-id="${e.id}" aria-label="מחיקה">${SVG_X}</button>`}</li>`).join('')}</ul>` : '';
    const seasonTotal = rainSeason(readings);
    const rep = rainFile && rainFile.reportedTotals;
    const repRows = rep ? [
      ['מתחילת החודש', rep.monthToDateMm],
      ['מתחילת השנה', rep.yearToDateMm],
    ].filter(([, mm]) => Number.isFinite(mm)) : [];
    const reported = repRows.length ? `<details class="rm-station"${alertsEl.dataset.rmstation === '1' ? ' open' : ''}>
      <summary>סיכומי התחנה</summary><p class="rm-note">לפי דיווח התחנה ל-${esc(isoIL(rep.asOf))}:</p>
      <ul class="rm-list">${repRows.map(([period, mm]) => `<li>${period}: <b>${n1(mm)}</b> מ"מ</li>`).join('')}</ul></details>` : '';
    const rainUpdated = [rep && rep.asOf, rainFile && rainFile.season && rainFile.season.asOf, ...readings.map((e) => e.date)].filter(Boolean).sort().pop();
    const rainAgeDays = rainUpdated ? Math.floor((new Date(isoLocal(0)) - new Date(rainUpdated)) / 86400000) : null;
    const rainStale = rainAgeDays !== null && rainAgeDays > 3 ? ` · <span class="al-stale">עודכן לאחרונה ${esc(isoIL(rainUpdated))}, לא מעודכן</span>` : (rainUpdated ? ` · עודכן ${esc(isoIL(rainUpdated))}` : '');
    return `<details class="rm"${alertsEl.dataset.rmopen === '1' ? ' open' : ''}><summary>${SVG_DROP}<span>גשם נמדד (תחנת שכן)${seasonTotal !== null ? ` · <span class="rm-season-value">העונה <b>${n1(seasonTotal)}</b> מ"מ</span>` : ''}${rainStale} · <span class="rm-season-value">לחץ להזנה</span></span></summary>
      <div class="rm-form"><label>תאריך <input type="date" id="rmDate" value="${isoLocal(-1)}" max="${isoLocal(0)}"></label>
      <label>מ"מ <input type="number" id="rmMm" min="0" step="0.1" inputmode="decimal" placeholder="10.2"></label>
      <button type="button" class="btn small primary" id="rmAdd">שמור</button></div>
      <p class="rm-note">גשם נמדד גובר על המודל לחישוב ההשקיה. הזנה ידנית מחליפה את מדידת התחנה לאותו יום.</p>${list}${reported}</details>`;
  }

  // ---- רוח וריסוס: Open-Meteo חי, שני אזורים ----
  let windData = null;
  const WIND_SPOTS = [
    { name: 'הסוללים / עמק יזרעאל', lat: 32.74, lon: 35.24 },
    { name: 'בקעת בית נטופה', lat: 32.85, lon: 35.35 },
  ];
  const DIR_HE = ['צפונית','צפון-מזרחית','מזרחית','דרום-מזרחית','דרומית','דרום-מערבית','מערבית','צפון-מערבית'];
  function windBlock() {
    if (!windData) return '<div class="al-wx">🌬 רוח וריסוס: טוען תחזית…</div>';
    const dayLabel = (off) => off === 0 ? 'היום' : 'מחר';
    let html = '';
    for (const spot of windData) {
      for (const off of [0, 1]) {
        const date = isoLocal(off);
        const hours = [];
        spot.hourly.time.forEach((t, i) => {
          if (!t.startsWith(date)) return;
          const h = Number(t.slice(11, 13));
          if (h < 5 || h > 19) return;
          hours.push({ h, v: spot.hourly.wind_speed_10m[i], g: spot.hourly.wind_gusts_10m[i], d: spot.hourly.wind_direction_10m[i] });
        });
        if (!hours.length) continue;
        const seg = (a, b) => {
          const xs = hours.filter((x) => x.h >= a && x.h < b);
          if (!xs.length) return '';
          const vmax = Math.round(Math.max(...xs.map((x) => x.v)));
          const gmax = Math.round(Math.max(...xs.map((x) => x.g)));
          const dir = DIR_HE[Math.round(xs[Math.floor(xs.length / 2)].d / 45) % 8];
          return `${vmax} (משבים ${gmax}) ${dir}`;
        };
        const good = hours.filter((x) => x.v <= 20 && x.g <= 32);
        let win = 'אין חלון ריסוס נוח';
        if (good.length) {
          let best = [good[0].h, good[0].h], cur = [good[0].h, good[0].h];
          for (const x of good.slice(1)) {
            if (x.h === cur[1] + 1) cur[1] = x.h;
            else { if (cur[1] - cur[0] > best[1] - best[0]) best = cur; cur = [x.h, x.h]; }
          }
          if (cur[1] - cur[0] > best[1] - best[0]) best = cur;
          win = `חלון ריסוס אפשרי: ${String(best[0]).padStart(2, '0')}:00–${String(best[1] + 1).padStart(2, '0')}:00 (מעל 15 קמ״ש להיזהר מסחף)`;
        }
        html += `<div class="al-wx">🌬 <b>${esc(spot.name)} · ${dayLabel(off)}</b> · בוקר ${seg(5, 11)} · צהריים ${seg(11, 16)} · ערב ${seg(16, 20)} קמ״ש · <b>${win}</b></div>`;
      }
    }
    return html + '<div class="al-wx" style="opacity:.75">רוח: מודל Open-Meteo. להחלטת ריסוס בדוק גם תחנת משרד החקלאות הקרובה.</div>';
  }
  Promise.all(WIND_SPOTS.map((s) => fetch(`https://api.open-meteo.com/v1/forecast?latitude=${s.lat}&longitude=${s.lon}&hourly=wind_speed_10m,wind_gusts_10m,wind_direction_10m&forecast_days=2&timezone=Asia%2FJerusalem`)
    .then((r) => (r.ok ? r.json() : null)).then((d) => (d && d.hourly ? { name: s.name, hourly: d.hourly } : null)).catch(() => null)))
    .then((rows) => { windData = rows.filter(Boolean); if (windData.length) renderAlerts(); });


  // ---- דף תחזית: Open-Meteo חי, 7 ימים, שני אזורים, המלצות שטח ----
  let fcData = null, fcSpot = 0, fcLoading = false, fcUpdated = null;
  const fcNum = (v, d) => (v == null || !isFinite(v) ? '—' : Number(v).toFixed(d || 0));
  function fcTraffic(avg, gust) {
    if (avg > 20 || gust >= 30) return { k: 'red', t: 'אדום, לא לרסס' };
    if (avg >= 5 && avg <= 15) return { k: 'green', t: 'ירוק, חלון ריסוס' };
    if (avg < 5) return { k: 'yellow', t: 'צהוב, שקט מדי, חשש אינברסיה בבוקר' };
    return { k: 'yellow', t: 'צהוב, להיזהר מסחף' };
  }
  function fcHours(d, date) {
    const H = d.hourly, out = [];
    H.time.forEach((t, i) => {
      if (!t.startsWith(date)) return;
      const h = Number(t.slice(11, 13));
      if (h < 6 || h > 20) return;
      out.push({ h, temp: H.temperature_2m[i], rain: H.precipitation[i], prob: H.precipitation_probability[i],
        rh: H.relative_humidity_2m[i], dew: H.dew_point_2m[i], wind: H.wind_speed_10m[i],
        gust: H.wind_gusts_10m[i], dir: H.wind_direction_10m[i] });
    });
    return out;
  }
  function fcSprayWindow(hours) {
    const good = hours.filter((x) => fcTraffic(x.wind, x.gust).k === 'green' && (x.rain || 0) < 0.2);
    if (!good.length) return null;
    let best = [good[0].h, good[0].h], cur = [good[0].h, good[0].h];
    for (const x of good.slice(1)) {
      if (x.h === cur[1] + 1) cur[1] = x.h;
      else { if (cur[1] - cur[0] > best[1] - best[0]) best = cur; cur = [x.h, x.h]; }
    }
    if (cur[1] - cur[0] > best[1] - best[0]) best = cur;
    return best;
  }
  const fcDayName = (iso, i) => i === 0 ? 'היום' : i === 1 ? 'מחר'
    : new Date(iso + 'T12:00:00').toLocaleDateString('he-IL', { weekday: 'long' });
  const fcDateIL = (iso) => { const p = iso.split('-'); return p[2] + '/' + p[1]; };
  function fcRecommendations(d) {
    const D = d.daily, recs = [];
    for (let i = 0; i < Math.min(7, D.time.length); i++) {
      const date = D.time[i], hours = fcHours(d, date), win = fcSprayWindow(hours);
      const rain = D.precipitation_sum[i] || 0, prob = D.precipitation_probability_max[i];
      const tmin = D.temperature_2m_min[i], tmax = D.temperature_2m_max[i], et0 = D.et0_fao_evapotranspiration[i];
      const name = fcDayName(date, i) + ' ' + fcDateIL(date);
      if (win) recs.push(`${name}: חלון ריסוס ירוק ${String(win[0]).padStart(2, '0')}:00–${String(win[1] + 1).padStart(2, '0')}:00, בכפוף לתווית החומר.`);
      else if (i < 3) recs.push(`${name}: אין חלון ריסוס ירוק בשעות היום, לתכנן עבודות אחרות.`);
      if (rain >= 5) recs.push(`${name}: גשם צפוי ${fcNum(rain, 1)} מ״מ${prob != null ? ` (הסתברות ${fcNum(prob)}%)` : ''}. בורטיסול כבד להימנע מכניסת כלים כבדים כשהקרקע רטובה, ולסיים זריעה מתוכננת לפני הגשם אם הקרקע מאפשרת.`);
      else if (rain >= 1) recs.push(`${name}: גשם קל צפוי ${fcNum(rain, 1)} מ״מ. לבדוק רטיבות קרקע לפני כניסה עם כלים.`);
      if (tmin != null && tmin <= 2) recs.push(`${name}: קרה אפשרית, מינימום ${fcNum(tmin)}°. להגן על גידולים רגישים ולדחות ריסוס בשעות הקרות.`);
      if (tmax != null && tmax >= 35) recs.push(`${name}: חום, מקסימום ${fcNum(tmax)}°. להקדים עבודות שטח ולהקפיד על השקיה.`);
      if (et0 != null && et0 >= 4 && rain < 1) recs.push(`${name}: ET0 ${fcNum(et0, 1)} מ״מ, יום צמא. לבדוק השקיה לפי מקדם הגידול.`);
      const wet = hours.filter((x) => x.rh >= 85 || (x.rain || 0) >= 0.2).length;
      if (wet >= 4 && tmin >= 10) recs.push(`${name}: לחות גבוהה או גשם לאורך שעות, סיכון לכימשון בכרם. לנטר ולשקול טיפול מונע לפי פרוטוקול הכרם.`);
    }
    return recs.slice(0, 10);
  }
  function renderForecast() {
    const el = document.getElementById('fcBody'); if (!el) return;
    if (!fcData && !fcLoading) { loadForecast(); }
    if (!fcData) { el.innerHTML = '<p class="hint">טוען תחזית חיה…</p>'; return; }
    const spot = fcData[fcSpot] || fcData[0];
    if (!spot) { el.innerHTML = '<p class="hint">לא התקבלה תחזית. בדוק חיבור ונסה שוב.</p><button type="button" class="btn" id="fcRetry">נסה שוב</button>'; bindFc(el); return; }
    const d = spot.data, D = d.daily;
    let html = `<div class="seg" id="fcSeg">${WIND_SPOTS.map((s, i) => `<button type="button" data-i="${i}" aria-pressed="${i === fcSpot}">${esc(s.name)}</button>`).join('')}</div>`;
    html += `<p class="hint">מקור: מודל Open-Meteo חי, עודכן ${fcUpdated ? fcUpdated.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' }) : ''}. היום ומחר מדויקים יותר, מיום 3 והלאה האמינות יורדת ויש לקרוא כטווח. ההצלבה עם משרד החקלאות והשירות המטאורולוגי נעשית בסיכומי הוואטספ, לא בדף זה.</p>`;
    html += '<h3 class="fc-h">המלצות שטח</h3><ul class="fc-recs">' + fcRecommendations(d).map((r) => `<li>${esc(r)}</li>`).join('') + '</ul>';
    html += '<h3 class="fc-h">7 ימים קדימה</h3><div class="fc-days">';
    for (let i = 0; i < Math.min(7, D.time.length); i++) {
      const date = D.time[i], hours = fcHours(d, date), win = fcSprayWindow(hours);
      const avgMax = D.wind_speed_10m_max[i], gustMax = D.wind_gusts_10m_max[i];
      const tr = fcTraffic(avgMax || 0, gustMax || 0);
      html += `<div class="fc-day"><b>${esc(fcDayName(date, i))} ${fcDateIL(date)}</b>
        <span>${fcNum(D.temperature_2m_min[i])}°–${fcNum(D.temperature_2m_max[i])}°</span>
        <span>גשם ${fcNum(D.precipitation_sum[i], 1)} מ״מ${D.precipitation_probability_max[i] != null ? ` (${fcNum(D.precipitation_probability_max[i])}%)` : ''}</span>
        <span>רוח ממוצעת עד ${fcNum(avgMax)} קמ״ש, משבים עד ${fcNum(gustMax)} קמ״ש</span>
        <span>ET0 ${fcNum(D.et0_fao_evapotranspiration[i], 1)} מ״מ</span>
        <span class="fc-light ${tr.k}">${win ? `חלון ריסוס ${String(win[0]).padStart(2, '0')}:00–${String(win[1] + 1).padStart(2, '0')}:00` : tr.t}</span></div>`;
    }
    html += '</div>';
    for (const off of [0, 1]) {
      const date = isoLocal(off), hours = fcHours(d, date);
      if (!hours.length) continue;
      html += `<h3 class="fc-h">${off === 0 ? 'היום' : 'מחר'} שעה־שעה, ${esc(spot.name)}</h3><div class="fc-scroll"><table class="fc-table"><thead><tr><th>שעה</th><th>טמפ׳</th><th>גשם מ״מ</th><th>הסתברות</th><th>לחות</th><th>נקודת טל</th><th>רוח ממוצעת קמ״ש</th><th>משבים קמ״ש</th><th>כיוון</th><th>ריסוס</th></tr></thead><tbody>`;
      for (const x of hours) {
        const tr = fcTraffic(x.wind || 0, x.gust || 0);
        html += `<tr><td>${String(x.h).padStart(2, '0')}:00</td><td>${fcNum(x.temp)}°</td><td>${fcNum(x.rain, 1)}</td><td>${x.prob == null ? '—' : fcNum(x.prob) + '%'}</td><td>${fcNum(x.rh)}%</td><td>${fcNum(x.dew)}°</td><td>${fcNum(x.wind)}</td><td>${fcNum(x.gust)}</td><td>${esc(DIR_HE[Math.round((x.dir || 0) / 45) % 8])}</td><td><span class="fc-light ${tr.k}">${tr.k === 'green' ? 'ירוק' : tr.k === 'yellow' ? 'צהוב' : 'אדום'}</span></td></tr>`;
      }
      html += '</tbody></table></div>';
    }
    html += '<p class="hint">רמזור ריסוס: ירוק רוח ממוצעת 5–15 קמ״ש, צהוב 15–20 קמ״ש או שקט מתחת ל־5, אדום מעל 20 קמ״ש או משבים 30 קמ״ש ומעלה. תמיד לפי תווית החומר, פומיות ומורד רוח.</p>';
    html += '<button type="button" class="btn" id="fcRetry">רענן תחזית</button>';
    el.innerHTML = html;
    bindFc(el);
  }
  function bindFc(el) {
    el.querySelectorAll('#fcSeg button').forEach((b) => b.addEventListener('click', () => { fcSpot = Number(b.dataset.i); renderForecast(); }));
    const r = el.querySelector('#fcRetry');
    if (r) r.addEventListener('click', () => { fcData = null; loadForecast(); });
  }
  function loadForecast() {
    if (fcLoading) return;
    fcLoading = true;
    const hourly = 'temperature_2m,precipitation,precipitation_probability,relative_humidity_2m,dew_point_2m,wind_speed_10m,wind_gusts_10m,wind_direction_10m';
    const daily = 'temperature_2m_min,temperature_2m_max,precipitation_sum,precipitation_probability_max,et0_fao_evapotranspiration,wind_speed_10m_max,wind_gusts_10m_max';
    Promise.all(WIND_SPOTS.map((s) => fetch(`https://api.open-meteo.com/v1/forecast?latitude=${s.lat}&longitude=${s.lon}&hourly=${hourly}&daily=${daily}&forecast_days=7&timezone=Asia%2FJerusalem`)
      .then((r) => (r.ok ? r.json() : null)).then((d) => (d && d.hourly && d.daily ? { name: s.name, data: d } : null)).catch(() => null)))
      .then((rows) => { fcLoading = false; fcData = rows; fcUpdated = new Date(); renderForecast(); })
      .catch(() => { fcLoading = false; fcData = []; renderForecast(); });
  }

  function renderAlerts() {
    if (!alertsEl) return;
    const ae = document.activeElement;
    if (ae && ae.tagName === 'INPUT' && alertsEl.contains(ae)) return;
    const d = alertData();
    const t = wxToday();
    const chip = (n) => { const p = parcelByN.get(Number(n)); return `<button type="button" class="al-p" data-n="${n}">${esc(p ? displayName(p) : String(n))}</button>`; };
    const parts = [];
    if (t) {
      const stale = wxStaleDays();
      parts.push(`<div class="al-wx">${SVG_SUN} ${esc(weather.location && weather.location.name || 'הסוללים')}: ET0 היום <b>${n1(t.et0)}</b> מ"מ · מקס׳ <b>${Math.round(t.tmax)}°</b> · גשם צפוי היום (תחזית) <b>${n1(rainTodayForecast(t))}</b> מ"מ${rainSoFar() != null ? ` · ירד עד עכשיו (מודל) <b>${n1(rainSoFar())}</b> מ"מ` : ''}${stale != null && stale > 1 ? ` <span class="al-stale">(נתונים מלפני ${stale} ימים)</span>` : ''}</div>`);
    }
    parts.push(windBlock());
    parts.push(rainMeasBlock());
    for (const w of d.wx) parts.push(`<div class="al-row al-rain">${SVG_DROP} ${esc(w.text)}${w.ns.length ? ' ' + w.ns.map(chip).join('') : ''}</div>`);
    const hot = d.phi.filter((x) => x.left <= 2);
    for (const x of d.phi) {
      const when = x.left === 0 ? 'משתחרר היום' : x.left === 1 ? 'משתחרר מחר' : x.left === 2 ? 'משתחרר בעוד יומיים' : `עוד ${x.left} ימים`;
      parts.push(`<div class="al-row ${x.left <= 2 ? 'al-unlock' : 'al-phi'}">${x.left <= 2 ? SVG_OK : SVG_STOP} חלקה ${chip(x.n)} בהמתנה מריסוס (${esc(x.chem)}): ${when} (${esc(fmtDate(x.rel))})</div>`);
    }
    for (const c of d.crit) parts.push(`<div class="al-row al-crit">חלון קריטי · ${esc(c.crop)}: ${esc(c.stage)} ${c.ns.slice(0, 40).map(chip).join('')}${c.ns.length > 40 ? ' ...' : ''}</div>`);
    for (const r of d.rot) parts.push(`<div class="al-row al-crit">${esc(r.text)} ${chip(r.n)}</div>`);
    const oa = opsAlerts();
    for (const x of oa) parts.push(`<div class="al-row ${x.sev === 'crit' ? 'al-phi' : 'al-crit'}">${esc(x.text)}</div>`);
    const count = d.phi.length + d.crit.length + d.wx.length + d.rot.length + oa.length;
    if (!parts.length) { alertsEl.hidden = true; alertsEl.innerHTML = ''; return; }
    const wasOpen = alertsEl.dataset.open;
    const open = wasOpen != null ? wasOpen === '1' : count > 0;
    alertsEl.hidden = false;
    alertsEl.innerHTML = `<details class="al-box${count ? ' has' : ''}"${open ? ' open' : ''}><summary>${SVG_BELL} מרכז התראות ומשימות היום${count ? ` <span class="al-count">${count}</span>` : ''}</summary><div class="al-body">${count ? '' : '<div class="al-row">אין התראות פעילות היום.</div>'}${parts.join('')}</div></details>`;
    alertsEl.querySelector('details').addEventListener('toggle', (e) => { if (e.target.classList.contains('al-box')) alertsEl.dataset.open = e.target.open ? '1' : '0'; });
    const rmEl = alertsEl.querySelector('.rm'); if (rmEl) rmEl.addEventListener('toggle', () => { alertsEl.dataset.rmopen = rmEl.open ? '1' : '0'; });
    const stationEl = alertsEl.querySelector('.rm-station'); if (stationEl) stationEl.addEventListener('toggle', () => { alertsEl.dataset.rmstation = stationEl.open ? '1' : '0'; });
  }
  if (alertsEl) alertsEl.addEventListener('click', (e) => {
    const rmAdd = e.target.closest('#rmAdd');
    if (rmAdd) {
      const dt = document.getElementById('rmDate').value, mm = parseFloat(document.getElementById('rmMm').value);
      if (dt && isFinite(mm) && mm >= 0 && mm < 400) {
        addMeasuredRain(dt, mm);
        if (document.activeElement?.closest('.rm-form')) document.activeElement.blur();
        alertsEl.dataset.rmopen = '1'; renderAlerts();
      }
      return;
    }
    const rmDel = e.target.closest('.rm-del');
    if (rmDel) { log.rain = logOf('rain').filter((x) => String(x.id) !== rmDel.dataset.id); if (!log.rain.length) delete log.rain; saveLog(); renderAlerts(); return; }
    const b = e.target.closest('.al-p');
    if (!b) return;
    sel = Number(b.dataset.n); editing = false;
    renderMap(); renderCallout();
    callout.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  function agroBlock(p) {
    const a = agroStage(p);
    if (!a) return '';
    const { st, dSow, dEme, dGerm, note } = a;
    // שעון אפס = מגע הזרע הראשון עם מים (השקיית הנבטה; בזריעה ברטוב = יום הזריעה). הצצה גוברת כשקיימת.
    let days = '';
    if (a.annual) {
      let line = '', hint = '';
      if (dEme != null) line = `יום ${dEme} מהצצה` + (dGerm != null ? ` · יום ${dGerm} מהנבטה` : '');
      else if (dGerm != null) line = `יום ${dGerm} מהנבטה`;
      else if (dSow != null) {
        line = `יום ${dSow} מזריעה`;
        hint = 'זריעה ביבש? השעון האמיתי מתחיל בהשקיית ההנבטה. הזן את תאריכה בסקשן "זריעה ושלב פנולוגי".';
      }
      if (line) days = `<div class="ag-days">${line}</div>`;
      if (hint) days += `<p class="ag-note">${hint}</p>`;
    } else {
      const dp = [];
      if (dSow != null) dp.push(`יום ${dSow} מזריעה`);
      if (dEme != null) dp.push(`יום ${dEme} מהצצה`);
      if (dp.length) days = `<div class="ag-days">${dp.join(' · ')}</div>`;
    }
    if (!st) return `<div class="agro"><div class="ag-title">סטטוס אגרונומי עכשיו · ${esc(a.rules.label)}</div>${days}<p class="ag-note">${esc(note || 'אין שלב תואם כרגע')}</p></div>`;
    const kv = [];
    if (st.kc && cropIrrigated(p)) kv.push(`<div class="ag-kv"><span>מקדם השקיה Kc</span><b dir="auto">${esc(st.kc)}</b></div>`);
    if (st.swp && st.swp !== '—') kv.push(`<div class="ag-kv"><span>יעד SWP (תא לחץ)</span><b dir="auto">${esc(st.swp)}</b></div>`);
    const extra = [];
    if (st.fert && st.fert !== '—') extra.push(`<p class="ag-line"><b>דישון:</b> ${esc(st.fert)}</p>`);
    if (st.monitor && st.monitor !== '—') extra.push(`<p class="ag-line"><b>ניטור:</b> ${esc(st.monitor)}</p>`);
    return `<div class="agro${st.critical ? ' crit' : ''}">
      <div class="ag-title">סטטוס אגרונומי עכשיו · ${esc(a.rules.label)}${st.critical ? ' <span class="ag-flag">⚠ חלון קריטי</span>' : ''}</div>
      ${days}
      <div class="ag-stage">${esc(st.stage)}${st.past ? ' <span class="ag-past">(מעבר לטווח המחזור, מועד קציר)</span>' : ''}</div>
      ${kv.length ? `<div class="ag-kvs">${kv.join('')}</div>` : ''}
      ${irrigationLine(p, st)}
      <p class="ag-tip">${esc(st.tip)}</p>
      ${extra.join('')}
      ${note ? `<p class="ag-note">${esc(note)}</p>` : ''}
    </div>`;
  }
  function ndviOf(p) { return ndviData && ndviData.parcels && ndviData.parcels[p.n]; }
  function cropMedianNdvi(p) {
    if (!ndviData) return null;
    const c27 = getCrop27(p);
    // עמיתים: אותו גידול 2027 אם ידוע; אחרת אותו ענף
    const vals = parcels.filter((q) => !q.inactive && q.n !== p.n && (c27 ? getCrop27(q) === c27 : getBranch(q) === getBranch(p)))
      .map((q) => ndviOf(q)).filter((x) => x && x.ndvi != null).map((x) => x.ndvi)
      .sort((a, b) => a - b);
    return vals.length >= 2 ? vals[Math.floor(vals.length / 2)] : null;
  }
  function ndviAnomaly(p) {
    // conservative: only flag when peers with the same crop are clearly vegetated
    // (median > 0.15) and this parcel is both absolutely bare (< 0.08) and at
    // most half the peer median. Own-history drops arrive with stage-2 alerts.
    const d = ndviOf(p);
    if (!d || d.ndvi == null) return false;
    const m = cropMedianNdvi(p);
    return m != null && m > 0.15 && d.ndvi < 0.08 && d.ndvi < m * 0.5;
  }
  function sparkline(n) {
    const h = ndviHist && ndviHist[n];
    if (!h || h.length < 2) return '';
    const pts = h.slice(-16);
    const vs = pts.map((x) => x.v);
    const mn = Math.min(...vs), mx = Math.max(...vs), rg = (mx - mn) || 0.05;
    const step = 100 / (pts.length - 1);
    const d = pts.map((x, i) => `${(i * step).toFixed(1)},${(25 - ((x.v - mn) / rg) * 22).toFixed(1)}`).join(' ');
    return `<svg class="spark" viewBox="0 0 100 28" preserveAspectRatio="none"><polyline points="${d}" fill="none" stroke="#4c9f70" stroke-width="1.6"/></svg>`;
  }
  function ndviBlock(p) {
    if (!ndviData) return '';
    const d = ndviOf(p);
    const an = ndviAnomaly(p);
    let inner;
    if (d && d.ndvi != null) {
      const dateStr = dateIL(new Date(d.date + 'T00:00:00'));
      inner = `<div class="ndvi-top"><span class="ndvi-val">${d.ndvi.toFixed(2)}</span>
        <div class="ndvi-meta">מדד צמחייה (NDVI)<small>תצלום Sentinel-2 מ־${dateStr} · מתעדכן פעם ביום</small></div>
        ${an ? '<span class="badge">⚠ נמוך מחלקות באותו גידול</span>' : ''}</div>${sparkline(p.n)}`;
    } else {
      inner = `<div class="ndvi-top"><span class="ndvi-val">—</span><div class="ndvi-meta">מדד צמחייה (NDVI)<small>אין עדיין תצלום נקי מעננים</small></div></div>`;
    }
    return `<div class="ndvi${an ? ' an' : ''}">${inner}</div>`;
  }

  const svg = document.getElementById('map');
  const mapWrap = document.getElementById('mapwrap');
  const legend = document.getElementById('legend');
  const callout = document.getElementById('callout');
  const rows = document.getElementById('rows');

  // ---- צבע לפי גידול (משפחת גידול), ניטרלי כשלא שויך ----
  const LS_CM = 'gadash-colormode-v1';
  let colorMode = 'crop';
  try { const m = localStorage.getItem(LS_CM); if (m === 'branch' || m === 'crop') colorMode = m; } catch (e) { /* default */ }
  let hiddenCrops = [];
  let voiceFilter = null; // {label, test(p)} סינון קולי פעיל
  const NEUTRAL = '#9a9a9a';
  function cropFam(p) {
    const c = (getCrop27(p) || '').trim();
    if (!c) return null;
    const f = FAMILY.find((x) => x.re.test(c));
    if (f) return { key: f.key, color: f.color };
    let h = 0; for (const ch of c) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return { key: c, color: EXTRA[h % EXTRA.length] };
  }
  const famKey = (p) => { const f = cropFam(p); return f ? f.key : '__none'; };
  const isHiddenP = (p) => p.external || (voiceFilter ? !voiceFilter.test(p) : (colorMode === 'crop' ? hiddenCrops.includes(famKey(p)) : hidden.includes(getBranch(p))));
  const fillOf = (p) => (colorMode === 'crop' ? (cropFam(p) ? cropFam(p).color : NEUTRAL) : (COLORS[getBranch(p)] || '#999'));
  function renderLegend() {
    const mode = `<div class="hs-mode"><span>צבע לפי:</span><button type="button" class="hs-mbtn" data-mode="crop" data-on="${colorMode === 'crop'}">גידול</button><button type="button" class="hs-mbtn" data-mode="branch" data-on="${colorMode === 'branch'}">ענף</button></div>`;
    if (colorMode === 'branch') {
      legend.innerHTML = mode + (hidden.length ? '<button type="button" class="hs-chip hs-all" data-all="1">הצג הכל</button>' : '') + branches.map((b) => {
        const off = hidden.includes(b);
        return `<button type="button" class="hs-chip" data-branch="${esc(b)}" data-off="${off}"><i style="background:${COLORS[b]}"></i>${esc(BRANCH_LABEL[b])} (${parcels.filter((p) => !p.inactive && getBranch(p) === b).length})</button>`;
      }).join('');
      return;
    }
    const m = new Map();
    for (const p of parcels) { if (p.inactive) continue; const f = cropFam(p); const k = f ? f.key : '__none'; const e = m.get(k) || { color: f ? f.color : NEUTRAL, n: 0, d: 0 }; e.n++; e.d += p.dunam || 0; m.set(k, e); }
    const items = [...m.entries()].filter(([k]) => k !== '__none').sort((a, b) => b[1].d - a[1].d);
    if (m.has('__none')) items.push(['__none', m.get('__none')]);
    legend.innerHTML = mode + (hiddenCrops.length ? '<button type="button" class="hs-chip hs-all" data-all="1">הצג הכל</button>' : '') + items.map(([k, e]) => `<button type="button" class="hs-chip" data-crop="${esc(k)}" data-off="${hiddenCrops.includes(k)}"><i style="background:${e.color}"></i>${k === '__none' ? 'טרם שויך גידול' : esc(k)} (${e.n})</button>`).join('');
  }

  // שכבת אריחים קבועה: אלמנטי ה-<image> נשמרים בין רינדורים (אין יצירה מחדש/טעינה מחדש בגרירה, זום או איפוס).
  // אריחי הרמה הקודמת נשארים כרקע עד שהחדשים נטענו, כך שהמפה שמישה מיד.
  const NS = 'http://www.w3.org/2000/svg';
  const tileLayer = document.createElementNS(NS, 'g');
  const parcelLayer = document.createElementNS(NS, 'g');
  const scaleLayer = document.createElementNS(NS, 'g');
  tileLayer.setAttribute('pointer-events', 'none');
  scaleLayer.setAttribute('pointer-events', 'none');
  svg.appendChild(tileLayer); svg.appendChild(parcelLayer); svg.appendChild(scaleLayer);

  // מיקום חי נשאר בזיכרון הדף בלבד. לא נכתב ליומן, לייצוא, לאחסון המקומי או לסנכרון.
  const locBtn = document.getElementById('locbtn');
  const locStatus = document.getElementById('locstatus');
  const locParcel = document.getElementById('locparcel');
  const userLocLayer = document.createElementNS(NS, 'g');
  userLocLayer.id = 'userLocLayer';
  userLocLayer.setAttribute('pointer-events', 'none');
  userLocLayer.setAttribute('aria-hidden', 'true');
  userLocLayer.setAttribute('visibility', 'hidden');
  svg.appendChild(userLocLayer);
  const locCircle = (cls) => {
    const circle = document.createElementNS(NS, 'circle');
    circle.setAttribute('class', cls); userLocLayer.appendChild(circle);
    return circle;
  };
  const locAccuracy = locCircle('loc-accuracy');
  // חרוט כיוון כמו במפות: משפך מהנקודה לכיוון שהטלפון פונה אליו (צפון = למעלה).
  // היחידה היא רדיוס 1 ומוגדלת בזמן הרינדור לגודל קבוע בפיקסלים, כמו הנקודה.
  const locConeDefs = document.createElementNS(NS, 'defs');
  const locConeGrad = document.createElementNS(NS, 'radialGradient');
  locConeGrad.setAttribute('id', 'locConeGrad');
  locConeGrad.setAttribute('gradientUnits', 'userSpaceOnUse');
  locConeGrad.setAttribute('cx', '0'); locConeGrad.setAttribute('cy', '0'); locConeGrad.setAttribute('r', '1');
  for (const [offset, opacity] of [['0', '0.45'], ['0.65', '0.22'], ['1', '0']]) {
    const stop = document.createElementNS(NS, 'stop');
    stop.setAttribute('offset', offset);
    stop.setAttribute('stop-color', '#1a73e8');
    stop.setAttribute('stop-opacity', opacity);
    locConeGrad.appendChild(stop);
  }
  locConeDefs.appendChild(locConeGrad);
  userLocLayer.appendChild(locConeDefs);
  const locCone = document.createElementNS(NS, 'g');
  locCone.setAttribute('class', 'loc-cone');
  locCone.setAttribute('visibility', 'hidden');
  const locConePath = document.createElementNS(NS, 'path');
  // גזרה של ±28° סביב ציר הצפון (0,-1), ברדיוס 1.
  const coneHalf = 28 * Math.PI / 180, coneSin = Math.sin(coneHalf).toFixed(4), coneCos = Math.cos(coneHalf).toFixed(4);
  locConePath.setAttribute('d', `M0 0 L${-coneSin} ${-coneCos} A1 1 0 0 1 ${coneSin} ${-coneCos} Z`);
  locConePath.setAttribute('fill', 'url(#locConeGrad)');
  locCone.appendChild(locConePath);
  userLocLayer.appendChild(locCone);
  const locPulse = locCircle('loc-pulse'), locDot = locCircle('loc-dot');
  const locPolygons = new Map();
  const locRad = Math.PI / 180;
  // מרכז היישוב, GeoNames 294844, להערכת מרחק בקו אווירי בלבד.
  const locHome = { lat: 32.75090, lon: 35.23716 };
  let locEnabled = false, locFollow = false, locWatch = null, locEpoch = 0, locFix = null;
  // כיוון החרוט: מצפן המכשיר קודם (עובד גם בעמידה), כיוון GPS מתנועה כגיבוי.
  // נשמר בזיכרון הדף בלבד, כמו המיקום עצמו.
  let compassHeading = null, compassAt = 0, gpsHeading = null, gpsHeadingAt = 0, gpsSpeed = 0;
  let compassListening = false, compassPermission = 'unknown', coneRaf = 0, compassStaleTimer = 0;
  const normHeading = (deg) => ((deg % 360) + 360) % 360;
  // החלקה מעגלית נגד רעידת מצפן, בלי לקפוץ דרך 0/360.
  function smoothHeading(prev, next, alpha) {
    if (prev === null || !Number.isFinite(prev)) return normHeading(next);
    const delta = ((next - prev + 540) % 360) - 180;
    return normHeading(prev + delta * alpha);
  }
  function effectiveHeading() {
    const now = Date.now();
    if (compassHeading !== null && now - compassAt < 3000) return compassHeading;
    if (gpsHeading !== null && gpsSpeed > 0.5 && now - gpsHeadingAt < 6000) return gpsHeading;
    return null;
  }
  function scheduleConeRender() {
    if (coneRaf) return;
    coneRaf = requestAnimationFrame(() => { coneRaf = 0; renderUserLocation(); });
  }
  function onDeviceOrientation(event) {
    if (!locEnabled || document.hidden) return;
    let heading = null;
    if (Number.isFinite(event.webkitCompassHeading)) {
      // iOS: מעלות עם כיוון השעון מצפון. דיוק שלילי = מצפן לא מכויל, לא סומכים עליו.
      if (Number.isFinite(event.webkitCompassAccuracy) && event.webkitCompassAccuracy < 0) return;
      heading = event.webkitCompassHeading;
    } else if ((event.absolute || event.type === 'deviceorientationabsolute') && Number.isFinite(event.alpha)) {
      // Android: alpha נגד כיוון השעון מצפון, רק כשהוא מוחלט (יחסי לא אומר כלום על צפון).
      heading = 360 - event.alpha;
    } else return;
    // פיצוי על סיבוב המסך (לרוחב), כדי שהחרוט יצביע לאן שראש המסך פונה.
    const screenAngle = (window.screen && screen.orientation && Number.isFinite(screen.orientation.angle))
      ? screen.orientation.angle : (Number.isFinite(window.orientation) ? window.orientation : 0);
    const next = smoothHeading(compassHeading, normHeading(heading + screenAngle), 0.35);
    const changed = compassHeading === null || Math.abs(((next - compassHeading + 540) % 360) - 180) >= 1;
    compassHeading = next; compassAt = Date.now();
    if (changed) scheduleConeRender();
    // אם המצפן מפסיק לשדר, החרוט ייעלם במקום להצביע לכיוון ישן.
    clearTimeout(compassStaleTimer);
    compassStaleTimer = setTimeout(scheduleConeRender, 3200);
  }
  function startCompass() {
    if (compassListening || !locEnabled || document.hidden) return;
    if (typeof DeviceOrientationEvent === 'undefined') return;
    if (typeof DeviceOrientationEvent.requestPermission === 'function' && compassPermission !== 'granted') return;
    window.addEventListener('deviceorientationabsolute', onDeviceOrientation);
    window.addEventListener('deviceorientation', onDeviceOrientation);
    compassListening = true;
  }
  function stopCompass() {
    clearTimeout(compassStaleTimer);
    if (!compassListening) return;
    window.removeEventListener('deviceorientationabsolute', onDeviceOrientation);
    window.removeEventListener('deviceorientation', onDeviceOrientation);
    compassListening = false;
  }
  // ב-iOS חייבים לבקש הרשאת מצפן מתוך לחיצת המשתמש; לא חוסם את המיקום אם נדחה.
  function requestCompass() {
    if (typeof DeviceOrientationEvent === 'undefined') return;
    if (typeof DeviceOrientationEvent.requestPermission !== 'function') { compassPermission = 'granted'; startCompass(); return; }
    if (compassPermission === 'granted') { startCompass(); return; }
    if (compassPermission === 'denied') return;
    DeviceOrientationEvent.requestPermission()
      .then((state) => { compassPermission = state === 'granted' ? 'granted' : 'denied'; if (compassPermission === 'granted') startCompass(); })
      .catch(() => { compassPermission = 'denied'; });
  }

  function locDistanceKm(lat, lon) {
    const a = Math.sin((lat - locHome.lat) * locRad / 2) ** 2 +
      Math.cos(lat * locRad) * Math.cos(locHome.lat * locRad) * Math.sin((lon - locHome.lon) * locRad / 2) ** 2;
    return Math.round(6371.0088 * 2 * Math.asin(Math.sqrt(Math.min(1, a))));
  }
  function setLocBadge(text, p) {
    if (locStatus.textContent !== text) locStatus.textContent = text;
    locParcel.parentElement.dataset.parcel = String(Boolean(p));
    if (locParcel.textContent !== (p ? text : '')) locParcel.textContent = p ? text : '';
    locParcel.hidden = !p;
  }
  function updateLocButton() {
    locBtn.setAttribute('aria-pressed', String(locEnabled));
    locBtn.dataset.follow = String(locFollow);
    locBtn.title = !locEnabled ? 'המיקום שלי' : !locFollow && locFix && !locFix.outside ? 'מרכז במיקום שלי' : 'כבה מעקב מיקום';
  }
  function renderUserLocation() {
    const visible = locFix && !locFix.outside;
    userLocLayer.setAttribute('visibility', visible ? 'visible' : 'hidden');
    if (!visible) return;
    const { sx, sy, radius, accuracy, parcel } = locFix;
    const rect = svg.getBoundingClientRect();
    // גודל קבוע בפיקסלים גם כשמסך מלא משאיר שוליים סביב ה-viewBox.
    const scale = Math.min(rect.width / view.w, rect.height / view.h);
    const dotR = scale > 0 ? 6 / scale : view.w / 65;
    userLocLayer.setAttribute('transform', `translate(${sx} ${sy})`);
    locAccuracy.setAttribute('r', radius); locDot.setAttribute('r', dotR); locPulse.setAttribute('r', dotR);
    const heading = effectiveHeading();
    if (heading === null) {
      locCone.setAttribute('visibility', 'hidden');
    } else {
      // אורך קבוע בפיקסלים (כ־34) בכל זום, מסובב מהצפון עם כיוון השעון.
      const coneR = scale > 0 ? 34 / scale : view.w / 12;
      locCone.setAttribute('visibility', 'visible');
      locCone.setAttribute('transform', `rotate(${heading.toFixed(1)}) scale(${coneR})`);
    }
    const label = parcel && (getName(parcel) || getCrop27(parcel));
    const place = parcel ? `אתה בחלקה ${displayName(parcel)}${label ? ' · ' + label : ''}` : 'מחוץ לחלקות';
    setLocBadge(`${place} (דיוק ±${Math.round(accuracy)} מ׳)`, parcel);
  }
  function centerOnLoc(resetZoom) {
    if (!locFix || locFix.outside) return;
    const w = resetZoom ? 1200 : view.w, h = w * (FULL.h / FULL.w);
    const { sx, sy } = locFix;
    const x = sx - w / 2, y = sy - h / 2;
    if (!resetZoom && Math.hypot(x - view.x, y - view.y) < 1) { renderUserLocation(); return; }
    view = { x, y, w, h };
    renderMap();
  }
  function stopLocWatch() {
    // לדפדפן עדיין עשויה להיות תשובה בתור אחרי clearWatch.
    locEpoch++;
    if (locWatch !== null) navigator.geolocation.clearWatch(locWatch);
    locWatch = null;
    locFix = null;
    stopCompass();
    compassHeading = null; gpsHeading = null; gpsSpeed = 0;
    renderUserLocation();
  }
  function stopLocation(text = '') {
    locEnabled = false; locFollow = false;
    stopLocWatch(); updateLocButton(); setLocBadge(text, null);
  }
  function startLocWatch() {
    if (!locEnabled || document.hidden || locWatch !== null) return;
    startCompass();
    const epoch = ++locEpoch;
    const current = () => locEnabled && !document.hidden && locEpoch === epoch;
    setLocBadge('מחפש מיקום…', null);
    const onError = (err) => {
      if (!current()) return;
      if (err.code === 1) { stopLocation('אין הרשאת מיקום. אפשר לאשר אותה בהגדרות הדפדפן.'); return; }
      locFix = null; renderUserLocation(); updateLocButton();
      setLocBadge(err.code === 3 ? 'המיקום מתעכב. מנסה שוב…' : 'המיקום לא זמין כרגע. מנסה שוב…', null);
    };
    try {
      locWatch = navigator.geolocation.watchPosition(({ coords }) => {
        if (!current()) return;
        const { latitude: lat, longitude: lon, accuracy } = coords;
        if (![lat, lon, accuracy].every(Number.isFinite) || Math.abs(lat) > 90 || Math.abs(lon) > 180 || accuracy < 0) { onError({ code: 2 }); return; }
        // כיוון תנועה מה-GPS כגיבוי לחרוט כשאין מצפן; בעמידה הוא לא אמין.
        gpsSpeed = Number.isFinite(coords.speed) ? coords.speed : 0;
        if (Number.isFinite(coords.heading) && gpsSpeed > 0.5) {
          gpsHeading = smoothHeading(gpsHeading, normHeading(coords.heading), 0.5);
          gpsHeadingAt = Date.now();
        }
        const firstInRange = !locFix || locFix.outside;
        const phi = Math.max(-85.05112878, Math.min(85.05112878, lat)) * locRad;
        const sx = EARTH_R * lon * locRad - ORIGIN_X;
        const sy = ORIGIN_Y_MAX - EARTH_R * Math.log(Math.tan(Math.PI / 4 + phi / 2));
        const outside = sx < -500 || sx > W + 500 || sy < -500 || sy > H + 500;
        if (outside) {
          locFix = { outside }; renderUserLocation(); updateLocButton();
          setLocBadge(`אתה מחוץ לאזור המפה (כ־${locDistanceKm(lat, lon)} ק״מ מהסוללים)`, null);
          return;
        }
        const parcel = parcels.find((p) => {
          if (p.external) return false;
          if (!locPolygons.has(p.n)) locPolygons.set(p.n, polyPoints(geomOf(p)));
          return insidePoly(sx, sy, locPolygons.get(p.n));
        });
        locFix = { sx, sy, accuracy, radius: accuracy / Math.cos(phi), parcel, outside };
        updateLocButton();
        if (locFollow) centerOnLoc(firstInRange); else renderUserLocation();
      }, onError, { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 });
    } catch (err) { stopLocation('לא ניתן להפעיל את המיקום במכשיר הזה.'); }
  }
  function suspendLocFollow() {
    if (locEnabled && locFollow) { locFollow = false; updateLocButton(); }
  }
  locBtn.addEventListener('click', () => {
    if (!navigator.geolocation) { setLocBadge('המכשיר לא תומך במיקום בדפדפן הזה.', null); return; }
    if (!locEnabled) {
      locEnabled = locFollow = true;
      requestCompass();
      updateLocButton(); startLocWatch();
    } else if (!locFollow && locFix && !locFix.outside) {
      requestCompass();
      locFollow = true; updateLocButton(); centerOnLoc(true);
    } else stopLocation();
  });
  locParcel.addEventListener('click', () => {
    const p = locFix && locFix.parcel;
    if (!p) return;
    if (sel !== p.n) { sel = p.n; editing = false; renderMap(); renderCallout(); }
    if (!isFs()) callout.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
  function pauseLocation() {
    if (locEnabled) { stopLocWatch(); setLocBadge('', null); }
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) pauseLocation(); else startLocWatch(); });
  window.addEventListener('pagehide', pauseLocation);
  window.addEventListener('pageshow', startLocWatch);
  if ('ResizeObserver' in window) new ResizeObserver(renderUserLocation).observe(svg);

  const tileEls = new Map(); // key(base|z/x/y) -> {el, z, loaded, used}
  let tileTimer = null, tileTick = 0;
  function updateTiles() {
    const want = tilesFor(view);
    const wantKeys = new Set();
    for (const t of want) {
      const key = baseKey + '|' + t.k;
      wantKeys.add(key);
      let e = tileEls.get(key);
      if (!e) {
        const el = document.createElementNS(NS, 'image');
        el.setAttribute('preserveAspectRatio', 'none');
        el.setAttribute('decoding', 'async');
        e = { el, z: Number(t.k.split('/')[0]), loaded: false };
        el.addEventListener('load', () => { e.loaded = true; scheduleTileGc(); });
        el.addEventListener('error', () => { e.loaded = true; scheduleTileGc(); });
        el.setAttribute('href', t.url);
        tileEls.set(key, e);
        tileLayer.appendChild(el);
        e.attached = true;
      }
      if (!e.attached) { tileLayer.appendChild(e.el); e.attached = true; }
      e.wanted = true; e.used = ++tileTick;
      e.el.setAttribute('x', t.x); e.el.setAttribute('y', t.y);
      e.el.setAttribute('width', t.s * 1.004); e.el.setAttribute('height', t.s * 1.004);
      e.z = Number(t.k.split('/')[0]);
    }
    for (const [key, e] of tileEls) if (!wantKeys.has(key)) e.wanted = false;
    // אריחים חדשים מעל הישנים
    for (const t of want) { const e = tileEls.get(baseKey + '|' + t.k); if (e && e.loaded) tileLayer.appendChild(e.el); }
    scheduleTileGc();
  }
  function scheduleTileGc() {
    if (tileTimer) return;
    tileTimer = setTimeout(() => {
      tileTimer = null;
      const wantedLoaded = [...tileEls.values()].filter((e) => e.wanted);
      const allReady = wantedLoaded.every((e) => e.loaded);
      for (const e of tileEls.values()) {
        // אריחים שלא נחוצים מורדים מה-DOM רק כשהחדשים מוכנים; האלמנט נשמר (LRU) ולכן איפוס/חזרה לתצוגה קודמת מיידיים
        if (!e.wanted && e.attached && allReady) { e.el.remove(); e.attached = false; }
      }
      if (tileEls.size > 400) {
        const old = [...tileEls.entries()].filter(([, e]) => !e.wanted).sort((a, b) => a[1].used - b[1].used).slice(0, tileEls.size - 300);
        for (const [key, e] of old) { e.el.remove(); tileEls.delete(key); }
      }
    }, 250);
  }

  function renderScale() {
    const fs = view.w / 110;
    const halo = `paint-order:stroke;stroke:rgba(0,0,0,0.8);stroke-width:${fs / 4};stroke-linejoin:round`;
    scaleLayer.innerHTML = `<g transform="translate(${view.x + view.w * 0.04} ${view.y + view.h * 0.96})">
      <line x1="0" y1="0" x2="1000" y2="0" stroke="rgba(0,0,0,0.8)" stroke-width="${view.w / 180}"/>
      <line x1="0" y1="0" x2="1000" y2="0" stroke="#ffffff" stroke-width="${view.w / 400}"/>
      <text x="0" y="${-view.w / 120}" font-size="${fs * 0.8}" fill="#ffffff" style="${halo}">1 ק"מ</text></g>`;
  }

  function renderViewport() {
    svg.setAttribute('viewBox', `${view.x} ${view.y} ${view.w} ${view.h}`);
    updateTiles();
    renderScale();
    renderUserLocation();
    if (typeof renderGeomEdit === 'function') renderGeomEdit();
  }
  let moveRaf = 0;
  function scheduleMoveRender() {
    if (moveRaf) return;
    moveRaf = requestAnimationFrame(() => { moveRaf = 0; renderViewport(); });
  }

  function renderMap() {
    if (moveRaf) { cancelAnimationFrame(moveRaf); moveRaf = 0; }
    // תוויות גדלות בזום אין (שורש ריבועי: זום x4 = תווית x2 על המסך), במבט מלא אותו גודל כמו קודם
    const fs = (FULL.w / 110) * Math.sqrt(view.w / FULL.w);
    const halo = `paint-order:stroke;stroke:rgba(0,0,0,0.8);stroke-width:${fs / 4};stroke-linejoin:round`;
    let s = '';
    for (const p of parcels) {
      if (isHiddenP(p)) continue;
      const isSel = sel === p.n;
      const neutral = colorMode === 'crop' && !cropFam(p);
      s += `<path data-n="${p.n}" d="${geomOf(p)}" fill="${p.inactive ? 'none' : fillOf(p)}" fill-opacity="${p.inactive ? 0 : isSel ? 0.6 : neutral ? 0.22 : colorMode === 'crop' ? 0.55 : 0.35}" stroke="${isSel ? '#ffd60a' : '#ffffff'}" stroke-opacity="${isSel ? 1 : 0.9}" stroke-width="${isSel ? view.w / 220 : view.w / 600}" stroke-linejoin="round" style="cursor:pointer"/>`;
      if (ndviAnomaly(p))
        s += `<path data-n="${p.n}" d="${geomOf(p)}" fill="none" stroke="#ff5a4d" stroke-width="${view.w / 280}" stroke-dasharray="${view.w / 140} ${view.w / 280}" stroke-linejoin="round" pointer-events="none"/>`;
    }
    // שם גידול קצר מתחת למספר החלקה, כדי שייכנס לראש בלי להסתיר את המפה.
    // רק גידול 2027 המשויך (getCrop27): בלי גידול משויך לא מציגים ניחוש מהיסטוריית הרוטציה.
    const mapCropLabel = (crop) => ({
      'תירס תחמיץ': 'תירס',
      'בקיה ותלתן': 'בקיה־תלתן',
      'בקיה-תלתן': 'בקיה־תלתן',
    }[String(crop || '').trim()] || String(crop || '').trim());
    const cropHalo = `paint-order:stroke;stroke:rgba(0,0,0,0.75);stroke-width:${fs / 5};stroke-linejoin:round`;
    for (const p of parcels) {
      if (isHiddenP(p)) continue;
      if (!(p.dunam >= 80 * (view.w / FULL.w) || sel === p.n)) continue;
      const c = centers.get(p.n);
      const nm = getName(p);
      const crop = p.inactive ? '' : mapCropLabel(getCrop27(p));
      const showName = !!(nm && view.w < FULL.w * 0.5);
      // מרכזים את בלוק התווית (מספר + גידול + כינוי בזום) סביב מרכז החלקה
      const lines = 1 + (crop ? 1 : 0) + (showName ? 1 : 0);
      const topY = c.cy - ((lines - 1) * fs * 1.08) / 2;
      s += `<text x="${c.cx}" y="${topY}" font-size="${fs}" text-anchor="middle" dominant-baseline="central" fill="#ffffff" pointer-events="none" style="font-weight:700;${halo}">${esc(displayName(p))}</text>`;
      if (crop)
        s += `<text x="${c.cx}" y="${topY + fs * 1.08}" font-size="${fs * 0.72}" text-anchor="middle" dominant-baseline="central" fill="#ffffff" pointer-events="none" style="font-weight:600;${cropHalo}">${esc(crop)}</text>`;
      if (showName)
        s += `<text x="${c.cx}" y="${topY + fs * 1.08 * (crop ? 2 : 1)}" font-size="${fs * 0.85}" text-anchor="middle" dominant-baseline="central" fill="#ffffff" pointer-events="none" style="${halo}">${esc(nm)}</text>`;
    }
    for (const p of parcels) {
      if (isHiddenP(p) || !hasOpenScout(p.n)) continue;
      const c = centers.get(p.n), r = view.w / 170;
      s += `<circle cx="${c.cx}" cy="${c.cy - fs * 1.1}" r="${r}" fill="#e8590c" stroke="#fff" stroke-width="${r / 3}" pointer-events="none"/>`;
    }
    parcelLayer.innerHTML = s;
    renderViewport();
  }


  // ---- עורך גבולות: גרירת נקודות, הוספה מאמצע צלע, מחיקה בלחיצה ארוכה/כפולה ----
  // הגבול הערוך נשמר ב-overrides[n].geom (אותו פורמט path כמו parcels.js) ומסונכרן עם שאר העריכות.
  let geomEdit = null; // {n, pts:[[x,y]...], origArea}
  let geomDrag = null; // {idx, moved, longTimer, downAt, x, y}
  let geomLastTap = { idx: -1, at: 0 };
  const geomLayer = document.createElementNS(NS, 'g');
  geomLayer.id = 'geomLayer';
  svg.appendChild(geomLayer);
  const geomBar = document.createElement('div');
  geomBar.className = 'geom-bar'; geomBar.hidden = true;
  mapWrap.appendChild(geomBar);
  ['pointerdown', 'pointerup', 'wheel', 'click', 'dblclick', 'touchstart'].forEach((ev) => geomBar.addEventListener(ev, (e) => e.stopPropagation(), { passive: true }));

  // שטח כדורי אמיתי: קואורדינטות מקומיות -> lon/lat (היפוך Mercator) -> נוסחת Chamberlain-Duquette
  function areaDunam(pts) {
    if (!pts || pts.length < 3) return 0;
    const ll = pts.map(([x, y]) => {
      const xm = x + ORIGIN_X, ym = ORIGIN_Y_MAX - y;
      return [xm / EARTH_R, Math.atan(Math.sinh(ym / EARTH_R))];
    });
    let total2 = 0;
    for (let i = 0; i < ll.length; i++) {
      const [lon1, lat1] = ll[i], [lon2, lat2] = ll[(i + 1) % ll.length];
      total2 += (lon2 - lon1) * (2 + Math.sin(lat1) + Math.sin(lat2));
    }
    return Math.abs(total2 * EARTH_R * EARTH_R / 2) / 1000;
  }
  const ptsToPath = (pts) => 'M' + pts.map(([x, y]) => `${Math.round(x * 10) / 10},${Math.round(y * 10) / 10}`).join('L') + 'Z';
  const pxUnit = () => { const r = svg.getBoundingClientRect(); return r.width ? view.w / r.width : view.w / 400; }; // יחידות מפה לפיקסל מסך

  function startGeomEdit(p) {
    sel = p.n; editing = false;
    const pts = polyPoints(geomOf(p));
    // מסירים נקודת סגירה כפולה אם קיימת
    if (pts.length > 3 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 0.5) pts.pop();
    geomEdit = { n: p.n, pts, origArea: areaDunam(pts), hadEdit: hasGeomEdit(p) };
    // זום לחלקה עם שוליים
    const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
    const bw = Math.max(...xs) - Math.min(...xs), bh = Math.max(...ys) - Math.min(...ys);
    const w = Math.min(Math.max(bw * 1.5, bh * 1.5 * (FULL.w / FULL.h), MINW * 2), FULL.w);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    view = { x: cx - w / 2, y: cy - (w * (FULL.h / FULL.w)) / 2, w, h: w * (FULL.h / FULL.w) };
    mapWrap.scrollIntoView({ behavior: 'smooth', block: 'start' });
    renderMap(); renderCallout(); renderGeomBar();
  }
  function endGeomEdit() {
    geomEdit = null; geomDrag = null;
    geomLayer.innerHTML = ''; geomBar.hidden = true; geomBar.innerHTML = '';
  }
  function renderGeomBar() {
    if (!geomEdit) { geomBar.hidden = true; return; }
    const p = parcelByN.get(geomEdit.n);
    const a = areaDunam(geomEdit.pts);
    geomBar.hidden = false;
    geomBar.innerHTML = `<div class="geom-info"><b>עריכת גבול · חלקה ${esc(displayName(p))}</b>
      <span>שטח מדוד: <b id="geomArea">${fmt(a)} דונם</b> · לפני העריכה: ${fmt(geomEdit.origArea)} · רשום בחלקה: ${fmt(p.dunam)}</span>
      <small>גרור נקודה כדי להזיז · לחץ על + באמצע צלע כדי להוסיף נקודה · לחיצה ארוכה או כפולה על נקודה מוחקת אותה</small>
      <label class="geom-chk"><input type="checkbox" id="geomDunam"> עדכן דונם לפי מדידה (${fmt(a)})</label></div>
      <div class="geom-actions">
        <button type="button" class="btn primary" id="geomSave">שמור גבול</button>
        <button type="button" class="btn" id="geomCancel">בטל</button>
        ${geomEdit.hadEdit ? '<button type="button" class="btn danger" id="geomReset">איפוס לגבול מקורי</button>' : ''}
      </div>`;
    document.getElementById('geomSave').addEventListener('click', saveGeomEdit);
    document.getElementById('geomCancel').addEventListener('click', () => { endGeomEdit(); renderMap(); renderCallout(); });
    const gr = document.getElementById('geomReset');
    if (gr) gr.addEventListener('click', () => resetGeom(p));
    const chk = document.getElementById('geomDunam');
    chk.addEventListener('change', () => { geomEdit.updateDunam = chk.checked; });
    if (geomEdit.updateDunam) chk.checked = true;
  }
  function updateGeomAreaLabel() {
    const el = document.getElementById('geomArea');
    if (el && geomEdit) el.textContent = fmt(areaDunam(geomEdit.pts)) + ' דונם';
    const chk = document.getElementById('geomDunam');
    if (chk && geomEdit) chk.parentElement.lastChild.textContent = ` עדכן דונם לפי מדידה (${fmt(areaDunam(geomEdit.pts))})`;
  }
  function renderGeomEdit() {
    if (!geomEdit) { if (geomLayer.innerHTML) geomLayer.innerHTML = ''; return; }
    const u = pxUnit(), pts = geomEdit.pts;
    let s = `<path d="${ptsToPath(pts)}" fill="rgba(255,214,10,0.25)" stroke="#ffd60a" stroke-width="${3 * u}" stroke-linejoin="round" pointer-events="none"/>`;
    for (let i = 0; i < pts.length; i++) {
      const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length];
      const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
      s += `<g data-ge="mid" data-i="${i}" style="cursor:pointer"><circle cx="${mx}" cy="${my}" r="${16 * u}" fill="transparent"/><circle cx="${mx}" cy="${my}" r="${9 * u}" fill="#fff" stroke="#2f5d3a" stroke-width="${2 * u}"/><path d="M${mx - 5 * u},${my}H${mx + 5 * u}M${mx},${my - 5 * u}V${my + 5 * u}" stroke="#2f5d3a" stroke-width="${2.4 * u}" pointer-events="none"/></g>`;
    }
    for (let i = 0; i < pts.length; i++) {
      const [x, y] = pts[i];
      s += `<g data-ge="vtx" data-i="${i}" style="cursor:grab;touch-action:none"><circle cx="${x}" cy="${y}" r="${22 * u}" fill="transparent"/><circle cx="${x}" cy="${y}" r="${11 * u}" fill="#ffd60a" stroke="#1c1a17" stroke-width="${2.4 * u}"/></g>`;
    }
    geomLayer.innerHTML = s;
  }
  function geomPointerDown(e) {
    const g = e.target.closest && e.target.closest('[data-ge]');
    if (!g) return false;
    e.preventDefault();
    try { svg.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    let idx = Number(g.dataset.i);
    if (g.dataset.ge === 'mid') {
      const pts = geomEdit.pts, a = pts[idx], b = pts[(idx + 1) % pts.length];
      pts.splice(idx + 1, 0, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
      idx = idx + 1;
      renderGeomEdit(); updateGeomAreaLabel();
    }
    geomDrag = { idx, moved: false, x: e.clientX, y: e.clientY, downAt: Date.now(), longTimer: null };
    if (g.dataset.ge === 'vtx') {
      geomDrag.longTimer = setTimeout(() => {
        if (geomDrag && !geomDrag.moved && geomEdit.pts.length > 3) {
          geomEdit.pts.splice(geomDrag.idx, 1);
          geomDrag = null; renderGeomEdit(); updateGeomAreaLabel();
        }
      }, 550);
    }
    return true;
  }
  function geomPointerMove(e) {
    if (!geomDrag) return;
    if (!geomDrag.moved && Math.hypot(e.clientX - geomDrag.x, e.clientY - geomDrag.y) < 4) return;
    geomDrag.moved = true;
    if (geomDrag.longTimer) { clearTimeout(geomDrag.longTimer); geomDrag.longTimer = null; }
    const pt = svgPt(e.clientX, e.clientY);
    geomEdit.pts[geomDrag.idx] = [pt.x, pt.y];
    renderGeomEdit(); updateGeomAreaLabel();
  }
  function geomPointerUp(e) {
    if (!geomDrag) return;
    const d = geomDrag; geomDrag = null;
    if (d.longTimer) clearTimeout(d.longTimer);
    if (!d.moved) {
      const now = Date.now();
      if (geomLastTap.idx === d.idx && now - geomLastTap.at < 400 && geomEdit.pts.length > 3) {
        geomEdit.pts.splice(d.idx, 1);
        geomLastTap = { idx: -1, at: 0 };
        renderGeomEdit(); updateGeomAreaLabel();
        return;
      }
      geomLastTap = { idx: d.idx, at: now };
    }
    renderGeomEdit(); updateGeomAreaLabel();
  }
  function refreshGeomCaches(p) {
    centers.set(p.n, bbox(geomOf(p)));
    locPolygons.delete(p.n);
    delete llCache[p.n];
  }
  function saveGeomEdit() {
    if (!geomEdit || geomEdit.pts.length < 3) return;
    const p = parcelByN.get(geomEdit.n);
    const o = overrides[p.n] = overrides[p.n] || {};
    o.geom = ptsToPath(geomEdit.pts);
    o.geomAt = Date.now();
    if (geomEdit.updateDunam) { o.dunam = Math.round(areaDunam(geomEdit.pts) * 10) / 10; p.dunam = o.dunam; recomputeTotals(); }
    saveOverrides();
    refreshGeomCaches(p);
    endGeomEdit();
    renderMap(); renderCallout(); renderRows(); renderFact();
    try { renderSeason(); } catch (e) { /* not ready */ }
  }
  function resetGeom(p) {
    if (!confirm(`לאפס את גבול חלקה ${displayName(p)} לגבול המקורי?`)) return;
    const o = overrides[p.n];
    if (o) { delete o.geom; delete o.geomAt; if (!Object.keys(o).length) delete overrides[p.n]; }
    saveOverrides();
    refreshGeomCaches(p);
    endGeomEdit();
    renderMap(); renderCallout(); renderRows();
  }

  function expenseBlock(p) {
    const l = ledger(p.n);
    if (!l.costItems.length && !l.incItems.length) return `<p class="exp-sum exp-empty">רווחיות החלקה: <span class="mp-muted">עדיין אין הוצאות או הכנסות</span></p>`;
    const d = p.dunam || 0, pd = (v) => (d ? ` <span class="mp-muted">· ${fmtIls(v / d)} לדונם</span>` : '');
    const byCat = {};
    l.costItems.forEach((r) => { byCat[r.cat] = (byCat[r.cat] || 0) + r.v; });
    const cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]).map(([c, v]) => `${esc(c)} ${fmtIls(v)}`).join(' · ');
    const rowOf = (r, sign) => `<tr><td>${esc(isoIL(r.date))}</td><td>${esc(r.label)}${r.note ? `<span class="rname">${esc(r.note)}</span>` : ''}<span class="rname">${r.src === 'inv' ? 'חשבונית' : r.src === 'inc' ? 'תעודת מכירה/שקילה' : 'יומן'}</span></td><td class="money ${sign < 0 ? '' : 'pos'}">${sign < 0 ? '' : '+'}${fmtIls(r.v)}${r.part ? ' <span class="mp-muted">(חלק מחשבונית)</span>' : ''}</td></tr>`;
    const rows = l.costItems.map((r) => ({ r, s: -1 })).concat(l.incItems.map((r) => ({ r, s: 1 }))).sort((a, b) => (a.r.date < b.r.date ? 1 : -1)).map((o) => rowOf(o.r, o.s)).join('');
    const yieldLine = l.tons > 0 && d ? `<div class="pl-row"><span>תפוקה</span><b>${(l.tons).toLocaleString('he-IL', { maximumFractionDigits: 1 })} טון · ${(l.tons / d).toLocaleString('he-IL', { maximumFractionDigits: 2 })} טון לדונם</b></div>` : '';
    const incLine = l.income > 0
      ? `<div class="pl-row"><span>הכנסות</span><b class="pos">${fmtIls(l.income)}</b>${pd(l.income)}</div>`
      : `<div class="pl-row"><span>הכנסות</span><b class="mp-muted">טרם נקלטו (תעודת שקילה / מכירה)</b></div>`;
    const prof = l.income > 0 ? `<div class="pl-row pl-net"><span>רווח</span><b class="${l.profit < 0 ? 'neg' : 'pos'}">${fmtIls(l.profit)}</b>${pd(l.profit)}</div>` : '';
    return `<details class="acc exp"><summary>רווחיות: הוצאות <b>${fmtIls(l.cost)}</b>${l.income > 0 ? ` · רווח <b class="${l.profit < 0 ? 'neg' : 'pos'}">${fmtIls(l.profit)}</b>` : ''}</summary>
      <div class="pl-row"><span>הוצאות</span><b>${fmtIls(l.cost)}</b>${pd(l.cost)}</div>
      <div class="pl-sub">חשבוניות ${fmtIls(l.invCost)} · יומן ${fmtIls(l.logCost)}</div>
      <p class="exp-cats">${cats || ''}</p>
      ${incLine}${yieldLine}${prof}
      <table class="exp-tbl"><tbody>${rows}</tbody></table>
      <p class="rm-note">הוצאות = חשבוניות + עלויות מהיומן, בלי ספירה כפולה (רשומה שמקושרת לחשבונית נספרת פעם אחת). סכומים ללא מע"מ כשידוע. חשבונית על כמה גושים מחולקת לפי דונם אם לא צוין אחרת.</p></details>`;
  }

  document.addEventListener('input', (ev) => {
    if (!ev.target || ev.target.id !== 'f-crop') return;
    const p = parcels.find((x) => x.n === sel); const box = document.getElementById('f-rot'); if (!p || !box) return;
    const c = ev.target.value.trim(); const vs = c ? rotationCheck(p, c) : [];
    box.hidden = !vs.length; box.innerHTML = vs.length ? 'שים לב: ' + vs.map((v) => esc(rotText(p, c, v))).join('<br>') : '';
  });
  // ---- popup על המפה (עובד גם במסך מלא) ----
  const mapPop = document.createElement('div');
  mapPop.className = 'map-pop'; mapPop.hidden = true;
  mapWrap.appendChild(mapPop);
  ['pointerdown', 'pointerup', 'wheel', 'click', 'dblclick', 'touchstart'].forEach((ev) => mapPop.addEventListener(ev, (e) => e.stopPropagation(), { passive: true }));
  function renderPop() {
    const p = parcels.find((x) => x.n === sel);
    if (!p) { mapPop.hidden = true; mapPop.innerHTML = ''; return; }
    const nm = getName(p), c27 = getCrop27(p), crop = c27 || getCrop(p);
    let status = '<span class="mp-muted">אין שלב אגרונומי מוגדר</span>';
    try {
      const a = agroStage(p);
      if (a && a.st) status = `${esc(a.st.stage)}${a.st.critical ? ' <span class="ag-flag">⚠ חלון קריטי</span>' : ''}`;
      else if (a) status = `<span class="mp-muted">${esc(a.note || 'אין שלב תואם כרגע')}</span>`;
    } catch (e) { /* ignore */ }
    mapPop.innerHTML = `<div class="mp-head"><b>חלקה ${esc(displayName(p))}${nm ? ` · ${esc(nm)}` : ''}</b><button type="button" class="mp-x" aria-label="סגור">${SVG_X}</button></div>
      <div class="mp-kv"><span>גידול</span><b>${crop ? esc(crop) : '<i class="unc">טרם שויך</i>'}</b></div>
      <div class="mp-kv"><span>שטח</span><b>${fmt(p.dunam)} דונם</b></div>
      <div class="mp-kv"><span>ענף</span><b>${esc(BRANCH_LABEL[getBranch(p)] || getBranch(p))}${getWater(p) ? ' · ' + esc(getWater(p)) : ''}</b></div>
      <div class="mp-kv"><span>סטטוס</span><b>${status}</b></div>
      <div class="mp-kv"><span>ניווט</span><b>${navRow(p)}</b></div>
      <button type="button" class="btn primary small mp-open">פרטים מלאים</button>`;
    mapPop.hidden = false;
    mapPop.querySelector('.mp-x').addEventListener('click', () => { sel = null; editing = false; renderMap(); renderCallout(); });
    mapPop.querySelector('.mp-open').addEventListener('click', () => {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      mapWrap.classList.remove('fs-fallback'); setFsBtn();
      setTimeout(() => callout.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150);
    });
  }

  // ---- parcel identity card ----
  function renderCallout() {
    renderPop();
    const p = parcels.find((x) => x.n === sel);
    if (!p) { callout.innerHTML = ''; callout.hidden = true; editing = false; return; }
    callout.hidden = false;
    loadNdviHist();
    const nm = getName(p);
    const crop = getCrop(p);
    const crop27 = getCrop27(p);
    const br = getBranch(p);
    const hist = getHistory(p).slice().sort((a, b) => b.year - a.year);

    if (!editing) {
      const ov = overrides[p.n] || {};
      const ministryItems = [
        [p.corrected ? 'גידול' : 'גידול (משרד)', p.crop],
        [p.corrected ? 'ענף' : 'ענף (משרד)', BRANCH_LABEL[p.branch] || p.branch],
        ['שטח', `${fmt(p.dunam)} דונם`],
        [p.corrected ? 'השקיה' : 'השקיה (משרד)', p.water || 'לא צוין'],
        ...(p.corrected ? [['תיקון גבול ידני', '20.12.2026 · חלוקת 201 צפון–דרום']] : []),
        ...(ov.water ? [['השקיה נוכחית', `${ov.water} · עודכן ידנית`]] : []),
        ['כיסוי', p.cover || 'לא צוין'],
        ['סוג חלקה', p.ptype || 'לא צוין'],
        ['עונה', p.type || 'לא צוין'],
        ['שנת נטיעה', p.year ? String(p.year) : 'לא צוין'],
        ['מזהה חלקה', String(p.id)],
      ];
      const dateItems = [];
      for (const f of CUSTOM_FIELDS) {
        if (f.type !== 'date') continue;
        const v = ov[f.key];
        if (v) dateItems.push([f.label, dateIL(new Date(v + 'T00:00:00'))]);
      }
      const perennial = PERENNIAL_BRANCHES.includes(br);
      const phenoLine = ov.pheno ? `<p class="id-pheno">שלב פנולוגי: <strong>${esc(stageLabel(ov.pheno, p))}</strong></p>` : '';
      // תג מקור הגידול + שיוך מהיר לתוכנית 2027 (נתוני המשרד בני 2-3 שנים, התוכנית עדכנית יותר)
      let cropfix = '';
      if (ANNUAL_BRANCHES.includes(br)) {
        const srcTag = ov.cropSrc === 'plan27'
          ? '<span class="cfsrc cf-plan">מתוכנית 2027 ✓</span>'
          : ov.crop
            ? '<span class="cfsrc cf-manual">עודכן ידנית</span>'
            : '<span class="cfsrc cf-old">ממתין לשיוך · נתון המשרד = היסטוריית רוטציה</span>';
        const chips = cropPool().map((c) => { const w = rotationCheck(p, c).length; return `<button type="button" class="cfchip${getCrop27(p) === c ? ' on' : ''}${w ? ' rotw' : ''}" data-crop="${esc(c)}"${w ? ' title="הפרת מחזור זרעים"' : ''}>${w ? '⚠️ ' : ''}${esc(c)}</button>`; }).join('');
        const addCtl = `<button type="button" class="cfchip cfadd" id="cfAddBtn">+ גידול אחר</button><span class="cfaddwrap" id="cfAddWrap" hidden><input type="text" id="cfAddName" placeholder="שם הגידול (למשל: בוטנים)" enterkeyhint="done"><button type="button" class="btn" id="cfAddGo">הוסף ושייך</button></span>`;
        cropfix = `<div class="cropfix">${srcTag}<div class="cfchips"><span>גידול 2027:</span>${chips}${addCtl}</div></div>`;
      }
      callout.innerHTML = `
        ${phiBanner(p)}
        <div class="id-head">
          <h2>חלקה ${esc(displayName(p))}${nm ? ` · ${esc(nm)}` : ''} <span class="id-area">· ${fmt(p.dunam)} דונם</span></h2>
          <button type="button" class="btn" id="editBtn">${SVG_EDIT} עריכה</button>
          <button type="button" class="btn" id="geomBtn">עריכת גבול</button>
        </div>
        ${crop27
          ? `<p class="id-crop">גידול נוכחי: <strong>${esc(crop27)}</strong>${ov.variety ? ` · זן: <strong>${esc(ov.variety)}</strong>` : ''}</p>`
          : '<p class="id-crop">גידול 2027: <strong class="unc">טרם שויך</strong></p>'}
        ${wheatIrrigationNote(p) ? `<p class="id-note">💧 ${esc(wheatIrrigationNote(p))}</p>` : ''}
        ${(ov.note || p.note) ? `<p class="id-note">📌 ${esc(ov.note || p.note)}</p>` : ''}
        ${ov.geom ? `<p class="id-note">✏️ הגבול נערך ידנית${ov.geomAt ? ' · ' + dateIL(new Date(ov.geomAt)) : ''} · שטח מדוד מהגבול: ${fmt(areaDunam(polyPoints(ov.geom)))} דונם <button type="button" class="btn small danger" id="geomResetBtn">איפוס לגבול מקורי</button></p>` : ''}
        <p class="actrow">${navRow(p)} <button type="button" class="btn small" id="repBtn">${SVG_PRINT} דוח ריסוסים להדפסה / PDF</button></p>
        ${agroBlock(p)}
        ${cropfix}
        ${rotBlock(p)}
        ${ordersBlock(p)}
        ${phenoLine}
        ${ndviBlock(p)}
        ${protocolBlock(p)}
        ${shahamBlock(p)}
        ${expenseBlock(p)}
        <details class="acc" id="phAcc"${ov.sowing || ov.pheno ? '' : ''}><summary>${perennial ? 'שלב פנולוגי' : 'זריעה ושלב פנולוגי'}</summary>
          ${perennial ? '' : `<div class="phgrid"><label>תאריך זריעה <input type="date" id="ph-sow" value="${esc(ov.sowing || '')}"></label>
          <label>תאריך השקיית הנבטה <input type="date" id="ph-germ" value="${esc(ov.germination || '')}"></label>
          <label>תאריך הצצה <input type="date" id="ph-eme" value="${esc(ov.emergence || '')}"></label></div>
          <p class="hint">זריעה ביבש: השעון מתחיל בהשקיית ההנבטה. זריעה ברטוב: תאריך ההנבטה זהה לזריעה.</p>`}
          <div class="cfchips"><span>שלב:</span>${PHENO_STAGES.filter((st) => !perennial || !CEREAL_ONLY.includes(st)).map((st) => `<button type="button" class="cfchip phchip${ov.pheno === st ? ' on' : ''}" data-st="${esc(st)}">${esc(stageLabel(st, p))}</button>`).join('')}</div>
          <p class="hint">${ov.phenoAt ? 'שלב עודכן ' + dateIL(new Date(ov.phenoAt)) : 'עדכון שבועי; נשמר במכשיר'}</p>
        </details>
        ${renderLogSection(p)}
        ${renderScoutSection(p)}
        ${renderSplitSection(p)}
        ${renderLabSection(p)}
        <details class="acc"><summary>תאריכים והיסטוריית גידולים</summary>
          ${dateItems.length ? `<dl>${dateItems.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : ''}
          <table class="hist"><tbody>${hist.map((h) => `<tr><td class="yr">${h.year}</td><td>${esc(h.crop)}</td><td class="src">${h.src ? esc(h.src) : ''}</td></tr>`).join('')}</tbody></table>
        </details>
        <details class="acc"><summary>נתוני מקור (משרד החקלאות)</summary>
          <dl>${ministryItems.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
          <p class="hint">מקור שכבת המקור: משרד החקלאות, עדכון ${p.upd ? dateIL(new Date(p.upd)) : 'לא ידוע'}. נתונים שערכת נשמרים במכשיר הזה.</p>
        </details>`;
      document.getElementById('editBtn').addEventListener('click', () => { editing = true; renderCallout(); });
      document.getElementById('geomBtn').addEventListener('click', () => startGeomEdit(p));
      const grb = document.getElementById('geomResetBtn');
      if (grb) grb.addEventListener('click', () => resetGeom(p));
      document.getElementById('repBtn').addEventListener('click', () => showSprayReport(p));
      wireScout(p);
      wireLab(p);
      wireSplit(p);
      callout.querySelectorAll('.cfchip[data-crop]').forEach((btn) => btn.addEventListener('click', () => {
        assignCrop(p, btn.dataset.crop, 'plan27');
        renderCallout(); renderRows(); renderSeason();
      }));
      const phSave = (k, v) => { const o = overrides[p.n] = overrides[p.n] || {}; if (v) o[k] = v; else delete o[k]; if (k === 'pheno') o.phenoAt = Date.now(); saveOverrides(); };
      if (document.getElementById('ph-sow')) document.getElementById('ph-sow').addEventListener('change', (e) => { phSave('sowing', e.target.value); renderCallout(); document.getElementById('phAcc').open = true; });
      if (document.getElementById('ph-germ')) document.getElementById('ph-germ').addEventListener('change', (e) => { phSave('germination', e.target.value); renderCallout(); document.getElementById('phAcc').open = true; });
      if (document.getElementById('ph-eme')) document.getElementById('ph-eme').addEventListener('change', (e) => { phSave('emergence', e.target.value); renderCallout(); document.getElementById('phAcc').open = true; });
      callout.querySelectorAll('.phchip').forEach((b) => b.addEventListener('click', () => { phSave('pheno', overrides[p.n] && overrides[p.n].pheno === b.dataset.st ? '' : b.dataset.st); renderCallout(); document.getElementById('phAcc').open = true; }));
      const cfAddBtn = document.getElementById('cfAddBtn');
      if (cfAddBtn) {
        cfAddBtn.addEventListener('click', () => {
          cfAddBtn.hidden = true;
          const w = document.getElementById('cfAddWrap');
          w.hidden = false;
          document.getElementById('cfAddName').focus();
        });
        const doAddCrop = () => {
          const inp = document.getElementById('cfAddName');
          const name = inp.value.trim().replace(/\s+/g, ' ');
          if (!name) { inp.focus(); return; }
          if (!cropPool().includes(name)) { customCrops.push(name); saveCrops(); }
          assignCrop(p, name, PLAN_CHIPS.includes(name) ? 'plan27' : 'manual');
          renderCallout(); renderRows(); renderSeason();
        };
        document.getElementById('cfAddGo').addEventListener('click', doAddCrop);
        document.getElementById('cfAddName').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); doAddCrop(); } });
      }
      const ordFor = document.getElementById('ordForParcel');
      if (ordFor) ordFor.addEventListener('click', () => { showTab('ord', false); const a = document.getElementById('ordNewAcc'); a.open = true; setOrdSel([p.n]); a.scrollIntoView({ behavior: 'smooth', block: 'start' }); setTimeout(() => document.getElementById('ordType').focus(), 400); });
      const rotUndo = document.getElementById('rotUndo');
      if (rotUndo) rotUndo.addEventListener('click', () => {
        const o = overrides[p.n] = overrides[p.n] || {};
        const pv = rotNotice && rotNotice.prev;
        if (pv && pv.crop) { o.crop = pv.crop; o.cropSrc = pv.cropSrc; } else { delete o.crop; delete o.cropSrc; }
        rotNotice = null; saveOverrides(); renderCallout(); renderRows(); renderSeason();
      });
      document.getElementById('log-add').addEventListener('click', () => {
        const opEl = document.getElementById('log-op');
        const op = opEl.value.trim();
        if (!op) { opEl.focus(); return; }
        const entry = {
          id: Date.now(),
          date: document.getElementById('log-date').value || todayStr(),
          op,
        };
        const note = document.getElementById('log-note').value.trim();
        const cost = Number(document.getElementById('log-cost').value) || 0;
        const income = Number(document.getElementById('log-income').value) || 0;
        if (isSpray(op)) {
          const chem = document.getElementById('log-chem').value.trim();
          const moa = document.getElementById('log-moa').value.trim();
          const phi = Math.round(Number(document.getElementById('log-phi').value)) || 0;
          if (chem) entry.chem = chem;
          if (moa) entry.moa = moa;
          if (phi > 0) entry.phi = phi;
          const w = moaWarnText(p.n, entry.date, moa);
          moaNotice = w ? { n: p.n, text: w } : null;
        } else moaNotice = null;
        if (isWaterOp(op)) { const wv = Number(document.getElementById('log-water').value); if (wv > 0) entry.waterM3 = wv; }
        if (note) entry.note = note;
        if (cost) entry.cost = cost;
        if (income) entry.income = income;
        (log[p.n] = log[p.n] || []).push(entry);
        saveLog(); renderCallout(); renderSeason();
      });
      const opInp = document.getElementById('log-op');
      const sprayBox = document.getElementById('log-spray');
      const moaWarn = document.getElementById('log-moawarn');
      const syncSpray = () => {
        sprayBox.hidden = !isSpray(opInp.value);
        document.getElementById('log-water').hidden = !isWaterOp(opInp.value);
        const w = isSpray(opInp.value) ? moaWarnText(p.n, document.getElementById('log-date').value || todayStr(), document.getElementById('log-moa').value) : '';
        moaWarn.textContent = w; moaWarn.hidden = !w;
      };
      ['input', 'change'].forEach((ev) => {
        opInp.addEventListener(ev, syncSpray);
        document.getElementById('log-moa').addEventListener(ev, syncSpray);
        document.getElementById('log-date').addEventListener(ev, syncSpray);
      });
      callout.querySelectorAll('.log-del').forEach((b) => b.addEventListener('click', () => {
        const id = Number(b.dataset.id);
        log[p.n] = logOf(p.n).filter((e) => e.id !== id);
        if (!log[p.n].length) delete log[p.n];
        saveLog(); renderCallout(); renderSeason();
      }));
    } else {
      const o = overrides[p.n] || {};
      const histRows = hist.map((h, i) => `
        <tr data-i="${i}">
          <td><input type="number" class="h-year" value="${h.year}" min="1990" max="2100"></td>
          <td><input type="text" class="h-crop" value="${esc(h.crop)}"></td>
          <td><button type="button" class="btn small danger h-del" data-i="${i}" title="מחיקה" aria-label="מחיקה">${SVG_X}</button></td>
        </tr>`).join('');
      callout.innerHTML = `
        <div class="id-head"><h2>עריכת חלקה ${esc(displayName(p))}</h2></div>
        <label class="fld">שם החלקה (אצלך)
          <input type="text" id="f-name" value="${esc(nm)}" placeholder="למשל: החלקה מעל הבריכה"></label>
        <label class="fld">גידול נוכחי
          <input type="text" id="f-crop" list="planlist" value="${esc(crop)}"><datalist id="planlist">${cropPool().map((c) => `<option value="${esc(c)}">`).join('')}</datalist></label>
        <div class="rotwarn" id="f-rot" hidden></div>
        <label class="fld">ענף
          <select id="f-branch">${BRANCHES.map((b) => `<option value="${esc(b)}" ${b === br ? 'selected' : ''}>${esc(BRANCH_LABEL[b])}</option>`).join('')}</select></label>
        ${CUSTOM_FIELDS.map((f) => `<label class="fld" data-sow="${['sowing', 'germination', 'emergence'].includes(f.key) ? 1 : 0}">${esc(f.label)}
          <input type="${f.type}" id="f-${f.key}" value="${esc((o && o[f.key]) || '')}"${f.placeholder ? ` placeholder="${esc(f.placeholder)}"` : ''}></label>`).join('')}
        <h3>היסטוריית גידולים</h3>
        <table class="hist edit"><tbody id="histBody">${histRows}</tbody></table>
        <button type="button" class="btn small" id="histAdd">+ הוסף שנת גידול</button>
        <div class="edit-actions">
          <button type="button" class="btn primary" id="saveBtn">שמור</button>
          <button type="button" class="btn" id="cancelBtn">בטל</button>
        </div>`;
      const applyPer = () => { const per = PERENNIAL_BRANCHES.includes(document.getElementById('f-branch').value); callout.querySelectorAll('label[data-sow="1"]').forEach((l) => { l.hidden = per; }); };
      document.getElementById('f-branch').addEventListener('change', applyPer); applyPer();
      const body = document.getElementById('histBody');
      document.getElementById('histAdd').addEventListener('click', () => {
        const tr = document.createElement('tr');
        tr.innerHTML = `<td><input type="number" class="h-year" value="${new Date().getFullYear()}" min="1990" max="2100"></td>
          <td><input type="text" class="h-crop" placeholder="גידול"></td>
          <td><button type="button" class="btn small danger h-del" title="מחיקה" aria-label="מחיקה">${SVG_X}</button></td>`;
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
        const prevOv = overrides[p.n] || {};
        const MANAGED = new Set(['name', 'crop', 'cropSrc', 'branch', 'history', 'phenoAt', ...CUSTOM_FIELDS.map((f) => f.key)]);
        for (const k of Object.keys(prevOv)) if (!MANAGED.has(k)) entry[k] = prevOv[k]; // למשל water (בעל), לא נמחק בשמירה
        if (name) entry.name = name;
        if (cropV) {
          entry.crop = cropV;
          const prev = overrides[p.n];
          entry.cropSrc = prev && prev.crop === cropV ? prev.cropSrc : 'manual';
        }
        if (branchV !== p.branch) entry.branch = branchV;
        for (const f of CUSTOM_FIELDS) {
          const v = document.getElementById('f-' + f.key).value.trim();
          if (v) entry[f.key] = v;
        }
        entry.history = history;
        if (entry.pheno) entry.phenoAt = prevOv.pheno === entry.pheno && prevOv.phenoAt ? prevOv.phenoAt : Date.now();
        if (Object.keys(entry).length) overrides[p.n] = entry; else delete overrides[p.n];
        saveOverrides();
        editing = false;
        renderLegend(); renderMap(); renderCallout(); renderRows();
        try { renderSeason(); renderOrdPicker(); renderFinPicker(); renderAlerts(); } catch (e) { /* not ready */ }
      });
    }
  }

  function renderRows() {
    rows.innerHTML = parcels.filter((p) => !p.external).map((p) => {
      const nm = getName(p);
      return `<tr data-n="${p.n}"><td class="num">${esc(displayName(p))}</td><td>${getCrop27(p) ? esc(getCrop27(p)) : '<span class="unc">טרם שויך</span>'}${nm ? `<span class="rname">${esc(nm)}</span>` : ''}${(overrides[p.n] && overrides[p.n].variety) ? `<span class="rname">זן: ${esc(overrides[p.n].variety)}</span>` : ''}</td><td>${esc(BRANCH_LABEL[getBranch(p)] || getBranch(p))}${getWater(p) ? ' · ' + esc(getWater(p)) : ''}</td><td class="area">${fmt(p.dunam)} דונם</td></tr>`
        + subsOf(p).map((s, i) => `<tr class="subrow" data-n="${p.n}"><td class="num">${esc(subTag(p, s, i))}</td><td>${esc((s.crop && s.crop.trim()) || getCrop27(p) || 'טרם שויך')}${s.variety ? `<span class="rname">זן: ${esc(s.variety)}</span>` : ''}</td><td></td><td class="area">${fmt(Number(s.dunam) || 0)} דונם</td></tr>`).join('');
    }).join('');
    try { const q = document.getElementById('rowSearch'); if (q && q.value) q.dispatchEvent(new Event('input')); } catch (e) { /* ignore */ }
  }

  function zoom(f, cx, cy) {
    suspendLocFollow();
    cx = cx === undefined ? view.x + view.w / 2 : cx;
    cy = cy === undefined ? view.y + view.h / 2 : cy;
    const w = Math.min(Math.max(view.w * f, MINW), FULL.w), h = w * (FULL.h / FULL.w);
    view = { x: cx - ((cx - view.x) / view.w) * w, y: cy - ((cy - view.y) / view.h) * h, w, h };
    renderMap();
  }

  function pick(n) { if (geomEdit) return; if (!drag || !drag.moved) { sel = sel === n ? null : n; editing = false; renderMap(); renderCallout(); } }

  // ---- fullscreen ----
  const fsBtn = document.getElementById('fsbtn');
  function isFs() { return document.fullscreenElement === mapWrap || mapWrap.classList.contains('fs-fallback'); }
  function setFsBtn() { fsBtn.innerHTML = isFs() ? SVG_X + ' צא ממסך מלא' : SVG_FS + ' מסך מלא'; }
  fsBtn.addEventListener('click', () => {
    if (isFs()) {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      mapWrap.classList.remove('fs-fallback'); setFsBtn();
    } else if (mapWrap.requestFullscreen) {
      mapWrap.requestFullscreen().catch(() => { mapWrap.classList.add('fs-fallback'); setFsBtn(); });
    } else {
      mapWrap.classList.add('fs-fallback'); setFsBtn();
    }
  });
  document.addEventListener('fullscreenchange', setFsBtn);
  setFsBtn();

  // ---- export / import overrides ----
  document.getElementById('exportBtn').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify({ version: 3, overrides, log, crops: customCrops, fin: cloudFin, scout, ops, labs }, null, 2)], { type: 'application/json' });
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
          const ov = data.version >= 2 ? (data.overrides || {}) : data; // v1 files are bare overrides
          Object.keys(overrides).forEach((k) => delete overrides[k]);
          Object.assign(overrides, ov);
          if (data.version >= 2 && data.log && typeof data.log === 'object') {
            Object.keys(log).forEach((k) => delete log[k]);
            Object.assign(log, data.log);
            saveLog();
          }
          if (Array.isArray(data.crops)) {
            for (const c of data.crops) {
              const t = typeof c === 'string' ? c.trim() : '';
              if (t && !cropPool().includes(t)) customCrops.push(t);
            }
            saveCrops();
          }
          if (data.fin && typeof data.fin === 'object') { // חשבוניות ותעודות שקילה: מיזוג, בלי למחוק מה שקיים
            for (const kind of ['exp', 'inc']) { const src = data.fin[kind]; if (src && typeof src === 'object') for (const id of Object.keys(src)) if (src[id] && typeof src[id] === 'object') cloudFin[kind][id] = src[id]; }
            saveFin(); mergeFin();
            if (window.GadashSync) window.GadashSync.touch();
          }
          if (data.ops && typeof data.ops === 'object') {
            for (const k of ['inv', 'eq']) for (const id of Object.keys(data.ops[k] || {})) if (!ops[k][id]) ops[k][id] = data.ops[k][id];
            if (data.ops.qt && !ops.qt) ops.qt = data.ops.qt;
            saveOps();
          }
          if (data.labs && typeof data.labs === 'object') {
            for (const n of Object.keys(data.labs)) { const have = labsOf(n); for (const o of data.labs[n] || []) if (o && o.id != null && !have.some((x) => x.id === o.id)) have.push(o); if (have.length) labs[n] = have; }
            saveLabs();
          }
          if (data.scout && typeof data.scout === 'object') { // תצפיות: מיזוג, בלי למחוק קיימות (תמונות לא נכללות בייצוא)
            for (const n of Object.keys(data.scout)) { const have = scoutOf(n); for (const o of data.scout[n] || []) if (o && o.id != null && !have.some((x) => x.id === o.id)) have.push({ ...o, photo: false }); if (have.length) scout[n] = have; }
            saveScout();
          }
          saveOverrides();
          renderLegend(); renderMap(); renderCallout(); renderRows(); renderSeason(); renderOrders(); renderOrdPicker(); renderFin(); renderFinPicker(); renderOps(); renderAlerts(); try { renderJournal(); } catch (e) { /* ignore */ }
          alert('הנתונים יובאו בהצלחה');
        } else { alert('קובץ לא תקין'); }
      } catch (e) { alert('קובץ לא תקין'); }
      importFile.value = '';
    };
    r.readAsText(f);
  });

  // מצביעים פעילים: אצבע אחת = גרירה, שתיים = צביטה (זום) + גרירה
  const ptrs = new Map();
  let pinch = null;
  const svgPt = (cx, cy) => { const r = svg.getBoundingClientRect(); return { x: view.x + ((cx - r.left) / r.width) * view.w, y: view.y + ((cy - r.top) / r.height) * view.h }; };
  function pinchState() {
    const [p1, p2] = [...ptrs.values()];
    return { d: Math.hypot(p1.x - p2.x, p1.y - p2.y) || 1, mx: (p1.x + p2.x) / 2, my: (p1.y + p2.y) / 2 };
  }
  svg.addEventListener('pointerdown', (e) => {
    if (geomEdit && geomPointerDown(e)) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { svg.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    if (ptrs.size === 1) { const tp = e.target.closest && e.target.closest('path[data-n]'); drag = { x: e.clientX, y: e.clientY, moved: false, n: tp ? Number(tp.dataset.n) : null }; }
    else if (ptrs.size === 2) { if (drag) drag.moved = true; else drag = { x: 0, y: 0, moved: true }; pinch = pinchState(); }
  });
  svg.addEventListener('pointermove', (e) => {
    if (geomEdit && geomDrag) { geomPointerMove(e); return; }
    if (!ptrs.has(e.pointerId)) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size >= 2 && pinch) {
      suspendLocFollow();
      const cur = pinchState(), r = svg.getBoundingClientRect();
      const anchor = svgPt(pinch.mx, pinch.my);
      const w = Math.min(Math.max(view.w * (pinch.d / cur.d), MINW), FULL.w), h = w * (FULL.h / FULL.w);
      view = { x: anchor.x - ((cur.mx - r.left) / r.width) * w, y: anchor.y - ((cur.my - r.top) / r.height) * h, w, h };
      pinch = cur; if (drag) drag.moved = true; else drag = { x: 0, y: 0, moved: true };
      scheduleMoveRender();
      return;
    }
    if (!drag || ptrs.size !== 1) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    suspendLocFollow();
    drag.moved = true; drag.x = e.clientX; drag.y = e.clientY;
    const r = svg.getBoundingClientRect();
    view = { ...view, x: view.x - (dx / r.width) * view.w, y: view.y - (dy / r.width) * view.w };
    scheduleMoveRender();
  });
  const endDrag = (e) => {
    if (!ptrs.delete(e.pointerId)) return;
    const wasPinch = !!pinch;
    if (ptrs.size < 2) pinch = null;
    if (ptrs.size === 1) {
      const [p] = [...ptrs.values()];
      if (drag) { drag.x = p.x; drag.y = p.y; }
      if (wasPinch) renderMap();
    }
    if (ptrs.size === 0) {
      if (drag && drag.moved) renderMap();
      setTimeout(() => { if (!ptrs.size) drag = null; }, 0);
    }
  };
  // בחירת חלקה ב-pointerup: pointer capture מפנה את ה-click ל-svg ולכן click על path לא עבד
  svg.addEventListener('pointerup', (e) => {
    if (geomEdit && geomDrag) { geomPointerUp(e); return; }
    if (geomEdit) { endDrag(e); return; }
    if (drag && !drag.moved && ptrs.size === 1 && drag.n != null && e.button <= 0) pick(drag.n);
    endDrag(e);
  });
  svg.addEventListener('pointercancel', endDrag);
  svg.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') endDrag(e); });
  svg.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = svg.getBoundingClientRect();
    zoom(e.deltaY > 0 ? 1.15 : 0.87, view.x + ((e.clientX - r.left) / r.width) * view.w, view.y + ((e.clientY - r.top) / r.height) * view.h);
  }, { passive: false });

  legend.addEventListener('click', (e) => {
    const mb = e.target.closest('.hs-mbtn');
    if (mb) { colorMode = mb.dataset.mode; try { localStorage.setItem(LS_CM, colorMode); } catch (err) { /* ignore */ } renderLegend(); renderMap(); return; }
    const chip = e.target.closest('.hs-chip');
    if (!chip) return;
    // לחיצה על פריט במקרא מבודדת אותו (מציגה רק אותו); לחיצה שוב או "הצג הכל" מחזירה הכל
    if (chip.dataset.all) { hiddenCrops = []; hidden = []; }
    else if (chip.dataset.crop != null) {
      const k = chip.dataset.crop;
      const keys = [...legend.querySelectorAll('.hs-chip[data-crop]')].map((c) => c.dataset.crop);
      const isolated = hiddenCrops.length === keys.length - 1 && !hiddenCrops.includes(k);
      hiddenCrops = isolated ? [] : keys.filter((x) => x !== k);
    } else {
      const b = chip.dataset.branch;
      const isolated = hidden.length === branches.length - 1 && !hidden.includes(b);
      hidden = isolated ? [] : branches.filter((x) => x !== b);
    }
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


  // ---- סינון קולי בעברית (Web Speech API, בלי שרת) ----
  const isSownP = (p) => {
    const o = overrides[p.n] || {};
    if (o.sowing || o.germination || o.emergence) return true;
    return logOf(p.n).some((e) => /זריעה/.test(e.op || ''));
  };
  function applyVoiceFilter(label, test) {
    voiceFilter = test ? { label, test } : null;
    const bar = document.getElementById('voicestatus');
    const txt = document.getElementById('voicetext');
    if (voiceFilter) {
      const shown = parcels.filter((p) => !p.inactive && test(p));
      const dunam = Math.round(shown.reduce((t, p) => t + (p.dunam || 0), 0));
      txt.textContent = `🎤 ${label} · ${shown.length} חלקות · כ-${dunam.toLocaleString('he-IL')} דונם`;
      bar.hidden = false;
    } else { bar.hidden = true; txt.textContent = ''; }
    renderLegend(); renderMap(); renderRows();
  }
  function parseVoice(raw) {
    const t = ' ' + String(raw || '').replace(/[״"']/g, '').trim() + ' ';
    if (/הכל|נקה|איפוס|בטל סינון/.test(t)) return applyVoiceFilter('', null);
    if (/לא זרוע|טרם נזרע|לא נזרע/.test(t)) return applyVoiceFilter('חלקות שטרם נזרעו (אין תאריך זריעה)', (p) => !isSownP(p));
    if (/זרוע/.test(t)) return applyVoiceFilter('חלקות זרועות (יש תאריך זריעה)', isSownP);
    const crops = [['חיטה', /חיטה/], ['תירס', /תירס/], ['אבטיח', /אבטיח|מללי/], ['שיבולת שועל', /שיבולת/], ['בקיה', /בקיה/], ['תלתן', /תלתן/], ['קצח', /קצח/], ['כרם', /כרם|ענב/], ['שעורה', /שעורה/]];
    for (const [name, re] of crops) if (re.test(t)) return applyVoiceFilter('גידול: ' + name, (p) => re.test(getCrop27(p) || ''));
    if (/טפטוף/.test(t)) return applyVoiceFilter('תשתית טפטוף', (p) => getWater(p) === 'טפטוף');
    if (/קונוע/.test(t)) return applyVoiceFilter('תשתית קונוע', (p) => getWater(p) === 'קונוע');
    if (/בעל/.test(t)) return applyVoiceFilter('בעל', (p) => getWater(p) === 'בעל');
    const num = t.match(/\d{2,3}/);
    if (num) return applyVoiceFilter('חלקה ' + num[0], (p) => displayName(p) === num[0] || String(p.n) === num[0]);
    const bar = document.getElementById('voicestatus');
    document.getElementById('voicetext').textContent = `🎤 שמעתי: "${String(raw).trim()}" — לא זיהיתי פקודה. נסה: "זרועות", "חיטה", "טפטוף", "חלקה 131", "הצג הכל"`;
    bar.hidden = false;
  }
  (() => {
    const btn = document.getElementById('voicebtn');
    const clear = document.getElementById('voiceclear');
    if (clear) clear.addEventListener('click', () => applyVoiceFilter('', null));
    if (!btn) return;
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { btn.addEventListener('click', () => { const bar = document.getElementById('voicestatus'); document.getElementById('voicetext').textContent = 'זיהוי דיבור לא נתמך בדפדפן הזה. נסה Chrome באנדרואיד.'; bar.hidden = false; }); return; }
    btn.addEventListener('click', () => {
      const rec = new SR();
      rec.lang = 'he-IL'; rec.interimResults = false; rec.maxAlternatives = 1;
      btn.classList.add('listening'); btn.textContent = '🎤 מקשיב…';
      const done = () => { btn.classList.remove('listening'); btn.textContent = '🎤 קולי'; };
      rec.onresult = (e) => { done(); parseVoice(e.results[0][0].transcript); };
      rec.onerror = () => { done(); const bar = document.getElementById('voicestatus'); document.getElementById('voicetext').textContent = 'לא שמעתי. לחץ שוב ודבר קרוב למיקרופון.'; bar.hidden = false; };
      rec.onend = done;
      try { rec.start(); } catch (e) { done(); }
    });
  })();

  const baseBtn = document.getElementById('basebtn');
  const setBaseBtn = () => { baseBtn.textContent = baseKey === 'sharp' ? 'תצלום: חד 2024' : 'תצלום: עדכני 2026'; };
  setBaseBtn();
  baseBtn.addEventListener('click', () => {
    baseKey = baseKey === 'sharp' ? 'recent' : 'sharp';
    try { localStorage.setItem('gadash-basemap-v1', baseKey); } catch (e) { /* ignore */ }
    setBaseBtn(); renderMap();
  });
  document.getElementById('zin').addEventListener('click', () => zoom(0.6));
  document.getElementById('zout').addEventListener('click', () => zoom(1.6));
  document.getElementById('zreset').addEventListener('click', () => { suspendLocFollow(); view = { ...FULL }; sel = null; editing = false; renderMap(); renderCallout(); });

  function renderSeason() {
    const sec = document.getElementById('seasonSec');
    const rowsEl = document.getElementById('seasonRows');
    const planEl = document.getElementById('planBody');
    if (!sec || !rowsEl) return;
    sec.hidden = false;
    const { byCrop, any } = seasonAgg();
    if (any) {
      const tot = { n: 0, dunam: 0, cost: 0, income: 0, planDunam: 0, planProfit: 0 };
      const rows = Object.keys(byCrop).sort().map((c) => {
        const g = byCrop[c];
        tot.n += g.n; tot.dunam += g.dunam; tot.cost += g.cost; tot.income += g.income;
        const profit = g.income - g.cost;
        const pl = planFor(c);
        let planCells = '<td class="money">—</td><td class="money">—</td>';
        if (pl) {
          tot.planDunam += g.dunam; tot.planProfit += pl.profitDunam * g.dunam;
          if (g.dunam > 0) {
            const gap = Math.round(profit / g.dunam) - pl.profitDunam;
            planCells = `<td class="money">${fmtIls(pl.profitDunam)}</td><td class="money ${gap < 0 ? 'neg' : 'pos'}">${gap > 0 ? '+' : ''}${fmtIls(gap)}</td>`;
          } else {
            planCells = `<td class="money">${fmtIls(pl.profitDunam)}</td><td class="money">—</td>`;
          }
        }
        const costPerD = g.dunam > 0 ? `<small>${fmtIls(g.cost / g.dunam)} לדונם</small>` : '';
        const tonsPerD = g.tons > 0 && g.dunam > 0 ? `<small>${(g.tons / g.dunam).toLocaleString('he-IL', { maximumFractionDigits: 2 })} ט'/דונם</small>` : '';
        const profPerD = g.dunam > 0 ? `<small>${fmtIls(Math.round(profit / g.dunam))} לדונם</small>` : '';
        return `<tr><td>${esc(c)}</td><td class="area">${fmt(g.dunam)}</td><td class="money">${fmtIls(g.cost)}${costPerD}</td><td class="money">${fmtIls(g.income)}${tonsPerD}</td><td class="money ${profit < 0 ? 'neg' : 'pos'}">${fmtIls(profit)}${profPerD}</td>${planCells}</tr>`;
      });
      const tp = tot.income - tot.cost;
      const totPlanCells = tot.planDunam > 0
        ? `<td class="money">${fmtIls(Math.round(tot.planProfit / tot.planDunam))}</td><td class="money">—</td>`
        : '<td class="money">—</td><td class="money">—</td>';
      const totPerD = tot.dunam > 0 ? `<small>${fmtIls(Math.round(tp / tot.dunam))} לדונם</small>` : '';
      rows.push(`<tr class="tot"><td>סה״כ</td><td class="area">${fmt(tot.dunam)}</td><td class="money">${fmtIls(tot.cost)}</td><td class="money">${fmtIls(tot.income)}</td><td class="money ${tp < 0 ? 'neg' : 'pos'}">${fmtIls(tp)}${totPerD}</td>${totPlanCells}</tr>`);
      rowsEl.innerHTML = `<tr class="hdr"><td>גידול</td><td>דונם</td><td>הוצאות</td><td>הכנסות</td><td>רווח</td><td>צפי ₪/דונם</td><td>פער ₪/דונם</td></tr>` + rows.join('');
    } else {
      rowsEl.innerHTML = '<tr><td class="hint">עוד אין רשומות ביומן. ברגע שמתחילים לרשום פעולות והוצאות, מופיעה כאן טבלת תוכנית מול ביצוע.</td></tr>';
    }
    if (planEl) {
      // שיוך נוכחי של חלקות מול התוכנית (דונם)
      const assigned = {};
      for (const p of parcels) {
        for (const sh of cropShares(p)) { const pc = planFor(sh.crop); if (pc) assigned[pc.crop] = (assigned[pc.crop] || 0) + sh.dunam; }
      }
      const recRows = PLAN_CHIPS.map((name) => {
        const pl = planFor(name);
        const a = assigned[pl.crop] || 0;
        const left = pl.dunam - a;
        return `<tr${pl.sub ? ' class="sub"' : ''}><td>${pl.sub ? SVG_SUB + ' ' : ''}${esc(name)}</td><td class="area">${fmt(pl.dunam)}</td><td class="area">${a ? fmt(a) : '—'}</td><td class="area ${a && Math.abs(left) > pl.dunam * 0.15 ? 'neg' : ''}">${fmt(left)}</td></tr>`;
      });
      if (assigned['חיטה'] > 0) { const wi = recRows.findIndex((r) => r.includes('חיטה גרעינים')); recRows.splice(wi + 1, 0, `<tr class="sub"><td>${SVG_SUB} חיטה (ללא פירוט סוג)</td><td class="area">—</td><td class="area">${fmt(assigned['חיטה'])}</td><td class="area">—</td></tr>`); }
      const pr = PLAN27.crops.map((r) => `<tr${r.sub ? ' class="sub"' : ''}><td>${r.sub ? SVG_SUB + ' ' : ''}${esc(r.crop)}</td><td class="area">${fmt(r.dunam)}</td><td class="num">${r.yieldT ?? '—'}</td><td class="money">${r.price != null ? fmtIls(r.price) : '—'}</td><td class="money ${r.profitDunam < 0 ? 'neg' : 'pos'}">${fmtIls(r.profitDunam)}</td></tr>`);
      planEl.innerHTML = `<h3 class="sub-h">שיוך חלקות לתוכנית (דונם)</h3>
      <table class="rows season plan"><tbody>
        <tr class="hdr"><td>גידול</td><td>תוכנית</td><td>משויך כרגע</td><td>נותר לשייך</td></tr>${recRows.join('')}
      </tbody></table>
      <p class="hint">נתוני המשרד בני 2-3 שנים. מאשרים את הגידול האמיתי לעונה בלחיצה על צ'יפ בכרטיס של כל חלקה, והטבלה מתעדכנת.</p>
      <h3 class="sub-h">כלכלת התוכנית</h3>
      <table class="rows season plan"><tbody>
        <tr class="hdr"><td>גידול</td><td>דונם</td><td>תפוקה טון/דונם</td><td>מחיר ₪/טון</td><td>רווח צפוי ₪/דונם</td></tr>${pr.join('')}
      </tbody></table>
      <p class="caption">המספרים בתוכנית עדיין לא סופיים. שים לב: חיטה לגרעינים מופיעה בהפסד (−288 ₪ לדונם) ואילו תחמיץ ברווח (369 ₪).${(() => { const w = PLAN27.crops.find((r) => r.crop === 'חיטה'), sub = PLAN27.crops.filter((r) => r.sub && /חיטה/.test(r.crop)).reduce((t, r) => t + r.dunam, 0); return w && w.dunam !== sub ? ` סך החיטה בתוכנית ${fmt(w.dunam)} דונם, מתוכם ${fmt(sub)} מפורטים לפי סוג ו-${fmt(w.dunam - sub)} דונם ללא פירוט.` : ''; })()}</p>`;
    }
  }
  function csvCell(v) { const s = String(v == null ? '' : v); return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
  function exportLogCsv() {
    const lines = [];
    lines.push(['חלקה', 'שם', 'גידול', 'ענף', 'דונם', 'תאריך', 'פעולה', 'הערה', 'הוצאה \u20aa', 'הכנסה \u20aa', 'תכשיר', 'קבוצת מנגנון', 'PHI (ימים)', 'שחרור עד', 'כמות מים (מ"ק)', 'זן'].map(csvCell).join(','));
    for (const p of parcels) {
      if (p.external) continue;
      for (const e of logOf(p.n).slice().sort((a, b) => a.date.localeCompare(b.date)))
        lines.push([displayName(p), getName(p), getCrop27(p) || UNASSIGNED, BRANCH_LABEL[getBranch(p)] || getBranch(p), p.dunam, e.date, e.op, e.note || '', e.cost || '', e.income || '', e.chem || '', e.moa || '', e.phi || '', (Number(e.phi) > 0 && e.date) ? (() => { const r = new Date(e.date + 'T00:00:00'); r.setDate(r.getDate() + Number(e.phi)); return r.toLocaleDateString('en-CA'); })() : '', e.waterM3 || '', (overrides[p.n] && overrides[p.n].variety) || ''].map(csvCell).join(','));
    }
    lines.push('');
    lines.push(csvCell('סיכום לפי גידול - תוכנית מול ביצוע'));
    lines.push(['גידול', 'חלקות', 'דונם', 'הוצאות \u20aa', 'הכנסות \u20aa', 'רווח \u20aa', 'רווח לדונם \u20aa', 'צפי 2027 \u20aa/דונם', 'פער \u20aa/דונם'].join(','));
    const { byCrop } = seasonAgg();
    for (const c of Object.keys(byCrop).sort()) {
      const g = byCrop[c], profit = g.income - g.cost;
      const pl = planFor(c);
      const perD = g.dunam > 0 ? Math.round(profit / g.dunam) : '';
      const gap = pl && g.dunam > 0 ? perD - pl.profitDunam : '';
      lines.push([c, g.n, g.dunam.toFixed(1), g.cost, g.income, profit, perD, pl ? pl.profitDunam : '', gap].map(csvCell).join(','));
    }
    lines.push('');
    lines.push(csvCell('חלקות, זנים ותתי-חלקות'));
    lines.push(['חלקה', 'שם', 'גידול', 'זן', 'דונם', 'תת-חלקה', 'תת-גידול', 'תת-זן', 'תת-דונם'].map(csvCell).join(','));
    for (const p of parcels) {
      if (p.external) continue;
      const o = overrides[p.n] || {}, subs = subsOf(p);
      if (!o.variety && !subs.length && !getName(p) && !p.label) continue;
      lines.push([displayName(p), getName(p), getCrop27(p) || UNASSIGNED, o.variety || '', p.dunam, '', '', '', ''].map(csvCell).join(','));
      subs.forEach((s, i) => lines.push([displayName(p), '', '', '', '', subTag(p, s, i), s.crop || '', s.variety || '', s.dunam ?? ''].map(csvCell).join(',')));
    }
    lines.push('');
    lines.push(csvCell('תוכנית 2027 (מקור: תכנית גד.ש 2027, 17.11.2026)'));
    lines.push(['גידול', 'דונם', 'תפוקה טון/דונם', 'מחיר \u20aa/טון', 'רווח צפוי \u20aa/דונם'].join(','));
    for (const r of PLAN27.crops)
      lines.push([r.crop, r.dunam, r.yieldT ?? '', r.price ?? '', r.profitDunam].map(csvCell).join(','));
    const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'gadash-yoman-' + todayStr() + '.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  function renderFact() {
    let t = `${parcels.filter((p) => !p.inactive).length} חלקות פעילות, כ-${Math.round(total).toLocaleString('he-IL')} דונם${inactiveTotal ? ` · לא מעובד: ${Math.round(inactiveTotal)} דונם` : ''}${leasedTotal ? ` · מושכר: ${Math.round(leasedTotal)} דונם` : ''}`;
    const nd = ndviData && ndviData.parcels ? parcels.map((p) => ndviData.parcels[p.n]).filter((x) => x && x.ndvi != null && x.date).map((x) => x.date).sort() : [];
    if (nd.length) t += ` · NDVI מ־${dateIL(new Date(nd[nd.length - 1] + 'T00:00:00'))}`;
    document.getElementById('fact').textContent = t;
  }
  // שיוך גידולים 2027 בבת אחת: "12 תירס" / "12: בקיה" בשורה
  function matchPlanCrop(text) {
    const t = text.trim();
    if (!t) return null;
    const pool = cropPool();
    const exact = pool.find((c) => c === t);
    if (exact) return { crop: exact, custom: !PLAN_CHIPS.includes(exact) };
    if (t === 'חיטה') return { crop: 'חיטה' }; // גנרי לפני סיווג תת-סוג
    const hits = pool.filter((c) => t.includes(c) || c.includes(t));
    if (hits.length === 1) return { crop: hits[0], custom: !PLAN_CHIPS.includes(hits[0]) };
    if (hits.length > 1) return { ambiguous: hits };
    return null;
  }
  document.getElementById('bulkApply').addEventListener('click', () => {
    const msg = document.getElementById('bulkMsg');
    const lines = document.getElementById('bulkText').value.split(/\n+/);
    let ok = 0;
    const errs = [];
    const rotWarns = [];
    for (const line of lines) {
      const t = line.trim();
      if (!t) continue;
      const labeled = parcels.filter((x) => !x.inactive && x.label && t.startsWith(x.label)).sort((a, b) => b.label.length - a.label.length)[0];
      const m = labeled ? [t, labeled.label, t.slice(labeled.label.length).replace(/^\s*[:,\-.]?\s*/, '')] : t.match(/^(\d+)(?!\d)\s*[:,\-.]?\s*(.+)$/);
      const p = labeled || (m && parcels.find((x) => !x.inactive && x.n === Number(m[1])));
      if (!p || !m[2]) { errs.push(t); continue; }
      const mc = matchPlanCrop(m[2]);
      if (!mc || mc.ambiguous) { errs.push(t); continue; }
      const o = overrides[p.n] = overrides[p.n] || {};
      o.crop = mc.crop;
      o.cropSrc = mc.custom ? 'manual' : 'plan27';
      ok++;
      for (const v of rotationCheck(p, mc.crop)) rotWarns.push(rotText(p, mc.crop, v));
    }
    if (ok) {
      saveOverrides();
      renderLegend(); renderMap(); renderCallout(); renderRows(); renderSeason();
    }
    msg.textContent = (ok ? `שויכו ${ok} חלקות ✓` : 'לא שויכה אף חלקה') +
      (errs.length ? ` · לא זוהו: ${errs.join(' ; ')}` : '') + (rotWarns.length ? ` · שים לב: ${rotWarns.join(' | ')}` : '');
  });

  document.getElementById('exportCsvBtn').addEventListener('click', exportLogCsv);
  renderFact();
  renderSeason();
  renderOrders();
  renderLegend(); renderMap(); renderRows(); renderAlerts();

  // ---- חיפוש מהיר בטבלת החלקות ----
  (function initSearch() {
    const q = document.getElementById('rowSearch'); if (!q) return;
    q.addEventListener('input', () => {
      const t = q.value.trim().toLowerCase();
      rows.querySelectorAll('tr').forEach((tr) => { tr.hidden = !!t && !tr.innerText.toLowerCase().includes(t); });
    });
  })();
  // ---- טאבים ----
  let curTab = 'home';
  function showTab(t, scroll) {
    curTab = t;
    document.querySelectorAll('[data-tab]').forEach((el) => { if (el.tagName !== 'BUTTON') el.classList.toggle('tab-off', el.dataset.tab !== t); });
    document.querySelectorAll('#tabs button').forEach((b) => b.setAttribute('aria-current', String(b.dataset.tab === t)));
    try { sessionStorage.setItem('gadash-tab', t); } catch (e) { /* ignore */ }
    if (t === 'ops') { try { renderOps(); } catch (e) { /* ignore */ } }
    if (t === 'journal') { try { renderJournal(); } catch (e) { /* ignore */ } }
    if (t === 'fc') { try { renderForecast(); } catch (e) { /* ignore */ } }
    if (t === 'fin') { try { renderSeason(); renderFin(); } catch (e) { /* ignore */ } }
    if (scroll !== false) window.scrollTo({ top: 0 });
  }
  document.getElementById('tabs').addEventListener('click', (ev) => { const b = ev.target.closest('button[data-tab]'); if (b) showTab(b.dataset.tab); });

  // ---- מסך חשבוניות ותעודות שקילה ----
  let finKind = 'exp';
  const fSel = { exp: [], inc: [] };
  const money = (v) => '₪' + Math.round(v).toLocaleString('he-IL');
  const $ = (id) => document.getElementById(id);
  function renderFinPicker() {
    const ns = fSel[finKind];
    const fam = new Map();
    for (const p of parcels) { if (p.inactive) continue; const f = cropFam(p); if (f) { const e = fam.get(f.key) || { color: f.color, ns: [] }; e.ns.push(p.n); fam.set(f.key, e); } }
    $('fCrops2').innerHTML = [...fam.entries()].map(([k, e]) => `<button type="button" class="hs-chip ord-crop" data-crop="${esc(k)}" data-off="${!e.ns.every((n) => ns.includes(n))}"><i style="background:${e.color}"></i>${esc(k)} (${e.ns.length})</button>`).join('');
    $('fGrid').innerHTML = parcels.filter((p) => !p.inactive).map((p) => `<button type="button" class="ord-n${p.label ? ' wide' : ''}${ns.includes(p.n) ? ' on' : ''}" data-n="${p.n}" title="${fmt(p.dunam)} דונם">${esc(displayName(p))}</button>`).join('');
    const area = ns.reduce((t, n) => t + ((parcels.find((p) => p.n === n) || {}).dunam || 0), 0);
    $('fSum').innerHTML = ns.length ? `נבחרו <b>${ns.length}</b> חלקות · <b>${fmt(area)}</b> דונם` : 'לא נבחרו חלקות. לחץ על מספרי חלקות או על גידול';
  }
  function setFinKind(k) {
    finKind = k;
    document.querySelectorAll('#finSeg button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.k === k)));
    const inc = k === 'inc';
    $('finNewSum').textContent = inc ? '+ תעודת שקילה חדשה' : '+ חשבונית חדשה';
    $('fParty').placeholder = inc ? 'קונה / מפעל' : 'ספק';
    $('fCat').hidden = inc; $('fCrop').hidden = !inc; $('fTons').hidden = !inc;
    $('fRef').placeholder = inc ? 'מספר תעודת שקילה' : 'מספר חשבונית';
    $('fAdd').textContent = inc ? 'שמור תעודה' : 'שמור חשבונית';
    $('fMsg').textContent = '';
    renderFinPicker(); renderFin();
  }
  function renderFin() {
    if (!$('finList')) return;
    const inc = finKind === 'inc';
    const list = (inc ? incomes : expenses).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const cloud = inc ? cloudFin.inc : cloudFin.exp;
    const tot = list.reduce((t, x) => t + (Number(x.amount) || 0), 0), tons = inc ? list.reduce((t, x) => t + (Number(x.tons) || 0), 0) : 0;
    $('finTotals').textContent = list.length ? `${list.length} ${inc ? 'תעודות' : 'חשבוניות'} · סה״כ ${money(tot)}${inc ? ' · ' + fmt(tons) + ' טון' : ''}` : '';
    $('finList').innerHTML = list.length ? list.map((x) => {
      const ps = (Array.isArray(x.alloc) ? x.alloc.map((a) => a.n) : (x.parcels || [])).filter((n) => parcelByN.has(Number(n)));
      const d = x.date ? dateIL(new Date(x.date + 'T00:00:00')) : '';
      const sub = [d, inc ? x.crop : x.category, inc && x.tons ? fmt(Number(x.tons)) + ' טון' : '', ps.length ? 'חלקות ' + ps.map((n) => displayName(parcelByN.get(Number(n)))).join(', ') : '', (inc ? x.ticket : x.invoice) ? '#' + (inc ? x.ticket : x.invoice) : '', x.note].filter(Boolean).join(' · ');
      return `<div class="fin-row" data-id="${esc(x.id)}"><div><b>${esc((inc ? x.buyer : x.vendor) || '—')}</b></div><div class="fr-amt">${money(Number(x.amount) || 0)}</div><div class="fr-sub">${esc(sub)}</div>${cloud[x.id] ? `<button type="button" class="log-del fr-del" data-del="${esc(x.id)}" aria-label="מחק">${SVG_X}</button>` : ''}</div>`;
    }).join('') : `<p class="fin-empty">${inc ? 'עדיין אין תעודות שקילה.' : 'עדיין אין חשבוניות.'} לחץ על "+" למעלה כדי להוסיף.</p>`;
    let st = null; try { st = window.GadashSync && window.GadashSync.enabled ? window.GadashSync.status() : null; } catch (e) { /* ignore */ }
    const signed = st && st.state && st.state !== 'signedout';
    $('finAuth').textContent = signed ? 'מחובר: הנתונים נשמרים בענן המוגן.' : 'לא מחובר: מה שתזין נשמר רק במכשיר הזה ולא בענן. כדי לסנכרן, התחבר דרך הכפתור ☁ למעלה.';
  }
  (function initFin() {
    if (!$('finForm')) return;
    $('fDate').value = todayStr();
    $('fCrops').innerHTML = [...new Set(parcels.filter((p) => !p.inactive).map((p) => getCrop27(p)).filter(Boolean))].map((c) => `<option value="${esc(c)}">`).join('');
    $('finSeg').addEventListener('click', (ev) => { const b = ev.target.closest('button[data-k]'); if (b) setFinKind(b.dataset.k); });
    $('fGrid').addEventListener('click', (ev) => { const b = ev.target.closest('.ord-n'); if (!b) return; const n = Number(b.dataset.n), a = fSel[finKind]; fSel[finKind] = (a.includes(n) ? a.filter((x) => x !== n) : a.concat(n)).sort((x, y) => x - y); renderFinPicker(); });
    $('fCrops2').addEventListener('click', (ev) => {
      const b = ev.target.closest('.ord-crop'); if (!b) return;
      const ns = parcels.filter((p) => !p.inactive && (() => { const f = cropFam(p); return f && f.key === b.dataset.crop; })()).map((p) => p.n);
      const a = fSel[finKind]; fSel[finKind] = (ns.every((n) => a.includes(n)) ? a.filter((n) => !ns.includes(n)) : [...new Set(a.concat(ns))]).sort((x, y) => x - y); renderFinPicker();
    });
    $('fAdd').addEventListener('click', () => {
      const inc = finKind === 'inc', msg = $('fMsg'), ns = fSel[finKind];
      const date = $('fDate').value, party = $('fParty').value.trim(), amount = Number($('fAmount').value), ref = $('fRef').value.trim(), tons = Number($('fTons').value);
      if (!date) { msg.textContent = 'חסר תאריך'; return; }
      if (!party) { msg.textContent = inc ? 'חסר שם קונה' : 'חסר שם ספק'; return; }
      if (!(amount > 0) && !(inc && tons > 0)) { msg.textContent = 'חסר סכום'; return; }
      if (inc && !(tons > 0)) { msg.textContent = 'חסר טונאז׳'; return; }
      if (!ns.length) { msg.textContent = 'בחר לפחות חלקה אחת'; return; }
      const arr = inc ? incomes : expenses;
      if (ref && arr.some((x) => (inc ? x.ticket : x.invoice) === ref && (inc ? x.buyer : x.vendor) === party)) { msg.textContent = 'כבר קיימת רשומה עם אותו מספר ואותו ' + (inc ? 'קונה' : 'ספק') + '. לא נשמר כפול.'; return; }
      const id = (inc ? 'inc-' : 'exp-') + date + '-' + Date.now().toString(36);
      const rec = inc ? { id, date, buyer: party, crop: $('fCrop').value.trim(), tons, amount: amount || 0, parcels: ns.slice() } : { id, date, vendor: party, category: $('fCat').value.trim() || 'אחר', amount, parcels: ns.slice() };
      if (ref) rec[inc ? 'ticket' : 'invoice'] = ref;
      const note = $('fNote').value.trim(); if (note) rec.note = note;
      cloudFin[inc ? 'inc' : 'exp'][id] = rec; saveFin(); mergeFin();
      if (window.GadashSync) window.GadashSync.touch();
      ['fParty', 'fCat', 'fCrop', 'fTons', 'fAmount', 'fRef', 'fNote'].forEach((i) => { $(i).value = ''; });
      fSel[finKind] = []; renderFinPicker(); renderFin(); refreshAfterData();
      msg.textContent = 'נשמר. החישוב ברווח והפסד התעדכן.';
    });
    $('finList').addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-del]'); if (!b) return;
      if (!confirm('למחוק את הרשומה?')) return;
      delete cloudFin[finKind][b.dataset.del]; saveFin(); mergeFin();
      if (window.GadashSync) window.GadashSync.touch();
      renderFin(); refreshAfterData();
    });
    setFinKind('exp');
  })();
  { let t0 = 'home'; try { t0 = sessionStorage.getItem('gadash-tab') || 'home'; } catch (e) { /* ignore */ } wireOps(); renderOps(); showTab(['home', 'fin', 'ord', 'ops', 'journal', 'fc', 'data'].includes(t0) ? t0 : 'home', false); }

  // deep link: #p=12 selects parcel 12, #p=12,e opens its edit form
  const m = location.hash.match(/p=(\d+)(,e)?/);
  if (m && parcels.some((x) => x.n === Number(m[1]))) {
    sel = Number(m[1]);
    editing = !!m[2]; showTab('home', false);
    renderMap(); renderCallout();
  }

  // ---- סנכרון ענן (sync.js; פעיל רק כש-sync-config.js מוגדר) ----
  const Sync = window.GadashSync;
  if (Sync && Sync.enabled) {
    Sync.init({
      getState: () => ({ ov: overrides, log, crops: customCrops, exp: cloudFin.exp, inc: cloudFin.inc, sc: scout, inv: ops.inv, eq: ops.eq, qt: ops.qt, lab: labs }),
      applyRemote: (changes) => {
        const touched = new Set();
        let finChanged = false, scoutChanged = false, opsCh = false;
        for (const ch of changes) {
          if (ch.k === 'crops') {
            customCrops.splice(0, customCrops.length, ...(ch.del || !Array.isArray(ch.v) ? [] : ch.v.filter((x) => typeof x === 'string' && x.trim())));
          } else if (ch.k.startsWith('ov:')) {
            const n = ch.k.slice(3); touched.add(Number(n));
            if (ch.del || !ch.v) delete overrides[n]; else overrides[n] = ch.v;
          } else if (ch.k.startsWith('exp:') || ch.k.startsWith('inc:')) {
            const kind = ch.k.slice(0, 3), id = ch.k.slice(4);
            if (ch.del || !ch.v) delete cloudFin[kind][id]; else cloudFin[kind][id] = ch.v;
            finChanged = true;
          } else if (ch.k.startsWith('sc:')) {
            const [, n, id] = ch.k.split(':'); touched.add(Number(n));
            const arr = scoutOf(n).filter((e) => String(e.id) !== id);
            if (!ch.del && ch.v) arr.push(ch.v);
            if (arr.length) scout[n] = arr; else delete scout[n];
            scoutChanged = true;
          } else if (ch.k.startsWith('inv:') || ch.k.startsWith('eq:')) {
            const kind = ch.k.startsWith('inv:') ? 'inv' : 'eq', id = ch.k.split(':')[1];
            if (ch.del || !ch.v) delete ops[kind][id]; else ops[kind][id] = ch.v;
            opsCh = true;
          } else if (ch.k === 'qt') {
            ops.qt = ch.del || !ch.v ? null : ch.v; opsCh = true;
          } else if (ch.k.startsWith('lab:')) {
            const [, n, id] = ch.k.split(':'); touched.add(Number(n));
            const arr = (labs[n] || []).filter((e) => String(e.id) !== id);
            if (!ch.del && ch.v) arr.push(ch.v);
            if (arr.length) labs[n] = arr; else delete labs[n];
            opsCh = true;
          } else if (ch.k.startsWith('lg:')) {
            const [, n, id] = ch.k.split(':'); touched.add(Number(n));
            const arr = (log[n] || []).filter((e) => String(e.id) !== id);
            if (!ch.del && ch.v) arr.push(ch.v);
            if (arr.length) log[n] = arr; else delete log[n];
          }
        }
        try { localStorage.setItem(LS_KEY, JSON.stringify(overrides)); localStorage.setItem(LS_LOG, JSON.stringify(log)); localStorage.setItem(LS_CROPS, JSON.stringify(customCrops)); } catch (e) { /* full */ }
        if (finChanged) { saveFin(); mergeFin(); }
        if (opsCh) { try { localStorage.setItem(LS_OPS, JSON.stringify(ops)); localStorage.setItem(LS_LABS, JSON.stringify(labs)); } catch (e) { /* full */ } renderOps(); }
        if (scoutChanged) { try { localStorage.setItem(LS_SCOUT, JSON.stringify(scout)); } catch (e) { /* full */ } }
        renderLegend(); renderMap(); renderRows(); renderSeason(); renderAlerts(); renderOrders(); renderFin(); try { renderJournal(); } catch (e) { /* ignore */ }
        const busyEditing = editing || (callout.contains(document.activeElement) && document.activeElement !== callout);
        if (sel && touched.has(sel) && !busyEditing) renderCallout();
      },
    });
    const pill = document.getElementById('syncPill');
    const sheet = document.getElementById('syncSheet');
    pill.hidden = false;
    const ago = (t) => { if (!t) return ''; const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'לפני רגע' : m < 60 ? `לפני ${m} דק׳` : new Date(t).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' }); };
    function paintPill() {
      const st = Sync.status();
      const map = {
        signedout: ['☁ לא מחובר', 'off'],
        syncing: ['☁ מסנכרן…', 'busy'],
        ok: ['☁ נשמר בענן ✓', 'ok'],
        pending: [st.pending ? `☁ ממתין לשליחה (${st.pending})` : '☁ ממתין לרשת', 'warn'],
      };
      const [txt, cls] = map[st.state] || map.signedout;
      pill.textContent = (!st.online && st.state !== 'signedout') ? `☁ לא מקוון${st.pending ? ` · ${st.pending} ממתינים` : ''}` : txt;
      pill.className = 'sync-pill ' + ((!st.online && st.state !== 'signedout') ? 'warn' : cls);
      if (!sheet.hidden) paintSheet();
    }
    function paintSheet() {
      const st = Sync.status();
      if (Sync.signedIn()) {
        sheet.innerHTML = `<div class="ss-box"><h3>סנכרון ענן</h3>
          <p>מחובר כ-<b dir="ltr">${esc(st.email)}</b></p>
          <p class="hint">${st.pending ? `${st.pending} שינויים ממתינים לשליחה. ` : 'כל השינויים נשמרו. '}${st.lastOk ? 'סנכרון אחרון: ' + ago(st.lastOk) + '.' : ''}${st.lastErr ? ' שגיאה אחרונה: ' + esc(st.lastErr) : ''}</p>
          <div class="ss-row"><button type="button" class="btn primary" id="ssNow">סנכרן עכשיו</button><button type="button" class="btn" id="ssOut">התנתק</button><button type="button" class="btn" id="ssClose">סגור</button></div></div>`;
        document.getElementById('ssNow').onclick = () => Sync.syncNow();
        document.getElementById('ssOut').onclick = () => { Sync.signOut(); sheet.hidden = true; };
      } else {
        sheet.innerHTML = `<div class="ss-box"><h3>כניסה לסנכרון ענן</h3>
          <p class="hint">הנתונים נשמרים במכשיר גם בלי רשת, ועולים לענן כשיש חיבור. מזינים אימייל ומקבלים במייל קישור כניסה חד-פעמי. פותחים אותו באותו מכשיר ודפדפן.</p>
          <input type="email" id="ssEmail" dir="ltr" placeholder="אימייל" autocomplete="email">
          <div class="ss-row"><button type="button" class="btn primary" id="ssSend">שלח לי קישור כניסה</button></div>
          <div class="ss-row"><button type="button" class="btn" id="ssClose">סגור</button></div>
          <p class="hint" id="ssMsg"></p></div>`;
        const msg = document.getElementById('ssMsg');
        document.getElementById('ssSend').onclick = async () => {
          const em = document.getElementById('ssEmail').value.trim();
          if (!/.+@.+\..+/.test(em)) { msg.textContent = 'כתובת אימייל לא תקינה'; return; }
          msg.textContent = 'שולח…';
          try { await Sync.sendCode(em); msg.textContent = 'נשלח קישור כניסה למייל. פתח אותו באותו מכשיר (עד דקה להגעה). הקישור חד-פעמי.'; }
          catch (e) { msg.textContent = 'השליחה נכשלה (' + (e.status || 'רשת') + '). נסה שוב בעוד דקה.'; }
        };
      }
      const c = document.getElementById('ssClose'); if (c) c.onclick = () => { sheet.hidden = true; };
    }
    pill.addEventListener('click', () => { sheet.hidden = !sheet.hidden; if (!sheet.hidden) paintSheet(); });
    sheet.addEventListener('click', (e) => { if (e.target === sheet) sheet.hidden = true; });
    Sync.onChange(paintPill);
    addEventListener('online', paintPill); addEventListener('offline', paintPill);
    paintPill();
  }
})();
