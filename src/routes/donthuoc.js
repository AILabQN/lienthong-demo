// Đơn thuốc: danh sách, chi tiết, lưu nháp, sửa, gửi (API VII), gửi hàng loạt, lịch sử, tra cứu (API VIII).
const express = require('express');
const dtqg = require('../dtqg');
const { one, all, run, update, tx, ghiLichSu, like, timTheo } = require('../db');
const { canDangNhap, huyPhienNeuTokenHong, nguoi, ctxCua } = require('../auth');
const { nowStr, parseIsoDate, doiLoaiMaDon, kiemTra, taoPayload, LOAI_DON } = require('../donthuoc');
const { cauHinhLienThong } = require('../lien-thong');
const sv = require('../don-service');

const router = express.Router();
router.use(canDangNhap());

const ketQua = async (id) => {
  const d = await sv.napDon(id);
  return { don: d, ...kiemTra(d) };
};
const khongThay = (res) => res.status(404).json({ errors: ['Không tìm thấy đơn thuốc'] });

// ---- Danh sách (lọc chi tiết) ----
router.get('/', async (req, res) => {
  const p = req.phien;
  const q = req.query;
  const where = [p.loai === 'CO_SO' ? 'd.co_so_id = ?' : 'd.bac_si_id = ?'];
  const args = [p.loai === 'CO_SO' ? p.co_so_id : p.bac_si_id];
  const add = (sql, ...v) => (where.push(sql), args.push(...v));
  if (q.trang_thai) add('d.trang_thai = ?', String(q.trang_thai));
  if (q.loai) add('d.loai_don_thuoc = ?', String(q.loai));
  if (q.bac_si_id && p.loai === 'CO_SO') add('d.bac_si_id = ?', Number(q.bac_si_id));
  if (q.benh_nhan_id) add('d.benh_nhan_id = ?', Number(q.benh_nhan_id));
  if (q.import_lo_id) add('d.import_lo_id = ?', Number(q.import_lo_id));
  if (q.ky_so === '1') where.push('d.ky_so_luc IS NOT NULL');
  if (parseIsoDate(q.tu)) add('d.ngay_gio_ke_don >= ?', String(q.tu));
  if (parseIsoDate(q.den)) add('d.ngay_gio_ke_don <= ?', String(q.den) + ' 23:59:59');
  if (q.q) {
    const cot = ['d.ma_don_thuoc', 'd.ho_ten_benh_nhan', 'd.ma_dinh_danh_cong_dan', 'd.ma_the_bhyt'];
    add(timTheo(cot), ...cot.map(() => like(q.q)));
  }
  const page = Math.max(1, Number(q.page) || 1);
  const size = Math.min(200, Number(q.size) || 20);
  const w = where.join(' AND ');
  const total = (await one(`SELECT COUNT(*) AS n FROM don_thuoc d WHERE ${w}`, ...args)).n;
  const items = await all(
    `SELECT d.id, d.ma_don_thuoc, d.loai_don_thuoc, d.ho_ten_benh_nhan, d.ngay_sinh_benh_nhan, d.ngay_gio_ke_don,
            d.trang_thai, d.so_lan_gui, d.http_status, d.ky_so_luc, d.import_lo_id, d.ngay_gui_thanh_cong,
            (SELECT COUNT(*) FROM don_thuoc_thuoc t WHERE t.don_thuoc_id = d.id) AS so_thuoc,
            b.ma_lien_thong AS ma_bac_si, b.ho_ten AS ten_bac_si
       FROM don_thuoc d JOIN bac_si b ON b.id = d.bac_si_id
      WHERE ${w} ORDER BY d.ngay_gio_ke_don DESC, d.id DESC OFFSET ? ROWS FETCH NEXT ? ROWS ONLY`,
    ...args, (page - 1) * size, size,
  );
  res.json({ items, total, page, size });
});

