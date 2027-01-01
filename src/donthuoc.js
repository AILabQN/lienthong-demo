// Nghiệp vụ đơn thuốc: sinh mã đơn, kiểm tra hợp lệ, dựng payload API VII.
// Các hàm ở đây thuần (không truy cập DB) để dễ kiểm thử.
const config = require('./config');
const { duocKeDaiNgay } = require('./benh-dai-ngay');

const LOAI_DON = {
  c: 'Đơn thuốc thông thường',
  n: 'Đơn thuốc gây nghiện',
  h: 'Đơn thuốc hướng thần & tiền chất',
  y: 'Đơn thuốc y học cổ truyền',
};
// 7 ký tự giữa: Thông tư ghi 0-9, a-z; hệ thống quốc gia thực tế nhận cả chữ hoa (vd 51002AL10353-c).
const MA_DON_RE = /^[0-9A-Za-z]{12}-[chny]$/;
const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';

// ---------- Ngày giờ ----------
const pad = (n) => String(n).padStart(2, '0');

function nowStr(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function parseIsoDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getFullYear() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]) ? d : null;
}

function toDmy(iso) {
  const d = parseIsoDate(iso);
  return d ? `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}` : null;
}

/** Số ngày của một khoảng, tính cả ngày đầu và ngày cuối. */
function soNgayCuaDot(tu, den) {
  const a = parseIsoDate(tu);
  const b = parseIsoDate(den);
  return a && b ? Math.round((b - a) / 86400000) + 1 : null;
}

function monthsBetween(from, to) {
  let m = (to.getFullYear() - from.getFullYear()) * 12 + (to.getMonth() - from.getMonth());
  if (to.getDate() < from.getDate()) m -= 1;
  return m;
}

// ---------- Mã đơn (R1) ----------
/**
 * Mã đơn 14 ký tự: mã cơ sở (5) + 2 số cuối của năm kê + số thứ tự 5 chữ số + '-' + loại, vd 517962700001-c.
 * Số thứ tự chung cho mọi loại đơn của cơ sở, mỗi năm bắt đầu lại từ 00001.
 * @param soCuoi hàm nhận 7 ký tự đầu, trả về số thứ tự lớn nhất đã dùng
 */
async function taoMaDon(maBhyt, loai, ngayKe, soCuoi) {
  if (!/^[0-9A-Za-z]{5}$/.test(maBhyt || '')) throw new Error('Mã BHYT cơ sở phải gồm đúng 5 ký tự chữ/số (cấu hình ở trang Quản trị).');
  if (!LOAI_DON[loai]) throw new Error('Loại đơn thuốc không hợp lệ');
  const dau = maBhyt + ngayKe.slice(2, 4);
  const so = (await soCuoi(dau)) + 1;
  if (so > 99999) throw new Error(`Đã dùng hết số thứ tự đơn thuốc của năm ${ngayKe.slice(0, 4)}`);
  return `${dau}${String(so).padStart(5, '0')}-${loai}`;
}

/** Đổi hậu tố loại của mã đơn (khi sửa loại đơn ở bản nháp). */
const doiLoaiMaDon = (ma, loai) => ma.slice(0, 12) + '-' + loai;

const str = (v) => (v == null ? '' : String(v).trim());

/** Tên thuốc gửi đi: tên + hàm lượng (bỏ hàm lượng nếu tên đã có sẵn). */
function tenGui(t) {
  const ten = str(t.ten_thuoc);
  const hl = str(t.ham_luong);
  const gon = (x) => x.toLowerCase().replace(/\s+/g, '');
  return !hl || gon(ten).includes(gon(hl)) ? ten : `${ten} ${hl}`;
}

// ---------- Kiểm tra hợp lệ (tài liệu API mục VII + Thông tư 26/2025/TT-BYT) ----------
const isInt = (v) => Number.isInteger(Number(v)) && str(v) !== '';

