// BLAISE group chats: text, photos and voice notes. Members must be in the same age band as the owner.
module.exports = function (app, { db, save, need, age, bad }) {
  const { card, ok, byId, soc, putImg, sendImg, rmImg, putAudio, sendAudio, rmAudio, JPEG, AUD, notify } = app.locals.soc;
  db.groups = db.groups || []; db.gmsgs = db.gmsgs || [];
  const G = id => db.groups.find(g => g.id === +id);
  const msgsOf = g => db.gmsgs.filter(m => m.gid === g.id);
  const unread = (g, u) => { const m = g.mem[u.id]; return db.gmsgs.filter(x => x.gid === g.id && x.id > Math.max(m.j, m.r) && x.from !== u.id).length; };
  app.locals.groupUnread = u => db.groups.filter(g => g.mem[u.id]).reduce((a, g) => a + unread(g, u), 0);
  const uname = id => db.users.find(u => u.id === +id);
  const dropMsgs = g => { msgsOf(g).forEach(m => { if (m.img) rmImg('g' + m.id); if (m.audio) rmAudio('g' + m.id, m.audio); }); db.gmsgs = db.gmsgs.filter(m => m.gid !== g.id); };
  const join = (g, u) => { const j = db.nid - 1; g.mem[u.id] = { j, r: j }; };  // new members only see messages sent after they joined
  const leave = (g, uid) => { delete g.mem[uid]; const rest = Object.keys(g.mem);
    if (!rest.length) { dropMsgs(g); db.groups = db.groups.filter(x => x !== g); } else if (g.owner === uid) g.owner = +rest.sort((a, b) => g.mem[a].j - g.mem[b].j)[0]; };

  app.post('/api/groups', need, soc, (req, res) => {
    const me = req.user, name = String(req.body.name || '').trim().slice(0, 40); if (!name) return bad(res, 'Give the group a name');
    const ids = [...new Set((req.body.members || []).map(Number))].slice(0, 29), users = ids.map(byId);
    if (users.some(u => !ok(me, u))) return bad(res, 'Some people cannot be added');
    if (db.groups.filter(g => g.owner === me.id).length >= 20) return bad(res, 'Group limit reached');
    const g = { id: db.nid++, name, owner: me.id, created: Date.now(), mem: {} }; join(g, me); users.forEach(u => { join(g, u); notify(u.id, 'group', me.id, g.id, name); });
    db.groups.push(g); save(); res.json({ id: g.id });
  });
  app.get('/api/groups', need, soc, (req, res) => { const me = req.user;
    res.json({ groups: db.groups.filter(g => g.mem[me.id]).map(g => { const ms = msgsOf(g).filter(m => m.id > g.mem[me.id].j), l = ms[ms.length - 1], u = l && uname(l.from);
      return { id: g.id, name: g.name, members: Object.keys(g.mem).length, unread: unread(g, me),
        last: l ? { text: l.audio ? '🎤 Voice note' : (l.img && !l.text ? '📷 Photo' : l.text), who: u ? u.first : '', created: l.created } : { text: 'No messages yet', who: '', created: g.created } }; }) });
  });
  app.get('/api/groups/:id', need, soc, (req, res) => { const g = G(req.params.id); if (!g || !g.mem[req.user.id]) return bad(res, 'Group not found', 404);
    res.json({ id: g.id, name: g.name, owner: g.owner, isOwner: g.owner === req.user.id, members: Object.keys(g.mem).map(uname).filter(Boolean).map(card) }); });
  app.put('/api/groups/:id', need, soc, (req, res) => { const g = G(req.params.id); if (!g || g.owner !== req.user.id) return bad(res, 'Only the group owner can do that', 403);
    const n = String(req.body.name || '').trim().slice(0, 40); if (!n) return bad(res, 'Give the group a name'); g.name = n; save(); res.json({ ok: true }); });
  app.post('/api/groups/:id/members', need, soc, (req, res) => { const g = G(req.params.id), me = req.user; if (!g || g.owner !== me.id) return bad(res, 'Only the group owner can add people', 403);
    const users = [...new Set((req.body.ids || []).map(Number))].map(byId);
    if (users.some(u => !ok(me, u))) return bad(res, 'Some people cannot be added'); if (Object.keys(g.mem).length + users.length > 30) return bad(res, 'A group can have up to 30 people');
    users.forEach(u => { if (!g.mem[u.id]) { join(g, u); notify(u.id, 'group', me.id, g.id, g.name); } }); save(); res.json({ ok: true }); });
  app.delete('/api/groups/:id/members/:uid', need, soc, (req, res) => { const g = G(req.params.id), me = req.user, uid = +req.params.uid;
    if (!g || !g.mem[me.id]) return bad(res, 'Group not found', 404); if (uid !== me.id && g.owner !== me.id) return bad(res, 'Only the owner can remove people', 403);
    leave(g, uid); save(); res.json({ ok: true }); });
  app.delete('/api/groups/:id', need, soc, (req, res) => { const g = G(req.params.id); if (!g || g.owner !== req.user.id) return bad(res, 'Only the group owner can delete it', 403);
    dropMsgs(g); db.groups = db.groups.filter(x => x !== g); save(); res.json({ ok: true }); });

  app.get('/api/groups/:id/messages', need, soc, (req, res) => { const g = G(req.params.id), me = req.user, m = g && g.mem[me.id]; if (!m) return bad(res, 'Group not found', 404);
    const since = +req.query.since || 0, all = msgsOf(g), last = all[all.length - 1]; if (last && last.id > m.r) { m.r = last.id; save(); }
    res.json({ messages: all.filter(x => x.id > m.j && x.id > since).slice(-200).map(x => { const u = uname(x.from);
      return { id: x.id, mine: x.from === me.id, from: u ? card(u) : { id: 0, name: 'Deleted user', avatar: '' }, text: x.text, re: x.re, img: !!x.img, audio: !!x.audio, dur: x.dur || 0, created: x.created }; }) });
  });
  const rate = {};
  app.post('/api/groups/:id/messages', need, soc, (req, res) => { const g = G(req.params.id), me = req.user; if (!g || !g.mem[me.id]) return bad(res, 'Group not found', 404);
    const t = String(req.body.text || '').trim().slice(0, 1000), img = String(req.body.img || ''), aud = String(req.body.audio || ''); if (!t && !img && !aud) return bad(res, 'Type a message');
    if (img && !(JPEG.test(img) && img.length < 480000)) return bad(res, 'Photo must be a small JPEG image');
    if (aud && !(AUD.test(aud) && aud.length < 700000)) return bad(res, 'Voice note is too long or not supported');
    const r = rate[me.id] = (rate[me.id] || []).filter(x => Date.now() - x < 6e4); if (r.length >= 30) return bad(res, 'Slow down a little', 429); r.push(Date.now());
    const id = db.nid++; if (img && !putImg('g' + id, img)) return bad(res, 'Invalid photo');
    let ax; if (aud) { ax = putAudio('g' + id, aud); if (!ax) return bad(res, 'Invalid voice note'); }
    db.gmsgs.push({ id, gid: g.id, from: me.id, text: t, re: String(req.body.re || '').slice(0, 120), img: !!img, audio: ax, dur: Math.min(120, Math.max(0, +req.body.dur || 0)), created: Date.now() });
    if (db.gmsgs.length > 30000) db.gmsgs = db.gmsgs.slice(-25000); g.mem[me.id].r = id; save(); res.json({ ok: true }); });
  const gm = (req, res, f) => { const m = db.gmsgs.find(x => x.id === +req.params.id), g = m && G(m.gid); if (!g || !g.mem[req.user.id]) return res.status(404).end(); f(m); };
  app.get('/api/gmsg-img/:id', need, (req, res) => gm(req, res, m => m.img ? sendImg(res, 'g' + m.id) : res.status(404).end()));
  app.get('/api/gmsg-audio/:id', need, (req, res) => gm(req, res, m => m.audio ? sendAudio(res, 'g' + m.id, m.audio) : res.status(404).end()));

  const prev = app.locals.purge;
  app.locals.purge = uid => { if (prev) prev(uid);
    db.gmsgs.filter(m => m.from === uid).forEach(m => { if (m.img) rmImg('g' + m.id); if (m.audio) rmAudio('g' + m.id, m.audio); });
    db.gmsgs = db.gmsgs.filter(m => m.from !== uid); db.groups.slice().forEach(g => { if (g.mem[uid]) leave(g, uid); }); };
};
