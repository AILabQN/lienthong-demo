// Quản trị cơ sở: cấu hình, thêm/xóa bác sĩ (API IV, V), nhật ký API.
const express = require('express');
const dtqg = require('../dtqg');
const { one, all, run, insert, update, like } = require('../db');
const { canDangNhap, huyPhienNeuTokenHong, ctxCua } = require('../auth');
const { nowStr, parseIsoDate } = require('../donthuoc');
const { cauHinhLienThong, TRUONG_HO_TEN, TRUONG_BHYT } = require('../lien-thong');
const { maHoa } = require('../mahoa');

const router = express.Router();
router.use(canDangNhap('CO_SO'));

const s = (v) => (v == null ? null : String(v).trim() || null);

/** Không bao giờ trả app-key về trình duyệt, chỉ báo đã lưu hay chưa. */
async function docCoSo(id) {
  const { app_key, ...cs } = await one('SELECT * FROM co_so_kcb WHERE id = ?', id);
  const lt = await cauHinhLienThong(id);
  return { ...cs, co_app_key: !!app_key, truong_ho_ten: lt.truongHoTen, truong_bhyt: lt.truongBhyt, truong_so_thang: lt.truongSoThang, co_tra_cuu: lt.coTraCuu };
}

router.get('/co-so', async (req, res) => res.json(await docCoSo(req.phien.co_so_id)));

router.put('/lien-thong', async (req, res) => {
  const b = req.body || {};
  const errors = [];
  if (!TRUONG_HO_TEN.includes(b.truong_ho_ten)) errors.push('Tên trường họ tên không hợp lệ');
  if (!TRUONG_BHYT.includes(b.truong_bhyt)) errors.push('Tên trường BHYT không hợp lệ');
  const soThang = s(b.truong_so_thang);
  if (!soThang || !/^[a-z][a-z0-9_]{0,49}$/.test(soThang) || ['dot', 'tu_ngay', 'den_ngay'].includes(soThang)) errors.push('Tên trường số thang chỉ gồm chữ thường, số, gạch dưới và không trùng dot, tu_ngay, den_ngay');
  const appName = s(b.app_name);
  const appKey = s(b.app_key);
  // Giá trị đi vào HTTP header nên chỉ nhận ký tự ASCII in được
  for (const [v, ten] of [[appName, 'app-name'], [appKey, 'app-key']]) if (v && !/^[\x20-\x7e]{1,200}$/.test(v)) errors.push(`${ten} chỉ gồm ký tự không dấu, tối đa 200`);
  const cu = await one('SELECT app_name, app_key FROM co_so_kcb WHERE id = ?', req.phien.co_so_id);
  if (appKey && !appName) errors.push('Nhập app-name kèm app-key');
  if (appName && !appKey && !cu.app_key) errors.push('Nhập app-key');
  if (appName && !appKey && cu.app_key && appName !== cu.app_name) errors.push('Đổi app-name thì phải nhập lại app-key');
  if (errors.length) return res.status(400).json({ errors });
  await update('co_so_kcb', req.phien.co_so_id, {
    truong_ho_ten: b.truong_ho_ten, truong_bhyt: b.truong_bhyt, truong_so_thang: soThang, app_name: appName,
    app_key: !appName ? null : appKey ? maHoa(Buffer.from(appKey, 'utf8')) : cu.app_key,
    updated_at: nowStr(),
  });
  res.json(await docCoSo(req.phien.co_so_id));
});

router.put('/co-so', async (req, res) => {
  const b = req.body || {};
  const ma_bhyt = s(b.ma_bhyt);
  if (ma_bhyt && !/^[0-9A-Za-z]{5}$/.test(ma_bhyt)) return res.status(400).json({ errors: ['Mã BHYT cơ sở phải gồm đúng 5 ký tự chữ/số'] });
  await update('co_so_kcb', req.phien.co_so_id, { ma_bhyt, ten: s(b.ten), don_vi_chu_quan: s(b.don_vi_chu_quan), so_dien_thoai: s(b.so_dien_thoai), dia_chi: s(b.dia_chi), updated_at: nowStr() });
  res.json(await docCoSo(req.phien.co_so_id));
});

