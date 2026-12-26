// Chép dữ liệu cũ từ Upstash sang Supabase (chạy một lần, khi Upstash đã mở lại).
// Mở: /api/migrate?key=LB_ADMIN_KEY            -> chép thật
//     /api/migrate?key=LB_ADMIN_KEY&dry=1      -> chỉ đếm, chưa chép
// Chạy lại nhiều lần cũng không sao: không tạo bản trùng.
// Cần cả biến Upstash cũ (KV_REST_API_URL + KV_REST_API_TOKEN) lẫn biến Supabase mới.
// Chép xong có thể xoá file này và các biến Upstash.

const UP = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const UT = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const SB = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const SK = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
const GAMES = ['mnat', 'sahq'];
const OLD = '2026-12-01T00:00:00.000Z'; // dùng khi bản ghi cũ không có thời gian

async function redis(cmds) {
  if (!cmds.length) return [];
  const r = await fetch(UP + '/pipeline', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + UT, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmds)
  });
  if (!r.ok) throw new Error('Upstash trả lỗi ' + r.status + ': ' + (await r.text()).slice(0, 200));
  return (await r.json()).map(x => { if (x.error) throw new Error('Upstash: ' + x.error); return x.result; });
}
async function upsert(table, rows, mode) {
  for (let i = 0; i < rows.length; i += 500) {
    const r = await fetch(SB + '/rest/v1/' + table, {
      method: 'POST',
      headers: { apikey: SK, Authorization: 'Bearer ' + SK, 'Content-Type': 'application/json', Prefer: 'resolution=' + mode + ',return=minimal' },
      body: JSON.stringify(rows.slice(i, i + 500))
    });
    if (!r.ok) throw new Error('Supabase (' + table + ') trả lỗi ' + r.status + ': ' + (await r.text()).slice(0, 300));
  }
}
const obj = a => { const o = {}; if (Array.isArray(a)) for (let i = 0; i < a.length; i += 2) o[a[i]] = a[i + 1]; return o; };
const json = s => { try { return JSON.parse(s); } catch (e) { return null; } };
const num = v => (v === undefined || v === null || v === '' || !Number.isFinite(+v)) ? null : Math.round(+v);
const iso = v => { const d = new Date(v); return isNaN(d) ? OLD : d.toISOString(); };
const lbRow = (game, pid, o, extra) => ({
  game, pid, name: o.name || null, score: num(o.score), secs: num(o.secs), at: iso(o.at), ip: o.ip || null,
  duo: o.duo === true || o.duo === 1 || o.duo === '1', status: 'show', reason: null, dropped: false, hidden_at: null, ...extra
});

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const q = req.query || {};
  if (!process.env.LB_ADMIN_KEY || q.key !== process.env.LB_ADMIN_KEY) return res.status(401).send('Sai mật khẩu');
  const page = (title, body) => res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8').send(
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>body{font:16px/1.6 system-ui,sans-serif;margin:24px;background:#0c1517;color:#ebe6da;max-width:720px}h1{font-size:22px}li{margin:4px 0}.err{color:#ff8f86}a{color:#e9b65c}</style><h1>${title}</h1>${body}`);
  if (!UP || !UT) return page('Chưa có biến Upstash', '<p class="err">Không thấy KV_REST_API_URL / KV_REST_API_TOKEN trên Vercel, nên không đọc được dữ liệu cũ.</p>');
  if (!SB || !SK) return page('Chưa có biến Supabase', '<p class="err">Không thấy SUPABASE_URL / SUPABASE_SECRET_KEY trên Vercel.</p>');
  try {
    const lb = [], fb = [], em = [], count = {};
    for (const g of GAMES) {
      const [ids, heldAll, hidAll, fbAll] = await redis([['ZRANGE', 'lb:' + g, '0', '-1'], ['HGETALL', 'held:' + g], ['HGETALL', 'hidden:' + g], ['HGETALL', 'fb:' + g]]);
      const infos = await redis((ids || []).map(id => ['HGETALL', 'p:' + g + ':' + id]));
      (ids || []).forEach((pid, i) => lb.push(lbRow(g, pid, obj(infos[i]))));
      const held = obj(heldAll);
      for (const [pid, raw] of Object.entries(held)) { const o = json(raw) || {}; lb.push(lbRow(g, pid, o, { status: 'held', reason: o.reason || null })); }
      const hid = obj(hidAll);
      for (const [pid, raw] of Object.entries(hid)) {
        const w = json(raw) || {};
        const o = obj(w.data);
        const dropped = !o.score && !o.name;
        lb.push(lbRow(g, pid, o, { status: 'hidden', dropped, hidden_at: iso(w.at) }));
      }
      const fbo = obj(fbAll);
      for (const [pid, raw] of Object.entries(fbo)) { const o = json(raw); if (o) fb.push({ game: g, pid, data: o, at: iso(o.at) }); }
      count[g] = { show: (ids || []).length, held: Object.keys(held).length, hidden: Object.keys(hid).length, fb: Object.keys(fbo).length };
    }
    const [emAll] = await redis([['HGETALL', 'emails']]);
    for (const [email, raw] of Object.entries(obj(emAll))) { const o = json(raw) || {}; em.push({ email, name: o.name || null, game: o.game || null, at: iso(o.at) }); }

    const list = `<ul>${GAMES.map(g => `<li><b>${g === 'mnat' ? 'Món nợ ân tình' : 'Sau ánh hào quang'}</b>: ${count[g].show} người trên bảng, ${count[g].held} chờ duyệt, ${count[g].hidden} đã ẩn, ${count[g].fb} góp ý</li>`).join('')}<li><b>Email nhận tin</b>: ${em.length}</li></ul>`;
    if (q.dry) return page('Dữ liệu cũ tìm thấy (chưa chép)', list + `<p><a href="/api/migrate?key=${encodeURIComponent(q.key)}">Chép sang Supabase ngay</a></p>`);

    // Bảng xếp hạng: kết quả cũ là lượt chơi đầu tiên nên được giữ (ghi đè lên bản mới nếu trùng người)
    await upsert('lb', lb, 'merge-duplicates');
    // Email và góp ý: nếu người đó đã gửi bản mới trên Supabase thì giữ bản mới
    await upsert('emails', em, 'ignore-duplicates');
    await upsert('feedback', fb, 'ignore-duplicates');
    return page('Đã chép xong dữ liệu cũ sang Supabase', list + '<p>Mở trang chủ để xem bảng xếp hạng. Có thể chạy lại trang này bất cứ lúc nào, sẽ không tạo bản trùng.</p>');
  } catch (e) {
    console.error(e);
    const msg = String(e.message || e);
    const hint = /limit|exceeded|quota/i.test(msg) ? '<p>Upstash vẫn đang hết hạn mức tháng này. Đợi sang tháng rồi mở lại trang này nhé.</p>' : '';
    return page('Chưa chép được', `<p class="err">${msg.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))}</p>${hint}`);
  }
}