/** Giới hạn số ngày dùng thuốc: Thông tư 26/2025 Điều 6 khoản 8, Điều 7, 8, 9. */
function kiemTraSoNgay(don, e, w) {
  const loai = don.loai_don_thuoc;
  if (loai === 'y') return; // Thông tư 26 chỉ áp dụng cho thuốc hóa dược, sinh phẩm
  const ma = (don.chan_doan || []).map((c) => str(c.ma_chan_doan).toUpperCase());
  const dots = (don.dot_dung || []).map((d) => soNgayCuaDot(d.tu_ngay, d.den_ngay)).filter((n) => n > 0);
  const tongDot = dots.reduce((a, b) => a + b, 0);
  const ngay = Math.max(0, tongDot, ...(don.thuoc || []).map((t) => Number(t.so_ngay) || 0));

  if (loai === 'c') {
    if (ngay > 90) e.push(`Số ngày dùng thuốc (${ngay}) vượt tối đa 90 ngày (Điều 6 khoản 8)`);
    else if (ngay > 30 && !ma.some(duocKeDaiNgay))
      w.push(`Kê ${ngay} ngày nhưng không có chẩn đoán nào thuộc danh mục được kê trên 30 ngày (Phụ lục VII)`);
  }
  if (loai === 'n') {
    const ungThu = ma.some((m) => /^C\d/.test(m));
    if (ngay > 30) e.push(`Đơn thuốc gây nghiện tối đa 30 ngày, đang kê ${ngay} ngày (Điều 8)`);
    else if (!ungThu && ngay > 7) w.push(`Thuốc gây nghiện điều trị bệnh cấp tính không quá 7 ngày, đang kê ${ngay} ngày (Điều 7)`);
    if (dots.length > 3) e.push('Đơn thuốc gây nghiện tối đa 3 đợt điều trị (Điều 8)');
    if (dots.some((n) => n > 10)) e.push('Mỗi đợt thuốc gây nghiện không quá 10 ngày (Điều 8)');
  }
  if (loai === 'h') {
    if (ngay > 30) e.push(`Đơn thuốc hướng thần, tiền chất tối đa 30 ngày, đang kê ${ngay} ngày (Điều 9)`);
    else if (ngay > 10) w.push(`Kê ${ngay} ngày: bệnh cấp tính chỉ được kê thuốc hướng thần, tiền chất tối đa 10 ngày (Điều 9)`);
  }
}

/**
 * @param don  đối tượng đơn (các cột don_thuoc) + mảng chan_doan, thuoc, dot_dung
 * @returns {{errors: string[], warnings: string[]}}
 */
