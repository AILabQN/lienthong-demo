// Thao tác trên đơn thuốc dùng chung cho form kê đơn, import Excel và gửi hàng loạt.
const dtqg = require('./dtqg');
const kyso = require('./kyso');
const { one, all, run, insert, update, tx, ghiLichSu, trungKhoa } = require('./db');
const { cauHinhLienThong } = require('./lien-thong');
const { nowStr, parseIsoDate, taoMaDon, kiemTra, taoPayload, LOAI_DON, MA_DON_RE } = require('./donthuoc');

const TEXT_FIELDS = [
  'ho_ten_benh_nhan', 'ngay_sinh_benh_nhan', 'ma_dinh_danh_y_te', 'ma_dinh_danh_cong_dan', 'ma_the_bhyt',
  'dia_chi', 'thong_tin_nguoi_giam_ho', 'so_dien_thoai_nguoi_kham_benh', 'luu_y', 'loi_dan', 'signature',
];
const NUM_FIELDS = ['gioi_tinh', 'can_nang', 'hinh_thuc_dieu_tri', 'ngay_tai_kham'];

const s = (v) => (v == null ? null : String(v).trim() || null);
const n = (v) => (v == null || String(v).trim() === '' || isNaN(Number(v)) ? null : Number(v));

/** Ngày sai định dạng -> null, để bước kiểm tra báo lỗi thay vì lỗi ép kiểu ở CSDL. */
const ngay = (v) => (parseIsoDate(s(v)) ? s(v) : null);
const nguyen = (v) => (Number.isInteger(n(v)) ? n(v) : null);
const loi = (status, msg) => Object.assign(new Error(msg), { status });

/** Độ dài cột trong CSDL (sql/schema.sql). Vượt quá thì báo lỗi rõ ràng, không tự cắt dữ liệu y tế. */
const DAI = {
  don: {
    ho_ten_benh_nhan: ['Họ tên', 500], ma_dinh_danh_y_te: ['Mã định danh y tế', 10], ma_dinh_danh_cong_dan: ['CCCD', 12],
    ma_the_bhyt: ['Mã BHYT', 20], dia_chi: ['Địa chỉ', 500], thong_tin_nguoi_giam_ho: ['Người giám hộ', 500],
    so_dien_thoai_nguoi_kham_benh: ['Số điện thoại', 20], luu_y: ['Lưu ý', 2000], loi_dan: ['Lời dặn', 2000],
  },
  chan_doan: { ma_chan_doan: ['Mã chẩn đoán', 20], ten_chan_doan: ['Tên chẩn đoán', 1000], ket_luan: ['Kết luận', 2000] },
  thuoc: {
    ma_noi_bo: ['Mã nội bộ', 50], ma_thuoc: ['Mã thuốc', 50], biet_duoc: ['Hoạt chất', 1500], ten_thuoc: ['Tên thuốc', 500],
    ham_luong: ['Hàm lượng', 1500], don_vi_tinh: ['Đơn vị tính', 500], cach_dung: ['Cách dùng', 500],
  },
};
function kiemTraDoDai(b) {
  const e = [];
  const xet = (o, quy, tien) => {
    for (const [k, [ten, max]] of Object.entries(quy)) if (o[k] && o[k].length > max) e.push(`${tien}${ten} quá dài (tối đa ${max} ký tự)`);
  };
  xet(b.don, DAI.don, '');
  b.chan_doan.forEach((c, i) => xet(c, DAI.chan_doan, `Chẩn đoán #${i + 1}: `));
  b.thuoc.forEach((t, i) => xet(t, DAI.thuoc, `Thuốc #${i + 1}: `));
  if (Math.abs(b.don.can_nang) >= 1000) e.push('Cân nặng không hợp lệ');
  if (e.length) throw loi(400, e.join('; '));
}

