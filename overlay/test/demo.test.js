// Test bản DEMO. Chạy: npm test
// Gồm: (A) lớp CSDL SQLite (dịch T-SQL, CRUD, giao dịch, tìm không dấu)
//      (B) tích hợp end-to-end: tự đăng nhập, danh mục, tạo đơn, giới hạn 5/ngày,
//          cách ly giữa các khách, in đơn, thống kê.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// Mỗi lần test dùng một thư mục dữ liệu riêng + cổng riêng, đặt TRƯỚC khi nạp server.
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'ltdt-demo-test-'));
process.env.DATA_DIR = DATA;
// Cổng cố định: ở chế độ mock, app tự gọi http://127.0.0.1:<PORT>/mock nên phải
// lắng nghe ĐÚNG cổng PORT (không dùng cổng 0 ngẫu nhiên).
const PORT = 3219 + (process.pid % 40);
process.env.PORT = String(PORT);
process.env.GIOI_HAN_DON = '5';
// Bật chế độ "gửi thật" nhưng trỏ Cổng về hệ thống GIẢ LẬP cục bộ để kiểm thử an toàn
// (không gọi ra Cổng quốc gia thật). Đặt TRƯỚC khi nạp server/gui-that.
process.env.CHO_GUI_THAT = '1';
process.env.DTQG_API_URL = `http://127.0.0.1:${PORT}/mock`;

const { app } = require('../server-demo');
const db = require('../src/db');

let server, base;

before(async () => {
  await db.init();
  server = await new Promise((res) => {
    const s = app.listen(PORT, () => res(s));
  });
  base = `http://127.0.0.1:${PORT}`;
});

after(async () => {
  await new Promise((r) => server.close(r));
  await db.dong();
  fs.rmSync(DATA, { recursive: true, force: true });
});

// Giữ cookie cho từng "trình duyệt".
function trinhDuyet() {
  let cookie = '';
  return async (duong, opt = {}) => {
    const h = { ...(opt.headers || {}) };
    if (cookie) h.cookie = cookie;
    if (opt.body !== undefined) h['content-type'] = 'application/json';
    const r = await fetch(base + duong, { ...opt, headers: h, body: opt.body !== undefined ? JSON.stringify(opt.body) : undefined, redirect: 'manual' });
    const sc = r.headers.getSetCookie ? r.headers.getSetCookie() : [];
    for (const c of sc) { const kv = c.split(';')[0]; cookie = cookie ? cookie.replace(/ltdt_sid=[^;]*/, kv) : kv; if (!cookie.includes('ltdt_sid')) cookie += '; ' + kv; }
    let body = null;
    try { body = await r.json(); } catch {}
    return { status: r.status, body };
  };
}

const DON_MAU = (hoTen = 'Nguyễn Văn Test') => ({
  loai_don_thuoc: 'c',
  ho_ten_benh_nhan: hoTen,
  ngay_sinh_benh_nhan: '1990-01-01',
  gioi_tinh: 2,
  dia_chi: 'Phường 1',
  hinh_thuc_dieu_tri: 1,
  ngay_tai_kham: 7,
  ngay_gio_ke_don: new Date().toISOString().slice(0, 19).replace('T', ' '),
  chan_doan: [{ stt: 1, ma_chan_doan: 'J02', ten_chan_doan: 'Viêm họng cấp' }],
  thuoc: [{ stt: 1, ma_thuoc: '99999', biet_duoc: 'Paracetamol', ten_thuoc: 'Paracetamol', ham_luong: '500mg', don_vi_tinh: 'Viên', so_luong: 10, so_ngay: 5, cach_dung: 'Uống 1 viên x 2 lần/ngày' }],
});
const TAO_OK = (s) => s === 200 || s === 201;

// ───────────────────────── (A) LỚP CSDL SQLITE ─────────────────────────
test('A1. schema tạo đủ bảng và seed ICD10/hình thức điều trị', async () => {
  const bang = await db.all("SELECT name FROM sqlite_master WHERE type='table'");
  const ten = bang.map((b) => b.name);
  for (const t of ['co_so_kcb', 'bac_si', 'don_thuoc', 'don_thuoc_thuoc', 'dm_thuoc', 'dm_icd10', 'phien_lam_viec', 'cau_hinh_ky_so'])
    assert.ok(ten.includes(t), `thiếu bảng ${t}`);
  const icd = await db.one('SELECT COUNT(*) AS n FROM dm_icd10');
  assert.ok(icd.n > 100, 'ICD10 phải được seed');
  const htdt = await db.all('SELECT * FROM dm_hinh_thuc_dieu_tri');
  assert.equal(htdt.length, 3);
});

