# Affiliate Studio — phiên bản đầu

Công cụ chạy trên máy bạn để làm Reels affiliate Shopee cho Facebook:
**sản phẩm → kịch bản AI → ảnh Nano Banana → clip (Flow hoặc Veo) → ghép video 9:16 → đăng tay → theo dõi hoa hồng trên dashboard.**

## 1. Chạy chương trình
- Bấm đúp **`start.bat`**. Trình duyệt tự mở `http://localhost:5173`.
- Muốn tắt thì đóng cửa sổ đen.
- Dữ liệu nằm trong thư mục `data/`: `db.json`, ảnh, video, và các thư mục bài trong `data/posts/`. Muốn sao lưu thì copy cả thư mục này.

## 2. Kết nối Gemini (mục Cài đặt)
Có hai cách. Dùng cách nào cũng được, đổi qua lại bất cứ lúc nào.

**Cách A: AI Studio (dễ nhất)**
1. Vào https://aistudio.google.com/apikey → tạo API key.
2. Dán key vào Cài đặt → bấm **Kiểm tra kết nối**.
- Free tier đủ dùng cho viết kịch bản. Tạo ảnh, giọng đọc và Veo thường cần bật thanh toán (dùng credit Cloud hằng tháng của gói Pro).

**Cách B: Vertex AI (dùng credit $300 của Google Cloud)**
1. Vào https://console.cloud.google.com → chọn project → bật **Vertex AI API**.
2. Cài Google Cloud CLI: https://cloud.google.com/sdk/docs/install
3. Mở PowerShell, chạy một lần:
   ```
   gcloud auth application-default login
   ```
4. Trong Cài đặt chọn **Vertex AI**, nhập Project ID → **Kiểm tra kết nối**.
5. Tạo thử 1 ảnh, rồi vào Cloud Console → Billing → Credits xem credit có bị trừ không. Riêng Veo phải thử thực tế mới biết credit dùng thử có trả được không.

> Tên model Google đổi theo thời gian. Bấm **Kiểm tra kết nối** để xem danh sách model hiện có, rồi chọn lại ở mục Model.

## 3. Quy trình một bài
1. **Sản phẩm**: thêm tên, giá, % hoa hồng, đặc điểm, link affiliate, và **ảnh gốc rõ nét**.
2. **Tạo bài**: AI viết 3 câu mở đầu, kịch bản theo cảnh, caption, bình luận ghim. Mỗi bài có mã riêng **P0001, P0002…**
3. **Ảnh khung**: bấm "Tạo ảnh khung cho tất cả cảnh".
4. **Clip**, chọn một trong ba:
   - *Miễn phí:* bấm **Xuất gói prompt cho Flow**. Thư mục `flow/` gồm ảnh `canh-N.png` và `prompts.txt`. Vào Flow → Frames to Video, tải clip về, rồi kéo vào mục "Tải clip lên".
   - *Tự động, tốn phí:* nút **Veo API** ở từng cảnh (khoảng $1/clip 8 giây).
   - *Rẻ nhất:* chỉ dùng ảnh. Tool tự làm hiệu ứng lia máy.
5. **Giọng đọc AI** (tùy chọn) + nhạc nền (tải mp3 của bạn lên, nhớ dùng nhạc có bản quyền) → **Ghép video 9:16**.
6. **Đăng**: bấm "Mở thư mục bài". Trong đó có video, `caption.txt`, `binh-luan.txt`. Tải lên Meta Business Suite → Reels → hẹn giờ → bật nhãn **"Thông tin AI"**. Dán link vào bình luận đầu tiên.
7. Đổi trạng thái bài thành **Đã đăng**.

## 4. Theo dõi hoa hồng
- Khi tạo link trong Shopee Affiliate (Link tùy chỉnh), điền **Sub_id = mã bài** (ví dụ `P0001`).
- Định kỳ xuất báo cáo hoa hồng dạng **CSV** → mục **Báo cáo hoa hồng** → kiểm tra cột → Nhập. Đơn trùng tự bỏ qua, đơn hủy không tính.
- **Dashboard** hiện hoa hồng theo ngày, bài ra tiền nhất, ngành hàng tốt nhất, lịch đăng, và chi phí AI so với credit.

## 5. Lưu ý
- Chi phí trên dashboard là **ước tính** theo bảng giá trong Cài đặt. Số thật xem ở Google Cloud Billing.
- Không dùng người mẫu AI giả làm khách đã dùng sản phẩm, không hứa hẹn công dụng. Kịch bản AI đã được dặn tránh, nhưng bạn vẫn nên đọc lại trước khi đăng.
- API key lưu trong `data/db.json` trên máy bạn. Đừng gửi file này cho người khác.

## Chưa có trong bản này (dự kiến)
- Tự đăng lên Facebook Page qua Graph API, tự bình luận link.
- Đăng TikTok.
- Tự tìm sản phẩm hot (Shopee Affiliate Open API, nếu tài khoản được cấp).
