// Tổng quan (dashboard) và quản lý bệnh nhân.
const express = require('express');
const { one, all, update, like, timTheo } = require('../db');
const { canDangNhap } = require('../auth');
const { nowStr, parseIsoDate } = require('../donthuoc');

const router = express.Router();
router.use(canDangNhap());

const pham_vi = (p) => (p.loai === 'CO_SO' ? ['co_so_id = ?', p.co_so_id] : ['bac_si_id = ?', p.bac_si_id]);

router.get('/thong-ke', async (req, res) => {
  const [w, v] = pham_vi(req.phien);
  const out = { NHAP: 0, DANG_GUI: 0, LOI: 0, DA_GUI: 0 };
  for (const r of await all(`SELECT trang_thai, COUNT(*) AS n FROM don_thuoc WHERE ${w} GROUP BY trang_thai`, v)) out[r.trang_thai] = r.n;
  const homNay = nowStr().slice(0, 10);
  out.hom_nay = (await one(`SELECT COUNT(*) AS n FROM don_thuoc WHERE ${w} AND ngay_gio_ke_don >= ?`, v, homNay)).n;
  out.gui_hom_nay = (await one(`SELECT COUNT(*) AS n FROM don_thuoc WHERE ${w} AND ngay_gui_thanh_cong >= ?`, v, homNay)).n;
  // 14 ngày gần nhất
  const tu = new Date(Date.now() - 13 * 86400000);
  const tuStr = nowStr(tu).slice(0, 10);
  const rows = await all(
    `SELECT CAST(ngay_gio_ke_don AS DATE) AS ngay, COUNT(*) AS tong,
            SUM(CASE WHEN trang_thai='DA_GUI' THEN 1 ELSE 0 END) AS da_gui, SUM(CASE WHEN trang_thai='LOI' THEN 1 ELSE 0 END) AS loi
       FROM don_thuoc WHERE ${w} AND ngay_gio_ke_don >= ? GROUP BY CAST(ngay_gio_ke_don AS DATE)`,
    v, tuStr,
  );
  out.theo_ngay = [];
  for (let i = 0; i < 14; i++) {
    const ngay = nowStr(new Date(tu.getTime() + i * 86400000)).slice(0, 10);
    const r = rows.find((x) => x.ngay === ngay);
    out.theo_ngay.push({ ngay, tong: r?.tong || 0, da_gui: r?.da_gui || 0, loi: r?.loi || 0 });
  }
  out.theo_loai = await all(`SELECT loai_don_thuoc AS loai, COUNT(*) AS n FROM don_thuoc WHERE ${w} GROUP BY loai_don_thuoc`, v);
  out.loi_gan_day = await all(
    `SELECT TOP 5 id, ma_don_thuoc, ho_ten_benh_nhan, updated_at, phan_hoi FROM don_thuoc WHERE ${w} AND trang_thai = 'LOI' ORDER BY updated_at DESC`,
    v,
  );
  if (req.phien.loai === 'CO_SO') {
    out.bac_si = (await one("SELECT COUNT(*) AS n FROM bac_si WHERE co_so_id = ? AND trang_thai = 'DA_THEM'", v)).n;
    out.theo_bac_si = await all(
      `SELECT TOP 10 b.id, b.ma_lien_thong, b.ho_ten, COUNT(d.id) AS tong,
              SUM(CASE WHEN d.trang_thai='DA_GUI' THEN 1 ELSE 0 END) AS da_gui, SUM(CASE WHEN d.trang_thai='LOI' THEN 1 ELSE 0 END) AS loi
         FROM bac_si b LEFT JOIN don_thuoc d ON d.bac_si_id = b.id
        WHERE b.co_so_id = ? GROUP BY b.id, b.ma_lien_thong, b.ho_ten ORDER BY tong DESC`,
      v,
    );
  }
  res.json(out);
});

