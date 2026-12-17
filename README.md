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
4. **Ghép video**: tải các clip từ Flow lên từng cảnh, hoặc tải nhiều clip một lúc (xếp theo tên file canh-01, canh-02…). Bấm **🎬 Ghép video**: mỗi clip được cắt cho bằng độ dài cảnh mẫu (giữ nhịp video mẫu), thêm nhạc nền nếu muốn, xuất mp4 9:16 trong `data/kits/…`. Muốn chỉnh kỹ theo nhạc thì bấm **✂️ Edit theo nhạc**.

### Edit video theo nhạc (mục ✂️ Edit video)
Chạy trên máy bằng ffmpeg, không tốn tiền API. Trình edit mở toàn màn hình, nền tối: bên trái là các tab **Media · Âm thanh · Chữ · Nhãn dán · Phụ đề · Xuất** (tab Media là thư viện: Nhập hoặc kéo thả file vào, bấm để xem thử, kéo xuống dòng thời gian hoặc bấm ＋ để dùng), giữa là khung xem, phải là bảng chỉnh mục đang chọn, dưới là dòng thời gian có tên từng hàng và thanh trượt phóng to. Bấm ‹ ở góc trên để về danh sách.
1. **Tạo dự án**: tải các clip đã làm trên Flow lên, hoặc lấy luôn clip của một dự án Làm video Flow.
2. **Nhạc nền**: chọn hoặc tải nhạc lên (nhớ dùng nhạc được phép dùng). Tool **tự dò nhịp (BPM)** và vẽ vạch nhịp trên dòng thời gian. Kéo dải sóng nhạc để chọn đoạn nhạc bắt đầu, bấm "Bắt đầu đúng nhịp".
3. **Khớp chuyển cảnh với nhạc**, chọn chuyển cảnh mỗi 1/2/4/8 nhịp:
   - **🎯 Khớp điểm cắt vào nhịp**: giữ độ dài các clip, chỉ dời điểm cắt vào nhịp gần nhất.
   - **🥁 Mỗi clip N nhịp**: mỗi clip dài đúng N nhịp, hợp video chuyển cảnh dồn dập. Clip nào quá ngắn sẽ tự được làm chậm lại cho đủ.
   - Mẹo: dùng **✂ Tách** (phím S) chia mỗi clip 8 giây thành nhiều đoạn ngắn rồi khớp 1–2 nhịp mỗi đoạn.
4. **Từng clip**: kéo mép clip để cắt đầu/cuối (tự hít vào nhịp), kéo clip để đổi thứ tự, chỉnh **tốc độ 0.25x–4x** (tua nhanh/chậm), chọn hiệu ứng chuyển cảnh (chớp trắng, mờ dần, trượt, phóng to…).
5. **Chữ** (phím T): các kiểu có sẵn (tiêu đề vàng, chữ nền đỏ, phụ đề, giá sale…), đổi phông, cỡ, màu, viền, nền, bóng đổ, hiệu ứng hiện mờ/bật nảy. Kéo chữ trên khung xem trước để đặt vị trí, kéo khối chữ trên dòng thời gian để đổi thời điểm hiện. Thêm phông riêng (.ttf/.otf, cần có dấu tiếng Việt), ví dụ tải từ Google Fonts. Emoji không vẽ được trong video nên sẽ tự bỏ.
6. **Chuyển cảnh** (bấm vào clip, mục "Chuyển cảnh sang clip sau"): hơn 70 kiểu chia nhóm. Nhóm 🔥 Hot gồm zoom xuyên, chớp sáng + zoom, vụt trái/phải/lên/xuống, xoay vòng, glitch, rung lắc, nhịp đập. Bấm một kiểu là tool tự render đoạn nối khoảng 2 giây để xem ngay. Có nút 🎲 ngẫu nhiên cho mọi clip.
7. **Màu & hiệu ứng từng clip**: 12 bộ lọc (Rực rỡ, Điện ảnh, Cổ điển, Đen trắng…), chỉnh sáng / tương phản / bão hòa / nhiệt độ màu / tối góc. Chuyển động máy quay (từ từ phóng to, lia ngang/dọc), hiệu ứng giật zoom hoặc chớp sáng theo nhịp nhạc, rung, glitch, làm mờ. Tua ngược, dừng hình ở cuối clip.
8. **★ Nhãn dán** (phím N): 24 nhãn dán có sẵn (mũi tên, khoanh đỏ, SALE, -50%, FREESHIP, Link ở bình luận, MUA NGAY…) hoặc tải ảnh PNG/WebP/GIF động của bạn. Kéo để đặt chỗ, kéo chấm xanh để đổi cỡ, chỉnh xoay, lật, độ trong, hiệu ứng bật lên / nhún / lắc.
9. **🎬 Tách nhạc từ video** (khung Nhạc nền): lấy tiếng của một video bất kỳ thành mp3, có thể chọn đoạn. Nút "🎵 Lấy tiếng làm nhạc" trong khung clip làm việc này với clip đang chọn.
10. **Xem thử chính xác** render nhanh bản 540×960 có đủ chuyển cảnh và hiệu ứng, rồi phát ngay trong khung xem chính (nút ▶, tua bằng thước như bình thường). Sửa bất cứ thứ gì sẽ tự quay về xem nhanh.
11. **💬 Phụ đề** (khung bên phải):
    - Tạo tự động bằng **Gemini** (tốn rất ít phí API) hoặc **Whisper trên máy** (miễn phí; cài một lần bằng `pip install faster-whisper`, lần đầu tải mô hình 0,5–1,5 GB). Nghe từ tiếng trong clip hoặc từ file nhạc nền / giọng đọc.
    - Hoặc nhập file `.srt`, hoặc tự gõ. Xuất `.srt` để dùng ở CapCut / Premiere.
    - 4 kiểu: chữ đang đọc đổi màu, hộp đen, từng chữ to kiểu TikTok, đơn giản. Bọc chữ trong `*dấu sao*` để nhấn mạnh (mỗi câu nên nhấn 1 chữ).
