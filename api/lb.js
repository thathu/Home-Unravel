// Bảng xếp hạng + danh sách email nhận tin (Upstash Redis qua Vercel Storage)
// Biến môi trường (Vercel tự thêm khi kết nối Upstash): KV_REST_API_URL + KV_REST_API_TOKEN
// (hoặc UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN). LB_ADMIN_KEY: mật khẩu tải danh sách email.

const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const GAMES = { mnat: 'Món nợ ân tình', sahq: 'Sau ánh hào quang' };
const MAXSCORE = { mnat: 110, sahq: 150 }; // điểm tối đa hợp lệ của từng game
const MAXSEC = 9999999;
const HIGHS = { mnat: 80, sahq: 110 }; // từ mức điểm này trở lên mới áp các lớp chống gian lận
const MIN_SECS = 240;     // điểm cao mà phá án dưới 4 phút: giữ lại chờ duyệt
const IP_HOURS = 24;      // mỗi mạng (IP) chỉ ghi 1 kết quả điểm cao / 24 giờ

async function redis(cmds) {
  const r = await fetch(URL_ + '/pipeline', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmds)
  });
  if (!r.ok) throw new Error('redis ' + r.status);
  const j = await r.json();
  return j.map(x => {
    if (x.error) throw new Error(x.error);
    return x.result;
  });
}

