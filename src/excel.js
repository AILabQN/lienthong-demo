// Import đơn thuốc từ Excel: sinh file mẫu và đọc file thành danh sách đơn.
// Cấu trúc: 4 sheet liên kết bằng cột "STT đơn" (giống mô hình dữ liệu don_thuoc + 3 bảng con).
const ExcelJS = require('exceljs');
const { parseIsoDate } = require('./donthuoc');

const SHEETS = {
  DonThuoc: [
    ['stt', 'STT đơn *', 10],
    ['ma_don_thuoc', 'Mã đơn (trống = tự sinh)', 20],
    ['loai_don_thuoc', 'Loại đơn * (c/n/h/y)', 12],
    ['ho_ten_benh_nhan', 'Họ tên bệnh nhân *', 26],
    ['ngay_sinh_benh_nhan', 'Ngày sinh * (dd/mm/yyyy)', 16, 'date'],
    ['gioi_tinh', 'Giới tính * (Nam/Nữ/Chưa rõ)', 14],
    ['can_nang', 'Cân nặng (kg, bắt buộc nếu < 72 tháng)', 14],
    ['ma_dinh_danh_cong_dan', 'CCCD (12 số)', 16, 'text'],
    ['ma_dinh_danh_y_te', 'Mã định danh y tế', 16, 'text'],
    ['ma_the_bhyt', 'Số thẻ/mã số BHYT', 20, 'text'],
    ['dia_chi', 'Địa chỉ *', 30],
    ['so_dien_thoai_nguoi_kham_benh', 'Số điện thoại', 14, 'text'],
    ['thong_tin_nguoi_giam_ho', 'Người giám hộ (bắt buộc nếu < 72 tháng)', 30],
    ['hinh_thuc_dieu_tri', 'Hình thức điều trị (số, bắt buộc loại c)', 14],
    ['luu_y', 'Lưu ý', 24],
    ['loi_dan', 'Lời dặn', 24],
    ['ngay_tai_kham', 'Tái khám sau (số ngày)', 12],
    ['ngay_gio_ke_don', 'Ngày giờ kê (dd/mm/yyyy hh:mm, trống = lúc nhập)', 20, 'datetime'],
  ],
  ChanDoan: [
    ['stt', 'STT đơn *', 10],
    ['ma_chan_doan', 'Mã ICD10 *', 12],
    ['ten_chan_doan', 'Tên chẩn đoán *', 36],
    ['ket_luan', 'Kết luận', 30],
  ],
  Thuoc: [
    ['stt', 'STT đơn *', 10],
    ['ma_thuoc', 'Mã thuốc (Cục QLD cấp)', 16, 'text'],
    ['biet_duoc', 'Hoạt chất *', 24],
    ['ten_thuoc', 'Tên thuốc *', 26],
    ['don_vi_tinh', 'Đơn vị tính *', 10],
    ['so_luong', 'Số lượng *', 10],
    ['cach_dung', 'Cách dùng *', 36],
    ['ham_luong', 'Hàm lượng', 14],
    ['so_ngay', 'Số ngày dùng', 12],
  ],
  DotDung: [
    ['stt', 'STT đơn *', 10],
    ['dot', 'Đợt *', 8],
    ['tu_ngay', 'Từ ngày * (dd/mm/yyyy)', 16, 'date'],
    ['den_ngay', 'Đến ngày * (dd/mm/yyyy)', 16, 'date'],
    ['so_thang_thuoc', 'Số thang (bắt buộc loại y)', 14],
  ],
};

const VI_DU = {
  DonThuoc: [
    [1, '', 'c', 'Nguyễn Văn An', '17/05/1980', 'Nam', 65, '001080012345', '', '', 'Số 1 Tràng Tiền, Hoàn Kiếm, Hà Nội', '0912345678', '', 1, '', 'Uống thuốc sau ăn', 7, ''],
    [2, '', 'y', 'Trần Thị Bình', '02/03/1965', 'Nữ', '', '', '', '', 'Thanh Xuân, Hà Nội', '', '', '', '', 'Sắc 3 bát nước còn 1 bát, uống ngày 1 thang', '', ''],
  ],
  ChanDoan: [
    [1, 'J02.9', 'Viêm họng cấp, không đặc hiệu', ''],
    [2, 'M54.5', 'Đau vùng thắt lưng', ''],
  ],
  Thuoc: [
    [1, 'VD-12345-20', 'Paracetamol', 'Panadol', 'Viên', 10, 'Uống 1 viên/lần, ngày 2 lần', '500mg', 5],
    [1, 'VD-23456-21', 'Amoxicillin', 'Amoxicillin', 'Viên', 14, 'Uống 1 viên/lần, ngày 2 lần', '500mg', 7],
    [2, 'DL-001', 'Đỗ trọng', 'Đỗ trọng', 'Gam', 120, 'Sắc uống', '', 7],
  ],
  DotDung: [[2, 1, '23/12/2026', '29/12/2026', 7]],
};

