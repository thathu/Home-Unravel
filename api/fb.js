// Đánh giá cuối game (sao, có giới thiệu cho bạn bè không, góp ý) — lưu vào Upstash Redis
// Dùng chung biến môi trường với api/lb.js: KV_REST_API_URL + KV_REST_API_TOKEN, LB_ADMIN_KEY
// Tải về: /api/fb?export=csv&key=LB_ADMIN_KEY            (mọi game)
//         /api/fb?export=csv&game=sahq&key=LB_ADMIN_KEY  (một game)

const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const GAMES = { mnat: 'Món nợ ân tình', sahq: 'Sau ánh hào quang' };
const RECS = { yes: 'Có', maybe: 'Có thể', no: 'Không' };
// Cảm nhận về game (chọn nhiều)
const FEEL = { hook: 'Cuốn quá', fun: 'Thú vị', easy: 'Dễ đoán', hard: 'Khó điên', long: 'Hơi dài', meh: 'Chưa hay lắm' };

async function redis(cmds) {
  const r = await fetch(URL_ + '/pipeline', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmds)
  });
  if (!r.ok) throw new Error('redis ' + r.status);
  const j = await r.json();
  return j.map(x => { if (x.error) throw new Error(x.error); return x.result; });
}

const clean = (s, n) => String(s || '').replace(/[\u0000-\u0009\u000b-\u001f<>]/g, '').trim().slice(0, n);

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!URL_ || !TOKEN) return res.status(503).json({ ok: false, error: 'not_configured' });
  try {
    const q = req.query || {};
    if (req.method === 'GET' && q.export === 'csv') {
      if (!process.env.LB_ADMIN_KEY || q.key !== process.env.LB_ADMIN_KEY) return res.status(401).send('Sai mật khẩu');
      const games = GAMES[q.game] ? [q.game] : Object.keys(GAMES);
      const all = await redis(games.map(g => ['HGETALL', 'fb:' + g]));
      const f = v => { let t = String(v ?? ''); if (/^[=+\-@\t\r]/.test(t)) t = "'" + t; return '"' + t.replace(/"/g, '""') + '"'; };
      let csv = '﻿game,sao,gioi_thieu,cam_nhan,gop_y,ket_thuc,diem,che_do,thoi_gian\n';
      games.forEach((g, gi) => {
        const arr = all[gi] || [];
        for (let i = 0; i < arr.length; i += 2) {
          let o = {}; try { o = JSON.parse(arr[i + 1]); } catch (e) {}
          csv += [f(GAMES[g]), f(o.stars), f(RECS[o.rec] || ''), f((o.feel || []).map(x => FEEL[x]).filter(Boolean).join(', ')), f(o.text), f(o.ending), f(o.score), f(o.mode), f(o.at)].join(',') + '\n';
        }
      });
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="unravel-feedback.csv"');
      return res.status(200).send(csv);
    }
    // Trang tổng hợp góp ý: /api/fb?admin=1&key=LB_ADMIN_KEY  (thêm &game=mnat để xem game khác)
    if (req.method === 'GET' && q.admin) {
      if (!process.env.LB_ADMIN_KEY || q.key !== process.env.LB_ADMIN_KEY) return res.status(401).send('Sai mật khẩu');
      const game = GAMES[q.game] ? q.game : 'sahq';
      const [arr] = await redis([['HGETALL', 'fb:' + game]]);
      const rows = [];
      for (let i = 0; i < (arr || []).length; i += 2) { try { rows.push(JSON.parse(arr[i + 1])); } catch (e) {} }
      rows.sort((a, b) => String(b.at).localeCompare(String(a.at)));
      const e = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
      const n = rows.length;
      const avg = n ? (rows.reduce((s, r) => s + (+r.stars || 0), 0) / n) : 0;
      const dist = [5, 4, 3, 2, 1].map(k => [k, rows.filter(r => +r.stars === k).length]);
      const recN = k => rows.filter(r => r.rec === k).length;
      const recAll = recN('yes') + recN('maybe') + recN('no');
      const pct = (x, t) => t ? Math.round(x * 100 / t) : 0;
      const ends = {}; rows.forEach(r => { const k = r.ending || '—'; ends[k] = (ends[k] || 0) + 1; });
      const EN = { good: 'Happy ending', mid: 'Sad ending', bad: 'Bad ending' };
      const bar = (label, v, t, color) => `<div class="br"><span>${label}</span><div><i style="width:${pct(v, t)}%;background:${color}"></i></div><b>${v}</b><em>${pct(v, t)}%</em></div>`;
      const k = encodeURIComponent(q.key);
      const withText = rows.filter(r => r.text);
      const fmtT = s => { try { return new Date(s).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }); } catch (x) { return s; } };
      const html = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Góp ý · ${e(GAMES[game])}</title>
<style>body{font:15px/1.5 system-ui,sans-serif;margin:0;background:#0c1517;color:#ebe6da}main{max-width:920px;margin:0 auto;padding:24px}h1{font-size:22px;margin:0 0 4px}h2{font-size:15px;letter-spacing:.08em;text-transform:uppercase;color:#e9b65c;margin:28px 0 10px}a{color:#e9b65c}.tabs a{margin-right:14px}.kp{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin-top:18px}.kp div{border:1px solid #253a3d;padding:12px 14px}.kp small{display:block;color:#9aa6a6;font-size:12px;text-transform:uppercase;letter-spacing:.08em}.kp b{font-size:28px}.br{display:grid;grid-template-columns:150px 1fr 40px 46px;gap:10px;align-items:center;margin:6px 0}.br div{height:12px;background:#16242a}.br i{display:block;height:100%}.br b{text-align:right}.br em{font-style:normal;color:#9aa6a6;text-align:right}.cm{border-top:1px solid #253a3d;padding:12px 0}.cm .m{color:#9aa6a6;font-size:13px}.cm .st{color:#e9b65c;letter-spacing:2px}.cm p{margin:6px 0 0;white-space:pre-wrap}select,button{font:inherit;padding:6px 10px;background:#081012;color:#ebe6da;border:1px solid #253a3d}</style>
<main><h1>Góp ý người chơi · ${e(GAMES[game])}</h1>
<p class="tabs">${Object.keys(GAMES).map(g => g === game ? `<b>${e(GAMES[g])}</b>` : `<a href="/api/fb?admin=1&game=${g}&key=${k}">${e(GAMES[g])}</a>`).join(' · ')} · <a href="/api/fb?export=csv&game=${game}&key=${k}">Tải CSV</a></p>
<div class="kp"><div><small>Lượt đánh giá</small><b>${n}</b></div><div><small>Điểm trung bình</small><b>${n ? avg.toFixed(1) : '–'}</b> / 5</div><div><small>Sẽ giới thiệu bạn bè</small><b>${pct(recN('yes'), recAll)}%</b></div><div><small>Có góp ý bằng chữ</small><b>${withText.length}</b></div></div>
<h2>Số sao</h2>${dist.map(([s, v]) => bar('★'.repeat(s), v, n, '#e9b65c')).join('')}
<h2>Giới thiệu cho bạn bè</h2>${bar('Có', recN('yes'), recAll, '#6fcf97')}${bar('Có thể', recN('maybe'), recAll, '#e9b65c')}${bar('Không', recN('no'), recAll, '#ff8f86')}
<h2>Cảm nhận về game</h2>${(() => { const fN = rows.filter(r => (r.feel || []).length).length; return fN ? Object.entries(FEEL).map(([x, lb]) => bar(e(lb), rows.filter(r => (r.feel || []).includes(x)).length, fN, ['easy', 'hard', 'long', 'meh'].includes(x) ? '#ff8f86' : '#6fcf97')).join('') + `<p style="color:#9aa6a6;font-size:13px">Tính trên ${fN} người có chọn; mỗi người chọn được nhiều ý.</p>` : '<p>Chưa có dữ liệu.</p>'; })()}
<h2>Kết thúc người chơi đạt được</h2>${Object.entries(ends).map(([x, v]) => bar(e(EN[x] || x), v, n, '#ff5fb0')).join('') || '<p>Chưa có dữ liệu.</p>'}
<h2>Góp ý bằng chữ (${withText.length})</h2>
<p><label>Lọc theo sao: <select onchange="document.querySelectorAll('.cm').forEach(c=>c.hidden=this.value&&c.dataset.s!==this.value)"><option value="">Tất cả</option>${[5, 4, 3, 2, 1].map(s => `<option value="${s}">${s} sao</option>`).join('')}</select></label></p>
${withText.map(r => `<div class="cm" data-s="${+r.stars}"><div class="m"><span class="st">${'★'.repeat(+r.stars || 0)}</span> · ${e({ yes: 'Sẽ giới thiệu', maybe: 'Có thể giới thiệu', no: 'Không giới thiệu' }[r.rec] || '')} · ${e(EN[r.ending] || r.ending || '')}${(r.feel || []).length ? ' · ' + e(r.feel.map(x => FEEL[x]).filter(Boolean).join(', ')) : ''} · ${e(r.score)} điểm · ${e(fmtT(r.at))}</div><p>${e(r.text)}</p></div>`).join('') || '<p>Chưa có góp ý nào.</p>'}
</main>`;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.status(200).send(html);
    }
    if (req.method !== 'POST') return res.status(405).json({ ok: false });

    const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const game = GAMES[b.game] ? b.game : null;
    const pid = /^[a-z0-9]{8,40}$/.test(b.pid || '') ? b.pid : null;
    const stars = Math.round(Number(b.stars));
    if (!game || !pid || !(stars >= 1 && stars <= 5)) return res.status(400).json({ ok: false, error: 'bad_request' });

    // giới hạn: 20 lần gửi / giờ / địa chỉ IP
    const ip = clean((req.headers['x-forwarded-for'] || '').split(',')[0] || 'x', 60);
    const [n] = await redis([['INCR', 'rlfb:' + ip], ['EXPIRE', 'rlfb:' + ip, '3600', 'NX']]);
    if (n > 20) return res.status(429).json({ ok: false, error: 'rate_limited' });

    const rec = RECS[b.rec] ? b.rec : '';
    const feel = Array.isArray(b.feel) ? [...new Set(b.feel.filter(x => FEEL[x]))].slice(0, 6) : [];
    const o = {
      stars, rec, feel,
      text: clean(b.text, 1000),
      ending: clean(b.ending, 12),
      score: Number.isFinite(+b.score) ? Math.round(+b.score) : '',
      mode: clean(b.mode, 8),
      at: new Date().toISOString()
    };
    // mỗi người chơi một bản ghi; gửi lại thì ghi đè bản cũ
    await redis([['HSET', 'fb:' + game, pid, JSON.stringify(o)]]);
    return res.status(200).json({ ok: true });
  } catch (e) {
    return res.status(500).json({ ok: false, error: 'server' });
  }
}