const clean = (s, n) => String(s || '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);
const okEmail = e => /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/.test(e);
// điểm cao xếp trên; bằng điểm thì ai chơi nhanh hơn xếp trên
const comp = (score, secs) => score * 1e7 + (MAXSEC - Math.min(MAXSEC, Math.max(0, secs | 0)));

async function board(game, pid) {
  const key = 'lb:' + game;
  const [top, total] = await redis([['ZREVRANGE', key, '0', '9'], ['ZCARD', key]]);
  const ids = top || [];
  const cmds = ids.map(id => ['HGETALL', 'p:' + game + ':' + id]);
  let me = null;
  if (pid) cmds.push(['ZREVRANK', key, pid], ['HGETALL', 'p:' + game + ':' + pid]);
  const res = cmds.length ? await redis(cmds) : [];
  const obj = a => { const o = {}; if (Array.isArray(a)) for (let i = 0; i < a.length; i += 2) o[a[i]] = a[i + 1]; return o; };
  const rows = ids.map((id, i) => {
    const o = obj(res[i]);
    return { rank: i + 1, name: o.name || 'Ẩn danh', score: +o.score || 0, secs: +o.secs || 0, duo: o.duo === '1', me: id === pid };
  });
  if (pid) {
    const rk = res[ids.length];
    const o = obj(res[ids.length + 1]);
    if (rk !== null && rk !== undefined) me = { rank: rk + 1, name: o.name, score: +o.score || 0, secs: +o.secs || 0, duo: o.duo === '1' };
  }
  return { game, total: total || 0, top: rows, me };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!URL_ || !TOKEN) return res.status(503).json({ ok: false, error: 'not_configured' });
  try {
    const q = req.query || {};
    // Tải danh sách email: /api/lb?export=emails&key=MẬT_KHẨU
    if (req.method === 'GET' && q.export === 'emails') {
      if (!process.env.LB_ADMIN_KEY || q.key !== process.env.LB_ADMIN_KEY) return res.status(401).send('Sai mật khẩu');
      const [all] = await redis([['HGETALL', 'emails']]);
      let csv = '﻿email,ten,game,thoi_gian\n';
      for (let i = 0; i < (all || []).length; i += 2) {
        let o = {}; try { o = JSON.parse(all[i + 1]); } catch (e) {}
        const f = v => { let t = String(v || ''); if (/^[=+\-@\t\r]/.test(t)) t = "'" + t; return '"' + t.replace(/"/g, '""') + '"'; };
        csv += [f(all[i]), f(o.name), f(o.game), f(o.at)].join(',') + '\n';
      }
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="unravel-emails.csv"');
      return res.status(200).send(csv);
    }
    // Trang quản lý: /api/lb?admin=1&key=MẬT_KHẨU
    if (q.admin) {
      if (!process.env.LB_ADMIN_KEY || q.key !== process.env.LB_ADMIN_KEY) return res.status(401).send('Sai mật khẩu');
      const game = GAMES[q.game] ? q.game : 'mnat';
      const key = 'lb:' + game;
      if (req.method === 'POST') {
        const b = typeof req.body === 'string' ? Object.fromEntries(new URLSearchParams(req.body)) : (req.body || {});
        const pid = /^[a-z0-9]{8,40}$/.test(b.pid || '') ? b.pid : null;
        if (pid && b.act === 'hide') {
          const [o] = await redis([['HGETALL', 'p:' + game + ':' + pid]]);
          await redis([['ZREM', key, pid], ['HSET', 'hidden:' + game, pid, JSON.stringify({ data: o, at: new Date().toISOString() })]]);
        } else if (pid && b.act === 'approve') {
          const [raw] = await redis([['HGET', 'held:' + game, pid]]);
          if (raw) {
            const o = JSON.parse(raw);
            await redis([['ZADD', key, String(comp(o.score, o.secs)), pid], ['HSET', 'p:' + game + ':' + pid, 'name', o.name, 'score', String(o.score), 'secs', String(o.secs), 'at', o.at, 'ip', o.ip || '', 'duo', o.duo ? '1' : '0'], ['HDEL', 'held:' + game, pid]]);
          }
        } else if (pid && b.act === 'drop') {
          await redis([['HDEL', 'held:' + game, pid], ['HSET', 'hidden:' + game, pid, JSON.stringify({ at: new Date().toISOString() })]]);
        } else if (pid && b.act === 'unhide') {
          const [raw] = await redis([['HGET', 'hidden:' + game, pid]]);
          let o = {}; try { o = JSON.parse(raw).data || []; } catch (e) {}
          const m = {}; if (Array.isArray(o)) for (let i = 0; i < o.length; i += 2) m[o[i]] = o[i + 1];
          const cmds = [['HDEL', 'hidden:' + game, pid]];
          if (m.score) cmds.push(['ZADD', key, String(comp(+m.score, +m.secs)), pid]);
          await redis(cmds);
        }
        res.setHeader('Location', '/api/lb?admin=1&game=' + game + '&key=' + encodeURIComponent(q.key));
        return res.status(303).send('');
      }
      const [ids, heldAll, hidAll] = await redis([['ZREVRANGE', key, '0', '-1'], ['HGETALL', 'held:' + game], ['HGETALL', 'hidden:' + game]]);
      const infos = ids.length ? await redis(ids.map(id => ['HGETALL', 'p:' + game + ':' + id])) : [];
      const obj = a => { const o = {}; if (Array.isArray(a)) for (let i = 0; i < a.length; i += 2) o[a[i]] = a[i + 1]; return o; };
      const e = t => String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
      const tm = s => { s = +s || 0; return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
      const act = (pid, a, label) => `<form method="post" action="/api/lb?admin=1&game=${game}&key=${encodeURIComponent(q.key)}"><input type="hidden" name="pid" value="${pid}"><input type="hidden" name="act" value="${a}"><button>${label}</button></form>`;
      let h = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Quản lý bảng xếp hạng</title><style>body{font:15px system-ui,sans-serif;margin:24px;background:#0c1517;color:#ebe6da}h1{font-size:22px}h2{font-size:17px;margin-top:28px;color:#e9b65c}table{border-collapse:collapse;width:100%;max-width:900px}td,th{padding:7px 8px;border-bottom:1px solid #253a3d;text-align:left}button{padding:6px 12px;cursor:pointer}a{color:#e9b65c}</style><h1>Bảng xếp hạng · ${e(GAMES[game])}</h1><p>${Object.keys(GAMES).map(g => `<a href="/api/lb?admin=1&game=${g}&key=${encodeURIComponent(q.key)}">${e(GAMES[g])}</a>`).join(' · ')}</p>`;
      const held = obj(heldAll);
      h += `<h2>Chờ duyệt (${Object.keys(held).length})</h2><table><tr><th>Tên</th><th>Điểm</th><th>Thời gian</th><th>Lý do</th><th></th><th></th></tr>`;
      for (const [pid, raw] of Object.entries(held)) { let o = {}; try { o = JSON.parse(raw); } catch (x) {} h += `<tr><td>${e(o.name)}</td><td>${e(o.score)}</td><td>${tm(o.secs)}</td><td>${e(o.reason)}</td><td>${act(pid, 'approve', 'Duyệt')}</td><td>${act(pid, 'drop', 'Bỏ')}</td></tr>`; }
      h += `</table><h2>Đang hiện trên bảng (${ids.length})</h2><table><tr><th>#</th><th>Tên</th><th>Điểm</th><th>Thời gian</th><th>Lúc</th><th></th></tr>`;
      ids.forEach((pid, i) => { const o = obj(infos[i]); h += `<tr><td>${i + 1}</td><td>${e(o.name)}${o.duo === '1' ? ' <small>(2 người)</small>' : ''}</td><td>${e(o.score)}</td><td>${tm(o.secs)}</td><td>${o.at ? e(new Date(o.at).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour12: false })) : ''}</td><td>${act(pid, 'hide', 'Ẩn')}</td></tr>`; });
      const hid = obj(hidAll);
      h += `</table><h2>Đã ẩn (${Object.keys(hid).length})</h2><table><tr><th>Tên</th><th>Điểm</th><th></th></tr>`;
      for (const [pid, raw] of Object.entries(hid)) { let o = {}; try { o = obj(JSON.parse(raw).data); } catch (x) {} h += `<tr><td>${e(o.name || '(đã bỏ khi chờ duyệt)')}</td><td>${e(o.score)}</td><td>${o.score ? act(pid, 'unhide', 'Hiện lại') : ''}</td></tr>`; }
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

    // giới hạn: 30 lần gửi / giờ / địa chỉ IP
    const ip = clean((req.headers['x-forwarded-for'] || '').split(',')[0] || 'x', 60);
    const [n] = await redis([['INCR', 'rl:' + ip], ['EXPIRE', 'rl:' + ip, '3600', 'NX']]);
    if (n > 30) return res.status(429).json({ ok: false, error: 'rate_limited' });

    const name = clean(b.name, 24);
    const email = clean(b.email, 254).toLowerCase();
    const at = new Date().toISOString();
    const cmds = [];
    if (email && okEmail(email)) cmds.push(['HSET', 'emails', email, JSON.stringify({ name, game, at })]);

    const score = Math.round(Number(b.score));
    const secs = Math.round(Number(b.secs));
    const duo = b.duo ? 1 : 0; // chơi 2 người: hiện nhãn trên bảng xếp hạng
    const hasScore = Number.isFinite(score) && score >= 0 && score <= (MAXSCORE[game] || 110) && Number.isFinite(secs) && secs > 0;
    let held = false;
    if (hasScore && name.length >= 2) {
      const key = 'lb:' + game, pk = 'p:' + game + ':' + pid;
      const [cur, isHidden, isHeld] = await redis([['ZSCORE', key, pid], ['HEXISTS', 'hidden:' + game, pid], ['HEXISTS', 'held:' + game, pid]]);
      // chỉ tính lượt phá án đầu tiên: đã có kết quả (hoặc đã bị ẩn / đang chờ duyệt) thì không ghi đè, chỉ cập nhật tên
      if (cur === null && !isHidden && !isHeld) {
        let reason = '';
        if (score >= (HIGHS[game] || 80) && secs < MIN_SECS) reason = 'nhanh bất thường';
        if (!reason && score >= (HIGHS[game] || 80)) {
          const [setOk] = await redis([['SET', 'ipb:' + game + ':' + ip, pid, 'NX', 'EX', String(IP_HOURS * 3600)]]);
          if (setOk !== 'OK') reason = 'trùng mạng trong 24 giờ';
        }
        if (reason) {
          held = true;
          cmds.push(['HSET', 'held:' + game, pid, JSON.stringify({ name, score, secs, ip, at, reason, duo })]);
        } else {
          cmds.push(['ZADD', key, String(comp(score, secs)), pid], ['HSET', pk, 'name', name, 'score', String(score), 'secs', String(secs), 'at', at, 'ip', ip, 'duo', String(duo)]);
        }
      } else if (cur !== null) {
        cmds.push(['HSET', pk, 'name', name]);
      }
    }
    if (cmds.length) await redis(cmds);
    return res.status(200).json({ ok: true, held, ...(await board(game, pid)) });
  } catch (e) {
    return res.status(500).json({ ok: false, error: 'server' });
  }
}