12. **🎨 Bộ thương hiệu** (nút ở trang Edit video): lưu phông, màu, kiểu phụ đề, chuyển cảnh, bộ lọc và logo góc màn hình của fanpage. Trong trình edit bấm **🎨 Áp thương hiệu**, hoặc bật tự áp cho mọi dự án mới.
13. **Âm lượng**: khi xuất, cả video được cân về -14 LUFS (mức Reels/TikTok hay dùng). Tắt được ở khung Nhạc nền.
14. **✨ Tự dựng theo nhạc** (nút trên thanh dòng thời gian, hoặc trong tab Âm thanh): kéo video nhạc từ thư viện thả xuống hàng 🎵 Nhạc để lấy nhạc và dò nhịp, rồi bấm nút. Tool cắt các video thành nhiều đoạn dài 1/2/4/8 nhịp (hoặc 2-2-1-1), lấy lần lượt các đoạn khác nhau của từng video và xếp xen kẽ cho kín bài nhạc hoặc 15/30/45/60 giây, gắn chuyển cảnh "cắt theo đà" ở nhịp mạnh, thêm chuyển động máy nhẹ. Mỗi lần dựng chuyển cảnh lại khác; Ctrl+Z để quay lại.
15. **⇄ Chuyển cảnh** (tab bên trái, hoặc bấm dấu ⋈/◆ giữa hai clip trên dòng thời gian): chọn một kiểu là áp ngay vào điểm nối đó và phát thử luôn trong khung xem; chỉnh thời gian chuyển, áp cho mọi điểm nối, ngẫu nhiên hoặc bỏ hết.
16. **Khối nhạc trên hàng 🎵 Nhạc**: kéo thân để dời, kéo mép trái/phải để cắt ngắn (hít vào nhịp), chuột phải để cắt bỏ phần trước/sau vạch đỏ; bấm vào khối để chỉnh giây bắt đầu, độ dài, âm lượng, to dần/nhỏ dần.

Nhóm chuyển cảnh **⚡ Cắt theo đà** (zoom xuyên, zoom lùi, theo đà 4 hướng, lấy nét) dùng thông số của kỹ thuật "cut the curve" trong [HyperFrames](https://github.com/heygen-com/hyperframes) (Apache-2.0): cắt đúng lúc chuyển động nhanh nhất, hai bên cùng hướng và cùng độ nhòe. Cách chia dòng phụ đề học theo [ytb-edit-kit](https://github.com/Mohcen56/ytb-edit-kit) (MIT). **Xuất video** ra file 1080×1920, nằm trong `data/edits/…`; có thể gắn thẳng vào một bài đăng.

Dòng thời gian: vạch cam là nhịp nhạc (đậm = nhịp chính); chuột phải vào clip, chữ, nhãn dán hay dòng phụ đề để tách, nhân đôi, dời, xóa; nút ↶ ↷ 🗑 ở đầu dòng thời gian.

Phím tắt: Space phát/dừng · ←/→ lùi/tiến 1 khung (giữ Shift: 1 giây) · S tách clip · T thêm chữ · N chèn nhãn dán · Delete/Backspace xóa mục đang chọn (cả clip) · Ctrl+Z hoàn tác · Ctrl+Y làm lại · Ctrl+D nhân đôi · Esc bỏ chọn.

### 👗 Studio người mẫu

Cho nhân vật của bạn mặc hoặc cầm sản phẩm để làm ảnh bài đăng, hoặc làm khung đầu/cuối cho video Flow:

1. Chọn kiểu: **mặc/đeo lên người**, **cầm/dùng sản phẩm**, hoặc **chỉ sản phẩm trong bối cảnh**.
2. Chọn nhân vật, sản phẩm (tối đa 3 ảnh), tư thế (17 dáng có sẵn, tự viết, hoặc tải ảnh tư thế mẫu).
3. Chọn bối cảnh trong kho 56 bối cảnh (trong nhà, đường phố, thiên nhiên, studio…) hoặc dùng ảnh của bạn; chọn ánh sáng (50 kiểu), khung hình và phong cách ảnh.
4. Bấm **✨ Tạo ảnh** (Gemini) hoặc **📋 Prompt cho Flow** để chép prompt kèm thứ tự ảnh cần tải lên. Lưu bộ lựa chọn thành **công thức** để dùng lại cho sản phẩm khác.

Kho bối cảnh và ánh sáng là của Shisei / wquguru (giấy phép CC0), lấy theo danh mục mà [PoseWear](https://github.com/atuizz/posewear) công bố; ảnh bối cảnh chỉ tải về máy khi bạn dùng (lưu trong `data/scene-cache`). Cách ghép prompt theo từng ô học từ PoseWear (MIT).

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
