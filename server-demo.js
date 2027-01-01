// BẢN DEMO — điểm khởi động riêng. KHÔNG sửa server.js bản chính.
// Khác bản chính: CSDL SQLite, API giả lập (mock), bỏ khóa bản quyền,
// mỗi khách tự đăng nhập 1 bác sĩ demo, giới hạn 5 đơn/ngày, reset dữ liệu mỗi ngày.

// ĐẶT BIẾN MÔI TRƯỜNG TRƯỚC MỌI require('./config').
process.env.TZ = process.env.TZ || 'Asia/Ho_Chi_Minh';
process.env.MOCK_API = '1';
process.env.DB_AUTO_MIGRATE = '1';
process.env.APP_SECRET = process.env.APP_SECRET || 'demo-app-secret-co-dinh-khong-bi-mat';
process.env.DATA_DIR = process.env.DATA_DIR || require('node:path').join(require('node:os').tmpdir(), 'lienthong-demo');
process.env.MA_LIEN_THONG_CO_SO = process.env.MA_LIEN_THONG_CO_SO || 'DEMO01';
process.env.TEN_CO_SO = process.env.TEN_CO_SO || 'PHÒNG KHÁM DEMO – LIÊN THÔNG ĐƠN THUỐC';

const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const config = require('./src/config');
const db = require('./src/db');
const auth = require('./src/auth');
const banQuyen = require('./src/ban-quyen');
const sv = require('./src/don-service');
const { nowStr } = require('./src/donthuoc');
const { maHoa } = require('./src/mahoa');
const { one, all, run, insert } = db;

const GIOI_HAN = Number(process.env.GIOI_HAN_DON || 5);
const COOKIE = 'ltdt_sid';
const bam = (sid) => crypto.createHash('sha256').update(sid).digest('hex');
const parseCookies = (h = '') => Object.fromEntries(h.split(';').map((p) => { const i = p.indexOf('='); return i > 0 ? [p.slice(0, i).trim(), decodeURIComponent(p.slice(i + 1).trim())] : ['', '']; }));
const homNayVN = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD theo TZ đã đặt

let demoCoSoId = null;
let ngayHienTai = null;

const THUOC_MAU = [
  ['PARA500', 'Paracetamol', 'Paracetamol', '500mg', 'Viên', 'Uống 1 viên khi sốt/đau, cách nhau 6 giờ'],
  ['AMOX500', 'Amoxicilin', 'Amoxicilin', '500mg', 'Viên', 'Uống 1 viên x 2 lần/ngày sau ăn'],
  ['AMOXCLAV', 'Augmentin', 'Amoxicilin + Acid clavulanic', '875mg/125mg', 'Viên', 'Uống 1 viên x 2 lần/ngày sau ăn'],
  ['CEFUROX', 'Cefuroxim', 'Cefuroxim', '500mg', 'Viên', 'Uống 1 viên x 2 lần/ngày'],
  ['AZITH', 'Azithromycin', 'Azithromycin', '500mg', 'Viên', 'Uống 1 viên/ngày x 3 ngày'],
  ['LORAT', 'Loratadin', 'Loratadin', '10mg', 'Viên', 'Uống 1 viên/ngày'],
  ['OMEP', 'Omeprazol', 'Omeprazol', '20mg', 'Viên', 'Uống 1 viên trước ăn sáng'],
  ['IBU400', 'Ibuprofen', 'Ibuprofen', '400mg', 'Viên', 'Uống 1 viên x 2-3 lần/ngày sau ăn'],
  ['VITC', 'Vitamin C', 'Acid ascorbic', '500mg', 'Viên', 'Uống 1 viên/ngày'],
  ['ORS', 'Oresol', 'Glucose, điện giải', '', 'Gói', 'Pha 1 gói với 200ml nước, uống sau mỗi lần đi ngoài'],
  ['SALBU', 'Ventolin', 'Salbutamol', '100mcg', 'Ống xịt', 'Xịt 2 nhát khi khó thở'],
  ['METFOR', 'Metformin', 'Metformin', '500mg', 'Viên', 'Uống 1 viên x 2 lần/ngày sau ăn'],
  ['AMLOD', 'Amlodipin', 'Amlodipin', '5mg', 'Viên', 'Uống 1 viên/ngày buổi sáng'],
  ['ATORVA', 'Atorvastatin', 'Atorvastatin', '20mg', 'Viên', 'Uống 1 viên/ngày buổi tối'],
  ['PREDNI', 'Prednisolon', 'Prednisolon', '5mg', 'Viên', 'Uống theo chỉ định, sau ăn'],
];

