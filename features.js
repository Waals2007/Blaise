// BLAISE features: memories, daily question + streak, reports, online rooms.
module.exports = function (app, { db, save, need, admin, age, bad, content, crypto }) {
  db.memories = db.memories || []; db.reports = db.reports || [];
  const shuf = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const pool = ids => ids.flatMap(id => content.decks[id].qs.concat(db.custom.filter(c => c.deck === id).map(c => c.text)));
  const allow = (u, k) => { const r = content.relationships[k]; return r && (!r.adult || age(u.dob) >= 18) ? r : null; };
  const today = () => new Date().toISOString().slice(0, 10);
  const yest = () => new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  const hash = s => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };

  // ---- memories (private to each user) ----
  app.get('/api/memories', need, (req, res) => res.json({ memories: db.memories.filter(m => m.uid === req.user.id).reverse() }));
  app.post('/api/memories', need, (req, res) => {
    const q = String(req.body.q || '').slice(0, 300), a = String(req.body.a || '').slice(0, 1000), t = String(req.body.t || '').slice(0, 60);
    if (!q) return bad(res, 'Nothing to save');
    if (db.memories.filter(m => m.uid === req.user.id).length >= 500) return bad(res, 'Memory limit reached');
    db.memories.push({ id: db.nid++, uid: req.user.id, q, a, t, rel: String(req.body.rel || '').slice(0, 30), created: Date.now() });
    save(); res.json({ ok: true });
  });
  app.delete('/api/memories/:id', need, (req, res) => {
    db.memories = db.memories.filter(m => !(m.id === +req.params.id && m.uid === req.user.id)); save(); res.json({ ok: true });
  });

  // ---- daily question + streak ----
  app.get('/api/daily', need, (req, res) => {
    const k = req.query.rel; let ids = ['besties', 'friends', 'family', 'newfriends', 'wyr'];
    if (k) { const r = allow(req.user, String(k)); if (!r) return bad(res, 'Not allowed', 403); ids = r.decks; }
    const p = pool(ids), q = p[hash(today() + (k || 'all')) % p.length];
    const u = req.user, s = u.streak || { last: '', count: 0 };
    if (s.last !== today()) { s.count = s.last === yest() ? s.count + 1 : 1; s.last = today(); u.streak = s; save(); }
    res.json({ q, streak: s.count });
  });
  app.get('/api/profile', need, (req, res) => {
    const u = req.user, s = u.streak || { last: '', count: 0 };
    res.json({ streak: (s.last === today() || s.last === yest()) ? s.count : 0,
      memories: db.memories.filter(m => m.uid === u.id).length, created: u.created });
  });

  // ---- reports (users flag a question; admin reviews) ----
  app.post('/api/report', need, (req, res) => {
    const q = String(req.body.q || '').slice(0, 300); if (!q) return bad(res, 'Nothing to report');
    db.reports.push({ id: db.nid++, uid: req.user.id, q, created: Date.now() }); save(); res.json({ ok: true });
  });
  app.get('/api/admin/reports', need, admin, (req, res) => res.json({ reports: db.reports }));
  app.delete('/api/admin/reports/:id', need, admin, (req, res) => { db.reports = db.reports.filter(r => r.id !== +req.params.id); save(); res.json({ ok: true }); });

  // ---- online rooms (kept in memory; polled every 2s by the browser) ----
  const rooms = new Map();
  const mem = (rm, u) => rm.players.find(p => p.uid === u.id);
  const view = (rm, u) => { const A = rm.ans[rm.n] || {}, all = rm.players.every(p => A[p.uid]), rev = all || rm.rev === rm.n;
    return { code: rm.code, rel: rm.rel, game: rm.game, players: rm.players.map(p => p.name),
      turn: rm.players[rm.turn % rm.players.length].name, card: rm.card, count: rm.n, v: rm.v, revealed: rev,
      mine: u && A[u.id] ? A[u.id] : null,
      answers: rm.players.filter(p => A[p.uid]).map(p => ({ name: p.name, you: !!u && p.uid === u.id, text: (rev || (u && p.uid === u.id)) ? A[p.uid] : null })) }; };
  const nameFor = (rm, u) => rm.players.some(p => p.name === u.first) ? u.username : u.first;
  const newCode = () => { const a = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; let c; do { c = ''; for (let i = 0; i < 5; i++) c += a[crypto.randomInt(a.length)]; } while (rooms.has(c)); return c; };
  app.post('/api/rooms', need, (req, res) => {
    const k = String(req.body.rel || ''), g = req.body.game === 'tod' ? 'tod' : 'cards', r = allow(req.user, k);
    if (!r) return bad(res, 'Not allowed', 403);
    const deck = g === 'cards' ? shuf(r.decks.flatMap(id => pool([id]).map(q => ({ t: content.decks[id].title, q })))) : null;
    const rm = { code: newCode(), rel: k, game: g, deck, T: r.adult ? content.tod.romantic : content.tod.clean,
      players: [{ uid: req.user.id, name: req.user.first }], turn: 0, card: null, n: 0, v: 1, ans: {}, rev: -1, at: Date.now() };
    rooms.set(rm.code, rm); res.json(view(rm, req.user));
  });
  app.post('/api/rooms/:c/join', need, (req, res) => {
    const rm = rooms.get(req.params.c.toUpperCase()); if (!rm) return bad(res, 'Room not found', 404);
    if (!allow(req.user, rm.rel)) return bad(res, 'This room is not available for your account', 403);
    if (!mem(rm, req.user)) { if (rm.players.length >= 6) return bad(res, 'Room is full'); rm.players.push({ uid: req.user.id, name: nameFor(rm, req.user) }); rm.v++; }
    rm.at = Date.now(); res.json(view(rm, req.user));
  });
  app.get('/api/rooms/:c', need, (req, res) => {
    const rm = rooms.get(req.params.c.toUpperCase()); if (!rm || !mem(rm, req.user)) return bad(res, 'Room closed', 404);
    res.json(+req.query.v === rm.v ? { same: true } : view(rm, req.user));
  });
  app.post('/api/rooms/:c/draw', need, (req, res) => {
    const rm = rooms.get(req.params.c.toUpperCase()), me = rm && mem(rm, req.user); if (!me) return bad(res, 'Room not found', 404);
    if (rm.game === 'cards') { if (rm.n > 0 && rm.n % rm.deck.length === 0) rm.deck = shuf(rm.deck); const c = rm.deck[rm.n % rm.deck.length]; rm.card = { t: c.t, q: c.q, by: me.name }; }
    else { let k = req.body.kind; if (k !== 'truth' && k !== 'dare') k = crypto.randomInt(2) ? 'truth' : 'dare';
      const a = rm.T[k + 's']; rm.card = { t: k, q: a[crypto.randomInt(a.length)], by: me.name }; }
    rm.n++; rm.turn = (rm.players.indexOf(me) + 1) % rm.players.length; rm.v++; rm.at = Date.now(); res.json(view(rm, req.user));
  });
  app.post('/api/rooms/:c/answer', need, (req, res) => {
    const rm = rooms.get(req.params.c.toUpperCase()), me = rm && mem(rm, req.user); if (!me) return bad(res, 'Room not found', 404);
    if (!rm.card) return bad(res, 'Draw a card first'); const t = String(req.body.text || '').trim().slice(0, 500); if (!t) return bad(res, 'Type your answer');
    (rm.ans[rm.n] = rm.ans[rm.n] || {})[me.uid] = t; rm.v++; rm.at = Date.now(); res.json(view(rm, req.user));
  });
  app.post('/api/rooms/:c/reveal', need, (req, res) => {
    const rm = rooms.get(req.params.c.toUpperCase()); if (!rm || !mem(rm, req.user)) return bad(res, 'Room not found', 404);
    rm.rev = rm.n; rm.v++; res.json(view(rm, req.user));
  });
  app.post('/api/rooms/:c/leave', need, (req, res) => {
    const rm = rooms.get(req.params.c.toUpperCase()); if (rm) { rm.players = rm.players.filter(p => p.uid !== req.user.id); rm.v++; if (!rm.players.length) rooms.delete(rm.code); else rm.turn %= rm.players.length; }
    res.json({ ok: true });
  });
  setInterval(() => { for (const [c, r] of rooms) if (Date.now() - r.at > 216e5) rooms.delete(c); }, 6e5).unref();
  app.get('/api/admin/stats', need, admin, (req, res) => res.json({ users: db.users.length, memories: db.memories.length, reports: db.reports.length, rooms: rooms.size }));
};
