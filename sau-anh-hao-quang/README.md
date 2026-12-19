# Sau Ánh Hào Quang

Game phá án tiếng Việt của **Unravel - Hồ sơ mật**. Trang tĩnh, không cần build, không cần API hay biến môi trường.

## Deploy lên Vercel
1. Đẩy thư mục này lên một repo GitHub (hoặc chạy `npx vercel` trong thư mục).
2. Vercel → Add New → Project → import repo. Framework: **Other**, không cần build command.
3. Bật tab **Analytics** nếu muốn đếm lượt xem.

## Chơi 2 người
- `…/#troly` mở thẳng vai Trợ lý, `…/#thamtu` mở vai Thám tử tư.
- Không cần server: mỗi máy giữ một nửa thông tin, hai người phải nói chuyện với nhau.

## Cấu trúc
- `index.html`: toàn bộ giao diện, dữ liệu 3 màn và logic.
- `img/`: ảnh bối cảnh, nhân vật, camera, vật chứng (`*_t.jpg` là ảnh nhỏ).
- `audio/call.mp3`: giọng thám tử tư trong cuộc gọi ở đoạn mở đầu (phụ đề khớp theo mốc thời gian trong `index.html`).
- `audio/dan.mp3`: ghi âm của Linh Đan (21:58 thứ Sáu) trong thư mục mật, có nút phát/tạm dừng; câu đang nói được tô sáng theo mốc thời gian.

Tiến độ lưu trong localStorage (`sahq-v1`). Nhân vật, thương hiệu và tình tiết đều là hư cấu.
