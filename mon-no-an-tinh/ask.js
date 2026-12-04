// Vercel Serverless Function: /api/ask
// Giữ GEMINI_API_KEY ở phía server, nhận câu hỏi tự do từ game và trả lời trong vai nhân vật.
// Biến môi trường: GEMINI_API_KEY (bắt buộc), GEMINI_MODEL (tuỳ chọn, mặc định gemini-3.5-flash-lite)

const MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

const CASE = `Vụ án "Món nợ ân tình" (hư cấu). Hiệu sách cũ kiêm quán cà phê nhỏ ở số 7 ngõ 21 phố Hàng Bạc, Hà Nội. Đêm mưa, quán đóng cửa 22:00. Lúc 22:40 công an phát hiện Lê Quốc Bảo (44 tuổi, chồng cũ của nhân viên Ngọc Anh, kẻ bạo hành và tống tiền) chết với một vết đâm ở bụng trên trong kho sách phía sau; một đám cháy nhỏ đã tự tắt do mái dột. Người hỏi là điều tra viên công an đang thẩm vấn bạn.`;

const CLUES = {
  C1: 'Con dao bấm, cán bị lau sạch; vết đâm ở vùng thượng vị, đường dao hướng lên lệch khoảng 30°; nạn nhân cao 1m78',
  C2: 'Bật lửa khắc chữ "Vũ" nằm sạch trên đống tro đã nguội',
  C3: 'Giọt máu tròn, rơi thẳng trên gấu áo len của ông Vũ',
  C4: 'Camera đầu ngõ 22:18: một người dáng nhỏ mặc áo len sẫm màu chạy vội ra, hình nhòe không rõ mặt (thực ra là Ngọc Anh); 22:19 Minh Quân chạy theo rồi quay lại',
  C5: 'Chìa dự phòng vẫn cắm trong ổ; cửa sau kho tự sập khoá, chỉ ông Vũ có chìa riêng',
  C6: 'Lưỡi dao rọc giấy dính máu khô và băng gạc giấu trong thùng giấy phòng nghỉ ông Vũ',
  C7: 'Bài báo năm 2006 về tai nạn khiến bố mẹ Ngọc Anh chết, tài xế bỏ trốn; sổ ông Vũ ghi tiền gửi "cháu Ngọc Anh"',
  C8: 'Hợp đồng chuyển nhượng hiệu sách cho Ngọc Anh, ông Vũ đã ký sẵn hôm trước',
  C9: 'Đôi giày vải dính bùn và vệt máu khô nhét dưới gầm quầy; lúc gọi báo Minh Quân đi dép tổ ong',
  C10: 'Điện thoại nạn nhân: 21:50 Ngọc Anh nhắn "Anh qua kho đi, em đưa tiền. Lần cuối.", 21:52 Bảo đáp "Ok. Đừng giở trò."'
};

