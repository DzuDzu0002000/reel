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
> Tài khoản mới không dùng được `gemini-2.5-flash` nữa; viết kịch bản dùng `gemini-3.5-flash-lite`. Tạo ảnh và Veo không có hạn mức miễn phí (báo lỗi "hạn mức = 0"): cần bật Billing cho API key, hoặc dùng Vertex AI.

## 3. Làm video bằng Google Flow (không tốn tiền API)
Mục **🎥 Làm video Flow**: dùng khi không muốn trả tiền API tạo ảnh/video. Tool không gọi AI ở các bước này.
1. **Tạo dự án**: chọn một video mẫu đã có, hoặc tải video mới lên. Tool **tách cảnh ngay trên máy** bằng ffmpeg (tìm chỗ chuyển cảnh, gộp cảnh quá ngắn, chia cảnh dài hơn 8 giây). Chọn *Ít cảnh / Vừa / Nhiều cảnh*; có thể chia đôi, gộp, bỏ qua từng cảnh.
2. **Nhân vật & sản phẩm**: chọn nhân vật (chỉ cần tải ảnh lên ở mục Nhân vật) và sản phẩm. Chọn trang phục như video mẫu / như ảnh nhân vật / là sản phẩm. Mỗi cảnh có **prompt tiếng Anh** viết sẵn cho Flow (thay người trong video bằng nhân vật của bạn, giữ động tác và góc máy), sửa tay được; ô "Động tác" để mô tả riêng từng cảnh.
3. **📦 Xuất gói cho Flow**: chép vào một thư mục `canh-01.mp4…`, ảnh nhân vật, ảnh sản phẩm và `prompts.txt`. Trên Google Flow: đính kèm clip cảnh + ảnh, dán prompt, tạo, tải clip về.
4. **Ghép video**: tải các clip từ Flow lên từng cảnh, hoặc tải nhiều clip một lúc (xếp theo tên file canh-01, canh-02…). Bấm **🎬 Ghép video**: mỗi clip được cắt cho bằng độ dài cảnh mẫu (giữ nhịp video mẫu), thêm nhạc nền nếu muốn, xuất mp4 9:16 trong `data/kits/…`.

## 4. Quy trình một bài (dùng API)
1. **Sản phẩm**: thêm tên, giá, % hoa hồng, đặc điểm, link affiliate, và **ảnh gốc rõ nét**.
   - *(Tùy chọn)* **Nhân vật**: tạo người dẫn cố định (ảnh của bạn, hoặc người mẫu ảo tạo từ mô tả). Bấm "Tạo bộ ảnh nhiều góc" để có bảng nhân vật, cận mặt, toàn thân. Chọn ★ tối đa 3 ảnh làm tham chiếu.
   - *(Tùy chọn)* **Video mẫu**: tải video Reels/TikTok bạn muốn học theo (mp4). Gemini xem và rút ra công thức: số cảnh, góc máy, hành động, nhịp, kiểu mở đầu, chữ trên màn hình. Sửa lại cho đúng ý rồi bấm **Tạo bài theo mẫu này**. Tool chỉ học cách quay và dựng; lời đọc, chữ và hình đều làm mới với sản phẩm, người dẫn của bạn. Ảnh khung dùng ảnh cảnh mẫu làm tham chiếu bố cục, clip Veo dài 4/6/8 giây theo độ dài cảnh mẫu.
2. **Tạo bài**: chọn người dẫn và video mẫu (nếu có), AI viết 3 câu mở đầu, kịch bản theo cảnh, caption, bình luận ghim. Mỗi bài có mã riêng **P0001, P0002…**
3. **Ảnh khung**: bấm "Tạo ảnh khung cho tất cả cảnh".
4. **Clip**, chọn một trong ba:
   - *Miễn phí:* bấm **Xuất gói prompt cho Flow**. Thư mục `flow/` gồm ảnh `canh-N.png` và `prompts.txt`. Vào Flow → Frames to Video, tải clip về, rồi kéo vào mục "Tải clip lên".
   - *Tự động, tốn phí:* nút **Veo API** ở từng cảnh (khoảng $1/clip 8 giây).
   - *Rẻ nhất:* chỉ dùng ảnh. Tool tự làm hiệu ứng lia máy.
5. **Giọng đọc AI** (tùy chọn) + nhạc nền (tải mp3 của bạn lên, nhớ dùng nhạc có bản quyền) → **Ghép video 9:16**.
6. **Đăng**: bấm "Mở thư mục bài". Trong đó có video, `caption.txt`, `binh-luan.txt`. Tải lên Meta Business Suite → Reels → hẹn giờ → bật nhãn **"Thông tin AI"**. Dán link vào bình luận đầu tiên.
7. Đổi trạng thái bài thành **Đã đăng**.