/** Chuẩn hóa dữ liệu đơn từ client/Excel. */
function docBody(b) {
  const o = { loai_don_thuoc: s(b.loai_don_thuoc) };
  for (const f of TEXT_FIELDS) o[f] = s(b[f]);
  for (const f of NUM_FIELDS) o[f] = f === 'can_nang' ? n(b[f]) : nguyen(b[f]);
  if (![1, 2, 3].includes(o.gioi_tinh)) o.gioi_tinh = null;
  o.ngay_sinh_benh_nhan = ngay(b.ngay_sinh_benh_nhan);
  const arr = (v) => (Array.isArray(v) ? v : []);
  const chan_doan = arr(b.chan_doan)
    .map((c) => ({ ma_chan_doan: s(c.ma_chan_doan), ten_chan_doan: s(c.ten_chan_doan), ket_luan: s(c.ket_luan) }))
    .filter((c) => c.ma_chan_doan || c.ten_chan_doan || c.ket_luan);
  const thuoc = arr(b.thuoc)
    .map((t) => ({
      ma_noi_bo: s(t.ma_noi_bo), ma_thuoc: s(t.ma_thuoc), biet_duoc: s(t.biet_duoc), ten_thuoc: s(t.ten_thuoc), ham_luong: s(t.ham_luong),
      don_vi_tinh: s(t.don_vi_tinh), so_luong: n(t.so_luong), so_ngay: nguyen(t.so_ngay), cach_dung: s(t.cach_dung),
    }))
    .filter((t) => t.ma_thuoc || t.ten_thuoc || t.biet_duoc);
  const dot_dung = arr(b.dot_dung)
    .map((d) => ({ dot: nguyen(d.dot), tu_ngay: ngay(d.tu_ngay), den_ngay: ngay(d.den_ngay), so_thang_thuoc: nguyen(d.so_thang_thuoc) }))
    .filter((d) => d.tu_ngay || d.den_ngay || d.so_thang_thuoc);
  return { don: o, chan_doan, thuoc, dot_dung, benh_nhan_id: n(b.benh_nhan_id) };
}

async function napDon(id) {
  const d = await one('SELECT * FROM don_thuoc WHERE id = ?', id);
  if (!d) return null;
  d.chan_doan = await all('SELECT ma_chan_doan, ten_chan_doan, ket_luan FROM don_thuoc_chan_doan WHERE don_thuoc_id = ? ORDER BY stt', id);
  d.thuoc = await all('SELECT ma_noi_bo, ma_thuoc, biet_duoc, ten_thuoc, ham_luong, don_vi_tinh, so_luong, so_ngay, cach_dung FROM don_thuoc_thuoc WHERE don_thuoc_id = ? ORDER BY stt', id);
  d.dot_dung = await all('SELECT dot, tu_ngay, den_ngay, so_thang_thuoc FROM don_thuoc_dot_dung WHERE don_thuoc_id = ? ORDER BY dot', id);
  return d;
}

const duocXem = (phien, d) => !!d && (phien.loai === 'CO_SO' ? d.co_so_id === phien.co_so_id : d.bac_si_id === phien.bac_si_id);

/** Lưu/cập nhật hồ sơ bệnh nhân trong phạm vi cơ sở; ưu tiên khớp theo CCCD → mã định danh y tế → mã BHYT. */
async function luuBenhNhan(coSoId, don, benhNhanId) {
  const bn = {
    ho_ten: don.ho_ten_benh_nhan, ngay_sinh: don.ngay_sinh_benh_nhan, gioi_tinh: don.gioi_tinh,
    ma_dinh_danh_y_te: don.ma_dinh_danh_y_te, ma_dinh_danh_cong_dan: don.ma_dinh_danh_cong_dan,
    ma_the_bhyt: don.ma_the_bhyt, can_nang: don.can_nang, dia_chi: don.dia_chi,
    so_dien_thoai: don.so_dien_thoai_nguoi_kham_benh, thong_tin_nguoi_giam_ho: don.thong_tin_nguoi_giam_ho,
  };
  let found = null;
  for (const k of ['ma_dinh_danh_cong_dan', 'ma_dinh_danh_y_te', 'ma_the_bhyt']) {
    if (bn[k]) found = await one(`SELECT TOP 1 id FROM benh_nhan WHERE co_so_id = ? AND ${k} = ? ORDER BY id`, coSoId, bn[k]);
    if (found) break;
  }
  if (!found && benhNhanId) found = await one('SELECT id FROM benh_nhan WHERE co_so_id = ? AND id = ?', coSoId, benhNhanId);
  if (found) {
    await update('benh_nhan', found.id, { ...bn, updated_at: nowStr() });
    return found.id;
  }
  return insert('benh_nhan', { co_so_id: coSoId, ...bn });
}