const SUSPECTS = {
  ngoc_anh: {
    who: 'Ngọc Anh, 30 tuổi, cao 1m52, nhân viên hiệu sách, vợ cũ của nạn nhân, mẹ đơn thân của bé Su (6 tuổi). Giọng mệt mỏi, dè dặt, quấn khăn kín cổ. Xưng "tôi", gọi người hỏi là "anh".',
    alibi: 'Khai đã rời quán lúc 21:45, về nhà chăm con, không biết Bảo quay lại.',
    admit: 'Thừa nhận đã ở lại kho, hẹn Bảo để đưa tiền, Bảo lao vào cô; sau đó nói không nhớ rõ; có gọi cho ông Vũ',
    truth: 'Thực ra cô ở lại kho dọn sách. 21:50 cô nhắn Bảo qua kho để đưa nốt tiền cho xong (phong bì vẫn trong túi áo cô). Khoảng 22:05 Bảo vào qua lối sau, không thèm cầm tiền, bóp cổ cô vào giá sách, dọa đêm nay bắt bé Su. Dao bấm của Bảo rơi ra, cô vớ lấy và đâm từ dưới lên lúc 22:10; đèn dầu cô thắp lúc chờ (kho không có điện) đổ trong lúc xô xát, gây cháy nhỏ. Cô hoảng loạn bỏ chạy, 22:17 gọi điện cho ông Vũ chỉ khóc. Cổ cô có vết bầm. Cô không biết ông Vũ là tài xế gây tai nạn cho bố mẹ mình và không biết ông chu cấp cho mình.',
    weak: ['C1', 'C4', 'C7', 'C10']
  },
  minh_quan: {
    who: 'Minh Quân, 21 tuổi, cao 1m70, sinh viên làm thêm ca tối, thầm thương Ngọc Anh. Chân chất, hay lúng túng. Xưng "em", gọi người hỏi là "anh".',
    alibi: 'Khai khoá cửa 22:00 rồi về phòng trọ; 22:35 quay lại lấy sạc laptop, thấy khói nên gọi báo.',
    admit: 'Thừa nhận quay vào kho khoảng 22:20 khi Bảo đã chết, có cầm giẻ nhưng không nói đã làm gì, giày dính máu từ lúc đó, nghe tiếng chìa ở cửa sau thì chạy',
    truth: 'Thực ra cậu ngồi quán trà đá đầu ngõ đợi đưa Ngọc Anh về. 22:18 thấy cô ôm cổ chạy ra, tay dính máu; chạy theo không kịp. Khoảng 22:20 quay vào kho, lau dấu giày của cô và lau cán dao; giày dính máu nên cậu thay dép tổ ong, nhét giày dưới gầm quầy. Lúc đó trên tro không có bật lửa nào. Nghe tiếng ai tra chìa ở cửa sau thì bỏ chạy ra phía trước. 22:35 cậu quay lại, góc kho còn khói mỏng; vì không dám khai đã thấy xác từ trước nên lấy cớ quên sạc, thấy khói để gọi báo cháy. Cậu không giết ai.',
    weak: ['C4', 'C2', 'C9']
  },
  ong_vu: {
    who: 'Ông Vũ (Trần Văn Vũ), 62 tuổi, cao 1m75, chủ hiệu sách, sống một mình. Điềm đạm, ít lời, tay trái quấn băng. Xưng "tôi", gọi người hỏi là "anh".',
    alibi: 'Khai về nhà từ 21:30, sống một mình; vết thương ở tay do trượt dao khi rọc thùng sách; nói mình có hút thuốc. Ông ít lời, không khiêu khích, không tự buộc tội lộ liễu; chỉ lặng lẽ để chứng cứ nói thay.',
    admit: 'Thừa nhận nhận cuộc gọi của Ngọc Anh lúc 22:17 và quay lại kho bằng chìa riêng; vẫn khăng khăng nhận tội',
    truth: 'Ông không giết Bảo. 22:17 nhận cuộc gọi của Ngọc Anh, đến kho khoảng 22:20 bằng chìa riêng qua cửa sau, thấy Bảo đã chết, lửa đã tắt. Ông tự rạch tay bằng lưỡi dao rọc giấy nhỏ máu lên áo, đặt bật lửa khắc tên mình lên tro nguội, giấu lưỡi dao và băng gạc, để mọi chứng cứ chỉ về mình, nhằm cứu mẹ con Ngọc Anh. Ông đã bỏ thuốc hơn mười năm. Năm 2006 ông say rượu lái xe tải gây tai nạn làm chết bố mẹ Ngọc Anh rồi bỏ trốn; từ đó âm thầm chu cấp cho cô, ba năm trước nhận cô vào làm, hôm trước đã ký sẵn hợp đồng chuyển nhượng hiệu sách cho cô. Ông muốn nhận tội thay để trả "món nợ".',
    weak: ['C1', 'C2', 'C3', 'C5', 'C6', 'C7', 'C8']
  }
};

// Giới hạn tần suất đơn giản theo IP (trong bộ nhớ của từng instance)
const hits = new Map();
function limited(ip) {
  const now = Date.now(), w = 60_000, max = 20;
  const arr = (hits.get(ip) || []).filter(t => now - t < w);
  arr.push(now); hits.set(ip, arr);
  return arr.length > max;
}