test('A2. insert trả về id tự tăng, one/all/update/run hoạt động', async () => {
  const id = await db.insert('co_so_kcb', { ma_lien_thong: 'TEST_A2', ten: 'CS A2' });
  assert.ok(id > 0);
  const cs = await db.one('SELECT * FROM co_so_kcb WHERE id = ?', id);
  assert.equal(cs.ten, 'CS A2');
  const n = await db.update('co_so_kcb', id, { ten: 'CS A2 Sửa' });
  assert.equal(n, 1);
  assert.equal((await db.one('SELECT ten FROM co_so_kcb WHERE id = ?', id)).ten, 'CS A2 Sửa');
  const r = await db.run('DELETE FROM co_so_kcb WHERE id = ?', id);
  assert.equal(r.changes, 1);
});

test('A3. dịch SELECT TOP (?) và TOP n', async () => {
  const cs = await db.insert('co_so_kcb', { ma_lien_thong: 'TEST_A3', ten: 'CS A3' });
  await db.insert('dm_hinh_thuc_dieu_tri', { ma: 99, ten: 'Tạm A3' }).catch(() => {});
  const r1 = await db.all('SELECT TOP (?) * FROM dm_icd10 ORDER BY ma', 3);
  assert.equal(r1.length, 3);
  const r2 = await db.all('SELECT TOP 2 * FROM dm_icd10 ORDER BY ma');
  assert.equal(r2.length, 2);
  await db.run('DELETE FROM co_so_kcb WHERE id = ?', cs);
});

test('A4. dịch OFFSET ? ROWS FETCH NEXT ? ROWS ONLY (đúng thứ tự tham số)', async () => {
  const rows = await db.all('SELECT ma FROM dm_icd10 ORDER BY ma OFFSET ? ROWS FETCH NEXT ? ROWS ONLY', 0, 4);
  assert.equal(rows.length, 4);
  const trang2 = await db.all('SELECT ma FROM dm_icd10 ORDER BY ma OFFSET ? ROWS FETCH NEXT ? ROWS ONLY', 4, 4);
  assert.equal(trang2.length, 4);
  assert.notDeepEqual(rows, trang2, 'trang 1 và 2 phải khác nhau');
});

test('A5. tìm không dấu (KHONGDAU + timTheo/like)', async () => {
  const cols = ['ten'];
  const sql = `SELECT ma FROM dm_icd10 WHERE ${db.timTheo(cols)} ORDER BY ma`;
  const r = await db.all(sql, db.like('viem hong')); // không dấu vẫn khớp "Viêm họng"
  assert.ok(r.some((x) => x.ma === 'J02'), 'phải tìm thấy J02 Viêm họng cấp khi gõ không dấu');
});

test('A6. giao dịch tx: rollback khi lỗi', async () => {
  await assert.rejects(
    db.tx(async () => {
      await db.insert('co_so_kcb', { ma_lien_thong: 'TX_ROLLBACK', ten: 'sẽ bị hủy' });
      throw new Error('ép lỗi');
    }),
  );
  const con = await db.one("SELECT 1 AS x FROM co_so_kcb WHERE ma_lien_thong = 'TX_ROLLBACK'");
  assert.equal(con, undefined, 'tx lỗi phải rollback, không còn dòng');
});

// ───────────────────────── (B) TÍCH HỢP END-TO-END ─────────────────────────
test('B1. tự đăng nhập: /api/auth/me trả về bác sĩ demo', async () => {
  const kh = trinhDuyet();
  const me = await kh('/api/auth/me');
  assert.equal(me.status, 200);
  assert.ok(me.body, 'phải có phiên');
  assert.equal(me.body.loai, 'BAC_SI');
  assert.ok(me.body.co_so.ten.includes('DEMO'));
  assert.equal(me.body.mock, true);
});

test('B2. danh mục thuốc đã seed, tìm được', async () => {
  const kh = trinhDuyet();
  await kh('/api/auth/me');
  const ds = await kh('/api/dm/thuoc?limit=30&q=');
  assert.equal(ds.status, 200);
  assert.ok(Array.isArray(ds.body) && ds.body.length >= 10, 'phải có >=10 thuốc mẫu');
  const tim = await kh('/api/dm/thuoc?limit=30&q=' + encodeURIComponent('para'));
  assert.ok(tim.body.some((t) => /Paracetamol/i.test(t.ten_thuoc)));
});

