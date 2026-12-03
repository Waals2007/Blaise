// BLAISE social: profiles, follow, 24h status, direct messages, blocking, user reports.
// SAFETY: under-18s and adults live in separate "bands": they cannot find, follow, message or see each other.
module.exports = function (app, { db, save, need, admin, age, bad }) {
  const fs = require('fs'), path = require('path');
  const UP = path.join(process.env.DATA_DIR || path.join(__dirname, 'data'), 'uploads'); fs.mkdirSync(UP, { recursive: true });
  db.posts = db.posts || []; db.comments = db.comments || [];
  app.use((req, res, next) => { if (req.user) req.user.seen = Date.now(); next(); }); // "online" status
  const putImg = (name, d) => { const b = Buffer.from(d.split(',')[1], 'base64'); if (b.length < 2 || b[0] !== 0xFF || b[1] !== 0xD8) return false; fs.writeFileSync(path.join(UP, name + '.jpg'), b); return true; };
  const sendImg = (res, name) => { const f = path.join(UP, name + '.jpg'); if (!fs.existsSync(f)) return res.status(404).end(); res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=86400' }); res.sendFile(f); };
  const rmImg = name => fs.unlink(path.join(UP, name + '.jpg'), () => {});
  // voice notes: webm / ogg / mp4(m4a) only, size-limited, file signature checked
  db.notifs = db.notifs || [];
  const AUD = /^data:audio\/(webm|ogg|mp4)(;codecs=[^;,]*)?;base64,[A-Za-z0-9+/=]+$/, AMIME = { webm: 'audio/webm', ogg: 'audio/ogg', m4a: 'audio/mp4' };
  const putAudio = (name, d) => { const t = /^data:audio\/(webm|ogg|mp4)/.exec(d); if (!t) return null; const b = Buffer.from(d.slice(d.indexOf(',') + 1), 'base64');
    const good = t[1] === 'webm' ? (b[0] === 0x1A && b[1] === 0x45 && b[2] === 0xDF && b[3] === 0xA3) : t[1] === 'ogg' ? b.slice(0, 4).toString() === 'OggS' : b.slice(4, 8).toString() === 'ftyp';
    if (!good) return null; const ext = t[1] === 'mp4' ? 'm4a' : t[1]; fs.writeFileSync(path.join(UP, name + '.' + ext), b); return ext; };
  const sendAudio = (res, name, ext) => { const f = path.join(UP, name + '.' + ext); if (!AMIME[ext] || !fs.existsSync(f)) return res.status(404).end(); res.set({ 'Content-Type': AMIME[ext], 'Cache-Control': 'private, max-age=86400' }); res.sendFile(f); };
  const rmAudio = (name, ext) => fs.unlink(path.join(UP, name + '.' + ext), () => {});
  const notify = (uid, type, from, ref, text = '') => { if (uid === from) return;
    if (type === 'like' && db.notifs.some(n => n.uid === uid && n.type === 'like' && n.from === from && n.ref === ref)) return;
    db.notifs.push({ id: db.nid++, uid, type, from, ref, text, created: Date.now(), read: false }); if (db.notifs.length > 5000) db.notifs = db.notifs.slice(-4000); };
  for (const k of ['follows', 'statuses', 'messages', 'blocks', 'reports']) db[k] = db[k] || [];
  const DAY = 864e5, JPEG = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;
  const band = u => age(u.dob) >= 18 ? 'a' : 'm';
  const byId = id => db.users.find(u => u.id === +id && !u.blocked && u.role !== 'admin');
  const isBlocked = (a, b) => db.blocks.some(x => (x.a === a && x.b === b) || (x.a === b && x.b === a));
  const ok = (me, o) => !!o && o.id !== me.id && band(o) === band(me) && !isBlocked(me.id, o.id);
  const card = u => ({ id: u.id, username: u.username, name: u.first + (u.last ? ' ' + u.last[0] + '.' : ''),
    avatar: u.avatar ? '/api/avatar/' + u.id + '?v=' + (u.avV || 0) : '', bio: u.bio || '', seen: u.seen || 0, online: Date.now() - (u.seen || 0) < 25000 });
  const soc = (req, res, next) => req.user.role === 'admin' ? bad(res, 'The admin account is not part of the social network', 403) : next();
  const jpegBuf = d => Buffer.from(d.split(',')[1], 'base64');

  // ---- people, profiles, follow ----
  app.get('/api/people', need, soc, (req, res) => {
    const q = String(req.query.q || '').trim().toLowerCase(), me = req.user;
    res.json({ people: db.users.filter(u => u.role !== 'admin' && !u.blocked && ok(me, u) &&
      (!q || u.username.toLowerCase().includes(q) || u.first.toLowerCase().includes(q) || (u.last || '').toLowerCase().includes(q))).slice(0, 30).map(card) });
  });
  app.get('/api/following', need, soc, (req, res) => {
    const me = req.user;
    res.json({ people: db.follows.filter(f => f.a === me.id).map(f => byId(f.b)).filter(u => ok(me, u)).map(card) });
  });
  app.get('/api/people/:username', need, soc, (req, res) => {
    const me = req.user, u = db.users.find(x => x.username.toLowerCase() === req.params.username.toLowerCase() && x.role !== 'admin' && !x.blocked);
    if (!u || (u.id !== me.id && !ok(me, u))) return bad(res, 'Profile not found', 404);
    const f = db.follows;
    res.json({ ...card(u), self: u.id === me.id, followers: f.filter(x => x.b === u.id).length, following: f.filter(x => x.a === u.id).length,
      iFollow: f.some(x => x.a === me.id && x.b === u.id), followsMe: f.some(x => x.a === u.id && x.b === me.id), joined: u.created });
  });
  app.post('/api/follow/:id', need, soc, (req, res) => {
    const me = req.user, o = byId(req.params.id); if (!ok(me, o)) return bad(res, 'Not available', 404);
    if (!db.follows.some(f => f.a === me.id && f.b === o.id)) { db.follows.push({ a: me.id, b: o.id }); notify(o.id, 'follow', me.id, me.id); }
    save(); res.json({ ok: true });
  });
  app.delete('/api/follow/:id', need, soc, (req, res) => { db.follows = db.follows.filter(f => !(f.a === req.user.id && f.b === +req.params.id)); save(); res.json({ ok: true }); });
  app.put('/api/me/profile', need, soc, (req, res) => {
    const b = req.body || {}, u = req.user;
    if (b.bio !== undefined) u.bio = String(b.bio).slice(0, 150);
    if (b.avatar !== undefined) {
      if (b.avatar === '') { u.avatar = ''; u.avV = Date.now(); }
      else if (JPEG.test(b.avatar) && b.avatar.length < 150000) { u.avatar = b.avatar; u.avV = Date.now(); }
      else return bad(res, 'Photo must be a small JPEG image');
    }
    save(); res.json({ ok: true });
  });
  app.get('/api/avatar/:id', need, (req, res) => {
    const u = db.users.find(x => x.id === +req.params.id);
    if (!u || !u.avatar || (u.id !== req.user.id && req.user.role !== 'admin' && !ok(req.user, u))) return res.status(404).end();
    res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=3600' }).send(jpegBuf(u.avatar));
  });

  // ---- status (disappears after 24 hours) ----
  const sweep = () => { const n = Date.now(); db.statuses = db.statuses.filter(s => n - s.created < DAY); };
  app.post('/api/status', need, soc, (req, res) => {
    const text = String(req.body.text || '').trim().slice(0, 200), img = String(req.body.img || ''),
      bg = /^#[0-9a-fA-F]{6}$/.test(req.body.bg) ? req.body.bg : '#d81b60';
    if (img && !(JPEG.test(img) && img.length < 200000)) return bad(res, 'Photo must be a small JPEG image');
    if (!text && !img) return bad(res, 'Write something or add a photo');
    db.statuses.push({ id: db.nid++, uid: req.user.id, text, bg, img, views: [], created: Date.now() }); save(); res.json({ ok: true });
  });
  app.get('/api/status/feed', need, soc, (req, res) => {
    sweep(); const me = req.user, ids = new Set([me.id, ...db.follows.filter(f => f.a === me.id).map(f => f.b)]), groups = {};
    for (const s of db.statuses) {
      if (!ids.has(s.uid)) continue; const u = db.users.find(x => x.id === s.uid);
      if (!u || u.blocked || (u.id !== me.id && !ok(me, u))) continue;
      (groups[s.uid] = groups[s.uid] || { user: card(u), items: [] }).items.push({ id: s.id, text: s.text, bg: s.bg, img: !!s.img,
        created: s.created, seen: s.views.includes(me.id), views: u.id === me.id ? s.views.length : undefined });
    }
    res.json({ groups: Object.values(groups).sort((a, b) => (b.user.id === me.id) - (a.user.id === me.id)) });
  });
  const canSee = (me, s) => { const u = db.users.find(x => x.id === s.uid); return u && (u.id === me.id || (ok(me, u) && db.follows.some(f => f.a === me.id && f.b === u.id))); };
  app.post('/api/status/:id/view', need, soc, (req, res) => {
    const s = db.statuses.find(x => x.id === +req.params.id); if (!s || !canSee(req.user, s)) return bad(res, 'Not found', 404);
    if (s.uid !== req.user.id && !s.views.includes(req.user.id)) { s.views.push(req.user.id); save(); } res.json({ ok: true });
  });
  app.get('/api/status/:id/img', need, (req, res) => {
    const s = db.statuses.find(x => x.id === +req.params.id);
    if (!s || !s.img || (req.user.role !== 'admin' && !canSee(req.user, s))) return res.status(404).end();
    res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=3600' }).send(jpegBuf(s.img));
  });
  app.delete('/api/status/:id', need, soc, (req, res) => { db.statuses = db.statuses.filter(s => !(s.id === +req.params.id && s.uid === req.user.id)); save(); res.json({ ok: true }); });

  // ---- direct messages ----
  const rate = {};
  app.get('/api/unread', need, (req, res) => res.json({ n: db.messages.filter(x => x.to === req.user.id && !x.read && !isBlocked(x.from, x.to)).length + (app.locals.groupUnread ? app.locals.groupUnread(req.user) : 0),
    notifs: db.notifs.filter(x => x.uid === req.user.id && !x.read).length }));
  app.get('/api/chats', need, soc, (req, res) => {
    const me = req.user, m = new Map();
    for (const x of db.messages) {
      if (x.from !== me.id && x.to !== me.id) continue; const o = x.from === me.id ? x.to : x.from, e = m.get(o) || { last: null, unread: 0 };
      e.last = x; if (x.to === me.id && !x.read) e.unread++; m.set(o, e);
    }
    const chats = []; for (const [o, e] of m) { const u = byId(o); if (!ok(me, u)) continue;
      chats.push({ user: card(u), unread: e.unread, last: { text: (e.last.audio ? '🎤 Voice note' : e.last.img && !e.last.text ? '📷 Photo' : (e.last.kind === 'card' ? '❓ ' : '') + e.last.text), mine: e.last.from === me.id, created: e.last.created } }); }
    res.json({ chats: chats.sort((a, b) => b.last.created - a.last.created) });
  });
  app.get('/api/messages/:id', need, soc, (req, res) => {
    const me = req.user, o = byId(req.params.id); if (!ok(me, o)) return bad(res, 'Chat not available', 404);
    const since = +req.query.since || 0; let changed = false;
    const msgs = db.messages.filter(x => ((x.from === me.id && x.to === o.id) || (x.from === o.id && x.to === me.id)) && x.id > since);
    msgs.forEach(x => { if (x.to === me.id && !x.read) { x.read = true; changed = true; } }); if (changed) save();
    res.json({ user: card(o), messages: msgs.slice(-200).map(x => ({ id: x.id, mine: x.from === me.id, text: x.text, kind: x.kind, re: x.re, img: !!x.img, audio: !!x.audio, dur: x.dur || 0, created: x.created })),
      readTo: Math.max(0, ...db.messages.filter(x => x.from === me.id && x.to === o.id && x.read).map(x => x.id)) });
  });
  app.post('/api/messages/:id', need, soc, (req, res) => {
    const me = req.user, o = byId(req.params.id); if (!ok(me, o)) return bad(res, 'Chat not available', 404);
    const t = String(req.body.text || '').trim().slice(0, 1000), img = String(req.body.img || ''), aud = String(req.body.audio || ''); if (!t && !img && !aud) return bad(res, 'Type a message');
    if (aud && !(AUD.test(aud) && aud.length < 700000)) return bad(res, 'Voice note is too long or not supported');
    if (img && !(JPEG.test(img) && img.length < 480000)) return bad(res, 'Photo must be a small JPEG image');
    const r = rate[me.id] = (rate[me.id] || []).filter(x => Date.now() - x < 6e4); if (r.length >= 30) return bad(res, 'Slow down a little', 429); r.push(Date.now());
    const mid = db.nid++; if (img && !putImg('m' + mid, img)) return bad(res, 'Invalid photo');
    let ax; if (aud) { ax = putAudio('m' + mid, aud); if (!ax) return bad(res, 'Invalid voice note'); }
    db.messages.push({ id: mid, img: !!img, audio: ax, dur: Math.min(120, Math.max(0, +req.body.dur || 0)), from: me.id, to: o.id, text: t, kind: req.body.kind === 'card' ? 'card' : 'text',
      re: String(req.body.re || '').slice(0, 120), created: Date.now(), read: false });
    if (db.messages.length > 20000) db.messages = db.messages.slice(-15000); save(); res.json({ ok: true });
  });

  // ---- block & report ----
  app.post('/api/block/:id', need, soc, (req, res) => {
    const me = req.user, o = byId(req.params.id); if (!o || o.id === me.id) return bad(res, 'Not available', 404);
    if (!db.blocks.some(b => b.a === me.id && b.b === o.id)) db.blocks.push({ a: me.id, b: o.id });
    db.follows = db.follows.filter(f => !((f.a === me.id && f.b === o.id) || (f.a === o.id && f.b === me.id))); save(); res.json({ ok: true });
  });
  app.delete('/api/block/:id', need, soc, (req, res) => { db.blocks = db.blocks.filter(b => !(b.a === req.user.id && b.b === +req.params.id)); save(); res.json({ ok: true }); });
  app.post('/api/report-user', need, soc, (req, res) => {
    const o = byId(req.body.id); if (!o) return bad(res, 'User not found', 404);
    const reason = String(req.body.reason || 'No reason given').slice(0, 200);
    db.reports.push({ id: db.nid++, uid: req.user.id, q: `USER REPORT: @${o.username} (id ${o.id}). Reason: ${reason}`, created: Date.now() }); save(); res.json({ ok: true });
  });

  // ---- photo posts, likes, comments (photos are saved as files in data/uploads) ----
  const P = id => db.posts.find(p => p.id === +id);
  const postView = (p, me) => { const u = db.users.find(x => x.id === p.uid); return { id: p.id, user: card(u), caption: p.caption, img: p.img, created: p.created,
    likes: p.likes.length, liked: p.likes.includes(me.id), comments: db.comments.filter(c => c.pid === p.id).length, mine: p.uid === me.id }; };
  const visible = (me, p) => { const u = db.users.find(x => x.id === p.uid && !x.blocked && x.role !== 'admin'); return !!u && (u.id === me.id || ok(me, u)); };
  const prate = {};
  app.post('/api/posts', need, soc, (req, res) => {
    const me = req.user, cap = String(req.body.caption || '').trim().slice(0, 500), img = String(req.body.img || '');
    if (!cap && !img) return bad(res, 'Write something or add a photo');
    if (img && !(JPEG.test(img) && img.length < 480000)) return bad(res, 'Photo is too large or not a JPEG');
    const r = prate[me.id] = (prate[me.id] || []).filter(x => Date.now() - x < 36e5); if (r.length >= 15) return bad(res, 'You are posting too fast. Try again later.', 429); r.push(Date.now());
    const id = db.nid++; if (img && !putImg('p' + id, img)) return bad(res, 'Invalid photo');
    db.posts.push({ id, uid: me.id, caption: cap, img: !!img, likes: [], created: Date.now() }); save(); res.json({ id });
  });
  app.get('/api/feed', need, soc, (req, res) => {
    const me = req.user, all = req.query.scope !== 'following', before = +req.query.before || Infinity, fol = new Set(db.follows.filter(f => f.a === me.id).map(f => f.b)), list = [];
    for (let i = db.posts.length - 1; i >= 0 && list.length < 11; i--) { const p = db.posts[i];
      if (p.id >= before || !visible(me, p) || (!all && p.uid !== me.id && !fol.has(p.uid))) continue; list.push(p); }
    res.json({ posts: list.slice(0, 10).map(p => postView(p, me)), more: list.length > 10 });
  });
  app.get('/api/posts/:id', need, soc, (req, res) => { const p = P(req.params.id); if (!p || !visible(req.user, p)) return bad(res, 'Post not found', 404); res.json({ post: postView(p, req.user) }); });
  app.get('/api/people/:username/posts', need, soc, (req, res) => {
    const me = req.user, u = db.users.find(x => x.username.toLowerCase() === req.params.username.toLowerCase() && x.role !== 'admin' && !x.blocked);
    if (!u || (u.id !== me.id && !ok(me, u))) return bad(res, 'Profile not found', 404);
    res.json({ posts: db.posts.filter(p => p.uid === u.id).reverse().slice(0, 60).map(p => ({ id: p.id, img: p.img, caption: p.caption.slice(0, 80) })) });
  });
  app.post('/api/posts/:id/like', need, soc, (req, res) => {
    const p = P(req.params.id); if (!p || !visible(req.user, p)) return bad(res, 'Post not found', 404);
    const i = p.likes.indexOf(req.user.id); if (i < 0) { p.likes.push(req.user.id); notify(p.uid, 'like', req.user.id, p.id); } else p.likes.splice(i, 1); save(); res.json({ liked: i < 0, n: p.likes.length });
  });
  app.get('/api/posts/:id/comments', need, soc, (req, res) => {
    const p = P(req.params.id); if (!p || !visible(req.user, p)) return bad(res, 'Post not found', 404);
    res.json({ comments: db.comments.filter(c => c.pid === p.id).slice(-100).map(c => { const u = db.users.find(x => x.id === c.uid);
      return { id: c.id, user: u ? card(u) : { name: 'Deleted user', username: '' }, text: c.text, created: c.created, canDelete: c.uid === req.user.id || p.uid === req.user.id }; }) });
  });
  app.post('/api/posts/:id/comments', need, soc, (req, res) => {
    const p = P(req.params.id); if (!p || !visible(req.user, p)) return bad(res, 'Post not found', 404);
    const t = String(req.body.text || '').trim().slice(0, 300); if (!t) return bad(res, 'Type a comment');
    const r = prate['c' + req.user.id] = (prate['c' + req.user.id] || []).filter(x => Date.now() - x < 6e4); if (r.length >= 20) return bad(res, 'Slow down a little', 429); r.push(Date.now());
    db.comments.push({ id: db.nid++, pid: p.id, uid: req.user.id, text: t, created: Date.now() }); notify(p.uid, 'comment', req.user.id, p.id, t.slice(0, 80)); save(); res.json({ ok: true });
  });
  app.delete('/api/comments/:id', need, soc, (req, res) => {
    const c = db.comments.find(x => x.id === +req.params.id), p = c && P(c.pid);
    if (c && p && (c.uid === req.user.id || p.uid === req.user.id)) { db.comments = db.comments.filter(x => x !== c); save(); } res.json({ ok: true });
  });
  app.delete('/api/posts/:id', need, soc, (req, res) => {
    const p = P(req.params.id); if (p && p.uid === req.user.id) { db.posts = db.posts.filter(x => x !== p); db.comments = db.comments.filter(c => c.pid !== p.id); if (p.img) rmImg('p' + p.id); save(); } res.json({ ok: true });
  });
  app.get('/api/post-img/:id', need, (req, res) => { const p = P(req.params.id); if (!p || !p.img || (req.user.role !== 'admin' && !visible(req.user, p))) return res.status(404).end(); sendImg(res, 'p' + p.id); });
  app.get('/api/msg-img/:id', need, (req, res) => { const m = db.messages.find(x => x.id === +req.params.id); if (!m || !m.img || (m.from !== req.user.id && m.to !== req.user.id)) return res.status(404).end(); sendImg(res, 'm' + m.id); });
  app.post('/api/report-post', need, soc, (req, res) => {
    const p = P(req.body.id); if (!p || !visible(req.user, p)) return bad(res, 'Post not found', 404);
    const u = db.users.find(x => x.id === p.uid), reason = String(req.body.reason || 'No reason given').slice(0, 200);
    db.reports.push({ id: db.nid++, uid: req.user.id, q: `POST REPORT: post ${p.id} by @${u ? u.username : '?'}. Reason: ${reason}`, created: Date.now() }); save(); res.json({ ok: true });
  });
  app.get('/api/admin/posts', need, admin, (req, res) => res.json({ posts: db.posts.slice(-60).reverse().map(p => { const u = db.users.find(x => x.id === p.uid); return { id: p.id, username: u ? u.username : '?', caption: p.caption, img: p.img, created: p.created }; }) }));
  app.delete('/api/admin/posts/:id', need, admin, (req, res) => {
    const p = P(req.params.id); if (p) { db.posts = db.posts.filter(x => x !== p); db.comments = db.comments.filter(c => c.pid !== p.id); if (p.img) rmImg('p' + p.id); save(); } res.json({ ok: true });
  });
  app.locals.purge = uid => { // called when the admin deletes a user: remove their posts, comments, likes and photos
    db.posts.filter(p => p.uid === uid).forEach(p => p.img && rmImg('p' + p.id));
    db.messages.filter(m => m.img && (m.from === uid || m.to === uid)).forEach(m => rmImg('m' + m.id));
    db.messages.filter(m => m.audio && (m.from === uid || m.to === uid)).forEach(m => rmAudio('m' + m.id, m.audio));
    db.notifs = db.notifs.filter(n => n.uid !== uid && n.from !== uid);
    const gone = new Set(db.posts.filter(p => p.uid === uid).map(p => p.id));
    db.posts = db.posts.filter(p => p.uid !== uid); db.posts.forEach(p => { p.likes = p.likes.filter(x => x !== uid); });
    db.comments = db.comments.filter(c => c.uid !== uid && !gone.has(c.pid)); db.blocks = db.blocks.filter(b => b.a !== uid && b.b !== uid);
  };

  app.get('/api/msg-audio/:id', need, (req, res) => { const m = db.messages.find(x => x.id === +req.params.id); if (!m || !m.audio || (m.from !== req.user.id && m.to !== req.user.id)) return res.status(404).end(); sendAudio(res, 'm' + m.id, m.audio); });
  // ---- notifications (follow, like, comment, added to group) ----
  app.get('/api/notifs', need, soc, (req, res) => { const me = req.user;
    res.json({ notifs: db.notifs.filter(n => n.uid === me.id).slice(-40).reverse().map(n => { const u = byId(n.from);
      return u && ok(me, u) ? { id: n.id, type: n.type, from: card(u), ref: n.ref, text: n.text, created: n.created, read: n.read } : null; }).filter(Boolean) }); });
  app.post('/api/notifs/read', need, soc, (req, res) => { db.notifs.forEach(n => { if (n.uid === req.user.id) n.read = true; }); save(); res.json({ ok: true }); });
  app.locals.soc = { card, ok, band, byId, soc, putImg, sendImg, rmImg, putAudio, sendAudio, rmAudio, JPEG, AUD, notify };
};
