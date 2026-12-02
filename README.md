# Unravel – Hồ sơ mật (trang chủ + Món nợ ân tình)

```
index.html              ← trang chủ
img/                    ← ảnh trang chủ
mon-no-an-tinh/         ← game Món nợ ân tình (index.html, img/, audio/)
api/ask.js              ← hàm server gọi Gemini cho phần hỏi tự do của game
package.json
vercel.json             ← /mon-no-an-tinh → /mon-no-an-tinh/
```

Trong project Vercel unravel-hosomat, vào Settings → Environment Variables, thêm
GEMINI_API_KEY (và GEMINI_MODEL nếu có) giống project mon-no-an-tinh cũ.
Kiểm tra: mở https://unravel-hosomat.vercel.app/api/ask, thấy {"ok":true} là được.