async function ghiChiTiet(id, { chan_doan, thuoc, dot_dung }) {
  await run('DELETE FROM don_thuoc_chan_doan WHERE don_thuoc_id = ?', id);
  await run('DELETE FROM don_thuoc_thuoc WHERE don_thuoc_id = ?', id);
  await run('DELETE FROM don_thuoc_dot_dung WHERE don_thuoc_id = ?', id);
  for (const [i, c] of chan_doan.entries()) await insert('don_thuoc_chan_doan', { don_thuoc_id: id, stt: i + 1, ...c });
  for (const [i, t] of thuoc.entries()) await insert('don_thuoc_thuoc', { don_thuoc_id: id, stt: i + 1, ...t });
  for (const [i, d] of dot_dung.entries()) await insert('don_thuoc_dot_dung', { don_thuoc_id: id, ...d, dot: d.dot ?? i + 1 });
}

/** Số thứ tự lớn nhất đã dùng với 7 ký tự đầu này; mã ngẫu nhiên có chữ cái của bản trước không tính. */
const soCuoi = async (dau) =>
  Number((await one("SELECT MAX(SUBSTRING(ma_don_thuoc, 8, 5)) AS so FROM don_thuoc WHERE ma_don_thuoc LIKE ? + '[0-9][0-9][0-9][0-9][0-9]-_'", dau)).so || 0);
const maDaTonTai = async (m) => !!(await one('SELECT 1 FROM don_thuoc WHERE ma_don_thuoc = ?', m));

/**
 * Tạo đơn mới (NHAP). Dùng chung cho form và import.
 * @param extra {ma_don_thuoc?, ngay_gio_ke_don?, import_lo_id?, thay_the_id?, hanh_dong?}
 */
async function taoDon(phien, b, extra = {}) {
  if (!LOAI_DON[b.don.loai_don_thuoc]) throw loi(400, 'Chọn loại đơn thuốc (c, n, h, y)');
  if (!b.don.ho_ten_benh_nhan) throw loi(400, 'Nhập họ tên bệnh nhân');
  kiemTraDoDai(b);
  const cs = await one('SELECT ma_bhyt FROM co_so_kcb WHERE id = ?', phien.co_so_id);
  let ma = extra.ma_don_thuoc;
  if (ma) {
    if (!MA_DON_RE.test(ma) || ma.slice(-1) !== b.don.loai_don_thuoc) throw loi(400, `Mã đơn ${ma} không đúng cấu trúc/loại`);
    if (cs.ma_bhyt && ma.slice(0, 5) !== cs.ma_bhyt) throw loi(400, `Mã đơn ${ma} không bắt đầu bằng mã BHYT cơ sở ${cs.ma_bhyt}`);
    if (await maDaTonTai(ma)) throw loi(409, `Mã đơn ${ma} đã tồn tại`);
  }
  const ngayKe = extra.ngay_gio_ke_don || nowStr();
  return tx(async () => {
    if (!ma) {
      // Khóa tới hết giao dịch để hai bác sĩ lưu cùng lúc không lấy trùng số
      await run("EXEC sp_getapplock @Resource = ?, @LockMode = 'Exclusive', @LockTimeout = 15000", 'ma_don_' + cs.ma_bhyt);
      try {
        ma = await taoMaDon(cs.ma_bhyt, b.don.loai_don_thuoc, ngayKe, soCuoi);
      } catch (e) {
        throw e.number ? e : loi(400, e.message); // e.number: lỗi của SQL Server
      }
    }
    const benh_nhan_id = await luuBenhNhan(phien.co_so_id, b.don, b.benh_nhan_id);
    const id = await insert('don_thuoc', {
      ...b.don, ma_don_thuoc: ma, co_so_id: phien.co_so_id, bac_si_id: phien.bac_si_id, benh_nhan_id,
      ngay_gio_ke_don: ngayKe, import_lo_id: extra.import_lo_id || null,
      thay_the_id: extra.thay_the_id || null,
    });
    await ghiChiTiet(id, b);
    await ghiLichSu(id, extra.hanh_dong || 'TAO', `bac_si:${phien.ma_bac_si}`, extra.ghi_chu || null);
    return id;
  }).catch((e) => {
    throw trungKhoa(e) ? loi(409, `Mã đơn ${ma} đã tồn tại`) : e;
  });
}

