// Import đơn thuốc từ Excel: tải mẫu, đọc & kiểm tra (xem trước), xác nhận nhập thành đơn nháp theo lô.
const express = require('express');
const { one, all, insert, run } = require('../db');
const { canDangNhap } = require('../auth');
const { kiemTra, MA_DON_RE } = require('../donthuoc');
const sv = require('../don-service');
const excel = require('../excel');

const router = express.Router();
router.use(canDangNhap());

router.get('/mau', async (req, res) => {
  const buf = await excel.taoFileMau(await all('SELECT ma, ten FROM dm_hinh_thuc_dieu_tri ORDER BY ma'));
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="mau-import-don-thuoc.xlsx"');
  res.send(Buffer.from(buf));
});

/** Kiểm tra một đơn đọc từ Excel (giống kiểm tra trước khi gửi + kiểm tra mã đơn). */
async function kiemTraDon(item, maBhyt) {
  const b = sv.docBody(item.data);
  const loai = b.don.loai_don_thuoc;
  const errors = [...(item.loi || [])];
  let ma = item.ma_don_thuoc;
  if (ma) {
    if (!MA_DON_RE.test(ma)) errors.push(`Mã đơn "${ma}" không đúng cấu trúc 14 ký tự`);
    else if (maBhyt && ma.slice(0, 5) !== maBhyt) errors.push(`Mã đơn "${ma}" không bắt đầu bằng mã BHYT cơ sở ${maBhyt}`);
    else if (await one('SELECT 1 FROM don_thuoc WHERE ma_don_thuoc = ?', ma)) errors.push(`Mã đơn "${ma}" đã tồn tại`);
  }
  // Mã tạm hợp lệ để kiểm tra các quy tắc còn lại khi mã sẽ được tự sinh
  const maKiemTra = ma && MA_DON_RE.test(ma) ? ma : `${maBhyt || '00000'}0000000-${'chny'.includes(loai) && loai ? loai : 'c'}`;
  try {
    sv.kiemTraDoDai(b);
  } catch (e) {
    errors.push(e.message);
  }
  const kt = kiemTra({ ...b.don, ...b, ma_don_thuoc: maKiemTra, ngay_gio_ke_don: item.ngay_gio_ke_don || undefined });
  return { errors: [...new Set([...errors, ...kt.errors])], warnings: kt.warnings };
}

// Đọc file (body nhị phân) -> xem trước
router.post('/doc', canDangNhap('BAC_SI'), express.raw({ type: 'application/octet-stream', limit: '10mb' }), async (req, res) => {
  if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ errors: ['Chưa chọn file Excel'] });
  const cs = await one('SELECT ma_bhyt FROM co_so_kcb WHERE id = ?', req.phien.co_so_id);
  const kq = await excel.docFile(req.body);
  const don = [];
  for (const d of kq.don) {
    const kt = await kiemTraDon(d, cs.ma_bhyt);
    don.push({
      stt: d.stt, dong: d.dong, ma_don_thuoc: d.ma_don_thuoc, ngay_gio_ke_don: d.ngay_gio_ke_don,
      ho_ten_benh_nhan: d.data.ho_ten_benh_nhan, loai_don_thuoc: d.data.loai_don_thuoc,
      so_chan_doan: d.data.chan_doan.length, so_thuoc: d.data.thuoc.length,
      errors: kt.errors, warnings: kt.warnings, data: d.data,
    });
  }
  if (!cs.ma_bhyt) kq.loi_file.unshift('Cơ sở chưa cấu hình mã BHYT (5 ký tự) nên chưa thể sinh mã đơn. Liên hệ quản trị.');
  res.json({ ten_file: decodeURIComponent(req.get('x-file-name') || 'import.xlsx'), loi_file: kq.loi_file, don, hop_le: don.filter((d) => !d.errors.length).length });
});

// Xác nhận nhập: tạo đơn nháp, gắn vào lô
router.post('/xac-nhan', canDangNhap('BAC_SI'), async (req, res) => {
  const ds = Array.isArray(req.body?.don) ? req.body.don.slice(0, 1000) : [];
  if (!ds.length) return res.status(400).json({ errors: ['Không có đơn nào để nhập'] });
  const cs = await one('SELECT ma_bhyt FROM co_so_kcb WHERE id = ?', req.phien.co_so_id);
  const loId = await insert('import_lo', {
    co_so_id: req.phien.co_so_id, bac_si_id: req.phien.bac_si_id, ten_file: String(req.body.ten_file || '').slice(0, 255), so_don: ds.length,
  });
  const ket_qua = [];
  for (const item of ds) {
    const kt = await kiemTraDon({ data: item.data || {}, ma_don_thuoc: item.ma_don_thuoc, ngay_gio_ke_don: item.ngay_gio_ke_don }, cs.ma_bhyt);
    try {
      const id = await sv.taoDon(req.phien, sv.docBody(item.data || {}), {
        ma_don_thuoc: item.ma_don_thuoc || null,
        ngay_gio_ke_don: item.ngay_gio_ke_don || null,
        import_lo_id: loId,
        hanh_dong: 'IMPORT',
        ghi_chu: `Lô #${loId}, STT ${item.stt}`,
      });
      const d = await one('SELECT ma_don_thuoc FROM don_thuoc WHERE id = ?', id);
      ket_qua.push({ stt: item.stt, ok: true, id, ma_don_thuoc: d.ma_don_thuoc, hop_le: !kt.errors.length });
    } catch (e) {
      if (!e.status) console.error(e);
      ket_qua.push({ stt: item.stt, ok: false, errors: [e.message] });
    }
  }
  const soOk = ket_qua.filter((x) => x.ok).length;
  await run('UPDATE import_lo SET so_don = ?, so_hop_le = ? WHERE id = ?', soOk, ket_qua.filter((x) => x.ok && x.hop_le).length, loId);
  res.json({ lo_id: loId, ket_qua, da_nhap: soOk });
});

// Danh sách lô import
const SQL_LO = `SELECT TOP 100 l.*, b.ma_lien_thong AS ma_bac_si, b.ho_ten AS ten_bac_si,
    (SELECT COUNT(*) FROM don_thuoc d WHERE d.import_lo_id = l.id AND d.trang_thai = 'DA_GUI') AS so_da_gui,
    (SELECT COUNT(*) FROM don_thuoc d WHERE d.import_lo_id = l.id AND d.trang_thai = 'LOI') AS so_loi,
    (SELECT COUNT(*) FROM don_thuoc d WHERE d.import_lo_id = l.id AND d.trang_thai = 'NHAP') AS so_nhap
  FROM import_lo l JOIN bac_si b ON b.id = l.bac_si_id`;

router.get('/lo', async (req, res) => {
  const p = req.phien;
  res.json(
    p.loai === 'CO_SO'
      ? await all(`${SQL_LO} WHERE l.co_so_id = ? ORDER BY l.id DESC`, p.co_so_id)
      : await all(`${SQL_LO} WHERE l.bac_si_id = ? ORDER BY l.id DESC`, p.bac_si_id),
  );
});

router.get('/lo/:id', async (req, res) => {
  const p = req.phien;
  const lo = await one(`${SQL_LO} WHERE l.id = ? AND ${p.loai === 'CO_SO' ? 'l.co_so_id' : 'l.bac_si_id'} = ?`, Number(req.params.id), p.loai === 'CO_SO' ? p.co_so_id : p.bac_si_id);
  if (!lo) return res.status(404).json({ errors: ['Không tìm thấy lô import'] });
  res.json(lo);
});

module.exports = router;