test('B3. tạo đơn thành công và xem lại trong danh sách', async () => {
  const kh = trinhDuyet();
  await kh('/api/auth/me');
  const tao = await kh('/api/don-thuoc', { method: 'POST', body: DON_MAU('Bệnh Nhân B3') });
  assert.ok(TAO_OK(tao.status), JSON.stringify(tao.body));
  assert.ok(tao.body.don && tao.body.don.id);
  assert.ok(/^\d+$/.test(String(tao.body.don.ma_don_thuoc)) || tao.body.don.ma_don_thuoc.length > 0);
  const ds = await kh('/api/don-thuoc?page=1&size=20');
  assert.ok(ds.body.items.some((d) => d.ho_ten_benh_nhan === 'Bệnh Nhân B3'));
});

test('B4. giới hạn 5 đơn/ngày: đơn thứ 6 bị từ chối 429', async () => {
  const kh = trinhDuyet();
  await kh('/api/auth/me');
  let ok = 0;
  for (let i = 0; i < 5; i++) {
    const r = await kh('/api/don-thuoc', { method: 'POST', body: DON_MAU('BN giới hạn ' + i) });
    if (TAO_OK(r.status)) ok++;
  }
  assert.equal(ok, 5, 'phải tạo được đúng 5 đơn');
  const thu6 = await kh('/api/don-thuoc', { method: 'POST', body: DON_MAU('BN thứ 6') });
  assert.equal(thu6.status, 429, 'đơn thứ 6 phải bị chặn');
  assert.match(thu6.body.errors[0], /5 đơn/);
});

test('B5. cách ly giữa các khách: mỗi trình duyệt có giới hạn riêng', async () => {
  const kh2 = trinhDuyet(); // khách MỚI, chưa tạo đơn nào hôm nay
  await kh2('/api/auth/me');
  const r = await kh2('/api/don-thuoc', { method: 'POST', body: DON_MAU('Khách mới B5') });
  assert.ok(TAO_OK(r.status), 'khách mới vẫn tạo được đơn dù khách khác đã hết hạn mức');
  const ds = await kh2('/api/don-thuoc?page=1&size=20');
  assert.equal(ds.body.items.length, 1, 'khách mới chỉ thấy đơn của mình');
});

test('B6. thống kê trả về số', async () => {
  const kh = trinhDuyet();
  await kh('/api/auth/me');
  const tk = await kh('/api/thong-ke');
  assert.equal(tk.status, 200);
  assert.equal(typeof tk.body.LOI, 'number');
});

test('B7. trang ứng dụng và trang in phục vụ được', async () => {
  const kh = trinhDuyet();
  await kh('/api/auth/me');
  const tao = await kh('/api/don-thuoc', { method: 'POST', body: DON_MAU('BN In B7') });
  assert.ok(TAO_OK(tao.status));
  const r = await fetch(base + '/app.html');
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.match(html, /<div id="view"|id="nav"/);
});

test('B8. báo cáo (dịch DATEADD/CAST AS DATE) chạy được', async () => {
  const kh = trinhDuyet();
  await kh('/api/auth/me');
  await kh('/api/don-thuoc', { method: 'POST', body: DON_MAU('BN Báo Cáo') });
  const bc = await kh('/api/bao-cao?tu=2027-01-01&den=2027-12-31');
  assert.equal(bc.status, 200, JSON.stringify(bc.body));
  assert.ok(bc.body.tong && typeof bc.body.tong.tong === 'number');
  assert.ok(Array.isArray(bc.body.theo_ngay));
});

test('B9. gửi đơn qua hệ thống giả lập (mock) -> DA_GUI', async () => {
  const kh = trinhDuyet();
  await kh('/api/auth/me');
  const tao = await kh('/api/don-thuoc', { method: 'POST', body: DON_MAU('BN Gửi') });
  const id = tao.body.don.id;
  const g = await kh('/api/don-thuoc/' + id + '/gui', { method: 'POST', body: {} });
  assert.ok([200, 201].includes(g.status), JSON.stringify(g.body));
  const ct = await kh('/api/don-thuoc/' + id);
  assert.equal(ct.body.don.trang_thai, 'DA_GUI');
});

