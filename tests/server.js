// Serves the app with a stand-in for Supabase: real Postgres and PostgREST, pretend sign-in and photo storage.
// Start: psql -f tests/local-supabase.sql, psql -f supabase/setup.sql, then
// PGURI=postgres://authenticator@localhost:5432/postgres node tests/server.js (postgrest must be on the PATH).
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto'), {spawn} = require('child_process');
const root = path.join(__dirname, '..'), SECRET = 'local-test-secret-local-test-secret-1234', b = x => Buffer.from(x).toString('base64url');
const jwt = (sub, role) => { const h = b('{"alg":"HS256","typ":"JWT"}') + '.' + b(JSON.stringify({sub, role, exp: Math.floor(Date.now() / 1000) + 3600})); return h + '.' + crypto.createHmac('sha256', SECRET).update(h).digest('base64url'); };
const users = {'a@example.com': '11111111-1111-1111-1111-111111111111', 'b@example.com': '22222222-2222-2222-2222-222222222222'}, files = new Map();
const rest = spawn('postgrest', {env: {...process.env, PGRST_DB_URI: process.env.PGURI, PGRST_DB_SCHEMAS: 'public', PGRST_DB_ANON_ROLE: 'anon', PGRST_JWT_SECRET: SECRET, PGRST_SERVER_PORT: '3999'}, stdio: ['ignore', 'ignore', 'inherit']});
process.on('exit', () => rest.kill()); for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit());
const TYPES = {html: 'text/html', js: 'text/javascript', json: 'application/json', png: 'image/png', webmanifest: 'application/manifest+json'};
http.createServer(async (q, a) => {
  const u = new URL(q.url, 'http://x'), chunks = []; for await (const c of q) chunks.push(c); const body = Buffer.concat(chunks);
  const json = (s, o) => { a.writeHead(s, {'content-type': 'application/json', 'x-supabase-api-version': '2024-01-01'}); a.end(JSON.stringify(o)); };
  const who = () => { try { return JSON.parse(Buffer.from(q.headers.authorization.split('.')[1], 'base64url')).sub; } catch {} };
  if (u.pathname.startsWith('/rest/v1/')) {
    const h = {...q.headers}; delete h.host; if (!who()) delete h.authorization;
    const p = http.request({port: 3999, path: q.url.slice(8), method: q.method, headers: h}, r => { a.writeHead(r.statusCode, r.headers); r.pipe(a); });
    p.on('error', () => json(503, {message: 'down'})); return p.end(body);
  }
  if (u.pathname === '/auth/v1/token') {
    const d = JSON.parse(body), id = d.refresh_token || (d.password === 'test-password' && users[d.email]);
    if (!id) return json(400, {code: 'invalid_credentials', msg: 'Invalid login credentials'});
    return json(200, {access_token: jwt(id, 'authenticated'), refresh_token: id, token_type: 'bearer', expires_in: 3600, user: {id, aud: 'authenticated', email: d.email}});
  }
  if (u.pathname === '/auth/v1/logout') return json(204, {});
  if (u.pathname.startsWith('/storage/v1/object/sign/photos') && q.method === 'POST')
    return json(200, JSON.parse(body).paths.map(p => files.has(p) && p.startsWith(who() + '/') ? {path: p, signedURL: '/object/sign/photos/' + p + '?token=t', error: null} : {path: p, signedURL: null, error: 'missing'}));
  if (u.pathname.startsWith('/storage/v1/object/sign/photos/')) { a.writeHead(200, {'content-type': 'image/jpeg'}); return a.end(files.get(u.pathname.slice(31))); }
  if (u.pathname === '/storage/v1/object/list/photos') { const o = JSON.parse(body); return json(200, [...files.keys()].filter(k => k.startsWith(who() + '/') && k.startsWith(o.prefix)).slice(o.offset, o.offset + o.limit).map(k => ({name: k.split('/')[1], id: k}))); }
  if (u.pathname.startsWith('/storage/v1/object/photos/')) {
    const p = u.pathname.slice(26); if (!p.startsWith(who() + '/')) return json(403, {message: 'denied'});
    const s = body.indexOf(Buffer.from([0xff, 0xd8])); files.set(p, body.subarray(s)); return json(200, {Key: 'photos/' + p, Id: p});
  }
  if (u.pathname === '/shared/config.js') { a.writeHead(200, {'content-type': TYPES.js}); return a.end(`window.APP_CONFIG={url:location.origin,key:'local'}`); }
  const f = path.join(root, decodeURIComponent(u.pathname), u.pathname.endsWith('/') ? 'index.html' : '');
  if (!f.startsWith(root) || !fs.existsSync(f)) return json(404, {});
  a.writeHead(200, {'content-type': TYPES[f.split('.').pop()] || 'application/octet-stream'}); fs.createReadStream(f).pipe(a);
}).listen(+process.env.PORT || 4100, () => console.log('ready'));
