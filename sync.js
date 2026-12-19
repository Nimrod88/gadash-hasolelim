/* סנכרון ענן offline-first לגד"ש נטופה. ללא תלויות. Supabase דרך REST (טבלת records, RLS לפי טבלת members).
 * localStorage נשאר מקור האמת המקומי; כאן רק מחשבים הפרשים מול meta, שולחים dirty ומושכים שינויים.
 * רשומות: ov:<חלקה> (עריכות חלקה), lg:<חלקה>:<id> (שורת יומן), crops (גידולים מותאמים). מיזוג: last-write-wins לכל רשומה. */
(function () {
  'use strict';
  const cfg = window.GADASH_SYNC_CONFIG || {};
  const ENABLED = !!(cfg.url && cfg.anonKey);
  const LS_META = 'gadash-sync-meta-v1', LS_AUTH = 'gadash-sync-auth-v1', LS_BACKUP = 'gadash-presync-backup-v1';
  const api = { enabled: ENABLED, touch() {}, init() {}, syncNow() {}, status: () => 'off' };
  window.GadashSync = api;
  if (!ENABLED) return;

  let hooks = null, meta = { recs: {}, cursor: '', inited: false }, auth = null;
  let state = 'signedout', lastOk = 0, busy = false, again = false, timer = null, lastErr = '';
  const now = () => Date.now();
  const rd = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  const wr = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* full */ } };
  meta = Object.assign(meta, rd(LS_META, {}));
  auth = rd(LS_AUTH, null);

  function canon(v) {
    if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
    if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
    return JSON.stringify(v);
  }
  function hash(s) { // cyrb53
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  }
  function flatten() {
    const st = hooks.getState(), out = {};
    for (const n of Object.keys(st.ov || {})) { const v = st.ov[n]; if (v && Object.keys(v).length) out['ov:' + n] = v; }
    for (const n of Object.keys(st.log || {})) for (const e of st.log[n] || []) if (e && e.id != null) out['lg:' + n + ':' + e.id] = e;
    for (const id of Object.keys(st.exp || {})) out['exp:' + id] = st.exp[id];
    for (const id of Object.keys(st.inc || {})) out['inc:' + id] = st.inc[id];
    for (const n of Object.keys(st.sc || {})) for (const e of st.sc[n] || []) if (e && e.id != null) out['sc:' + n + ':' + e.id] = e;
    for (const id of Object.keys(st.inv || {})) out['inv:' + id] = st.inv[id];
    for (const id of Object.keys(st.eq || {})) out['eq:' + id] = st.eq[id];
    if (st.qt) out.qt = st.qt;
    for (const n of Object.keys(st.lab || {})) for (const e of st.lab[n] || []) if (e && e.id != null) out['lab:' + n + ':' + e.id] = e;
    out.crops = Array.isArray(st.crops) ? st.crops : [];
    return out;
  }
  const saveMeta = () => wr(LS_META, meta);
  const dirtyKeys = () => Object.keys(meta.recs).filter((k) => meta.recs[k].dirty);

  // ---- diff מקומי מול meta ----
  function diff() {
    const snap = flatten();
    const liveBefore = Object.keys(meta.recs).filter((k) => !meta.recs[k].del).length;
    const snapKeys = Object.keys(snap);
    // הגנת אובדן אחסון: אם הכל נעלם פתאום מקומית, לא מוחקים בענן אלא מושכים מחדש
    if (meta.inited && liveBefore > 5 && snapKeys.length <= 1) {
      meta = { recs: {}, cursor: '', inited: true }; saveMeta(); return snap;
    }
    const t0 = meta.inited ? now() : 1; // הרצה ראשונה: הענן גובר בהתנגשות, רשומות מקומיות חדשות עולות
    for (const k of snapKeys) {
      const h = hash(canon(snap[k])), m = meta.recs[k];
      if (!m || m.del || m.h !== h) meta.recs[k] = { t: m && meta.inited ? now() : t0, h, del: false, dirty: true };
    }
    for (const k of Object.keys(meta.recs)) {
      const m = meta.recs[k];
      if (!(k in snap) && !m.del) meta.recs[k] = { t: now(), h: '', del: true, dirty: true };
    }
    meta.inited = true; saveMeta();
    return snap;
  }

  // ---- רשת ----
  const H = (tok) => ({ apikey: cfg.anonKey, Authorization: 'Bearer ' + (tok || cfg.anonKey), 'Content-Type': 'application/json' });
  async function req(path, opt, tok) {
    const r = await fetch(cfg.url.replace(/\/$/, '') + path, Object.assign({ headers: H(tok) }, opt));
    if (!r.ok) { const e = new Error('HTTP ' + r.status); e.status = r.status; try { e.body = await r.text(); } catch (x) { /* */ } throw e; }
    const tx = await r.text(); return tx ? JSON.parse(tx) : null;
  }
  function setSession(s, email) {
    auth = { access: s.access_token, refresh: s.refresh_token, exp: now() + (s.expires_in || 3600) * 1000 - 60000, email: email || (s.user && s.user.email) || (auth && auth.email) || '' };
    wr(LS_AUTH, auth);
  }
  async function token() {
    if (!auth) return null;
    if (now() < auth.exp) return auth.access;
    const s = await req('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: auth.refresh }) });
    setSession(s); return auth.access;
  }
  api.sendCode = (email) => req('/auth/v1/otp?redirect_to=' + encodeURIComponent(location.origin + location.pathname), { method: 'POST', body: JSON.stringify({ email, create_user: true }) });
  api.verifyCode = async (email, code) => {
    const s = await req('/auth/v1/verify', { method: 'POST', body: JSON.stringify({ type: 'email', email, token: code.trim() }) });
    setSession(s, email); backupOnce(); schedule(100); emit();
  };
  api.signOut = () => { auth = null; localStorage.removeItem(LS_AUTH); state = 'signedout'; emit(); };
  api.email = () => (auth && auth.email) || '';
  api.signedIn = () => !!auth;
  function backupOnce() {
    if (localStorage.getItem(LS_BACKUP)) return;
    const b = {}; for (const k of ['gadash-overrides-v1', 'gadash-log-v1', 'gadash-crops-v1', 'gadash-fin-cloud-v1', 'gadash-scout-v1', 'gadash-ops-v1', 'gadash-labs-v1']) b[k] = localStorage.getItem(k);
    wr(LS_BACKUP, { at: now(), data: b });
  }
  async function consumeHash() { // קישור קסם (אם נפתח בדפדפן)
    const h = location.hash || '';
    if (!/access_token=/.test(h)) return;
    const p = new URLSearchParams(h.slice(1));
    try {
      const u = await req('/auth/v1/user', {}, p.get('access_token'));
      setSession({ access_token: p.get('access_token'), refresh_token: p.get('refresh_token'), expires_in: Number(p.get('expires_in')) || 3600 }, u && u.email);
      backupOnce();
    } catch (e) { /* ignore */ }
    history.replaceState(null, '', location.pathname + location.search);
  }

  // ---- סבב סנכרון ----
  async function cycle() {
    if (!auth) { state = 'signedout'; emit(); return; }
    if (busy) { again = true; return; }
    busy = true; state = 'syncing'; emit();
    try {
      const tok = await token();
      diff();
      // דפדוף לפי (updated_at, k): שינוי בעמוד קודם לא מזיז את ההיסט של העמוד הבא.
      // לא מקדמים את הסמן לפני שכל העמודים התקבלו והשינויים הוחלו.
      const PAGE = 500, MAX_ROWS = 50000;
      const since = meta.cursor;
      const rows = [];
      let after = null;
      const filterValue = (value) => '"' + value.replace(/[\\"]/g, '\\$&') + '"';
      for (;;) {
        const params = new URLSearchParams({ select: 'k,v,t,del,updated_at', order: 'updated_at.asc,k.asc', limit: String(PAGE) });
        if (since) params.set('updated_at', 'gte.' + since);
        if (after) {
          const ts = filterValue(after.updated_at), key = filterValue(after.k);
          params.set('or', `(updated_at.gt.${ts},and(updated_at.eq.${ts},k.gt.${key}))`);
        }
        const page = await req('/rest/v1/records?' + params.toString(), {}, tok);
        if (!Array.isArray(page)) throw new Error('תשובת סנכרון לא תקינה');
        if (!page.length) break;
        const last = page[page.length - 1];
        if (rows.length + page.length > MAX_ROWS || (after && last.updated_at === after.updated_at && last.k === after.k))
          throw new Error('משיכת הרשומות לא הושלמה');
        rows.push(...page);
        after = last;
      }
      const changes = [];
      const nextRecs = Object.assign(Object.create(null), meta.recs);
      let localCrops = null;
      for (const r of rows) {
        const m = nextRecs[r.k];
        if (r.k === 'crops' && m && !m.del && !r.del && Array.isArray(r.v)) {
          // גידולים מותאמים: איחוד רשימות (לא מאבדים גידול שנוסף במכשיר אחר)
          const loc = localCrops || flatten().crops, u = Array.from(new Set(r.v.concat(loc)));
          const same = canon(u) === canon(r.v);
          nextRecs.crops = { t: same ? r.t : now(), h: hash(canon(u)), del: false, dirty: !same };
          if (canon(u) !== canon(loc)) changes.push({ k: 'crops', v: u, del: false });
          localCrops = u;
          continue;
        }
        // התנגשות באותו t: המקומי נשאר, כמו לפני השדרוג.
        if (!m || r.t > m.t) {
          nextRecs[r.k] = { t: r.t, h: r.del ? '' : hash(canon(r.v)), del: !!r.del, dirty: false };
          changes.push({ k: r.k, v: r.v, del: !!r.del });
          if (r.k === 'crops') localCrops = Array.isArray(r.v) && !r.del ? r.v : [];
        }
      }
      if (changes.length) hooks.applyRemote(changes);
      meta.recs = nextRecs;
      meta.cursor = after ? after.updated_at : since;
      saveMeta();
      // דחיפה
      const snap = flatten();
      const dk = dirtyKeys();
      for (let i = 0; i < dk.length; i += 200) {
        const part = dk.slice(i, i + 200);
        const body = part.map((k) => ({ k, v: meta.recs[k].del ? null : (snap[k] === undefined ? null : snap[k]), t: meta.recs[k].t, del: !!meta.recs[k].del }));
        await req('/rest/v1/records?on_conflict=k', { method: 'POST', headers: Object.assign(H(tok), { Prefer: 'resolution=merge-duplicates,return=minimal' }), body: JSON.stringify(body) });
        for (const k of part) if (meta.recs[k]) meta.recs[k].dirty = false;
      }
      saveMeta(); lastOk = now(); lastErr = ''; state = 'ok';
    } catch (e) {
      lastErr = String(e && e.message || e);
      if (e && (e.status === 400 || e.status === 401 || e.status === 403) && /refresh|JWT|token|invalid/i.test((e.body || '') + lastErr)) { auth = null; localStorage.removeItem(LS_AUTH); state = 'signedout'; }
      else state = 'pending';
    } finally {
      busy = false; emit();
      if (again) { again = false; schedule(500); }
    }
  }
  function schedule(ms) { clearTimeout(timer); timer = setTimeout(cycle, ms); }

  // ---- סטטוס/UI ----
  const listeners = [];
  function emit() { listeners.forEach((f) => { try { f(); } catch (e) { /* */ } }); }
  api.onChange = (f) => listeners.push(f);
  api.status = () => ({ state, pending: dirtyKeys().length, lastOk, lastErr, email: api.email(), online: navigator.onLine });
  api.syncNow = () => { schedule(0); };
  api.touch = () => { if (!hooks) return; if (auth) { diff(); emit(); schedule(2000); } };
  api.init = async (h) => {
    hooks = h;
    await consumeHash();
    if (auth) { state = 'pending'; schedule(300); } else state = 'signedout';
    emit();
    addEventListener('online', () => schedule(500));
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') schedule(500); });
    setInterval(() => { if (document.visibilityState === 'visible') schedule(0); }, 60000);
  };
})();