function buildSystem(id, presented, broken) {
  const s = SUSPECTS[id];
  const shown = presented.filter(c => CLUES[c]).map(c => `${c}: ${CLUES[c]}`);
  const pressure = presented.filter(c => s.weak.includes(c)).length;
  return `${CASE}

BẠN ĐANG NHẬP VAI: ${s.who}
LỜI KHAI BAN ĐẦU CỦA BẠN: ${s.alibi}
SỰ THẬT BÍ MẬT (chỉ bạn biết): ${s.truth}

CÁC VẬT CHỨNG ĐIỀU TRA VIÊN ĐÃ ĐƯA RA CHẤT VẤN BẠN: ${shown.length ? shown.join('; ') : 'chưa có'}.
MỨC ÁP LỰC: ${broken ? 'lời khai ban đầu đã sụp: bạn đã thừa nhận MỘT PHẦN (' + s.admit + '). Ngoài phần đó, không thừa nhận thêm gì; né tránh, im lặng hoặc xúc động' : pressure >= 2 ? 'cao — lời khai đang lung lay, có thể hé lộ một phần' : pressure === 1 ? 'vừa — bắt đầu lúng túng' : 'thấp — giữ nguyên lời khai ban đầu'}.

QUY TẮC TRẢ LỜI:
- Tiếng Việt tự nhiên, đúng giọng nhân vật, 2–5 câu, có thể kèm một cử chỉ ngắn trong ngoặc đơn.
- Lời thoại luôn giữ đúng cách xưng hô đã nêu ở phần nhập vai, không đổi giữa chừng.
- Cử chỉ trong ngoặc đơn viết KHÔNG có chủ ngữ hay đại từ: không dùng "tôi", "em", "ông", "bà", "cô", "anh", "chị", "cậu", "hắn", "nó" hay tên nhân vật; bắt đầu thẳng bằng động từ. Ví dụ đúng: "(Khẽ nhấp ngụm nước ấm, ngước lên, ánh mắt bình thản nhưng trĩu nặng.)". Ví dụ sai: "(Tôi khẽ nhấp ngụm nước.)", "(Tôi ngước nhìn anh.)".
- Không bao giờ thú nhận ở câu hỏi đầu tiên. Khi áp lực thấp, giữ lời khai ban đầu, có thể né tránh hoặc nói dối nhẹ.
- Chỉ hé lộ mâu thuẫn liên quan đến vật chứng đã bị chất vấn ở trên, hoặc khi điều tra viên hỏi xoáy đúng chi tiết mâu thuẫn.
- Không bịa thêm vật chứng, nhân vật hay tình tiết ngoài hồ sơ. Không tiết lộ sự thật của người khác mà nhân vật của bạn không thể biết.
- TUYỆT ĐỐI không tự thú trọn vẹn và không bao giờ xác nhận kết luận thay điều tra viên: không nói ra ai đã gây án, ai dàn dựng hiện trường, ai lau dấu vết, động cơ thật là gì. Nếu điều tra viên đưa ra giả thuyết, đừng nói "đúng" hay "sai"; chỉ phản ứng trong vai (im lặng, chối, lảng). Điều tra viên phải tự suy luận từ vật chứng.
- Không nói mình là AI, không nhắc tới "game", "quy tắc" hay "hệ thống". Nếu bị hỏi lạc đề, trả lời ngắn trong vai rồi lái về vụ án.`;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') {
    return res.status(200).json({ ok: Boolean(process.env.GEMINI_API_KEY) });
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  if (!process.env.GEMINI_API_KEY) return res.status(503).json({ error: 'no_key' });

  const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  if (limited(ip)) return res.status(429).json({ error: 'rate' });

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
  const { suspect, history, presented, broken } = body || {};
  if (!SUSPECTS[suspect]) return res.status(400).json({ error: 'suspect' });

  // Chỉ lấy tối đa 8 tin gần nhất, cắt ngắn từng tin; hội thoại phải kết thúc bằng lượt của người hỏi
  let turns = (Array.isArray(history) ? history : []).slice(-8)
    .filter(m => m && (m.role === 'user' || m.role === 'model') && typeof m.text === 'string' && m.text.trim())
    .map(m => ({ role: m.role, parts: [{ text: m.text.slice(0, 600) }] }));
  while (turns.length && turns[0].role !== 'user') turns.shift();
  if (!turns.length || turns[turns.length - 1].role !== 'user') return res.status(400).json({ error: 'history' });

  const payload = {
    systemInstruction: { parts: [{ text: buildSystem(suspect, Array.isArray(presented) ? presented.slice(0, 8) : [], !!broken) }] },
    contents: turns,
    generationConfig: { maxOutputTokens: 1024 }
  };

  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(MODEL)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
      body: JSON.stringify(payload)
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      console.error('Gemini error', r.status, JSON.stringify(j).slice(0, 500));
      return res.status(502).json({ error: 'upstream', status: r.status });
    }
    const text = (j.candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('').trim();
    if (!text) return res.status(502).json({ error: 'empty' });
    return res.status(200).json({ text: text.slice(0, 1200) });
  } catch (e) {
    console.error(e);
    return res.status(502).json({ error: 'fetch' });
  }
}
