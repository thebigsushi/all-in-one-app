/* Sign-in and saving for every page, backed by Supabase.
   The pages were first written as Claude artifacts and ask for storage with claude.use('db').
   This file answers those calls, so each page's own code stays as it was.
   Load it with <script src="../shared/app.js" data-app="weight">. */
(() => {
const app = document.currentScript.dataset.app, cfg = window.APP_CONFIG || {};
const sb = cfg.url && cfg.key ? supabase.createClient(cfg.url, cfg.key, {auth: {storageKey: 'all-in-one-auth'}}) : null;
let user = null, open;
const signedIn = new Promise(r => open = r);

/* ---- sign-in screen ---- */
const css = `#gate{position:fixed;inset:0;z-index:99;overflow:auto;display:grid;place-items:center;padding:24px;background:#12505c;color:#fff;font:16px/1.5 Barlow,system-ui,sans-serif}
#gate form{display:grid;gap:14px;width:100%;max-width:340px}#gate h1{font:700 40px/1.05 "Barlow Condensed","Arial Narrow",sans-serif;margin:0;padding:0;text-align:left}#gate p{margin:0}
#gate label{display:grid;gap:4px;font-weight:600}#gate input{font:500 16px Barlow,system-ui,sans-serif;min-height:44px;width:100%;box-sizing:border-box;padding:6px 10px;border:1px solid #cfe6e6;border-radius:6px;background:#fff;color:#10272c;margin:0}
#gate button{font:600 16px Barlow,system-ui,sans-serif;min-height:44px;padding:9px 16px;border-radius:6px;border:2px solid #8fe3d6;background:#8fe3d6;color:#10272c;cursor:pointer}#gate button.plain{background:none;color:#fff;border-color:transparent;text-decoration:underline}
#gate button:disabled{opacity:.6}#gate :focus-visible{outline:3px solid #fff;outline-offset:2px}#gate [role=alert]:empty{display:none}#gate [role=alert]{background:#0b3a44;border-radius:6px;padding:10px 12px}`;
const ready = new Promise(r => document.body ? r() : addEventListener('DOMContentLoaded', r));
let gate = null;
async function show(mode, note = '') {
  await ready;
  if (!gate) { const s = document.createElement('style'); s.textContent = css; document.head.append(s); gate = document.createElement('div'); gate.id = 'gate'; document.body.append(gate); }
  for (const e of document.body.children) if (e !== gate) e.inert = true;
  const reset = mode === 'reset';
  gate.innerHTML = !sb ? '<form><h1>Not connected yet</h1><p>Add the Supabase address and key to shared/config.js.</p></form>' : `<form>
    <h1>${reset ? 'Choose a new password' : 'Sign in'}</h1><p role="alert"></p>
    ${reset ? '' : '<label>Email<input type="email" name="email" autocomplete="username" required></label>'}
    <label>Password<input type="password" name="password" autocomplete="${reset ? 'new-password' : 'current-password'}" required ${reset ? 'minlength="12"' : ''}></label>
    <button>${reset ? 'Save password' : 'Sign in'}</button>${reset ? '' : '<button type="button" class="plain">Forgot password</button>'}</form>`;
  const f = gate.firstChild; if (!sb) return;
  const say = t => f.querySelector('[role=alert]').textContent = t, b = f.querySelector('button');
  say(note);
  f.onsubmit = async e => {
    e.preventDefault(); b.disabled = true; say('');
    const {error} = reset ? await sb.auth.updateUser({password: f.password.value}) : await sb.auth.signInWithPassword({email: f.email.value.trim(), password: f.password.value});
    b.disabled = false;
    if (error) return say(error.name === 'AuthRetryableFetchError' ? "Couldn't connect. Check your connection and try again." : error.code === 'invalid_credentials' ? "That email and password don't match." : error.message);
    if (reset) enter((await sb.auth.getSession()).data.session);
  };
  const forgot = f.querySelector('.plain');
  if (forgot) forgot.onclick = async () => {
    if (!f.email.value.trim()) return say('Type your email first.');
    const {error} = await sb.auth.resetPasswordForEmail(f.email.value.trim(), {redirectTo: new URL('../', base).href});
    say(error ? error.message : 'Check your email for a link to choose a new password.');
  };
  f.querySelector('input').focus();
}
function enter(session) {
  if (user && user.id !== session.user.id) return location.reload();
  user = session.user;
  if (gate) { gate.remove(); gate = null; }
  for (const e of document.body?.children || []) e.inert = false;
  dispatchEvent(new Event('app-signed-in')); open();
}
const base = document.currentScript.src;
if (!sb) show('in');
else {
  let resetting = false;
  sb.auth.onAuthStateChange((ev, session) => {
    // Supabase asks that nothing else is awaited inside this callback.
    setTimeout(() => {
      if (ev === 'PASSWORD_RECOVERY') { resetting = true; show('reset'); }
      else if (ev === 'SIGNED_OUT') { if (user) location.reload(); }
      else if (resetting) { if (ev === 'USER_UPDATED') resetting = false; }
      else if (session) { if (ev !== 'TOKEN_REFRESHED' || !user) enter(session); }
      else if (ev === 'INITIAL_SESSION') show('in');
    });
  });
}

/* ---- saved records: one row per document in the "docs" table ---- */
const fault = e => Object.assign(new Error(e.message || 'failed'), {code: !e.code || e.status >= 500 ? 'unavailable' : e.code});
async function run(q) { let r; try { r = await q; } catch (e) { throw fault(e); } if (r.error) throw fault({...r.error, message: r.error.message, status: r.status}); return r.data; }
const freeze = v => { if (v && typeof v === 'object') { Object.values(v).forEach(freeze); Object.freeze(v); } return v; };
const snap = (id, data) => ({id, exists: data !== undefined, data: () => data, metadata: {fromCache: false}});
const OPS = {'==': ['eq', (a, b) => a === b], '>': ['gt', (a, b) => a > b], '>=': ['gte', (a, b) => a >= b], '<': ['lt', (a, b) => a < b], '<=': ['lte', (a, b) => a <= b]};
const watchers = new Set(); let writes = 0;
const wrote = (col, id, data) => { writes++; for (const w of watchers) if (w.col === col) w.apply(id, data); };
function doc(path) {
  const [col, id, extra] = path.split('/'); if (!id || extra) throw Error('bad path ' + path);
  const mine = q => q.eq('app', app).eq('col', col).eq('id', id);
  return {id,
    get: async () => { await signedIn; const r = await run(mine(sb.from('docs').select('data')).maybeSingle()); return snap(id, r ? freeze(r.data) : undefined); },
    set: async data => { await signedIn; await run(sb.from('docs').upsert({app, col, id, data})); wrote(col, id, freeze(structuredClone(data))); },
    // Merges inside the database, so two devices changing different entries of one day don't undo each other.
    update: async patch => { await signedIn; const data = await run(sb.rpc('merge_doc', {p_app: app, p_col: col, p_id: id, p_patch: patch})); wrote(col, id, freeze(data)); },
    delete: async () => { await signedIn; await run(mine(sb.from('docs').delete())); wrote(col, id, undefined); },
    onSnapshot(next, bad) {
      let sig;
      const emit = data => { const s = JSON.stringify(data) ?? ''; if (s !== sig) { sig = s; next(snap(id, data)); } };
      const w = {col, apply: (i, data) => { if (i === id) emit(data); },
        async load() { try { let r, at; do { at = writes; r = await this.ref.get(); } while (at !== writes); if (watchers.has(w)) emit(r.data()); } catch (e) { if (sig === undefined && watchers.has(w)) bad?.(e); } }, ref: this};
      watchers.add(w); w.load(); return () => watchers.delete(w);
    }};
}
function query(col, wh = [], sort = null, max = 0) {
  const field = f => 'data->>' + f;
  async function read() {
    await signedIn; const out = [];
    for (let from = 0; ;) {
      let q = sb.from('docs').select('id,data').eq('app', app).eq('col', col);
      for (const [f, op, v] of wh) q = q[OPS[op][0]](field(f), v);
      if (sort) q = q.order(field(sort[0]), {ascending: sort[1] !== 'desc'});
      const n = Math.min(500, max ? max - out.length : 500), rows = await run(q.order('id').range(from, from + n - 1));
      out.push(...rows); from += rows.length;
      if (rows.length < n || (max && out.length >= max)) return out.map(r => snap(r.id, freeze(r.data)));
    }
  }
  const result = docs => ({docs, empty: !docs.length, size: docs.length, metadata: {fromCache: false}});
  return {
    where: (f, op, v) => { if (!OPS[op]) throw Error('unsupported ' + op); return query(col, [...wh, [f, op, v]], sort, max); },
    orderBy: (f, dir) => query(col, wh, [f, dir], max), limit: n => query(col, wh, sort, n),
    get: async () => result(await read()),
    onSnapshot(next, bad) {
      let docs = null, dead = false, sig = null;
      const emit = () => { const s = JSON.stringify(docs.map(d => [d.id, d.data()])); if (s !== sig) { sig = s; next(result([...docs])); } };
      const w = {col,
        apply(id, data) {
          if (!docs) return;
          docs = docs.filter(d => d.id !== id);
          if (data !== undefined && wh.every(([f, op, v]) => data[f] != null && OPS[op][1](String(data[f]), String(v)))) docs.push(snap(id, data));
          const k = d => sort ? String(d.data()[sort[0]]) : d.id, s = sort?.[1] === 'desc' ? -1 : 1;
          docs.sort((a, b) => k(a) < k(b) ? -s : k(a) > k(b) ? s : 0); emit();
        },
        async load() {
          try { let got, at; do { at = writes; got = await read(); } while (at !== writes && !dead); if (dead) return; docs = got; emit(); }
          catch (e) { if (!dead && !docs) { console.error(e); bad?.(e); } }
        }};
      watchers.add(w); w.load();
      return () => { dead = true; watchers.delete(w); };
    }};
}
// Coming back to the page picks up what another device saved.
let seen = Date.now();
const refresh = () => { if (document.visibilityState === 'visible' && Date.now() - seen > 2000) { seen = Date.now(); for (const w of watchers) w.load(); } };
document.addEventListener('visibilitychange', refresh); addEventListener('focus', refresh); addEventListener('online', refresh);

/* ---- recipe photos: a private bucket, shown through links that expire ---- */
const DAY = 864e5, urls = new Map();
const store = () => 'photo-links-' + user.id;
async function photos(ids) {
  await signedIn;
  if (!urls.size) try { for (const [k, v] of JSON.parse(localStorage.getItem(store()) || '[]')) urls.set(k, v); } catch {}
  const need = [...new Set(ids)].filter(i => !(urls.get(i)?.until > Date.now() + DAY));
  for (let i = 0; i < need.length; i += 200) {
    const part = need.slice(i, i + 200), rows = await run(sb.storage.from('photos').createSignedUrls(part.map(x => user.id + '/' + x), 7 * DAY / 1000));
    rows.forEach((r, j) => { if (r.signedUrl) urls.set(part[j], {url: r.signedUrl, until: Date.now() + 7 * DAY}); });
  }
  if (need.length) try { localStorage.setItem(store(), JSON.stringify([...urls])); } catch {}
}
const assets = {upload: async blob => {
  await signedIn; const id = crypto.randomUUID();
  await run(sb.storage.from('photos').upload(user.id + '/' + id, blob, {contentType: blob.type, cacheControl: '31536000'}));
  await photos([id]); return {id, url: urls.get(id)?.url};
}};
const downloads = {save: async ({filename, data}) => {
  const a = document.createElement('a'), u = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], {type: 'text/csv'}));
  a.href = u; a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(u), 6e4);
}};