function kiemTra(don) {
  const e = [];
  const w = [];
  const maxLen = (v, n, ten) => str(v).length > n && e.push(`${ten} tối đa ${n} ký tự`);
  const req = (v, ten) => !str(v) && e.push(`${ten} là bắt buộc`);

  const loai = don.loai_don_thuoc;
  if (!LOAI_DON[loai]) e.push('Loại đơn thuốc phải là c, h, n hoặc y');
  if (!MA_DON_RE.test(don.ma_don_thuoc || '')) e.push('Mã đơn thuốc không đúng cấu trúc 14 ký tự');
  else if (don.ma_don_thuoc.slice(-1) !== loai) e.push('Hậu tố mã đơn không khớp loại đơn thuốc');

  // Bệnh nhân
  req(don.ho_ten_benh_nhan, 'Họ tên bệnh nhân');
  maxLen(don.ho_ten_benh_nhan, 500, 'Họ tên bệnh nhân');
  const keDate = new Date(String(don.ngay_gio_ke_don || nowStr()).replace(' ', 'T'));
  const dob = parseIsoDate(don.ngay_sinh_benh_nhan);
  if (!dob) e.push('Ngày sinh bệnh nhân là bắt buộc và phải hợp lệ');
  else if (dob > keDate) e.push('Ngày sinh không được sau ngày kê đơn');
  if (![1, 2, 3].includes(Number(don.gioi_tinh))) e.push('Giới tính là bắt buộc (1: chưa rõ, 2: nam, 3: nữ)');
  maxLen(don.ma_dinh_danh_y_te, 10, 'Mã định danh y tế');
  if (str(don.ma_dinh_danh_cong_dan) && !/^\d{12}$/.test(str(don.ma_dinh_danh_cong_dan)))
    e.push('Mã định danh công dân phải gồm đúng 12 chữ số');
  // Tài liệu ghi 10 ký tự; thẻ thực tế HIS đang gửi dài 15 (thẻ cũ) hoặc 17 ký tự (thẻ theo CCCD).
  if (str(don.ma_the_bhyt) && !/^[0-9A-Za-z]{10,17}$/.test(str(don.ma_the_bhyt))) e.push('Mã BHYT phải gồm 10–17 chữ/số (mã số 10 ký tự hoặc số thẻ đầy đủ)');
  if (str(don.can_nang) && !(Number(don.can_nang) > 0 && Number(don.can_nang) < 500)) e.push('Cân nặng không hợp lệ');
  req(don.dia_chi, 'Địa chỉ bệnh nhân');
  maxLen(don.dia_chi, 500, 'Địa chỉ bệnh nhân');
  maxLen(don.thong_tin_nguoi_giam_ho, 500, 'Thông tin người giám hộ');
  if (dob && monthsBetween(dob, keDate) < 72) {
    if (!str(don.thong_tin_nguoi_giam_ho)) e.push('Bệnh nhân dưới 72 tháng tuổi: bắt buộc nhập thông tin người giám hộ (họ tên, SĐT, địa chỉ)');
    if (!str(don.can_nang)) e.push('Bệnh nhân dưới 72 tháng tuổi: bắt buộc ghi cân nặng (Thông tư 26/2025, Điều 6)');
  }
  if (str(don.so_dien_thoai_nguoi_kham_benh) && !/^\d{9,12}$/.test(str(don.so_dien_thoai_nguoi_kham_benh)))
    e.push('Số điện thoại chỉ gồm 9–12 chữ số');

  // Chẩn đoán
  const cd = don.chan_doan || [];
  if (!cd.length) e.push('Cần ít nhất 1 chẩn đoán');
  cd.forEach((c, i) => {
    const t = `Chẩn đoán #${i + 1}`;
    req(c.ma_chan_doan, `${t}: mã ICD10`);
    req(c.ten_chan_doan, `${t}: tên chẩn đoán`);
  });

  maxLen(don.luu_y, 2000, 'Lưu ý');
  maxLen(don.loi_dan, 2000, 'Lời dặn');

  if (loai === 'c' && !isInt(don.hinh_thuc_dieu_tri)) e.push('Đơn thuốc cơ bản bắt buộc chọn hình thức điều trị');

  // Đợt dùng thuốc
  const dd = don.dot_dung || [];
  if (['h', 'n', 'y'].includes(loai) && !dd.length) e.push('Đơn loại h, n, y bắt buộc có đợt dùng thuốc');
  dd.forEach((d, i) => {
    const t = `Đợt dùng #${i + 1}`;
    if (!(isInt(d.dot) && Number(d.dot) >= 1)) e.push(`${t}: số đợt phải là số nguyên ≥ 1`);
    const tu = parseIsoDate(d.tu_ngay);
    const den = parseIsoDate(d.den_ngay);
    if (!tu) e.push(`${t}: từ ngày không hợp lệ`);
    if (!den) e.push(`${t}: đến ngày không hợp lệ`);
    if (tu && den && den < tu) e.push(`${t}: đến ngày phải sau hoặc bằng từ ngày`);
    if (loai === 'y' && !(isInt(d.so_thang_thuoc) && Number(d.so_thang_thuoc) >= 1))
      e.push(`${t}: đơn y học cổ truyền bắt buộc số thang thuốc`);
  });

  // Thuốc
  const th = don.thuoc || [];
  if (!th.length) e.push('Cần ít nhất 1 thuốc');
  th.forEach((x, i) => {
    const t = `Thuốc #${i + 1}`;
    maxLen(x.ma_thuoc, 20, `${t}: mã thuốc`);
    req(x.biet_duoc, `${t}: biệt dược/hoạt chất`);
    maxLen(x.biet_duoc, 500, `${t}: biệt dược`);
    req(x.ten_thuoc, `${t}: tên thuốc`);
    maxLen(tenGui(x), 500, `${t}: tên thuốc kèm hàm lượng`);
    req(x.don_vi_tinh, `${t}: đơn vị tính`);
    maxLen(x.don_vi_tinh, 500, `${t}: đơn vị tính`);
    if (!(Number(x.so_luong) > 0)) e.push(`${t}: số lượng phải > 0`);
    req(x.cach_dung, `${t}: cách dùng`);
    maxLen(x.cach_dung, 500, `${t}: cách dùng`);
    if (str(x.so_ngay) && !(isInt(x.so_ngay) && Number(x.so_ngay) >= 1)) e.push(`${t}: số ngày dùng phải là số nguyên ≥ 1`);
  });
  const thieu = (k) => th.map((x, i) => (str(x[k]) ? 0 : i + 1)).filter(Boolean);
  if (thieu('ma_thuoc').length) w.push(`Thuốc #${thieu('ma_thuoc').join(', #')} chưa có mã thuốc quốc gia (tài liệu API ghi bắt buộc; các đơn HIS đã gửi đang để trống)`);
  if (thieu('so_ngay').length) w.push(`Thuốc #${thieu('so_ngay').join(', #')} chưa ghi số ngày dùng (Thông tư 26/2025, Điều 6 khoản 6) nên không kiểm tra được giới hạn ngày`);
  kiemTraSoNgay(don, e, w);

  if (str(don.ngay_tai_kham) && !(isInt(don.ngay_tai_kham) && Number(don.ngay_tai_kham) >= 0))
    e.push('Ngày tái khám là số ngày (số nguyên ≥ 0) kể từ ngày kê');

  if (loai === 'y' && !str(don.loi_dan)) w.push('Đơn y học cổ truyền nên ghi cách sắc thuốc, cách uống thuốc trong lời dặn');

  return { errors: e, warnings: w };
}