// ---- Bác sĩ ----
const SQL_BS = `SELECT b.*,
    (SELECT COUNT(*) FROM don_thuoc d WHERE d.bac_si_id = b.id) AS so_don,
    (SELECT COUNT(*) FROM don_thuoc d WHERE d.bac_si_id = b.id AND d.trang_thai = 'DA_GUI') AS so_da_gui,
    (SELECT COUNT(*) FROM don_thuoc d WHERE d.bac_si_id = b.id AND d.trang_thai = 'LOI') AS so_loi,
    (SELECT MAX(ngay_gio_ke_don) FROM don_thuoc d WHERE d.bac_si_id = b.id) AS lan_ke_cuoi,
    CASE WHEN k.phuong_thuc = 'TU_XA' THEN (SELECT hieu_luc_den FROM tai_khoan_ky_so t WHERE t.bac_si_id = b.id)
      ELSE (SELECT TOP 1 hieu_luc_den FROM chung_thu_so c WHERE c.bac_si_id = b.id AND c.hoat_dong = 1 ORDER BY id DESC) END AS chung_thu_den
  FROM bac_si b LEFT JOIN cau_hinh_ky_so k ON k.co_so_id = b.co_so_id`;

router.get('/bac-si', async (req, res) => res.json(await all(`${SQL_BS} WHERE b.co_so_id = ? ORDER BY b.trang_thai, b.ho_ten`, req.phien.co_so_id)));

router.get('/bac-si/:id', async (req, res) => {
  const bs = await one(`${SQL_BS} WHERE b.id = ? AND b.co_so_id = ?`, Number(req.params.id), req.phien.co_so_id);
  if (!bs) return res.status(404).json({ errors: ['Không tìm thấy bác sĩ'] });
  const tuXa = (await one('SELECT phuong_thuc FROM cau_hinh_ky_so WHERE co_so_id = ?', req.phien.co_so_id))?.phuong_thuc === 'TU_XA';
  const chung_thu = await one(
    tuXa
      ? 'SELECT chu_the, to_chuc_cap, serial, hieu_luc_tu, hieu_luc_den, updated_at AS created_at FROM tai_khoan_ky_so WHERE bac_si_id = ?'
      : 'SELECT TOP 1 chu_the, to_chuc_cap, serial, hieu_luc_tu, hieu_luc_den, created_at FROM chung_thu_so WHERE bac_si_id = ? AND hoat_dong = 1 ORDER BY id DESC',
    bs.id,
  );
  const nhat_ky = await all(
    "SELECT TOP 30 id, thoi_gian, api, http_status, loi FROM api_log WHERE co_so_id = ? AND (nguoi_goi = ? OR (api IN ('them-bac-si','xoa-bac-si') AND request_body LIKE ?)) ORDER BY id DESC",
    req.phien.co_so_id, `bac_si:${bs.ma_lien_thong}`, like(JSON.stringify(bs.ma_lien_thong)),
  );
  res.json({ ...bs, chung_thu, nhat_ky });
});

async function goiApiBacSi(req, res, fn, ma) {
  const r = await fn(req.phien.token, ma, ctxCua(req.phien));
  if (r.ok) return r;
  const relogin = await huyPhienNeuTokenHong(req, r);
  res.status(relogin ? 401 : 422).json({
    can_dang_nhap: relogin,
    errors: relogin ? ['Token cơ sở bị từ chối hoặc đã hết hạn, vui lòng đăng nhập lại'] : dtqg.flattenErrors(r),
  });
  return null;
}

// IV. Thêm bác sĩ
router.post('/bac-si', async (req, res) => {
  const ma = s(req.body?.ma_lien_thong);
  if (!ma) return res.status(400).json({ errors: ['Nhập mã liên thông bác sĩ'] });
  const cu = await one('SELECT * FROM bac_si WHERE co_so_id = ? AND ma_lien_thong = ?', req.phien.co_so_id, ma);
  if (cu && cu.trang_thai === 'DA_THEM') return res.status(409).json({ errors: ['Bác sĩ đã có trong cơ sở'] });
  // Bác sĩ đã được thêm trên hệ thống quốc gia từ trước (API IV sẽ trả 422): chỉ khai báo vào ứng dụng.
  // Để CHUA_THEM vì chưa kiểm chứng được; bác sĩ đăng nhập thành công lần đầu thì tự chuyển DA_THEM.
  const daCo = ['1', 'true', 'on'].includes(String(req.body.da_co_tren_he_thong));
  const r = daCo ? null : await goiApiBacSi(req, res, dtqg.themBacSi, ma);
  if (!daCo && !r) return;
  const info = { ma_nv: s(req.body.ma_nv), ho_ten: s(req.body.ho_ten), chuc_danh: s(req.body.chuc_danh), trang_thai: daCo ? 'CHUA_THEM' : 'DA_THEM', updated_at: nowStr() };
  if (cu) await update('bac_si', cu.id, info);
  else await insert('bac_si', { co_so_id: req.phien.co_so_id, ma_lien_thong: ma, ...info });
  res.json({ ok: true, message: daCo ? 'Đã khai báo bác sĩ. Trạng thái tự cập nhật khi bác sĩ đăng nhập lần đầu' : r.data?.success || 'Đã thêm bác sĩ' });
});

