# Liên thông đơn thuốc — BẢN DÙNG THỬ (DEMO)

Bản trải nghiệm **giống bản chính** nhưng chạy được trên host miễn phí, không cần
SQL Server, không cần cài đặt. Tách riêng, **không ảnh hưởng bản chính**.

## Khác bản chính ở đâu
| Thành phần | Bản chính | Bản demo |
|---|---|---|
| Giao diện, nghiệp vụ, routes | — | **dùng lại y hệt** (copy từ bản chính) |
| CSDL | SQL Server | **SQLite** – 1 file trong thư mục tạm |
| Ký số MySign / liên thông quốc gia | thật | **giả lập (mock)** |
| Bản quyền / khóa máy | có | **tắt** |
| Đăng nhập | tài khoản quốc gia | **tự đăng nhập**, mỗi khách 1 bác sĩ demo |
| Giới hạn | không | **5 đơn/ngày/khách**, dữ liệu **reset mỗi ngày** |

Mỗi trình duyệt là một "khách" riêng (có dữ liệu riêng, hạn mức riêng).

**Ký số khi gửi (demo):** mỗi lần bấm "Gửi", bản demo hiện hộp cho người dùng tự
nhập thông tin người ký (họ tên, chức danh, CCCD tùy ý) kèm thông báo rõ **hệ thống
KHÔNG lưu thông tin**; sau đó ký (giả lập) và gửi (giả lập). Thông tin chỉ dùng để
in lên đơn mẫu và tự xóa mỗi ngày. Việc này do `public/js/demo-ky.js` + endpoint
`/api/demo/ky-gui/:id` đảm nhiệm (chỉ có ở bản demo).

### (Nâng cao) Chế độ "GỬI THẬT có nhập tay"
Mặc định **TẮT**. Khi đặt biến môi trường `CHO_GUI_THAT=1` (chỉ nên làm trên host do
**bạn** kiểm soát, **không** phải bản demo công khai cho khách lạ), mỗi lần bấm "Gửi"
hộp nhập sẽ yêu cầu **cơ sở + tài khoản + chữ ký THẬT** (dán chuỗi chữ ký, hoặc tải
file chứng thư `.p12/.pfx` để ký ngay tại máy chủ). Hệ thống đăng nhập và gửi thẳng
Cổng quốc gia, rồi **hủy ngay** các thông tin đó — **không lưu** mật khẩu/chữ ký/tài
khoản vào CSDL hay log. Do `src/gui-that.js` + endpoint `/api/demo/gui-that/:id` đảm
nhiệm. Cần đặt thêm `DTQG_API_URL` nếu Cổng dùng địa chỉ khác mặc định.

> ⚠️ Gửi thật tạo **hồ sơ pháp lý thật** và truyền dữ liệu bệnh nhân/bí mật qua máy
> chủ. Chỉ bật khi bạn hiểu rõ trách nhiệm và đang chạy trên hạ tầng an toàn của mình.

## Chạy tại máy
```bash
npm install
npm start          # mở http://localhost:3000  (vào là dùng được ngay)
npm test           # chạy bộ test
```

## Đồng bộ lại khi bản chính nâng cấp
```bash
npm run dong-bo    # copy lại code bản chính + phủ lớp demo
npm install
```
Script `tao-ban-demo.js` copy `public/ src/ sql/` từ `../LIENTHONGDONTHUOC` rồi phủ
các file trong `overlay/` (SQLite `db.js`, tắt bản quyền, `server-demo.js`, test…).
Nhờ vậy bản demo luôn giống bản chính mà không phải sửa bản chính.

## Đưa lên GitHub và host miễn phí
Xem **[HUONG_DAN_GITHUB.md](HUONG_DAN_GITHUB.md)** — hướng dẫn từng bước chi tiết.

## Cấu trúc
```
tao-ban-demo.js      Script sinh/đồng bộ bản demo từ bản chính
overlay/             Lớp phủ riêng của bản demo (nguồn chuẩn)
  server-demo.js     Điểm khởi động: mock + tự đăng nhập + giới hạn + reset ngày
  src/db.js          Tầng CSDL SQLite (thay SQL Server), cùng giao diện hàm
  src/ban-quyen.js   Tắt khóa bản quyền cho demo
  package.json, .env.example, render.yaml, Procfile, .gitignore
  test/demo.test.js  Bộ test (CSDL + tích hợp)
public/ src/ sql/    Copy từ bản chính (do script sinh ra)
```