// ---- Bệnh nhân ----
router.get('/benh-nhan', async (req, res) => {
  const q = String(req.query.q || '').trim();
  const page = Math.max(1, Number(req.query.page) || 1);
  const size = Math.min(50, Number(req.query.size) || 20);
  const cot = ['ho_ten', 'ma_dinh_danh_cong_dan', 'ma_dinh_danh_y_te', 'ma_the_bhyt', 'so_dien_thoai'];
  const w = `WHERE co_so_id = ?${q ? ` AND ${timTheo(cot)}` : ''}`;
  const args = [req.phien.co_so_id, ...(q ? cot.map(() => like(q)) : [])];
  const total = (await one(`SELECT COUNT(*) AS n FROM benh_nhan ${w}`, ...args)).n;
  const items = await all(
    `SELECT bn.*, (SELECT COUNT(*) FROM don_thuoc d WHERE d.benh_nhan_id = bn.id) AS so_don,
            (SELECT MAX(ngay_gio_ke_don) FROM don_thuoc d WHERE d.benh_nhan_id = bn.id) AS lan_kham_cuoi
       FROM benh_nhan bn ${w} ORDER BY updated_at DESC, id DESC OFFSET ? ROWS FETCH NEXT ? ROWS ONLY`,
    ...args, (page - 1) * size, size,
  );
  res.json({ items, total, page, size });
});

router.get('/benh-nhan/:id', async (req, res) => {
  const bn = await one('SELECT * FROM benh_nhan WHERE id = ? AND co_so_id = ?', Number(req.params.id), req.phien.co_so_id);
  if (!bn) return res.status(404).json({ errors: ['Không tìm thấy bệnh nhân'] });
  res.json(bn);
});

const s = (v) => (v == null ? null : String(v).trim() || null);
router.put('/benh-nhan/:id', async (req, res) => {
  const bn = await one('SELECT * FROM benh_nhan WHERE id = ? AND co_so_id = ?', Number(req.params.id), req.phien.co_so_id);
  if (!bn) return res.status(404).json({ errors: ['Không tìm thấy bệnh nhân'] });
  const b = req.body || {};
  if (!s(b.ho_ten)) return res.status(400).json({ errors: ['Họ tên là bắt buộc'] });
  if (s(b.ma_dinh_danh_cong_dan) && !/^\d{12}$/.test(s(b.ma_dinh_danh_cong_dan))) return res.status(400).json({ errors: ['CCCD phải gồm 12 chữ số'] });
  for (const [k, ten, max] of [['ho_ten', 'Họ tên', 500], ['ma_dinh_danh_y_te', 'Mã định danh y tế', 10], ['ma_the_bhyt', 'Mã BHYT', 20], ['dia_chi', 'Địa chỉ', 500], ['so_dien_thoai', 'Số điện thoại', 20], ['thong_tin_nguoi_giam_ho', 'Người giám hộ', 500]])
    if (s(b[k])?.length > max) return res.status(400).json({ errors: [`${ten} tối đa ${max} ký tự`] });
  if (Number(b.can_nang) >= 1000 || Number(b.can_nang) < 0) return res.status(400).json({ errors: ['Cân nặng không hợp lệ'] });
  await update('benh_nhan', bn.id, {
    ho_ten: s(b.ho_ten), ngay_sinh: parseIsoDate(b.ngay_sinh) ? b.ngay_sinh : null, gioi_tinh: [1, 2, 3].includes(Number(b.gioi_tinh)) ? Number(b.gioi_tinh) : null, can_nang: b.can_nang === '' ? null : Number(b.can_nang) || null,
    ma_dinh_danh_cong_dan: s(b.ma_dinh_danh_cong_dan), ma_dinh_danh_y_te: s(b.ma_dinh_danh_y_te), ma_the_bhyt: s(b.ma_the_bhyt),
    dia_chi: s(b.dia_chi), so_dien_thoai: s(b.so_dien_thoai), thong_tin_nguoi_giam_ho: s(b.thong_tin_nguoi_giam_ho), updated_at: nowStr(),
  });
  res.json({ ok: true });
});

module.exports = router;