router.put('/bac-si/:id', async (req, res) => {
  const bs = await one('SELECT * FROM bac_si WHERE id = ? AND co_so_id = ?', Number(req.params.id), req.phien.co_so_id);
  if (!bs) return res.status(404).json({ errors: ['Không tìm thấy bác sĩ'] });
  await update('bac_si', bs.id, { ma_nv: s(req.body?.ma_nv), ho_ten: s(req.body?.ho_ten), chuc_danh: s(req.body?.chuc_danh), updated_at: nowStr() });
  res.json({ ok: true });
});

// V. Xóa bác sĩ
router.post('/bac-si/:id/xoa', async (req, res) => {
  const bs = await one('SELECT * FROM bac_si WHERE id = ? AND co_so_id = ?', Number(req.params.id), req.phien.co_so_id);
  if (!bs) return res.status(404).json({ errors: ['Không tìm thấy bác sĩ'] });
  if (bs.trang_thai === 'DA_XOA') return res.status(409).json({ errors: ['Bác sĩ đã bị xóa khỏi cơ sở'] });
  const r = await goiApiBacSi(req, res, dtqg.xoaBacSi, bs.ma_lien_thong);
  if (!r) return;
  await update('bac_si', bs.id, { trang_thai: 'DA_XOA', updated_at: nowStr() });
  await run('DELETE FROM phien_lam_viec WHERE bac_si_id = ?', bs.id); // buộc đăng xuất bác sĩ
  res.json({ ok: true, message: r.data?.success || 'Đã xóa bác sĩ khỏi cơ sở' });
});

router.post('/bac-si/:id/them-lai', async (req, res) => {
  const bs = await one('SELECT * FROM bac_si WHERE id = ? AND co_so_id = ?', Number(req.params.id), req.phien.co_so_id);
  if (!bs) return res.status(404).json({ errors: ['Không tìm thấy bác sĩ'] });
  const r = await goiApiBacSi(req, res, dtqg.themBacSi, bs.ma_lien_thong);
  if (!r) return;
  await update('bac_si', bs.id, { trang_thai: 'DA_THEM', updated_at: nowStr() });
  res.json({ ok: true, message: r.data?.success || 'Đã thêm lại bác sĩ' });
});

// ---- Nhật ký API ----
router.get('/api-log', async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const size = 30;
  const where = ['co_so_id = ?'];
  const args = [req.phien.co_so_id];
  if (req.query.api) where.push('api = ?'), args.push(String(req.query.api));
  if (req.query.don_thuoc_id) where.push('don_thuoc_id = ?'), args.push(Number(req.query.don_thuoc_id));
  if (req.query.loi === '1') where.push('(http_status IS NULL OR http_status >= 400)');
  if (parseIsoDate(req.query.tu)) where.push('thoi_gian >= ?'), args.push(String(req.query.tu));
  if (parseIsoDate(req.query.den)) where.push('thoi_gian <= ?'), args.push(String(req.query.den) + ' 23:59:59');
  const w = 'WHERE ' + where.join(' AND ');
  const total = (await one(`SELECT COUNT(*) AS n FROM api_log ${w}`, ...args)).n;
  const items = await all(
    `SELECT id, thoi_gian, api, method, http_status, loi, thoi_luong_ms, don_thuoc_id, nguoi_goi FROM api_log ${w} ORDER BY id DESC OFFSET ? ROWS FETCH NEXT ? ROWS ONLY`,
    ...args, (page - 1) * size, size,
  );
  res.json({ items, total, page, size });
});

router.get('/api-log/:id', async (req, res) => {
  const r = await one('SELECT * FROM api_log WHERE id = ? AND co_so_id = ?', Number(req.params.id), req.phien.co_so_id);
  if (!r) return res.status(404).json({ errors: ['Không tìm thấy'] });
  res.json(r);
});

module.exports = router;