// ---- Gửi hàng loạt (đặt trước '/:id') ----
router.post('/gui-nhieu', canDangNhap('BAC_SI'), async (req, res) => {
  const ids = [...new Set((req.body?.ids || []).map(Number).filter(Boolean))].slice(0, 200);
  if (!ids.length) return res.status(400).json({ errors: ['Chưa chọn đơn nào'] });
  const ket_qua = [];
  for (const id of ids) {
    const d = await one('SELECT ma_don_thuoc FROM don_thuoc WHERE id = ?', id);
    const r = await sv.guiMotDon(req.phien, id);
    ket_qua.push({ id, ma_don_thuoc: d?.ma_don_thuoc, ok: r.ok, errors: r.errors });
    if (r.can_dang_nhap) {
      await huyPhienNeuTokenHong(req, { status: 401 });
      return res.status(401).json({ can_dang_nhap: true, errors: r.errors, ket_qua });
    }
  }
  res.json({ ket_qua, thanh_cong: ket_qua.filter((x) => x.ok).length, that_bai: ket_qua.filter((x) => !x.ok).length });
});

router.get('/:id', async (req, res) => {
  const d = await sv.napDon(Number(req.params.id));
  if (!sv.duocXem(req.phien, d)) return khongThay(res);
  const bs = await one('SELECT ma_lien_thong, ho_ten, chuc_danh FROM bac_si WHERE id = ?', d.bac_si_id);
  const lo = d.import_lo_id ? await one('SELECT id, ten_file, created_at FROM import_lo WHERE id = ?', d.import_lo_id) : null;
  const htdt = d.hinh_thuc_dieu_tri != null ? await one('SELECT ten FROM dm_hinh_thuc_dieu_tri WHERE ma = ?', d.hinh_thuc_dieu_tri) : null;
  const cs = await one('SELECT ma_lien_thong, ten, don_vi_chu_quan, so_dien_thoai, dia_chi FROM co_so_kcb WHERE id = ?', d.co_so_id);
  const thay = d.thay_the_id ? await one('SELECT id, ma_don_thuoc FROM don_thuoc WHERE id = ?', d.thay_the_id) : null;
  const bi_thay = (await one('SELECT TOP 1 id, ma_don_thuoc FROM don_thuoc WHERE thay_the_id = ? ORDER BY id DESC', d.id)) || null;
  res.json({ don: { ...d, bac_si: bs, co_so: cs, thay_the: thay, bi_thay_the_boi: bi_thay, import_lo: lo, ten_hinh_thuc_dieu_tri: htdt?.ten }, ...kiemTra(d), loai_ten: LOAI_DON[d.loai_don_thuoc] });
});

router.get('/:id/lich-su', async (req, res) => {
  const d = await one('SELECT * FROM don_thuoc WHERE id = ?', Number(req.params.id));
  if (!sv.duocXem(req.phien, d)) return khongThay(res);
  res.json(
    await all(
      `SELECT l.*, a.http_status, a.thoi_luong_ms FROM don_thuoc_lich_su l
         LEFT JOIN api_log a ON a.id = l.api_log_id
        WHERE l.don_thuoc_id = ? ORDER BY l.id DESC`,
      d.id,
    ),
  );
});

router.get('/:id/payload', async (req, res) => {
  const d = await sv.napDon(Number(req.params.id));
  if (!sv.duocXem(req.phien, d)) return khongThay(res);
  res.json({ payload: taoPayload(d, await cauHinhLienThong(req.phien.co_so_id)), ...kiemTra(d) });
});

// ---- Tạo / sửa (chỉ bác sĩ) ----
router.post('/', canDangNhap('BAC_SI'), async (req, res) => {
  // Đơn mới thay thế đơn cũ (Thông tư 26/2025, Điều 6 khoản 9: không sửa đơn, kê đơn mới thay thế)
  let extra = {};
  if (req.body?.thay_the_id) {
    const cu = await one('SELECT * FROM don_thuoc WHERE id = ?', Number(req.body.thay_the_id));
    if (!sv.duocXem(req.phien, cu)) return khongThay(res);
    extra = { thay_the_id: cu.id, ghi_chu: `Thay thế đơn ${cu.ma_don_thuoc}` };
  }
  const id = await sv.taoDon(req.phien, sv.docBody(req.body || {}), extra);
  res.status(201).json(await ketQua(id));
});