function toTieuDe(ws) {
  const h = ws.getRow(1);
  h.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  h.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B6E69' } };
  h.alignment = { wrapText: true, vertical: 'middle' };
  h.height = 32;
}

async function taoFileMau(hinhThuc = []) {
  const wb = new ExcelJS.Workbook();
  const hd = wb.addWorksheet('HuongDan');
  hd.columns = [{ width: 110 }];
  [
    'HƯỚNG DẪN NHẬP ĐƠN THUỐC TỪ EXCEL',
    '',
    '• Mỗi đơn là 1 dòng ở sheet DonThuoc, đánh số ở cột "STT đơn" (duy nhất trong file).',
    '• Chẩn đoán, thuốc, đợt dùng thuốc nhập ở các sheet ChanDoan, Thuoc, DotDung; mỗi dòng ghi "STT đơn" để gắn vào đơn tương ứng.',
    '• Cột có dấu * là bắt buộc. Ngày nhập dạng dd/mm/yyyy (hoặc định dạng ngày của Excel).',
    '• Loại đơn: c = thông thường, n = gây nghiện, h = hướng thần & tiền chất, y = y học cổ truyền.',
    '• Đơn loại c bắt buộc "Hình thức điều trị"; đơn loại n, h, y bắt buộc có đợt dùng thuốc; loại y bắt buộc số thang.',
    '• Bệnh nhân dưới 72 tháng tuổi bắt buộc cân nặng và thông tin người giám hộ (họ tên, SĐT, địa chỉ).',
    '• Số ngày dùng: để kiểm tra giới hạn theo Thông tư 26/2025/TT-BYT (thông thường 30 ngày; bệnh thuộc Phụ lục VII 90 ngày; gây nghiện 7/30 ngày; hướng thần 10/30 ngày).',
    '• Mã đơn để trống thì hệ thống tự sinh (mã BHYT cơ sở + 7 ký tự + loại). Nếu điền, phải đúng 14 ký tự và chưa tồn tại.',
    '• Các cột CCCD, mã BHYT, SĐT, mã thuốc đã định dạng Text để giữ số 0 ở đầu.',
    '• Xóa các dòng ví dụ trước khi nhập dữ liệu thật.',
    '',
    'Danh mục hình thức điều trị hiện có:',
    ...hinhThuc.map((h) => `   ${h.ma} = ${h.ten}`),
  ].forEach((t, i) => {
    const c = hd.getCell(i + 1, 1);
    c.value = t;
    if (i === 0) c.font = { bold: true, size: 14 };
  });

  for (const [name, cols] of Object.entries(SHEETS)) {
    const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
    ws.columns = cols.map(([key, header, width, kind]) => ({
      key, header, width, style: kind === 'text' ? { numFmt: '@' } : kind === 'date' ? { numFmt: 'dd/mm/yyyy' } : {},
    }));
    toTieuDe(ws);
    for (const r of VI_DU[name]) ws.addRow(r);
  }
  return wb.xlsx.writeBuffer();
}

// ---------- Đọc giá trị ô ----------
const pad = (n) => String(n).padStart(2, '0');