// ---------- Payload API VII ----------
/** @param ch cấu hình liên thông của cơ sở (src/lien-thong.js); thiếu thì dùng .env */
function taoPayload(don, ch = {}) {
  const p = {};
  const set = (k, v) => {
    if (v === null || v === undefined || (typeof v === 'string' && v.trim() === '')) return;
    p[k] = typeof v === 'string' ? v.trim() : v;
  };
  const num = (v) => (str(v) === '' ? null : Number(v));

  set('loai_don_thuoc', don.loai_don_thuoc);
  set('ma_don_thuoc', don.ma_don_thuoc);
  set(ch.truongHoTen || config.truongHoTen, don.ho_ten_benh_nhan);
  set('ma_dinh_danh_y_te', don.ma_dinh_danh_y_te);
  set('ma_dinh_danh_cong_dan', don.ma_dinh_danh_cong_dan);
  set('ngay_sinh_benh_nhan', toDmy(don.ngay_sinh_benh_nhan));
  set('can_nang', num(don.can_nang));
  set('gioi_tinh', num(don.gioi_tinh));
  set(ch.truongBhyt || config.truongBhyt, don.ma_the_bhyt);
  set('thong_tin_nguoi_giam_ho', don.thong_tin_nguoi_giam_ho);
  set('dia_chi', don.dia_chi);
  p.chan_doan = (don.chan_doan || []).map((c) => ({
    ma_chan_doan: str(c.ma_chan_doan),
    ten_chan_doan: str(c.ten_chan_doan),
    ket_luan: str(c.ket_luan) || str(c.ten_chan_doan), // API thật từ chối nếu trống (422, 01/01/2027)
  }));
  set('luu_y', don.luu_y);
  set('hinh_thuc_dieu_tri', num(don.hinh_thuc_dieu_tri));
  // dot, tu_ngay, den_ngay: theo thủ tục spguidonthuocdientu_ngoaivien đang chạy thật.
  // ⚠ so_thang_thuoc (đơn y học cổ truyền): tài liệu không nêu tên trường, cần xác nhận.
  if ((don.dot_dung || []).length) {
    p.dot_dung_thuoc = don.dot_dung.map((d) => {
      const o = { dot: Number(d.dot), tu_ngay: toDmy(d.tu_ngay), den_ngay: toDmy(d.den_ngay) };
      if (str(d.so_thang_thuoc)) o[ch.truongSoThang || 'so_thang_thuoc'] = Number(d.so_thang_thuoc);
      return o;
    });
  }
  p.thong_tin_don_thuoc = (don.thuoc || []).map((t) => ({
    ma_thuoc: str(t.ma_thuoc),
    biet_duoc: str(t.biet_duoc),
    ten_thuoc: tenGui(t),
    don_vi_tinh: str(t.don_vi_tinh),
    so_luong: Number(t.so_luong),
    cach_dung: str(t.cach_dung),
  }));
  set('loi_dan', don.loi_dan);
  set('so_dien_thoai_nguoi_kham_benh', don.so_dien_thoai_nguoi_kham_benh);
  set('ngay_tai_kham', num(don.ngay_tai_kham));
  set('ngay_gio_ke_don', don.ngay_gio_ke_don);
  set('signature', don.signature);
  return p;
}

module.exports = { LOAI_DON, MA_DON_RE, nowStr, toDmy, parseIsoDate, monthsBetween, soNgayCuaDot, tenGui, taoMaDon, doiLoaiMaDon, kiemTra, taoPayload };