### Sơ đồ (dạng node)
Mục **🧩 Sơ đồ** cho phép nối các bước bằng dây, giống các tool "workflow" AI:
- **Ảnh**: chọn ảnh nhân vật / sản phẩm / ảnh đã tạo, hoặc tải lên.
- **Prompt**: đoạn chữ mô tả, nối vào node tạo ảnh hoặc tạo video.
- **Tạo ảnh AI** (Nano Banana): nhận prompt và ảnh tham chiếu. Tạo 1–4 ảnh mỗi lần (bấm ảnh nhỏ để chọn ảnh làm đầu ra), hoặc kiểu **Storyboard 3×3**: một ảnh lưới 9 khung liên tiếp, nối vào REF ẢNH của node video để Veo dựng theo đúng trình tự.
- **Tạo video AI** (Veo): chế độ *Tham chiếu* — đưa tối đa 3 ảnh (nhân vật, sản phẩm, storyboard) để AI tự dựng cảnh; hoặc *Khung hình* — ảnh làm khung đầu (và khung cuối nếu nối). Cổng ra **KHUNG CUỐI** nối sang node video sau để các clip liền mạch.
- **Gửi vào bài**: đưa clip/ảnh vào một bài đăng để ghép video 9:16.
- **Cảnh mẫu**: chọn video mẫu và cảnh. Cổng ra: ảnh cảnh (nối vào cổng **BỐ CỤC** của node Tạo ảnh để chỉ lấy dáng và góc máy), prompt bố cục và prompt chuyển động.
- Nút **🎞️ Dựng từ video mẫu** (hoặc **🧩 Dựng sơ đồ** ở trang Video mẫu): chọn mẫu, cảnh, người dẫn, sản phẩm → tool tự tạo cho mỗi cảnh: Cảnh mẫu → Tạo ảnh (bố cục mẫu + người dẫn + sản phẩm) → Tạo video (ảnh đó làm khung đầu, chuyển động theo mẫu, độ dài 4/6/8 giây theo cảnh).

Giao diện:
- **Bấm vào node** để mở bảng **Cài đặt node** bên trái: tên hiển thị, mẫu AI (model riêng cho node), độ phân giải 720p/1080p, tỉ lệ, chế độ video, thời lượng, câu lệnh, Node ID.
- Nút **Chạy ▾** trên node: chạy node này, chạy từ node này trở về sau, xóa kết quả.
- Thanh trên: **📚 Mẫu sơ đồ** (1 ảnh → 3 video, Storyboard → Video, Mặc thử → Video, Review 4 góc, theo video mẫu), **LOGS** (nhật ký chạy), **PREFIX** (tên file khi tải/xuất: PREFIX_001…), **THREADS** (số node chạy cùng lúc, node sau vẫn đợi node trước), **START** (chạy mọi node chưa có kết quả) và **STOP**.
- Thanh dọc bên trái: ＋ thêm node, ↖ chọn / ✋ kéo khung, nhập / xuất sơ đồ (.json), ↺ xóa kết quả, ⓘ hướng dẫn. Góc dưới trái: phóng to / thu nhỏ / vừa khung.
- Góc dưới phải: **📦 Kết quả** — mọi ảnh/video của sơ đồ, tải từng file hoặc **Xuất tất cả ra thư mục** (`data/exports/…`).
- Phím tắt: kéo nền để quét chọn nhiều node, Shift + bấm để chọn thêm, Ctrl+A, Ctrl+D (nhân bản), Delete, Esc; giữ Space + kéo để kéo khung; lăn chuột để phóng to. Sơ đồ tự lưu.

> Node video cần **Vertex AI**: thư viện Google hiện chỉ cho tạo video Veo qua Vertex, không qua API key AI Studio.

## 5. Theo dõi hoa hồng
- Khi tạo link trong Shopee Affiliate (Link tùy chỉnh), điền **Sub_id = mã bài** (ví dụ `P0001`).
- Định kỳ xuất báo cáo hoa hồng dạng **CSV** → mục **Báo cáo hoa hồng** → kiểm tra cột → Nhập. Đơn trùng tự bỏ qua, đơn hủy không tính.
- **Dashboard** hiện hoa hồng theo ngày, bài ra tiền nhất, ngành hàng tốt nhất, lịch đăng, và chi phí AI so với credit.

## 6. Lưu ý
- Chi phí trên dashboard là **ước tính** theo bảng giá trong Cài đặt. Số thật xem ở Google Cloud Billing.
- Không dùng người mẫu AI giả làm khách đã dùng sản phẩm, không hứa hẹn công dụng. Kịch bản AI đã được dặn tránh, nhưng bạn vẫn nên đọc lại trước khi đăng.
- API key lưu trong `data/db.json` trên máy bạn. Đừng gửi file này cho người khác.

## Chưa có trong bản này (dự kiến)
- Tự đăng lên Facebook Page qua Graph API, tự bình luận link.
- Đăng TikTok.
- Tự tìm sản phẩm hot (Shopee Affiliate Open API, nếu tài khoản được cấp).