function raw(v) {
  if (v == null) return null;
  if (v instanceof Date) return v;
  if (typeof v === 'object') {
    if ('result' in v) return raw(v.result);
    if (v.richText) return v.richText.map((t) => t.text).join('');
    if ('text' in v) return String(v.text);
    if (v.error) return null;
  }
  return v;
}
function text(v) {
  v = raw(v);
  if (v == null) return '';
  if (v instanceof Date) return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`;
  return String(v).trim();
}
const serialToDate = (n) => new Date(Math.round((n - 25569) * 86400000));

/** -> 'YYYY-MM-DD' hoặc null (ném lỗi nếu có giá trị nhưng sai định dạng). */
function date(v) {
  v = raw(v);
  if (v == null || v === '') return null;
  if (typeof v === 'number') v = serialToDate(v);
  if (v instanceof Date) return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`;
  const s = String(v).trim();
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s);
  const iso = m ? `${m[3]}-${pad(m[2])}-${pad(m[1])}` : s;
  if (parseIsoDate(iso)) return iso;
  throw new Error(`ngày "${s}" không hợp lệ (cần dd/mm/yyyy)`);
}

/** -> 'YYYY-MM-DD HH:mm:ss' hoặc null. */
function datetime(v) {
  v = raw(v);
  if (v == null || v === '') return null;
  if (typeof v === 'number') v = serialToDate(v);
  if (v instanceof Date)
    return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())} ${pad(v.getUTCHours())}:${pad(v.getUTCMinutes())}:${pad(v.getUTCSeconds())}`;
  const s = String(v).trim();
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(s);
  const kq = m ? `${m[3]}-${pad(m[2])}-${pad(m[1])} ${pad(m[4] || 0)}:${m[5] || '00'}:${m[6] || '00'}` : s;
  if (parseIsoDate(kq.slice(0, 10)) && /^.{10} ([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(kq)) return kq;
  throw new Error(`ngày giờ "${s}" không đúng định dạng dd/mm/yyyy hh:mm`);
}

function gioiTinh(v) {
  const s = text(v).toLowerCase();
  if (!s) return null;
  if (['1', '2', '3'].includes(s)) return Number(s);
  if (s === 'nam') return 2;
  if (['nữ', 'nu', 'nư'].includes(s.normalize('NFC'))) return 3;
  if (s.includes('chưa') || s.includes('khác')) return 1;
  throw new Error(`giới tính "${s}" không hợp lệ (Nam/Nữ/Chưa rõ)`);
}

/** Số định danh bị Excel đổi thành số (mất số 0 đầu) -> bù 0 cho đủ độ dài. */
const soDinhDanh = (v, len) => {
  const r = raw(v);
  const s = text(v);
  return typeof r === 'number' && s.length < len ? s.padStart(len, '0') : s;
};
const soDienThoai = (v) => {
  const r = raw(v);
  const s = text(v).replace(/[\s.]/g, '');
  return typeof r === 'number' && s.length === 9 ? '0' + s : s;
};

// ---------- Đọc file ----------
function docSheet(wb, name) {
  const ws = wb.getWorksheet(name);
  if (!ws) return null;
  const cols = SHEETS[name];
  const rows = [];
  ws.eachRow({ includeEmpty: false }, (row, rn) => {
    if (rn === 1) return;
    const cells = cols.map((_, i) => row.getCell(i + 1).value);
    if (cells.every((c) => text(c) === '')) return;
    rows.push({ rn, cells });
  });
  return rows;
}

/**
 * Đọc file Excel -> { don: [{stt, dong, data, loi:[]}], loi_file: [] }
 * `data` có cấu trúc giống body của API tạo đơn (dùng lại don-service.docBody).
 */
async function docFile(buffer) {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buffer);
  } catch {
    return { don: [], loi_file: ['Không đọc được file. Hãy dùng file .xlsx theo mẫu.'] };
  }
  const loi_file = [];
  const sheets = {};
  for (const name of Object.keys(SHEETS)) {
    sheets[name] = docSheet(wb, name);
    if (!sheets[name]) loi_file.push(`Thiếu sheet "${name}". Hãy tải file mẫu và nhập theo đúng cấu trúc.`);
  }
  if (!sheets.DonThuoc) return { don: [], loi_file };

  const map = new Map();
  for (const { rn, cells } of sheets.DonThuoc) {
    const loi = [];
    const get = (key) => cells[SHEETS.DonThuoc.findIndex((c) => c[0] === key)];
    const thu = (ten, fn) => {
      try {
        return fn();
      } catch (e) {
        loi.push(`${ten}: ${e.message}`);
        return null;
      }
    };
    const stt = text(get('stt'));
    if (!stt) {
      loi_file.push(`DonThuoc dòng ${rn}: thiếu STT đơn`);
      continue;
    }
    if (map.has(stt)) {
      loi_file.push(`DonThuoc dòng ${rn}: STT đơn "${stt}" bị trùng`);
      continue;
    }
    const data = {
      loai_don_thuoc: text(get('loai_don_thuoc')).toLowerCase().slice(0, 1),
      ho_ten_benh_nhan: text(get('ho_ten_benh_nhan')),
      ngay_sinh_benh_nhan: thu('Ngày sinh', () => date(get('ngay_sinh_benh_nhan'))),
      gioi_tinh: thu('Giới tính', () => gioiTinh(get('gioi_tinh'))),
      can_nang: text(get('can_nang')),
      ma_dinh_danh_cong_dan: soDinhDanh(get('ma_dinh_danh_cong_dan'), 12),
      ma_dinh_danh_y_te: text(get('ma_dinh_danh_y_te')),
      ma_the_bhyt: soDinhDanh(get('ma_the_bhyt'), 10),
      dia_chi: text(get('dia_chi')),
      so_dien_thoai_nguoi_kham_benh: soDienThoai(get('so_dien_thoai_nguoi_kham_benh')),
      thong_tin_nguoi_giam_ho: text(get('thong_tin_nguoi_giam_ho')),
      hinh_thuc_dieu_tri: text(get('hinh_thuc_dieu_tri')),
      luu_y: text(get('luu_y')),
      loi_dan: text(get('loi_dan')),
      ngay_tai_kham: text(get('ngay_tai_kham')),
      chan_doan: [],
      thuoc: [],
      dot_dung: [],
    };
    const ma = text(get('ma_don_thuoc'));
    const ngayGio = thu('Ngày giờ kê', () => datetime(get('ngay_gio_ke_don')));
    map.set(stt, { stt, dong: rn, data, ma_don_thuoc: ma || null, ngay_gio_ke_don: ngayGio, loi });
  }

  const gan = (name, build) => {
    for (const { rn, cells } of sheets[name] || []) {
      const stt = text(cells[0]);
      const d = map.get(stt);
      if (!d) {
        loi_file.push(`${name} dòng ${rn}: STT đơn "${stt}" không có trong sheet DonThuoc`);
        continue;
      }
      try {
        build(d.data, cells);
      } catch (e) {
        d.loi.push(`${name} dòng ${rn}: ${e.message}`);
      }
    }
  };
  gan('ChanDoan', (d, c) => d.chan_doan.push({ ma_chan_doan: text(c[1]), ten_chan_doan: text(c[2]), ket_luan: text(c[3]) }));
  gan('Thuoc', (d, c) =>
    d.thuoc.push({ ma_thuoc: text(c[1]), biet_duoc: text(c[2]), ten_thuoc: text(c[3]), don_vi_tinh: text(c[4]), so_luong: text(c[5]), cach_dung: text(c[6]), ham_luong: text(c[7]), so_ngay: text(c[8]) }),
  );
  gan('DotDung', (d, c) => d.dot_dung.push({ dot: text(c[1]), tu_ngay: date(c[2]), den_ngay: date(c[3]), so_thang_thuoc: text(c[4]) }));

  return { don: [...map.values()], loi_file };
}

// ---------- Danh mục thuốc: file mẫu của ứng dụng hoặc file xuất thẳng từ HIS ----------
const gonTieuDe = (v) => text(v).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9]/g, '');

// Chỉ gồm các trường dùng cho đơn thuốc và giá; cột khác trong file HIS bị bỏ qua.
// [cột CSDL, tiêu đề trong file mẫu, độ rộng, độ dài tối đa, tiêu đề khác được nhận (đã bỏ dấu, viết liền)]
const COT_THUOC = [
  ['ma_thuoc', 'Mã thuốc *', 18, 50, ['maview', 'manoibo']],
  ['ten_thuoc', 'Tên thuốc *', 34, 500, ['tenhh']],
  ['biet_duoc', 'Hoạt chất', 40, 1500, ['tenhoatchat']],
  ['ham_luong', 'Hàm lượng', 18, 1500, []],
  ['don_vi_tinh', 'Đơn vị tính', 12, 100, ['tendonvitinh', 'dvt']],
  ['duong_dung', 'Đường dùng', 14, 200, ['tenduongdung']],
  ['cach_dung_mac_dinh', 'Cách dùng mặc định', 40, 500, ['cachdungmacdinh']],
  ['ma_quoc_gia', 'Mã quốc gia', 18, 20, ['maduocquocgia']],
  ['gia_dich_vu', 'Giá dịch vụ', 14, null, []],
  ['gia_bao_hiem', 'Giá bảo hiểm', 14, null, []],
];

/** '12.500', '12,500', 12500 -> 12500; trống -> null; không hợp lệ -> NaN. */
function docTien(v) {
  v = raw(v);
  if (typeof v !== 'number') {
    const x = text(v).replace(/\s|đ|vnd/gi, '');
    if (!x) return null;
    v = /^\d{1,3}([.,]\d{3})+$/.test(x) ? Number(x.replace(/[.,]/g, '')) : /^\d+([.,]\d{1,2})?$/.test(x) ? Number(x.replace(',', '.')) : NaN;
  }
  return v >= 0 && v < 1e15 ? v : NaN;
}

/** File danh mục thuốc để điền rồi nhập lại; rows rỗng = file mẫu trống. */
async function taoFileThuoc(rows = []) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('dmthuoc', { views: [{ state: 'frozen', xSplit: 2, ySplit: 1 }] });
  ws.columns = COT_THUOC.map(([key, header, width, dai]) => ({
    key, header, width, style: { numFmt: dai ? '@' : '#,##0', alignment: { vertical: 'top', wrapText: !!dai } },
  }));
  toTieuDe(ws);
  for (const r of rows) ws.addRow(r);
  const hd = wb.addWorksheet('HuongDan');
  hd.getColumn(1).width = 120;
  [
    'HƯỚNG DẪN NHẬP DANH MỤC THUỐC',
    '',
    '• Nhập ở sheet dmthuoc, mỗi thuốc một dòng. Cột có dấu * là bắt buộc. Không đổi tên cột.',
    '• Mã thuốc là mã nội bộ, không được trùng. Mã đã có trong phần mềm thì được cập nhật, mã mới thì được thêm.',
    '• Ô để trống giữ nguyên giá trị đang có trong phần mềm. Muốn xóa trắng một giá trị thì sửa trên phần mềm.',
    '• Thuốc không có trong file vẫn được giữ nguyên, không bị xóa.',
    '• Hoạt chất và Đơn vị tính nên điền đủ vì đơn thuốc bắt buộc có hai thông tin này.',
    '• Cách dùng mặc định được điền sẵn khi bác sĩ chọn thuốc; bác sĩ vẫn sửa được theo từng bệnh nhân.',
    '• Mã quốc gia là mã do Cục Quản lý Dược cấp, được gửi lên hệ thống Đơn thuốc quốc gia.',
    '• Giá dịch vụ và Giá bảo hiểm tính theo một đơn vị tính, không bắt buộc. Hiện chỉ lưu lại, chưa in trên đơn và không gửi đi.',
    '• File xuất thẳng từ HIS (có các cột maview, tenhh, tenhoatchat…) cũng nhập được; các cột không liên quan được bỏ qua.',
  ].forEach((x, i) => (hd.getCell(i + 1, 1).value = x));
  hd.getCell('A1').font = { bold: true, size: 14 };
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/**
 * Chỉ đọc sheet "dmthuoc" (hoặc sheet đầu tiên), không đụng tới sheet nhân viên có mật khẩu.
 * Ô trống hoặc NULL không có mặt trong kết quả, để không xóa dữ liệu quản trị đã bổ sung.
 */
async function docDanhMucThuoc(buffer) {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buffer);
  } catch {
    throw Object.assign(new Error('Không đọc được file. Hãy dùng file .xlsx.'), { status: 400 });
  }
  const ws = wb.getWorksheet('dmthuoc') || wb.worksheets[0];
  let cot = {};
  let dongTieuDe = 0;
  for (let h = 1; h <= Math.min(10, ws?.rowCount || 0) && !dongTieuDe; h++) {
    cot = {};
    ws.getRow(h).eachCell((c, i) => {
      const ten = gonTieuDe(c.value);
      const k = COT_THUOC.find(([, tieuDe, , , khac]) => gonTieuDe(tieuDe) === ten || khac.includes(ten))?.[0];
      if (k) cot[k] ??= i; // HIS xuất nhiều cột trùng tên: lấy cột đầu tiên
    });
    if (cot.ma_thuoc && cot.ten_thuoc) dongTieuDe = h;
  }
  if (!dongTieuDe) throw Object.assign(new Error('Không thấy dòng tiêu đề có cột "Mã thuốc" và "Tên thuốc" (hoặc maview và tenhh nếu là file của HIS). Hãy tải file mẫu.'), { status: 400 });
  const rows = [];
  const loi = [];
  const daCo = new Map();
  ws.eachRow((row, rn) => {
    if (rn <= dongTieuDe) return;
    const o = {};
    for (const [k, i] of Object.entries(cot)) {
      const v = text(row.getCell(i).value).replace(/\s+/g, ' ').replace(/[\u0000-\u001f\u007f]/g, '').trim(); // HIS có lẫn ký tự điều khiển ẩn
      if (v !== '' && v.toUpperCase() !== 'NULL') o[k] = v;
    }
    if (!o.ma_thuoc && !o.ten_thuoc) return;
    if (!o.ma_thuoc || !o.ten_thuoc) return loi.push(`Dòng ${rn}: thiếu mã hoặc tên thuốc`);
    const ma = o.ma_thuoc.toLowerCase();
    if (daCo.has(ma)) return loi.push(`Dòng ${rn} (${o.ma_thuoc}): trùng mã với dòng ${daCo.get(ma)}`);
    for (const [k, ten, , max] of COT_THUOC) {
      if (o[k] === undefined) continue;
      if (max && o[k].length > max) return loi.push(`Dòng ${rn} (${o.ma_thuoc}): ${ten} dài quá ${max} ký tự`);
      if (!max && Number.isNaN((o[k] = docTien(row.getCell(cot[k]).value)))) return loi.push(`Dòng ${rn} (${o.ma_thuoc}): ${ten} phải là số từ 0 trở lên`);
    }
    if (o.don_vi_tinh) o.don_vi_tinh = o.don_vi_tinh[0].toUpperCase() + o.don_vi_tinh.slice(1);
    daCo.set(ma, rn);
    rows.push(o);
  });
  return { rows, loi };
}

// ---------- Danh mục ICD10: tự tìm dòng tiêu đề có cột mã bệnh và tên bệnh ở sheet bất kỳ ----------
const COT_MA_ICD = ['mabenh', 'maicd', 'maicd10', 'icd10', 'icd', 'machandoan', 'mabenhicd10', 'ma'];
const COT_TEN_ICD = ['tenbenh', 'tenicd', 'tenicd10', 'tenchandoan', 'tentiengviet', 'tenbenhtiengviet', 'tenbenhicd10', 'ten'];

async function docDanhMucIcd10(buffer) {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buffer);
  } catch {
    throw Object.assign(new Error('Không đọc được file. Hãy dùng file .xlsx.'), { status: 400 });
  }
  for (const ws of wb.worksheets) {
    for (let h = 1; h <= Math.min(15, ws.rowCount); h++) {
      const cot = {};
      ws.getRow(h).eachCell((c, i) => (cot[gonTieuDe(c.value)] ??= i));
      const ma = COT_MA_ICD.map((k) => cot[k]).find(Boolean);
      const ten = COT_TEN_ICD.map((k) => cot[k]).find(Boolean);
      if (!ma || !ten) continue;
      const m = new Map();
      const loi = [];
      ws.eachRow((row, rn) => {
        if (rn <= h) return;
        const k = text(row.getCell(ma).value).toUpperCase().replace(/[\s†*]/g, '');
        const t = text(row.getCell(ten).value).replace(/\s+/g, ' ');
        if (!k && !t) return;
        if (!/^[A-Z]\d{2}(\.?[0-9A-Z]{1,4})?$/.test(k)) return loi.push(`Dòng ${rn}: mã "${k.slice(0, 30)}" không đúng dạng ICD10`);
        if (!t || t.length > 1000) return loi.push(`Dòng ${rn} (${k}): ${t ? 'tên dài quá 1000 ký tự' : 'thiếu tên bệnh'}`);
        m.set(k, { ma: k, ten: t });
      });
      return { rows: [...m.values()], loi };
    }
  }
  throw Object.assign(new Error('Không tìm thấy dòng tiêu đề có cột "Mã bệnh" và "Tên bệnh"'), { status: 400 });
}

module.exports = { taoFileMau, docFile, docDanhMucThuoc, taoFileThuoc, docTien, docDanhMucIcd10, SHEETS };