async function seedDanhMuc() {
  let cs = await one('SELECT id FROM co_so_kcb WHERE ma_lien_thong = ?', config.dsCoSo[0] || 'DEMO01');
  if (!cs) {
    const id = await insert('co_so_kcb', {
      ma_lien_thong: config.dsCoSo[0] || 'DEMO01', ma_bhyt: '00000', ten: config.tenCoSo,
      dia_chi: '123 Đường Trải Nghiệm, Phường 1', so_dien_thoai: '0123 456 789',
    });
    cs = { id };
  }
  demoCoSoId = cs.id;
  if (!(await one('SELECT phuong_thuc FROM cau_hinh_ky_so WHERE co_so_id = ?', cs.id)))
    await insert('cau_hinh_ky_so', { co_so_id: cs.id, phuong_thuc: 'THU_CONG', bat_buoc: 0, noi_dung_ky: 'PAYLOAD', thuat_toan: 'SHA256', dinh_dang: 'BASE64' });
  if (!(await one('SELECT ma_thuoc FROM dm_thuoc LIMIT 1')))
    for (const [ma, ten, hc, hl, dvt, cd] of THUOC_MAU)
      await insert('dm_thuoc', { ma_thuoc: ma, ten_thuoc: ten, biet_duoc: hc, ham_luong: hl, don_vi_tinh: dvt, cach_dung_mac_dinh: cd });
}

const BANG_XOA = ['don_thuoc_lich_su', 'don_thuoc_chan_doan', 'don_thuoc_thuoc', 'don_thuoc_dot_dung', 'api_log',
  'giao_dich_ky', 'don_thuoc', 'don_thuoc_mau', 'mau_in', 'chung_thu_so', 'tai_khoan_ky_so', 'benh_nhan',
  'import_lo', 'bac_si', 'phien_lam_viec'];

async function resetNeuSangNgay() {
  const today = homNayVN();
  if (ngayHienTai === today) return;
  if (ngayHienTai !== null) for (const b of BANG_XOA) await run(`DELETE FROM ${b}`);
  await seedDanhMuc();
  ngayHienTai = today;
}

/** Tạo 1 bác sĩ demo riêng cho mỗi khách (mỗi trình duyệt có dữ liệu riêng). */
async function taoBacSiDemo() {
  const ma = 'BS' + crypto.randomBytes(4).toString('hex').toUpperCase();
  const now = nowStr();
  const id = await insert('bac_si', { co_so_id: demoCoSoId, ma_lien_thong: ma, ho_ten: 'BS. Dùng Thử', chuc_danh: 'Bác sĩ', trang_thai: 'DA_THEM', lan_dang_nhap_cuoi: now });
  return { coSoId: demoCoSoId, bacSiId: id, maBs: ma, maCoSo: config.dsCoSo[0] || 'DEMO01' };
}

/** Lấy token bác sĩ THẬT từ hệ thống giả lập, để chức năng "gửi đơn" hoạt động. */
async function tokenBacSiMock(maCoSo, maBs) {
  const post = async (p, body, token) => {
    const r = await fetch(config.apiUrl + p, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { authorization: 'bearer ' + token } : {}) },
      body: JSON.stringify(body),
    });
    return r.json().catch(() => ({}));
  };
  const cs = await post('/api/auth/dang-nhap-co-so-kham-chua-benh', { ma_lien_thong_co_so_kham_chua_benh: maCoSo, password: 'demo' });
  if (cs.token) await post('/api/v1/them-bac-si', { ma_lien_thong_bac_si: maBs }, cs.token);
  const bs = await post('/api/auth/dang-nhap-bac-si', { ma_lien_thong_bac_si: maBs, ma_lien_thong_co_so_kham_chua_benh: maCoSo, password: 'demo' });
  return bs.token || 'demo';
}

async function autoLogin(req, res, next) {
  const canPhien = req.path.startsWith('/api') || req.path === '/' || req.path === '/app' || req.path === '/app.html';
  if (!canPhien) return next();
  try {
    await resetNeuSangNgay();
    const sid = parseCookies(req.headers.cookie)[COOKIE];
    const co = sid && (await one('SELECT 1 AS x FROM phien_lam_viec WHERE id = ? AND het_han > ?', bam(sid), nowStr()));
    if (!co) {
      const { coSoId, bacSiId, maBs, maCoSo } = await taoBacSiDemo();
      const tokenThat = await tokenBacSiMock(maCoSo, maBs);
      const id = crypto.randomBytes(32).toString('hex');
      await insert('phien_lam_viec', { id: bam(id), loai: 'BAC_SI', co_so_id: coSoId, bac_si_id: bacSiId, token: maHoa(Buffer.from(tokenThat, 'utf8')), het_han: nowStr(new Date(Date.now() + config.tokenTtlMs)) });
      res.cookie(COOKIE, id, { httpOnly: true, sameSite: 'lax', secure: config.cookieSecure, path: '/', maxAge: config.tokenTtlMs });
      req.headers.cookie = (req.headers.cookie ? req.headers.cookie + '; ' : '') + COOKIE + '=' + id; // để napPhien thấy ngay
    }
  } catch (e) {
    console.error('autoLogin:', e.message);
  }
  next();
}

