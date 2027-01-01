# Hướng dẫn đưa BẢN DEMO lên GitHub và host miễn phí (chi tiết)

Mục tiêu: đưa mã nguồn bản demo lên GitHub, rồi cho nó chạy miễn phí trên mạng để
người khác vào trải nghiệm qua một đường link.

> Ghi nhớ quan trọng: **GitHub chỉ để LƯU mã nguồn, không tự chạy được web.**
> Muốn có link chạy thật phải dùng thêm một host (hướng dẫn dùng **Render.com** miễn phí).
> Bản demo này KHÔNG chứa dữ liệu bệnh nhân thật nên đưa lên mạng là an toàn.

---

## Phần 0 — Chuẩn bị một lần

1. **Cài Git**: tải ở https://git-scm.com/download/win → cài đặt (bấm Next đến hết).
   Kiểm tra: mở PowerShell, gõ `git --version` thấy số phiên bản là được.
2. **Tài khoản GitHub**: đăng ký miễn phí ở https://github.com (nếu chưa có).
3. **Tài khoản Render**: đăng ký ở https://render.com → chọn **Sign up with GitHub**
   (đăng nhập bằng chính tài khoản GitHub cho tiện).

---

## Phần 1 — Tạo repo (kho chứa) trên GitHub

1. Vào https://github.com → bấm nút **New** (hoặc dấu **+** góc phải trên → *New repository*).
2. **Repository name**: ví dụ `lienthong-demo`.
3. Chọn **Private** (riêng tư) hoặc **Public** (ai cũng xem mã nguồn được). Demo thì
   Public cũng được; nếu ngại để người khác đọc code thì chọn Private.
4. **KHÔNG** tích "Add a README" (để trống repo, đẩy lên cho gọn).
5. Bấm **Create repository**. GitHub sẽ hiện trang có địa chỉ repo dạng:
   `https://github.com/<tên-của-bạn>/lienthong-demo.git` — copy địa chỉ này lại.

---

## Phần 2 — Đẩy mã nguồn lên GitHub

Mở PowerShell, chạy từng dòng (thay `<tên-của-bạn>` bằng tên GitHub của bạn):

```powershell
cd c:\MAU\LIENTHONG-DEMO

git init
git add -A
git commit -m "Ban demo Lien thong don thuoc"
git branch -M main
git remote add origin https://github.com/<tên-của-bạn>/lienthong-demo.git
git push -u origin main
```

- Lần đầu `git push` sẽ hiện cửa sổ đăng nhập GitHub — đăng nhập bằng trình duyệt là xong.
- Xong, vào lại trang repo trên GitHub bấm F5 sẽ thấy đầy đủ file.

> File `.gitignore` đã loại sẵn `node_modules/`, `.env`, `*.sqlite` nên không lo đẩy
> nhầm thư viện nặng hay dữ liệu.

### Nếu `git push` báo lỗi "rejected / remote contains work"
Repo trên GitHub có sẵn file (ví dụ bạn lỡ tạo README). Chạy:
```powershell
git pull origin main --allow-unrelated-histories
git push -u origin main
```

---

## Phần 3 — Cho chạy miễn phí trên Render.com

Thư mục này đã có sẵn file `render.yaml` nên Render tự hiểu cách chạy.

1. Vào https://dashboard.render.com → bấm **New +** → **Blueprint**.
2. Chọn repo `lienthong-demo` vừa đẩy lên (lần đầu Render xin quyền truy cập GitHub →
   bấm **Configure**/**Install** rồi chọn repo, cho phép).
3. Render đọc `render.yaml`, hiện dịch vụ tên `lienthong-demo`, gói **Free**. Bấm
   **Apply** / **Create**.
4. Chờ 2–4 phút cho Render chạy `npm install` rồi khởi động. Khi trạng thái chuyển
   **Live**, bấm vào link dạng `https://lienthong-demo.onrender.com` → vào là dùng được.

> Gói Free: web sẽ **"ngủ"** sau ~15 phút không ai dùng; lần mở kế tiếp chờ ~30–60 giây
> để thức dậy. Đĩa bị xóa khi khởi động lại — **không sao** vì dữ liệu demo vốn reset
> mỗi ngày.

### Cách khác: không dùng Blueprint
Nếu không thấy mục Blueprint, làm thủ công:
1. **New +** → **Web Service** → chọn repo.
2. **Runtime**: Node. **Build Command**: `npm install`. **Start Command**: `node server-demo.js`.
3. **Instance Type**: Free. (Tùy chọn) thêm biến môi trường `TZ=Asia/Ho_Chi_Minh`,
   `GIOI_HAN_DON=5`.
4. **Create Web Service**.

---

## Phần 4 — Cập nhật sau này

Mỗi khi sửa mã (hoặc chạy `npm run dong-bo` để đồng bộ từ bản chính), đẩy lại:
```powershell
cd c:\MAU\LIENTHONG-DEMO
git add -A
git commit -m "Cap nhat"
git push
```
Render tự phát hiện commit mới và **tự triển khai lại** sau vài phút. Không cần làm gì thêm.

---

## Host miễn phí khác (tùy chọn)
- **Railway** (https://railway.app): New Project → Deploy from GitHub repo → chọn repo.
  Railway tự nhận Node, tự chạy `npm install` và `node server-demo.js` (đã có `Procfile`).
  Có hạn mức dùng thử theo tháng.
- **Glitch / Cyclic / Fly.io**: đều chạy được vì đây là app Node thuần. Chỉ cần đảm bảo
  lệnh chạy là `node server-demo.js` và host tự cấp biến `PORT`.

## Lưu ý
- Bản demo dùng CSDL SQLite trong thư mục tạm, **không** dùng SQL Server → đó là lý do
  nó chạy được trên host free (host free không có SQL Server).
- Đừng nhập dữ liệu bệnh nhân thật vào bản demo trên mạng.
- Muốn dùng THẬT cho phòng khám (có SQL Server + dữ liệu thật + bản quyền) thì dùng
  bản chính và gói cài `deploy/cai-may-moi.ps1`, không dùng host free.