/**
 * Ký số (nếu cấu hình) và gửi một đơn lên hệ thống quốc gia (API VII).
 * @returns {{ok, status, errors, can_dang_nhap?}}
 */
async function guiMotDon(phien, id) {
  const d = await napDon(id);
  const nguoi = `bac_si:${phien.ma_bac_si}`;
  if (!duocXem(phien, d)) return { ok: false, status: 404, errors: ['Không tìm thấy đơn thuốc'] };
  if (d.trang_thai === 'DA_GUI') return { ok: false, status: 409, errors: ['Đơn đã được gửi thành công trước đó'] };

  const kt = kiemTra(d);
  if (kt.errors.length) return { ok: false, status: 400, errors: kt.errors };

  let payload;
  let kySo;
  try {
    ({ payload, kySo } = await kyso.apDungKySo(taoPayload(d, await cauHinhLienThong(phien.co_so_id)), { coSoId: phien.co_so_id, bacSiId: phien.bac_si_id, don: d }));
  } catch (e) {
    if (e.canKy) return { ok: false, status: 409, can_ky: true, errors: [e.message] };
    await ghiLichSu(id, 'KY_SO_LOI', nguoi, e.message);
    return { ok: false, status: 400, errors: [e.message] };
  }

  // Khóa lạc quan: chỉ một yêu cầu được chuyển đơn sang DANG_GUI.
  const lock = await run("UPDATE don_thuoc SET trang_thai = 'DANG_GUI', updated_at = ? WHERE id = ? AND trang_thai IN ('NHAP','LOI')", nowStr(), id);
  if (!lock.changes) return { ok: false, status: 409, errors: ['Đơn đang được gửi ở một yêu cầu khác'] };

  if (kySo && !kySo.luc) await ghiLichSu(id, 'KY_SO', nguoi, `Chứng thư serial ${kySo.serial}`);
  let r;
  try {
    r = await dtqg.guiDonThuoc(phien.token, payload, { coSoId: phien.co_so_id, nguoiGoi: nguoi, donThuocId: id });
  } catch (e) {
    r = { ok: false, status: 0, data: null, error: e.message };
  }
  const now = nowStr();
  await update('don_thuoc', id, {
    trang_thai: r.ok ? 'DA_GUI' : 'LOI',
    so_lan_gui: d.so_lan_gui + 1,
    payload_gui: JSON.stringify(payload),
    phan_hoi: JSON.stringify(r.data ?? { loi: r.error }),
    http_status: r.status || null,
    ngay_gui_thanh_cong: r.ok ? now : null,
    ky_so_luc: kySo ? kySo.luc || now : null,
    ky_so_serial: kySo ? kySo.serial : null,
    ky_so_nguoi: kySo?.nguoi || null,
    ky_so_to_chuc: kySo?.to_chuc || null,
    updated_at: now,
  });
  const errors = r.ok ? [] : dtqg.flattenErrors(r);
  await ghiLichSu(id, r.ok ? 'GUI_THANH_CONG' : 'GUI_LOI', nguoi, r.ok ? `HTTP ${r.status}` : `HTTP ${r.status || '—'}: ${errors.join('; ')}`, r.logId);
  if (r.ok) return { ok: true, status: 200, errors: [] };
  const tokenHong = r.status === 401 || r.status === 403;
  return {
    ok: false,
    status: tokenHong ? 401 : 422,
    can_dang_nhap: tokenHong,
    errors: tokenHong ? ['Token bác sĩ bị từ chối hoặc đã hết hạn. Vui lòng đăng nhập lại rồi gửi lại đơn.'] : errors,
  };
}

module.exports = { docBody, kiemTraDoDai, napDon, duocXem, luuBenhNhan, ghiChiTiet, taoDon, guiMotDon };
