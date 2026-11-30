# AUTO DKMH TLU

<p align="center">
  <img src="public/assets/tlu-logo.png" alt="Logo Đại Học Thủy Lợi (TLU)" width="300" />
</p>

<p align="center">
  <strong>Công cụ hỗ trợ đăng ký học phần tự động cho sinh viên Trường Đại học Thủy Lợi (TLU)</strong><br/>
  Giao diện trực quan theo nhận diện thương hiệu TLU (1959) • Chạy cục bộ không cần cài đặt thư viện ngoài • Hỗ trợ cả <b>Mode Proxy (cổng thật)</b> và <b>Mode Test (dữ liệu ẩn danh)</b>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="MIT License" />
  <img src="https://img.shields.io/badge/Node.js-%3E%3D18-brightgreen.svg" alt="Node.js >= 18" />
  <a href="https://github.com/TunAnh0711"><img src="https://img.shields.io/badge/Author-%40TunAnh0711-9f1d24.svg" alt="Author @TunAnh0711" /></a>
</p>

---

## Tính năng chính

- **Chạy siêu nhẹ, không cần `npm install`:** Backend sử dụng hoàn toàn thư viện chuẩn của Node.js (`node:http`, `node:https`, `node:tls`, `node:crypto`).
- **Tích hợp sẵn TLS CA cho `sinhvien1.tlu.edu.vn`:** Tự động nạp chứng chỉ trung gian Sectigo (`certs/sectigo-dv-ca.pem`) để proxy kết nối ổn định tới cổng sinh viên TLU mà không bị lỗi CORS hay lỗi chứng chỉ SSL.
- **2 chế độ hoạt động (chuyển đổi 1 click):**
  - `MODE: PROXY`: Kết nối trực tiếp API cổng `sinhvien1.tlu.edu.vn` bằng `Bearer Token` của tài khoản sinh viên, tự tải toàn bộ học kỳ, đợt đăng ký, danh sách môn/lớp và kết quả đăng ký thực tế.
  - `MODE: TEST`: Chế độ thử nghiệm ẩn danh (`Môn học A..F`, `Giáo viên A..F`, `Lớp A..F`, `Sinh viên A`) mô phỏng đủ các tình huống: còn slot, đã FULL, trùng lịch học và hủy lớp.
- **Tìm kiếm & lọc nhanh đa tiêu chí:** Lọc theo tên môn học, tên lớp / mã lớp, sĩ số, lịch học (thứ, tiết, phòng, giảng viên), tự cảnh báo vàng `⚠️ Đã trùng lịch` và tô đỏ lớp đã đầy.
- **Hỗ trợ 2 kiểu chọn lớp:** Chọn trực tiếp từ bảng 2 cột hoặc **Nhập nhanh Danh sách Lớp học** (dán mỗi dòng 1 mã lớp).
- **Tự động treo đợi slot khi lớp FULL:** Khi bấm **Submit**, các lớp báo `FULL` sẽ được tự động gửi lại theo cấu hình quãng nghỉ ngẫu nhiên `X–Y giây` cho tới khi vào được lớp hoặc bạn bấm **Stop**.
- **Quản lý môn đã đăng ký ngay trên tool:** Xem toàn bộ lớp học phần đã đăng ký trong học kỳ và hỗ trợ **✖ HỦY LỚP HỌC** trực tiếp.
- **Đi kèm Userscript Tampermonkey:** File `tampermonkey-get-tlu-session.user.js` giúp lấy nhanh `Bearer Token` / `Cookie` trên `sinhvien1.tlu.edu.vn`.

---

## Cấu trúc thư mục

