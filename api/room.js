// Phòng chơi 2 người: chia sẻ trạng thái hiện tại, các mốc vừa đạt và kết thúc chung giữa Trợ lý và Thám tử.
// Dùng chung Supabase với api/lb.js. Phòng không hoạt động quá 24 giờ thì tự xoá.
// POST { room, role, st:{part,step,name}, ev:[{k,t}], since, ending? }
//  -> { ok, mem:{tl,tt}, ev:[{role,k,t,at}], n, ending, t0, now }

const SB = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const SK = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

async function rpc(fn, args) {
  const r = await fetch(SB + '/rest/v1/rpc/' + fn, {
    method: 'POST',
    headers: { apikey: SK, Authorization: 'Bearer ' + SK, 'Content-Type': 'application/json' },
    body: JSON.stringify(args)
  });
  const t = await r.text();
  if (!r.ok) throw new Error('supabase ' + r.status + ' ' + t.slice(0, 300));
  return t ? JSON.parse(t) : null;
}
const clean = (s, n) => String(s || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n);

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!SB || !SK) return res.status(503).json({ ok: false, error: 'not_configured' });
  if (req.method !== 'POST') return res.status(405).json({ ok: false });
  try {
    const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const room = /^[a-z0-9]{6}$/.test(b.room || '') ? b.room : null;
    const role = b.role === 'tl' || b.role === 'tt' ? b.role : null;
    if (!room || !role) return res.status(400).json({ ok: false, error: 'bad_request' });

    const ip = clean((req.headers['x-forwarded-for'] || '').split(',')[0] || 'x', 60);
    const now = Date.now();
    const st = b.st || {};
    const me = { part: Math.max(0, Math.min(9, +st.part || 0)), step: clean(st.step, 80), ch1: clean(st.ch1, 8), ch2: clean(st.ch2, 8), pend: clean(st.pend, 4), sug1: clean(st.sug1, 8), sug2: clean(st.sug2, 8), ch3: clean(st.ch3, 8), sug3: clean(st.sug3, 8), at: now };
    const evs = (Array.isArray(b.ev) ? b.ev : []).slice(0, 20)
      .map(e => ({ role, k: clean(e && e.k, 24), t: clean(e && e.t, 140), at: now }));
    let ending = null;
    if (b.ending && typeof b.ending === 'object' && ['good', 'mid', 'bad'].includes(b.ending.e)) {
      const en = b.ending;
      ending = { e: en.e, by: role, ch1: clean(en.ch1, 8), ch2: clean(en.ch2, 8), bribe: clean(en.bribe, 8), signedHN: !!en.signedHN, at: now };
    }
    const since = Math.max(0, Math.floor(+b.since || 0));
    // t0: lúc người đầu tiên vào phòng, dùng để tính thời gian phá án chung cho cả đội
    const out = await rpc('unr_room', { p_room: room, p_role: role, p_me: me, p_evs: evs, p_ending: ending, p_since: since, p_now: now, p_ip: ip });
    if (out && out.rate_limited) return res.status(429).json({ ok: false, error: 'rate_limited' });
    return res.status(200).json({
      ok: true,
      mem: { tl: (out.mem && out.mem.tl) || null, tt: (out.mem && out.mem.tt) || null },
      ev: out.ev || [],
      n: out.n || 0,
      ending: out.ending || null,
      t0: +out.t0 || now,
      now
    });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ ok: false, error: 'server' });
  }
}