async function gioiHanTao(req, res, next) {
  if (req.method === 'POST' && req.path === '/' && req.phien?.bac_si_id) {
    const r = await one('SELECT COUNT(*) AS n FROM don_thuoc WHERE bac_si_id = ? AND substr(created_at,1,10) = ?', req.phien.bac_si_id, homNayVN());
    if (r.n >= GIOI_HAN)
      return res.status(429).json({ errors: [`Bản dùng thử chỉ cho tạo tối đa ${GIOI_HAN} đơn mỗi ngày. Liên hệ ${banQuyen.DIEN_THOAI} để dùng bản đầy đủ.`] });
  }
  next();
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));
app.use('/api', (req, res, next) => {
  if (req.method === 'POST' && !req.is('application/json') && !req.is('application/octet-stream'))
    return res.status(415).json({ errors: ['Yêu cầu phải dùng Content-Type: application/json'] });
  next();
});
app.use(banQuyen.router);
app.use('/mock', require('./src/mock'));
app.use('/mock-ky-so', require('./src/mock-ky-so'));
app.use(autoLogin);
app.use('/api', auth.napPhien);
app.use('/api/don-thuoc', gioiHanTao);

// DEMO: chế độ "gửi thật có nhập tay" (mặc định TẮT; bật bằng CHO_GUI_THAT=1).
// Cung cấp GET /api/demo/cau-hinh và POST /api/demo/gui-that/:id. KHÔNG lưu tài khoản/chữ ký.
app.use(require('./src/gui-that'));

// DEMO: ký số + gửi, cho người dùng tự nhập tên người ký mỗi lần (KHÔNG lưu lâu dài).
app.post('/api/demo/ky-gui/:id', async (req, res) => {
  if (!req.phien?.bac_si_id) return res.status(401).json({ errors: ['Chưa đăng nhập'] });
  const id = Number(req.params.id);
  const hoTen = (String(req.body?.ho_ten || '').trim() || 'BS. Dùng Thử').slice(0, 200);
  const chucDanh = (String(req.body?.chuc_danh || '').trim() || 'Bác sĩ').slice(0, 100);
  // Tên người ký chỉ dùng để in trên đơn mẫu; dữ liệu demo tự xóa mỗi ngày.
  await run('UPDATE bac_si SET ho_ten = ?, chuc_danh = ?, updated_at = ? WHERE id = ?', hoTen, chucDanh, nowStr(), req.phien.bac_si_id);
  // Gắn "chữ ký" giả lập để đơn được đánh dấu ĐÃ KÝ SỐ (ký thủ công, không phải chữ ký thật).
  await run("UPDATE don_thuoc SET signature = ?, updated_at = ? WHERE id = ? AND bac_si_id = ?", 'DEMO-KHONG-PHAI-CHU-KY-THAT', nowStr(), id, req.phien.bac_si_id);
  req.phien.ten_bac_si = hoTen; // để nhãn lịch sử/đơn dùng tên mới ngay
  const kq = await sv.guiMotDon(req.phien, id);
  res.status(kq.status || 200).json(kq);
});

app.use('/api/auth', auth.router);
app.use('/api/admin', require('./src/routes/admin'));
app.use('/api/don-thuoc', require('./src/routes/donthuoc'));
app.use('/api/don-mau', require('./src/routes/donmau'));
app.use('/api/import', require('./src/routes/importexcel'));
app.use('/api/ky-so', require('./src/routes/kyso'));
app.use('/api/mau-in', require('./src/routes/mauin'));
app.use('/api/dm', require('./src/routes/danhmuc').router);
app.use('/api/bao-cao', require('./src/routes/baocao'));
app.use('/api', require('./src/routes/tongquan'));
app.use('/api', (req, res) => res.status(404).json({ errors: ['API không tồn tại'] }));

app.get('/', (req, res) => res.redirect('/app'));
app.get(['/bac-si', '/quan-tri'], (req, res) => res.redirect('/app'));
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ errors: [status < 500 ? err.message : 'Lỗi hệ thống: ' + err.message] });
});

async function khoiDong() {
  await db.init();
  await resetNeuSangNgay();
  return new Promise((resolve, reject) => {
    const server = app.listen(config.port, (err) => {
      if (err) return reject(err);
      console.log(`BẢN DEMO Liên thông đơn thuốc chạy tại http://localhost:${config.port}`);
      console.log(`CSDL SQLite: ${path.join(config.dataDir, 'demo.sqlite')} · giới hạn ${GIOI_HAN} đơn/ngày · API giả lập`);
      resolve(server);
    });
  });
}

if (require.main === module) khoiDong().catch((e) => { console.error(e); process.exit(1); });
module.exports = { app, khoiDong, _noiBo: { seedDanhMuc, resetNeuSangNgay, taoBacSiDemo, homNayVN, GIOI_HAN } };