router.put('/:id', canDangNhap('BAC_SI'), async (req, res) => {
  const id = Number(req.params.id);
  const cu = await one('SELECT * FROM don_thuoc WHERE id = ?', id);
  if (!sv.duocXem(req.phien, cu)) return khongThay(res);
  if (!['NHAP', 'LOI'].includes(cu.trang_thai)) return res.status(409).json({ errors: ['Đơn đã gửi thành công hoặc đang gửi, không thể sửa'] });
  const b = sv.docBody(req.body || {});
  if (!LOAI_DON[b.don.loai_don_thuoc]) return res.status(400).json({ errors: ['Chọn loại đơn thuốc'] });
  if (!b.don.ho_ten_benh_nhan) return res.status(400).json({ errors: ['Nhập họ tên bệnh nhân'] });
  sv.kiemTraDoDai(b);
  await tx(async () => {
    const benh_nhan_id = await sv.luuBenhNhan(req.phien.co_so_id, b.don, b.benh_nhan_id || cu.benh_nhan_id);
    const doiLoai = b.don.loai_don_thuoc !== cu.loai_don_thuoc;
    await update('don_thuoc', id, {
      ...b.don, benh_nhan_id,
      ma_don_thuoc: doiLoai ? doiLoaiMaDon(cu.ma_don_thuoc, b.don.loai_don_thuoc) : cu.ma_don_thuoc,
      // Nội dung đã đổi nên chữ ký của lần gửi lỗi trước không còn hiệu lực
      ky_so_luc: null, ky_so_serial: null, ky_so_nguoi: null, ky_so_to_chuc: null, ky_so_bam: null,
      updated_at: nowStr(),
    });
    await sv.ghiChiTiet(id, b);
    await ghiLichSu(id, 'SUA', nguoi(req.phien), doiLoai ? `Đổi loại ${cu.loai_don_thuoc} → ${b.don.loai_don_thuoc}` : null);
  });
  res.json(await ketQua(id));
});

router.delete('/:id', canDangNhap('BAC_SI'), async (req, res) => {
  const d = await one('SELECT * FROM don_thuoc WHERE id = ?', Number(req.params.id));
  if (!sv.duocXem(req.phien, d)) return khongThay(res);
  if (d.trang_thai !== 'NHAP' || d.so_lan_gui > 0) return res.status(409).json({ errors: ['Chỉ xóa được đơn nháp chưa từng gửi'] });
  await run('DELETE FROM don_thuoc WHERE id = ?', d.id);
  res.json({ ok: true });
});

// ---- VII. Gửi một đơn ----
router.post('/:id/gui', canDangNhap('BAC_SI'), async (req, res) => {
  const id = Number(req.params.id);
  const r = await sv.guiMotDon(req.phien, id);
  if (r.can_dang_nhap) await huyPhienNeuTokenHong(req, { status: 401 });
  if (r.ok) return res.json({ ok: true, message: 'Gửi đơn thuốc thành công', ...(await ketQua(id)) });
  res.status(r.status).json({ ...(r.status !== 404 ? await ketQua(id) : {}), ok: false, can_dang_nhap: !!r.can_dang_nhap, can_ky: !!r.can_ky, errors: r.errors });
});

// ---- VIII. Tra cứu đơn trên hệ thống quốc gia (cần app-name/app-key) ----
router.get('/:id/tra-cuu', async (req, res) => {
  const d = await one('SELECT * FROM don_thuoc WHERE id = ?', Number(req.params.id));
  if (!sv.duocXem(req.phien, d)) return khongThay(res);
  const lt = await cauHinhLienThong(req.phien.co_so_id);
  if (!lt.coTraCuu) return res.status(400).json({ errors: ['Chưa có app-name/app-key. Quản trị nhập ở trang Cơ sở KCB.'] });
  const r = await dtqg.layDonThuoc(d.ma_don_thuoc, lt, ctxCua(req.phien, d.id));
  if (!r.ok) return res.status(r.status === 404 ? 404 : 502).json({ errors: dtqg.flattenErrors(r) });
  res.json({ data: r.data });
});

module.exports = router;
