// BLAISE server: registration, login, protected content, admin tools.
const express = require('express'), bcrypt = require('bcryptjs'), crypto = require('crypto'),
  fs = require('fs'), path = require('path');
const app = express();
app.use(express.json({ limit: '1mb' }));
if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1);

// ---- storage (simple JSON file; fine for a small site) ----
const DIR = process.env.DATA_DIR || path.join(__dirname, 'data'); fs.mkdirSync(DIR, { recursive: true });
const DBF = path.join(DIR, 'db.json'), SECF = path.join(DIR, 'secret.txt');
let db = fs.existsSync(DBF) ? JSON.parse(fs.readFileSync(DBF, 'utf8')) : { users: [], custom: [], nid: 1 };
const save = () => { fs.writeFileSync(DBF + '.tmp', JSON.stringify(db)); fs.renameSync(DBF + '.tmp', DBF); };
const SECRET = process.env.SESSION_SECRET || (fs.existsSync(SECF) ? fs.readFileSync(SECF, 'utf8')
  : (() => { const s = crypto.randomBytes(32).toString('hex'); fs.writeFileSync(SECF, s); return s; })());
const content = JSON.parse(fs.readFileSync(path.join(__dirname, 'questions.json'), 'utf8'));

// ---- admin account (created once, password stored hashed) ----
const AU = process.env.ADMIN_USER || 'ADMIN', AP = process.env.ADMIN_PASS || '18415';
if (!db.users.some(u => u.role === 'admin')) {
  db.users.push({ id: db.nid++, first: 'Admin', last: '', username: AU, email: 'admin@blaise.local',
    hash: bcrypt.hashSync(AP, 10), dob: '1990-01-01', role: 'admin', blocked: false, created: Date.now() });
  save();
}

// ---- signed cookie sessions ----
const sign = p => { const b = Buffer.from(JSON.stringify(p)).toString('base64url');
  return b + '.' + crypto.createHmac('sha256', SECRET).update(b).digest('base64url'); };
const verify = t => { if (!t) return null; const [b, s] = t.split('.'); if (!b || !s) return null;
  const e = crypto.createHmac('sha256', SECRET).update(b).digest('base64url');
  if (s.length !== e.length || !crypto.timingSafeEqual(Buffer.from(s), Buffer.from(e))) return null;
  try { const p = JSON.parse(Buffer.from(b, 'base64url')); return p.exp > Date.now() ? p : null; } catch { return null; } };
const getCookie = (req, n) => { const m = (req.headers.cookie || '').split(';').map(s => s.trim()).find(s => s.startsWith(n + '='));
  return m ? m.slice(n.length + 1) : null; };
const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
const loginCookie = (res, u) => res.set('Set-Cookie', `bl=${sign({ uid: u.id, exp: Date.now() + 6048e5 })}; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800${secure}`);

app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin' });
  const p = verify(getCookie(req, 'bl'));
  req.user = p ? db.users.find(u => u.id === p.uid && !u.blocked) : null;
  next();
});
const need = (req, res, next) => req.user ? next() : res.status(401).json({ error: 'Please log in' });
const admin = (req, res, next) => req.user && req.user.role === 'admin' ? next() : res.status(403).json({ error: 'Admins only' });
const age = d => { const b = new Date(d), n = new Date(); let a = n.getFullYear() - b.getFullYear();
  if (n < new Date(n.getFullYear(), b.getMonth(), b.getDate())) a--; return a; };
const pub = u => ({ id: u.id, first: u.first, last: u.last, username: u.username, email: u.email, role: u.role, age: age(u.dob) });
const bad = (res, m, c = 400) => res.status(c).json({ error: m });

