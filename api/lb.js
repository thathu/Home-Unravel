// Bảng xếp hạng + danh sách email nhận tin (Supabase)
// Biến môi trường trên Vercel: SUPABASE_URL + SUPABASE_SECRET_KEY (khoá secret sb_secret_… hoặc service_role).
// LB_ADMIN_KEY: mật khẩu trang quản lý và tải danh sách email.

const SB = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const SK = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
const GAMES = { mnat: 'Món nợ ân tình', sahq: 'Sau ánh hào quang' };
const MAXSCORE = { mnat: 110, sahq: 150 }; // điểm tối đa hợp lệ của từng game
const HIGHS = { mnat: 80, sahq: 110 };     // từ mức điểm này trở lên mới áp các lớp chống gian lận
const MIN_SECS = 240;  // điểm cao mà phá án dưới 4 phút: giữ lại chờ duyệt
const IP_HOURS = 24;   // mỗi mạng (IP) chỉ ghi 1 kết quả điểm cao / 24 giờ

async function sb(path, opt = {}) {
  const r = await fetch(SB + '/rest/v1/' + path, {
    method: opt.method || 'GET',
    headers: { apikey: SK, Authorization: 'Bearer ' + SK, 'Content-Type': 'application/json', ...(opt.headers || {}) },
    body: opt.body === undefined ? undefined : JSON.stringify(opt.body)
  });
  const t = await r.text();
  if (!r.ok) throw new Error('supabase ' + r.status + ' ' + t.slice(0, 300));
  return t ? JSON.parse(t) : null;
}
const rpc = (fn, args) => sb('rpc/' + fn, { method: 'POST', body: args });

