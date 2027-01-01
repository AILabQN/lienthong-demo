// Cấu hình ký số: chính sách của cơ sở (quản trị) và chứng thư số của từng bác sĩ.
const express = require('express');
const { one, all, run, insert, update } = require('../db');
const { canDangNhap } = require('../auth');
const kyso = require('../kyso');
const { nowStr } = require('../donthuoc');

const router = express.Router();
router.use(canDangNhap());

const ENUMS = {
  phuong_thuc: ['TAT', 'PFX', 'THU_CONG', 'TU_XA'],
  noi_dung_ky: ['PAYLOAD', 'MA_DON'],
  thuat_toan: ['SHA256', 'SHA1'],
  dinh_dang: ['BASE64', 'JSON'],
};
const congKhai = (ct) => {
  if (!ct) return null;
  const { pfx_ma_hoa, mat_khau_ma_hoa, ...rest } = ct;
  return rest;
};

router.use('/tu-xa', require('./kytuxa'));

// ---- Chính sách của cơ sở ----
router.get('/cau-hinh', async (req, res) => res.json(await kyso.cauHinhCua(req.phien.co_so_id)));

router.put('/cau-hinh', canDangNhap('CO_SO'), async (req, res) => {
  const b = req.body || {};
  const o = { bat_buoc: !!b.bat_buoc, updated_at: nowStr() };
  for (const [k, vals] of Object.entries(ENUMS)) {
    if (!vals.includes(b[k])) return res.status(400).json({ errors: [`Giá trị ${k} không hợp lệ`] });
    o[k] = b[k];
  }
  if (o.phuong_thuc === 'TAT') o.bat_buoc = false;
  if (o.phuong_thuc === 'TU_XA') o.thuat_toan = 'SHA256'; // cả hai nhà cung cấp đều ký trên mã băm SHA-256
  if (await one('SELECT 1 FROM cau_hinh_ky_so WHERE co_so_id = ?', req.phien.co_so_id)) await update('cau_hinh_ky_so', req.phien.co_so_id, o, 'co_so_id');
  else await insert('cau_hinh_ky_so', { co_so_id: req.phien.co_so_id, ...o });
  res.json(await kyso.cauHinhCua(req.phien.co_so_id));
});

// Quản trị xem tình trạng chứng thư của các bác sĩ
router.get('/bac-si', canDangNhap('CO_SO'), async (req, res) => {
  res.json(
    await all(
      `SELECT b.id, b.ma_lien_thong, b.ho_ten, b.trang_thai,
              c.chu_the, c.to_chuc_cap, c.serial, c.hieu_luc_tu, c.hieu_luc_den, c.created_at AS ngay_cai,
              t.nha_cung_cap, t.chu_the AS tx_chu_the, t.to_chuc_cap AS tx_to_chuc_cap, t.serial AS tx_serial, t.hieu_luc_den AS tx_hieu_luc_den, t.updated_at AS tx_ngay_cai
         FROM bac_si b
         LEFT JOIN chung_thu_so c ON c.id = (SELECT TOP 1 id FROM chung_thu_so WHERE bac_si_id = b.id AND hoat_dong = 1 ORDER BY id DESC)
         LEFT JOIN tai_khoan_ky_so t ON t.bac_si_id = b.id
        WHERE b.co_so_id = ? ORDER BY b.trang_thai, b.ho_ten`,
      req.phien.co_so_id,
    ),
  );
});

// ---- Chứng thư của bác sĩ đang đăng nhập ----
const bacSi = canDangNhap('BAC_SI');

router.get('/chung-thu', bacSi, async (req, res) => {
  res.json({
    hien_tai: congKhai(await kyso.chungThuCua(req.phien.bac_si_id)),
    lich_su: await all(
      `SELECT id, ten_file, chu_the, to_chuc_cap, serial, hieu_luc_tu, hieu_luc_den, hoat_dong, created_at
         FROM chung_thu_so WHERE bac_si_id = ? ORDER BY id DESC`,
      req.phien.bac_si_id,
    ),
  });
});

router.post('/chung-thu', bacSi, async (req, res) => {
  const { file_base64, mat_khau, ten_file } = req.body || {};
  if (!file_base64) return res.status(400).json({ errors: ['Chọn file chứng thư (.p12 / .pfx)'] });
  const buf = Buffer.from(String(file_base64), 'base64');
  if (!buf.length || buf.length > 200 * 1024) return res.status(400).json({ errors: ['File chứng thư không hợp lệ (tối đa 200KB)'] });
  let p;
  try {
    p = kyso.docPfx(buf, String(mat_khau || ''));
  } catch (e) {
    return res.status(400).json({ errors: [e.message] });
  }
  if (p.info.hieu_luc_den < nowStr()) return res.status(400).json({ errors: [`Chứng thư đã hết hạn từ ${p.info.hieu_luc_den}`] });
  await run('UPDATE chung_thu_so SET hoat_dong = 0 WHERE bac_si_id = ?', req.phien.bac_si_id);
  await insert('chung_thu_so', {
    bac_si_id: req.phien.bac_si_id,
    ten_file: String(ten_file || '').slice(0, 200),
    pfx_ma_hoa: kyso.maHoa(buf),
    mat_khau_ma_hoa: kyso.maHoa(Buffer.from(String(mat_khau || ''), 'utf8')),
    ...p.info,
  });
  res.json({ ok: true, chung_thu: congKhai(await kyso.chungThuCua(req.phien.bac_si_id)) });
});

router.delete('/chung-thu', bacSi, async (req, res) => {
  await run('UPDATE chung_thu_so SET hoat_dong = 0 WHERE bac_si_id = ?', req.phien.bac_si_id);
  res.json({ ok: true });
});

router.post('/ky-thu', bacSi, async (req, res) => {
  const ct = await kyso.chungThuCua(req.phien.bac_si_id);
  if (!ct) return res.status(400).json({ errors: ['Chưa cài chứng thư số'] });
  try {
    res.json(kyso.kyThu(ct, await kyso.cauHinhCua(req.phien.co_so_id)));
  } catch (e) {
    res.status(400).json({ errors: [e.message] });
  }
});

module.exports = router;