```text
AUTO-DKMH-TLU/
├── server.mjs                            # Backend Node.js (Static server + Proxy TLU + Mode Test)
├── tlu-config.json                       # File cấu hình đang chạy (không điền token khi commit)
├── tlu-config.example.json               # File cấu hình mẫu
├── tampermonkey-get-tlu-session.user.js  # Script Tampermonkey lấy nhanh Bearer Token / Cookie
├── certs/
│   └── sectigo-dv-ca.pem                 # Chứng chỉ trung gian Sectigo cho sinhvien1.tlu.edu.vn
├── public/
│   ├── index.html                        # Giao diện chính + Boot splash animation
│   ├── styles.css                        # Giao diện theo tông màu Xanh - Đỏ logo TLU
│   ├── api-client.js                     # Lớp gọi API nội bộ (/api/*)
│   ├── app.js                            # Logic chọn lớp, lọc, phân trang, vòng lặp Submit/Stop
│   └── assets/
│       └── tlu-logo.png                  # Logo Đại học Thủy Lợi
└── docs/
    └── screenshots/                      # Ảnh minh họa giao diện cho README
```

---

## Yêu cầu hệ thống

- **Node.js** phiên bản `18.x` trở lên (khuyến nghị `20.x` hoặc `24.x`).
- Trình duyệt hiện đại (Chrome, Edge, Brave, Firefox...).
- *(Tùy chọn)* Tiện ích **Tampermonkey** nếu muốn dùng script lấy nhanh Token trên cổng TLU.

---

## Hướng dẫn cài đặt & khởi chạy

### Bước 1: Tải mã nguồn

```bash
git clone https://github.com/TunAnh0711/AUTO-DKMH-TLU.git
cd AUTO-DKMH-TLU
```

### Bước 2: Tạo file cấu hình (nếu chưa có)

Repo đã đi kèm sẵn `tlu-config.json` ở chế độ `test` (không chứa token). Nếu bạn lỡ xóa, hãy copy từ file mẫu:

```bash
cp tlu-config.example.json tlu-config.json
```

### Bước 3: Chạy server

```bash
node server.mjs
```

Khi thấy thông báo:

```text
TLU DKMH Tool running at http://localhost:3000 (mode: test)
```

Mở trình duyệt và truy cập: **`http://localhost:3000`**

*(Có thể đổi cổng bằng biến môi trường `PORT`, ví dụ trên Windows PowerShell: `$env:PORT=4000; node server.mjs`.)*

---

## Hướng dẫn lấy Token & kết nối cổng thật `sinhvien1.tlu.edu.vn`

> **Lưu ý bảo mật:** Tuyệt đối **không chia sẻ** `Bearer Token` hoặc `Cookie` của bạn cho người khác và **không push** file `tlu-config.json` khi đang lưu token thật lên GitHub.

### Cách 1: Dùng script Tampermonkey đi kèm (Nhanh nhất)