// ---- register / login / logout ----
app.post('/api/register', (req, res) => {
  const b = req.body || {}, f = String(b.first || '').trim(), l = String(b.last || '').trim(),
    un = String(b.username || '').trim(), em = String(b.email || '').trim().toLowerCase(), pw = String(b.password || '');
  if (!f || !l) return bad(res, 'Enter your first and last name');
  if (!/^[A-Za-z0-9_]{3,20}$/.test(un)) return bad(res, 'Username: 3-20 letters, numbers or underscores');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) return bad(res, 'Enter a valid email address');
  if (pw.length < 8) return bad(res, 'Password must be at least 8 characters');
  if (isNaN(new Date(b.dob)) || age(b.dob) > 110) return bad(res, 'Enter a valid date of birth');
  if (age(b.dob) < 13) return bad(res, 'You must be at least 13 years old to register');
  if (!b.terms) return bad(res, 'Please accept the terms');
  if (db.users.some(u => u.username.toLowerCase() === un.toLowerCase())) return bad(res, 'That username is taken', 409);
  if (db.users.some(u => u.email === em)) return bad(res, 'That email is already registered', 409);
  const u = { id: db.nid++, first: f.slice(0, 40), last: l.slice(0, 40), username: un, email: em,
    gender: String(b.gender || '').slice(0, 10), hash: bcrypt.hashSync(pw, 10), dob: b.dob,
    role: 'user', blocked: false, created: Date.now() };
  db.users.push(u); save(); loginCookie(res, u); res.json({ user: pub(u) });
});
const tries = {};
app.post('/api/login', (req, res) => {
  const ip = req.ip, t = tries[ip] || { n: 0, t: Date.now() };
  if (Date.now() - t.t > 9e5) { t.n = 0; t.t = Date.now(); }
  if (t.n >= 8) return bad(res, 'Too many attempts. Try again in 15 minutes.', 429);
  const id = String((req.body || {}).username || '').trim().toLowerCase();
  const u = db.users.find(x => x.username.toLowerCase() === id || x.email === id);
  if (!u || !bcrypt.compareSync(String(req.body.password || ''), u.hash)) { t.n++; tries[ip] = t; return bad(res, 'Wrong username or password', 401); }
  if (u.blocked) return bad(res, 'This account has been blocked', 403);
  delete tries[ip]; loginCookie(res, u); res.json({ user: pub(u) });
});
app.post('/api/logout', (req, res) => { res.set('Set-Cookie', `bl=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`); res.json({ ok: true }); });
app.get('/api/me', need, (req, res) => res.json({ user: pub(req.user) }));

// ---- game content: only for logged-in users, filtered by age ----
app.get('/api/content', need, (req, res) => {
  const adult = age(req.user.dob) >= 18, rels = {}, decks = {};
  for (const [k, r] of Object.entries(content.relationships)) if (!r.adult || adult) rels[k] = r;
  for (const r of Object.values(rels)) for (const id of r.decks) if (!decks[id]) {
    const d = content.decks[id];
    decks[id] = { title: d.title, qs: d.qs.concat(db.custom.filter(c => c.deck === id).map(c => c.text)) };
  }
  const tod = { clean: content.tod.clean }; if (adult) tod.romantic = content.tod.romantic;
  res.json({ relationships: rels, decks, tod, words: content.words });
});

// ---- admin ----
app.get('/api/admin/users', need, admin, (req, res) => res.json({ users: db.users.map(u => ({ ...pub(u), blocked: u.blocked, created: u.created })) }));
app.post('/api/admin/users/:id/block', need, admin, (req, res) => {
  const u = db.users.find(x => x.id === +req.params.id); if (!u || u.role === 'admin') return bad(res, 'Not allowed');
  u.blocked = !u.blocked; save(); res.json({ blocked: u.blocked });
});
app.delete('/api/admin/users/:id', need, admin, (req, res) => {
  const u = db.users.find(x => x.id === +req.params.id); if (!u || u.role === 'admin') return bad(res, 'Not allowed');
  if (app.locals.purge) app.locals.purge(u.id); db.users = db.users.filter(x => x !== u); db.memories = (db.memories || []).filter(m => m.uid !== u.id); db.messages = (db.messages || []).filter(m => m.from !== u.id && m.to !== u.id); db.statuses = (db.statuses || []).filter(x => x.uid !== u.id); db.follows = (db.follows || []).filter(f => f.a !== u.id && f.b !== u.id); save(); res.json({ ok: true });
});
app.get('/api/admin/custom', need, admin, (req, res) => res.json({ custom: db.custom }));
app.post('/api/admin/custom', need, admin, (req, res) => {
  const deck = String(req.body.deck || ''), text = String(req.body.text || '').trim().slice(0, 300);
  if (!content.decks[deck] || !text) return bad(res, 'Choose a deck and type a question');
  db.custom.push({ id: db.nid++, deck, text }); save(); res.json({ ok: true });
});
app.delete('/api/admin/custom/:id', need, admin, (req, res) => { db.custom = db.custom.filter(c => c.id !== +req.params.id); save(); res.json({ ok: true }); });

require('./features')(app, { db, save, need, admin, age, bad, content, crypto });
require('./social')(app, { db, save, need, admin, age, bad });
require('./groups')(app, { db, save, need, age, bad });
app.get('/healthz', (req, res) => res.type('text').send('ok'));
// Android app (Trusted Web Activity) proof file: put your assetlinks.json in public/well-known/
app.get('/.well-known/assetlinks.json', (req, res) => { const f = path.join(__dirname, 'public', 'well-known', 'assetlinks.json'); fs.existsSync(f) ? res.type('json').sendFile(f) : res.status(404).end(); });
app.use(express.static(path.join(__dirname, 'public')));
app.listen(process.env.PORT || 3000, () => console.log('BLAISE running on http://localhost:' + (process.env.PORT || 3000)));
