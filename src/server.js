const path = require('node:path');
const express = require('express');
const config = require('./config');
const db = require('./db');
const auth = require('./auth');
const banQuyen = require('./ban-quyen');

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));

// Chống CSRF: form từ site khác chỉ gửi được text/plain, urlencoded, multipart (không preflight).
app.use('/api', (req, res, next) => {
  if (req.method === 'POST' && !req.is('application/json') && !req.is('application/octet-stream'))
    return res.status(415).json({ errors: ['Yêu cầu phải dùng Content-Type: application/json'] });
  next();
});
app.use(banQuyen.router); // không có bản quyền hợp lệ thì dừng ở đây
if (config.mock) app.use('/mock', require('./mock')), app.use('/mock-ky-so', require('./mock-ky-so'));
app.use('/api', auth.napPhien);
app.use('/api/auth', auth.router);
app.use('/api/admin', require('./routes/admin'));
app.use('/api/don-thuoc', require('./routes/donthuoc'));
app.use('/api/don-mau', require('./routes/donmau'));
app.use('/api/import', require('./routes/importexcel'));
app.use('/api/ky-so', require('./routes/kyso'));
app.use('/api/mau-in', require('./routes/mauin'));
app.use('/api/dm', require('./routes/danhmuc').router);
app.use('/api/bao-cao', require('./routes/baocao'));
app.use('/api', require('./routes/tongquan'));
app.use('/api', (req, res) => res.status(404).json({ errors: ['API không tồn tại'] }));

// Đường dẫn cũ -> ứng dụng mới
app.get(['/bac-si', '/quan-tri'], (req, res) => res.redirect('/app'));
app.use(express.static(path.join(__dirname, '..', 'public'), { extensions: ['html'] }));

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ errors: [status < 500 ? err.message : 'Lỗi hệ thống: ' + err.message] });
});

async function khoiDong() {
  await db.init();
  await auth.donPhienHetHan();
  const bq = await banQuyen.trangThai();
  if (!bq.duoc_chay) console.error(`⛔ PHẦN MỀM ĐANG KHÓA: ${bq.thong_bao}. Liên hệ ${banQuyen.DIEN_THOAI}. Mã máy: ${banQuyen.MA_MAY}`);
  else if (bq.thong_bao) console.warn('⚠ ' + bq.thong_bao);
  return new Promise((resolve, reject) => {
    const server = app.listen(config.port, (err) => {
      if (err) return reject(err.code === 'EADDRINUSE' ? new Error(`Cổng ${config.port} đang được dùng bởi chương trình khác (đặt PORT khác trong .env)`) : err);
      console.log(`Liên thông đơn thuốc chạy tại http://localhost:${config.port}`);
      console.log(config.mock ? '⚠ Đang dùng API GIẢ LẬP (MOCK_API=1)' : `API hệ thống quốc gia: ${config.apiUrl}`);
      console.log(`CSDL: SQL Server ${config.db.server}${config.db.instance ? '\\' + config.db.instance : ''} / ${config.db.name}`);
      resolve(server);
    });
  });
}

if (require.main === module)
  khoiDong().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });

module.exports = { app, khoiDong };
