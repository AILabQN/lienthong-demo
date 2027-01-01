// Mẫu in đơn: cấu hình chung của cơ sở (quản trị) và phần riêng của từng bác sĩ.
const express = require('express');
const { one, insert, update } = require('../db');
const { canDangNhap } = require('../auth');
const { nowStr } = require('../donthuoc');
const sv = require('../don-service');

const router = express.Router();
router.use(canDangNhap());

// Ô chữ: độ dài tối đa. Ô chọn: danh sách giá trị; '' = kế thừa cấp trên / mặc định.
const CHU = { dong_tren: 200, ten_lon: 200, dong_duoi: 200, giay_phep: 100, dia_chi: 500, dien_thoai: 100, chuyen_khoa: 200 };
const CHON = { mau: ['PHONG_KHAM', 'THONG_TU'], kho: ['A5', 'A4'], hien_chu_ky: ['KHI_KY_SO', 'LUON', 'KHONG'], hien_ky_so: ['1', '0'], cho_bac_si: ['1', '0'] };
const ANH_TOI_DA = 400 * 1024;

const dong = (coSoId, bacSiId) =>
  bacSiId
    ? one('SELECT * FROM mau_in WHERE co_so_id = ? AND bac_si_id = ?', coSoId, bacSiId)
    : one('SELECT * FROM mau_in WHERE co_so_id = ? AND bac_si_id IS NULL', coSoId);
const doc = async (coSoId, bacSiId) => {
  const r = await dong(coSoId, bacSiId);
  return { cau_hinh: r ? JSON.parse(r.cau_hinh) : {}, logo: r?.logo || null, chu_ky: r?.chu_ky || null };
};

/** Chỉ nhận PNG/JPEG thật (kiểm tra cả byte đầu), không nhận SVG vì có thể chứa mã. */
function kiemTraAnh(v, ten) {
  if (v === null) return null;
  const m = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+=*)$/.exec(String(v));
  const buf = m && Buffer.from(m[2], 'base64');
  const dung = buf && (m[1] === 'png' ? buf.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' : buf.subarray(0, 3).toString('hex') === 'ffd8ff');
  if (!dung) throw Object.assign(new Error(`${ten} phải là ảnh PNG hoặc JPEG`), { status: 400 });
  if (buf.length > ANH_TOI_DA) throw Object.assign(new Error(`${ten} quá lớn (tối đa 400KB)`), { status: 400 });
  return v;
}

const layCuaToi = async (p) => {
  const coSo = await doc(p.co_so_id);
  const ttCoSo = await one('SELECT ten, don_vi_chu_quan, so_dien_thoai, dia_chi FROM co_so_kcb WHERE id = ?', p.co_so_id);
  const laBs = p.loai === 'BAC_SI';
  return {
    co_so: coSo,
    bac_si: laBs ? await doc(p.co_so_id, p.bac_si_id) : null,
    tt_co_so: ttCoSo,
    tt_bac_si: laBs ? await one('SELECT ho_ten, chuc_danh FROM bac_si WHERE id = ?', p.bac_si_id) : null,
  };
};

router.get('/', async (req, res) => res.json(await layCuaToi(req.phien)));

/** Cấu hình để in một đơn: theo cơ sở và bác sĩ kê đơn, không theo người đang in. */
router.get('/don/:id', async (req, res) => {
  const d = await one('SELECT co_so_id, bac_si_id FROM don_thuoc WHERE id = ?', Number(req.params.id));
  if (!sv.duocXem(req.phien, d)) return res.status(404).json({ errors: ['Không tìm thấy đơn thuốc'] });
  res.json({ co_so: await doc(d.co_so_id), bac_si: await doc(d.co_so_id, d.bac_si_id) });
});

/** logo / chu_ky: không gửi = giữ nguyên, null = xóa. */
router.put('/', async (req, res) => {
  const p = req.phien;
  const laBs = p.loai === 'BAC_SI';
  const b = req.body?.cau_hinh || {};
  const errors = [];
  const ch = {};
  for (const [k, max] of Object.entries(CHU)) {
    const v = String(b[k] ?? '').trim();
    if (v.length > max) errors.push(`${k} quá dài (tối đa ${max} ký tự)`);
    if (v) ch[k] = v;
  }
  for (const [k, ds] of Object.entries(CHON)) {
    const v = String(b[k] ?? '');
    if (v && !ds.includes(v)) errors.push(`Giá trị ${k} không hợp lệ`);
    if (v) ch[k] = v;
  }
  for (const k of ['mau_chinh', 'mau_phu']) {
    const v = String(b[k] ?? '');
    if (v && !/^#[0-9a-f]{6}$/i.test(v)) errors.push('Mã màu không hợp lệ');
    if (v) ch[k] = v;
  }
  if (laBs) delete ch.cho_bac_si;
  else delete ch.chuyen_khoa; // chuyên khoa là của từng bác sĩ
  if (errors.length) return res.status(400).json({ errors });
  const o = { cau_hinh: JSON.stringify(ch), updated_at: nowStr() };
  if (req.body.logo !== undefined) o.logo = kiemTraAnh(req.body.logo, 'Logo');
  if (laBs && req.body.chu_ky !== undefined) o.chu_ky = kiemTraAnh(req.body.chu_ky, 'Ảnh chữ ký');
  const cu = await dong(p.co_so_id, laBs ? p.bac_si_id : null);
  if (cu) await update('mau_in', cu.id, o);
  else await insert('mau_in', { co_so_id: p.co_so_id, bac_si_id: laBs ? p.bac_si_id : null, ...o });
  res.json(await layCuaToi(p));
});

module.exports = router;