const clean = (s, n) => String(s || '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);
const okEmail = e => /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/.test(e);
const board = (game, pid) => rpc('unr_board', { p_game: game, p_pid: pid || '' });

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!SB || !SK) return res.status(503).json({ ok: false, error: 'not_configured' });
  try {
    const q = req.query || {};
    // Tải danh sách email: /api/lb?export=emails&key=MẬT_KHẨU
    if (req.method === 'GET' && q.export === 'emails') {
      if (!process.env.LB_ADMIN_KEY || q.key !== process.env.LB_ADMIN_KEY) return res.status(401).send('Sai mật khẩu');
      const rows = await sb('emails?select=email,name,game,at&order=at.asc');
      const f = v => { let t = String(v || ''); if (/^[=+\-@\t\r]/.test(t)) t = "'" + t; return '"' + t.replace(/"/g, '""') + '"'; };
      let csv = '\ufeffemail,ten,game,thoi_gian\n';
      for (const o of rows || []) csv += [f(o.email), f(o.name), f(o.game), f(o.at)].join(',') + '\n';
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="unravel-emails.csv"');
      return res.status(200).send(csv);
    }
    // Trang quản lý: /api/lb?admin=1&key=MẬT_KHẨU
    if (q.admin) {
      if (!process.env.LB_ADMIN_KEY || q.key !== process.env.LB_ADMIN_KEY) return res.status(401).send('Sai mật khẩu');
      const game = GAMES[q.game] ? q.game : 'mnat';
      if (req.method === 'POST') {
        const b = typeof req.body === 'string' ? Object.fromEntries(new URLSearchParams(req.body)) : (req.body || {});
        const pid = /^[a-z0-9]{8,40}$/.test(b.pid || '') ? b.pid : null;
        if (pid && ['hide', 'approve', 'drop', 'unhide'].includes(b.act)) await rpc('unr_lb_admin', { p_game: game, p_pid: pid, p_act: b.act });
        res.setHeader('Location', '/api/lb?admin=1&game=' + game + '&key=' + encodeURIComponent(q.key));
        return res.status(303).send('');
      }
      const L = await rpc('unr_lb_list', { p_game: game });
      const e = t => String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
      const tm = s => { s = +s || 0; return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
      const act = (pid, a, label) => `<form method="post" action="/api/lb?admin=1&game=${game}&key=${encodeURIComponent(q.key)}"><input type="hidden" name="pid" value="${e(pid)}"><input type="hidden" name="act" value="${a}"><button>${label}</button></form>`;
      let h = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Quản lý bảng xếp hạng</title><style>body{font:15px system-ui,sans-serif;margin:24px;background:#0c1517;color:#ebe6da}h1{font-size:22px}h2{font-size:17px;margin-top:28px;color:#e9b65c}table{border-collapse:collapse;width:100%;max-width:900px}td,th{padding:7px 8px;border-bottom:1px solid #253a3d;text-align:left}button{padding:6px 12px;cursor:pointer}a{color:#e9b65c}</style><h1>Bảng xếp hạng · ${e(GAMES[game])}</h1><p>${Object.keys(GAMES).map(g => `<a href="/api/lb?admin=1&game=${g}&key=${encodeURIComponent(q.key)}">${e(GAMES[g])}</a>`).join(' · ')}</p>`;
      const held = L.held || [], show = L.show || [], hid = L.hidden || [];
      h += `<h2>Chờ duyệt (${held.length})</h2><table><tr><th>Tên</th><th>Điểm</th><th>Thời gian</th><th>Lý do</th><th></th><th></th></tr>`;
      for (const o of held) h += `<tr><td>${e(o.name)}</td><td>${e(o.score)}</td><td>${tm(o.secs)}</td><td>${e(o.reason)}</td><td>${act(o.pid, 'approve', 'Duyệt')}</td><td>${act(o.pid, 'drop', 'Bỏ')}</td></tr>`;
      h += `</table><h2>Đang hiện trên bảng (${show.length})</h2><table><tr><th>#</th><th>Tên</th><th>Điểm</th><th>Thời gian</th><th>Lúc</th><th></th></tr>`;
      show.forEach((o, i) => { h += `<tr><td>${i + 1}</td><td>${e(o.name)}${o.duo ? ' <small>(2 người)</small>' : ''}</td><td>${e(o.score)}</td><td>${tm(o.secs)}</td><td>${o.at ? e(new Date(o.at).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour12: false })) : ''}</td><td>${act(o.pid, 'hide', 'Ẩn')}</td></tr>`; });
      h += `</table><h2>Đã ẩn (${hid.length})</h2><table><tr><th>Tên</th><th>Điểm</th><th></th></tr>`;
      for (const o of hid) h += `<tr><td>${o.dropped ? '(đã bỏ khi chờ duyệt) ' : ''}${e(o.name)}</td><td>${e(o.score)}</td><td>${!o.dropped && o.score != null ? act(o.pid, 'unhide', 'Hiện lại') : ''}</td></tr>`;
      h += '</table>';
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.status(200).send(h);
    }
    if (req.method === 'GET') {
      const game = GAMES[q.game] ? q.game : 'mnat';
      const pid = /^[a-z0-9]{8,40}$/.test(q.pid || '') ? q.pid : null;
      return res.status(200).json({ ok: true, ...(await board(game, pid)) });
    }
    if (req.method !== 'POST') return res.status(405).json({ ok: false });

    const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const game = GAMES[b.game] ? b.game : null;
    const pid = /^[a-z0-9]{8,40}$/.test(b.pid || '') ? b.pid : null;
    if (!game || !pid) return res.status(400).json({ ok: false, error: 'bad_request' });

    const ip = clean((req.headers['x-forwarded-for'] || '').split(',')[0] || 'x', 60);
    const name = clean(b.name, 24);
    const email0 = clean(b.email, 254).toLowerCase();
    const email = email0 && okEmail(email0) ? email0 : '';
    const score = Math.round(Number(b.score));
    const secs = Math.round(Number(b.secs));
    const hasScore = Number.isFinite(score) && score >= 0 && score <= (MAXSCORE[game] || 110) && Number.isFinite(secs) && secs > 0;
    const out = await rpc('unr_lb_post', {
      p_game: game, p_pid: pid, p_name: name, p_email: email,
      p_score: hasScore ? score : 0, p_secs: hasScore ? secs : 0, p_duo: !!b.duo, p_ip: ip, p_has: hasScore,
      p_high: HIGHS[game] || 80, p_minsecs: MIN_SECS, p_iphours: IP_HOURS
    });
    if (out && out.rate_limited) return res.status(429).json({ ok: false, error: 'rate_limited' });
    return res.status(200).json({ ok: true, ...out });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ ok: false, error: 'server' });
  }
}