window.hosted = {signedIn, photos, photo: id => urls.get(id)?.url || '',
  signOut: async () => { try { localStorage.removeItem(store()); } catch {} await sb.auth.signOut({scope: 'local'}); },
  share: async recipe => { await signedIn; return (await run(sb.from('shares').upsert({recipe_id: recipe}, {onConflict: 'user_id,recipe_id'}).select('token').single())).token; },
  unshare: async recipe => { await signedIn; await run(sb.from('shares').delete().eq('recipe_id', recipe)); },
  // For recipes/restore.html. Nothing already saved is replaced.
  photoIds: async () => { await signedIn; const out = []; for (let offset = 0; ;) { const r = await run(sb.storage.from('photos').list(user.id, {limit: 1000, offset})); out.push(...r.map(x => x.name)); offset += r.length; if (r.length < 1000) return out; } },
  putPhoto: async (id, blob) => { await signedIn; await run(sb.storage.from('photos').upload(user.id + '/' + id, blob, {contentType: blob.type, cacheControl: '31536000'})); },
  addDocs: async (col, rows) => { await signedIn; let n = 0; for (let i = 0; i < rows.length; i += 50) n += (await run(sb.from('docs').upsert(rows.slice(i, i + 50).map(r => ({app, col, id: r.id, data: r.data})), {onConflict: 'user_id,app,col,id', ignoreDuplicates: true}).select('id'))).length; return n; },
  shared: async () => { await signedIn; return (await run(sb.from('shares').select('recipe_id'))).map(r => r.recipe_id); }};
const parts = {db: {doc, collection: c => query(c)}, assets, downloads};
window.claude = {use: async name => { if (!parts[name]) return null; await signedIn; return parts[name]; }};
})();