1. Cài đặt tiện ích **Tampermonkey** trên Chrome / Edge.
2. Mở Tampermonkey → **Create a new script** → dán toàn bộ nội dung file [`tampermonkey-get-tlu-session.user.js`](tampermonkey-get-tlu-session.user.js) → lưu lại (`Ctrl + S`).
3. Đăng nhập vào [`https://sinhvien1.tlu.edu.vn/#/dashboard`](https://sinhvien1.tlu.edu.vn/#/dashboard) và bấm vào một mục bất kỳ (ví dụ *Đăng ký học* hoặc *Thông tin sinh viên*).
4. Bấm nút **🔑 Lấy Token / Cookie** ở góc dưới bên phải → bấm **Copy Token** ở ô **Bearer / Access Token**.

### Cách 2: Lấy trực tiếp từ DevTools (F12)

1. Đăng nhập [`https://sinhvien1.tlu.edu.vn/#/dashboard`](https://sinhvien1.tlu.edu.vn/#/dashboard).
2. Nhấn **F12** → mở tab **Network** → lọc **Fetch/XHR**.
3. Chọn một request gọi tới `/education/api/...` → kéo xuống mục **Request Headers** → copy giá trị của dòng **`Authorization`** (dạng `Bearer xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx`).

### Dán Token vào Tool

1. Trên giao diện `http://localhost:3000`, bấm nút **⚙ Cấu hình API / Token** ở góc trên bên phải.
2. Đổi **Chế độ hoạt động** sang **`Mode Proxy (Cổng thật sinhvien1.tlu.edu.vn)`**.
3. Dán token vừa copy vào ô **Bearer Token** (hỗ trợ cả có hoặc không có chữ `Bearer ` ở đầu) rồi bấm **Lưu cấu hình**.

![Hộp thoại cấu hình API và Token](docs/screenshots/04-cau-hinh-api.png)

---

## Hướng dẫn sử dụng trực quan từng mục

### 1. Chọn học kỳ, đợt đăng ký & lọc danh sách Môn học / Lớp học

- **Thanh thông tin trên cùng:** Cho phép chọn **Học kỳ**, **Đợt đăng ký** và xem thông tin sinh viên đang đăng nhập. Bạn có thể bấm trực tiếp vào nút badge **`MODE: TEST`** / **`MODE: PROXY`** trên góc phải header để chuyển nhanh giữa 2 chế độ.
- **Cột trái (Danh sách Môn học):** Gõ tên môn để tìm kiếm nhanh; các môn đã chọn ít nhất 1 lớp sẽ có dấu tick xanh `✓`.
- **Cột phải (Danh sách lớp học):** Lọc theo **Tên lớp / Mã lớp**, **Sĩ số**, **Lịch học** (thứ, tiết, phòng, giáo viên), hỗ trợ phân trang và chọn hiển thị tới `Tất cả`.
  - Dòng nền vàng có chữ **`⚠️ Đã trùng lịch`**: cảnh báo lớp trùng giờ với môn bạn đã đăng ký.
  - Sĩ số màu đỏ (ví dụ `60 / 60`): lớp đã hết slot (vẫn có thể bấm **THÊM** để treo canh slot).
- Bấm **THÊM** để đưa lớp vào danh sách chuẩn bị đăng ký (hoặc chọn radio **Nhập nhanh Danh sách Lớp học** để dán hàng loạt mã lớp).

![Giao diện chính và danh sách môn học](docs/screenshots/01-danh-sach-mon-hoc.png)

---

### 2. Kiểm tra danh sách đã chọn, cấu hình gửi Request & theo dõi Result

- Kiểm tra lại các lớp trong bảng **Danh sách lớp học đã chọn** (có thể bấm **HỦY** nếu muốn bỏ lớp khỏi hàng đợi).
- Thiết lập **Cấu hình đăng ký**:
  - **Tự xóa Bộ nhớ đệm lỗi khi bấm Submit:** Giúp thử lại các lớp trước đó bị báo lỗi/trùng lịch nếu bạn vừa hủy môn khác.
  - **Quãng nghỉ ngẫu nhiên từ X đến Y giây:** Giãn nhịp giữa các lần gửi request để tránh gửi quá dày lên server trường.
- Bấm **Submit** để bắt đầu gửi đăng ký tự động; bấm **⚙ Stop** bất cứ lúc nào để dừng vòng lặp.
- Khu vực **Result** cập nhật theo thời gian thực tổng số request đã gửi và trạng thái chi tiết từng lớp:
  - **Màu xanh lá:** Đăng ký thành công.
  - **Màu cam/nâu:** Bị trùng lịch hoặc đã đăng ký môn này.
  - **Màu đỏ + `Đang nỗ lực vào Lớp..`:** Lớp đang FULL, tool sẽ tiếp tục thử lại cho đến khi có slot trống.
  - Có nút **`[Xóa bộ nhớ đệm]`** cạnh từng dòng để ép gửi lại riêng lớp đó.

![Cấu hình đăng ký và bảng Result theo thời gian thực](docs/screenshots/02-dang-ky-va-ket-qua.png)

---

### 3. Xem kết quả đăng ký trong học kỳ & Hủy lớp học trực tiếp

- Bảng **Lớp học phần đã đăng ký trong học kỳ này** hiển thị toàn bộ môn bạn đã đăng ký thành công (kèm mã lớp, sĩ số, lịch học chi tiết).
- Bấm nút **Tải lại kết quả đăng ký** để đồng bộ mới nhất từ cổng trường, hoặc bấm **✖ HỦY LỚP HỌC** để hủy đăng ký trực tiếp ngay trên tool (có hộp thoại xác nhận tránh bấm nhầm).

![Danh sách lớp học phần đã đăng ký và footer](docs/screenshots/03-lop-da-dang-ky.png)

---

## Ghi chú & Khắc phục sự cố

- **Lỗi `401 / 403 Token hết hạn`:** Phiên đăng nhập trên `sinhvien1.tlu.edu.vn` đã hết hạn. Hãy đăng nhập lại cổng trường, lấy lại `Bearer Token` mới và cập nhật trong **⚙ Cấu hình API / Token**.
- **Không thấy môn học ở học kỳ hiện tại:** Thử đổi dropdown **Học kỳ** hoặc **Đợt đăng ký** ở thanh thông tin trên cùng (một số đợt chưa mở đăng ký sẽ trả về danh sách trống).
- **Trách nhiệm sử dụng:** Công cụ được xây dựng phục vụ mục đích học tập và hỗ trợ sinh viên thao tác thuận tiện hơn. Vui lòng thiết lập quãng nghỉ hợp lý để tránh gây quá tải cho hệ thống của nhà trường.

---

## Tuyên bố miễn trừ trách nhiệm (Disclaimer)

- Dự án **AUTO DKMH TLU** được xây dựng với mục đích **học tập, nghiên cứu kỹ thuật web/API** và hỗ trợ sinh viên thao tác thuận tiện hơn.
- Công cụ này là dự án mã nguồn mở độc lập, **không liên kết, không đại diện và không được bảo trợ chính thức** bởi Trường Đại học Thủy Lợi (TLU).
- Công cụ chạy hoàn toàn cục bộ (`localhost`) trên máy người dùng và **không thu thập, lưu trữ hay gửi** `Bearer Token`, `Cookie` hay bất kỳ thông tin cá nhân nào tới máy chủ bên thứ ba.
- Người dùng **tự chịu hoàn toàn trách nhiệm** khi sử dụng công cụ đối với tài khoản cá nhân của mình (bao gồm việc quản lý token, thiết lập khoảng nghỉ hợp lý giữa các request, tránh spam gây quá tải hệ thống nhà trường và tuân thủ quy định của nhà trường). Tác giả không chịu trách nhiệm đối với bất kỳ tổn thất, sai sót đăng ký hoặc vấn đề phát sinh nào trong quá trình sử dụng.

---

## Ủng hộ nhà phát triển (Donate)

Nếu công cụ này giúp ích cho bạn trong mùa đăng ký tín chỉ và bạn muốn mời tác giả một ly cà phê để có thêm động lực duy trì và phát triển thêm nhiều tính năng mới, bạn có thể quét mã QR bên dưới. Mọi sự ủng hộ đều là hoàn toàn tự nguyện và vô cùng trân quý!

<p align="center">
  <img src="docs/donate-qr.jpg" alt="QR Ủng hộ nhà phát triển - MB Bank" width="280" />
</p>

<p align="center">
  <strong>Ngân hàng:</strong> MB Bank (Ngân hàng TMCP Quân đội)<br/>
  <strong>Số tài khoản:</strong> <code>320382</code><br/>
  <strong>Chủ tài khoản:</strong> <code>TRAN DANG TUAN ANH</code>
</p>

---

## Giấy phép (License)

Dự án được phát hành theo giấy phép **MIT License** — xem chi tiết tại file [`LICENSE`](LICENSE).

---

## Tác giả

- **Credit:** Made by [**@TunAnh0711**](https://github.com/TunAnh0711)