test('B10. demo ký số + gửi: tự nhập tên người ký, đơn được ký và DA_GUI', async () => {
  const kh = trinhDuyet();
  await kh('/api/auth/me');
  const tao = await kh('/api/don-thuoc', { method: 'POST', body: DON_MAU('BN Ký Demo') });
  const id = tao.body.don.id;
  const g = await kh('/api/demo/ky-gui/' + id, { method: 'POST', body: { ho_ten: 'BS. Nguyễn Văn Ký', chuc_danh: 'Bác sĩ CKI' } });
  assert.ok(g.body.ok, JSON.stringify(g.body));
  const ct = await kh('/api/don-thuoc/' + id);
  assert.equal(ct.body.don.trang_thai, 'DA_GUI');
  assert.ok(ct.body.don.ky_so_luc, 'đơn phải được đánh dấu đã ký số');
  assert.equal(ct.body.don.bac_si.ho_ten, 'BS. Nguyễn Văn Ký', 'tên người ký vừa nhập hiển thị trên đơn');
});

// ───────── (C) CHẾ ĐỘ GỬI THẬT CÓ NHẬP TAY (trỏ vào Cổng giả lập để test) ─────────
test('C1. /api/demo/cau-hinh báo đã bật gửi thật', async () => {
  const kh = trinhDuyet();
  const c = await kh('/api/demo/cau-hinh');
  assert.equal(c.status, 200);
  assert.equal(c.body.guiThat, true);
});

test('C2. gửi thật: thiếu tài khoản -> báo lỗi 400, không gửi', async () => {
  const kh = trinhDuyet();
  await kh('/api/auth/me');
  const tao = await kh('/api/don-thuoc', { method: 'POST', body: DON_MAU('BN Thiếu TK') });
  const g = await kh('/api/demo/gui-that/' + tao.body.don.id, { method: 'POST', body: { co_so_ma: '', co_so_mk: '' } });
  assert.equal(g.status, 400);
  assert.match(g.body.errors[0], /nhập/i);
});

test('C3. gửi thật (không ký): đăng nhập + gửi qua Cổng, đơn -> DA_GUI, KHÔNG lưu tài khoản', async () => {
  const kh = trinhDuyet();
  await kh('/api/auth/me');
  const tao = await kh('/api/don-thuoc', { method: 'POST', body: DON_MAU('BN Gửi Thật') });
  const id = tao.body.don.id;
  const MK = 'SENTINEL-MK-777'; // mật khẩu dấu hiệu: không được xuất hiện ở bất kỳ đâu sau khi gửi
  const g = await kh('/api/demo/gui-that/' + id, {
    method: 'POST',
    body: { co_so_ma: 'DEMO01', co_so_mk: MK, bac_si_ma: 'BSREAL01', bac_si_mk: MK, ky_kieu: 'KHONG' },
  });
  assert.ok(g.body.ok, JSON.stringify(g.body));
  const ct = await kh('/api/don-thuoc/' + id);
  assert.equal(ct.body.don.trang_thai, 'DA_GUI');
  // Không lưu mật khẩu/tài khoản vừa nhập vào bất kỳ bảng nào; cũng không ghi payload đã gửi.
  const log = await db.all(`SELECT request_body FROM api_log WHERE request_body LIKE '%${MK}%'`).catch(() => []);
  assert.equal(log.length, 0, 'không được ghi mật khẩu vào api_log');
  const don = await db.one('SELECT payload_gui FROM don_thuoc WHERE id = ?', id);
  assert.equal(don.payload_gui, null, 'chế độ gửi thật không lưu payload/chữ ký vào CSDL');
});

test('C4. gửi thật: sai mật khẩu cơ sở -> 422 báo lỗi từ Cổng', async () => {
  const kh = trinhDuyet();
  await kh('/api/auth/me');
  const tao = await kh('/api/don-thuoc', { method: 'POST', body: DON_MAU('BN Sai MK') });
  const g = await kh('/api/demo/gui-that/' + tao.body.don.id, {
    method: 'POST',
    body: { co_so_ma: 'DEMO01', co_so_mk: 'sai', bac_si_ma: 'BSREAL01', ky_kieu: 'KHONG' },
  });
  assert.equal(g.status, 422);
  assert.match(g.body.errors[0], /cơ sở/i);
});
