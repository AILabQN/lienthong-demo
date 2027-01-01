// Ký số từ xa (VNPT SmartCA, Viettel MySign): kết nối của cơ sở, tài khoản của bác sĩ, giao dịch ký.
// Gắn dưới /api/ky-so/tu-xa (router cha đã yêu cầu đăng nhập).
const express = require('express');
const config = require('../config');
const { one, all, run, insert, update, tx, ghiLichSu } = require('../db');
const { canDangNhap, nguoi } = require('../auth');
const { nowStr, kiemTra, taoPayload } = require('../donthuoc');
const { cauHinhLienThong } = require('../lien-thong');
const { maHoa, giaiMa } = require('../mahoa');
const kyso = require('../kyso');
const sv = require('../don-service');
const { NHA_CUNG_CAP, dichVu, docChungThu, chuKyDung, gonB64 } = require('../ky-tu-xa');

const router = express.Router();
const quanTri = canDangNhap('CO_SO');
const bacSi = canDangNhap('BAC_SI');
const s = (v) => String(v ?? '').trim();
const loi = (status, msg) => Object.assign(new Error(msg), { status });
const TOI_DA = 50; // số đơn trong một lần xác nhận
const CHO_PHUT = 5;

/** Lỗi từ nhà cung cấp là lỗi người dùng xử lý được, trả 422 thay vì 500. */
const bat = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (e) {
    if (e.status) throw e;
    if (e.number || e instanceof TypeError || e instanceof ReferenceError) throw e; // lỗi SQL Server hoặc lỗi lập trình
    res.status(422).json({ errors: [e.message] });
  }
};

// ---------- Quản trị: tham số kết nối ----------
const dsKetNoi = async (coSoId) => {
  const co = await all('SELECT nha_cung_cap, moi_truong, client_id, profile_id, updated_at FROM ket_noi_ky_so WHERE co_so_id = ?', coSoId);
  return Object.entries(NHA_CUNG_CAP).map(([ma, n]) => ({
    nha_cung_cap: ma, ten: n.ten, moi_truong_co: [...Object.keys(n.url), ...(config.mock ? ['GIA_LAP'] : [])], ...(co.find((x) => x.nha_cung_cap === ma) || {}), da_luu: co.some((x) => x.nha_cung_cap === ma),
  }));
};
router.get('/ket-noi', quanTri, async (req, res) => res.json(await dsKetNoi(req.phien.co_so_id)));

router.put('/ket-noi/:ncc', quanTri, async (req, res) => {
  const ncc = req.params.ncc;
  const n = Object.hasOwn(NHA_CUNG_CAP, ncc) && NHA_CUNG_CAP[ncc];
  if (!n) return res.status(404).json({ errors: ['Nhà cung cấp không hợp lệ'] });
  const b = req.body || {};
  const o = { moi_truong: s(b.moi_truong), client_id: s(b.client_id), profile_id: ncc === 'VIETTEL' ? s(b.profile_id) : null, updated_at: nowStr() };
  const matKhau = s(b.client_secret);
  const errors = [];
  if (!n.url[o.moi_truong] && !(o.moi_truong === 'GIA_LAP' && config.mock)) errors.push('Chọn môi trường');
  if (!o.client_id || o.client_id.length > 200) errors.push(ncc === 'VNPT' ? 'Nhập sp_id' : 'Nhập client_id');
  if (ncc === 'VIETTEL' && (!o.profile_id || o.profile_id.length > 100)) errors.push('Nhập profile_id');
  const cu = await one('SELECT * FROM ket_noi_ky_so WHERE co_so_id = ? AND nha_cung_cap = ?', req.phien.co_so_id, ncc);
  const tenMk = ncc === 'VNPT' ? 'sp_password' : 'client_secret';
  if (matKhau.length > 500) errors.push(`${tenMk} quá dài`);
  if (!matKhau && !cu) errors.push(`Nhập ${tenMk}`);
  // Không để mật khẩu đã lưu đi kèm tài khoản hoặc địa chỉ khác
  if (!matKhau && cu && (cu.client_id !== o.client_id || cu.moi_truong !== o.moi_truong)) errors.push(`Đổi tài khoản hoặc môi trường thì phải nhập lại ${tenMk}`);
  if (errors.length) return res.status(400).json({ errors });
  if (matKhau) o.client_secret = maHoa(Buffer.from(matKhau, 'utf8'));
  if (cu) await update('ket_noi_ky_so', cu.id, o);
  else await insert('ket_noi_ky_so', { co_so_id: req.phien.co_so_id, nha_cung_cap: ncc, ...o });
  res.json(await dsKetNoi(req.phien.co_so_id));
});

router.delete('/ket-noi/:ncc', quanTri, async (req, res) => {
  await run('DELETE FROM ket_noi_ky_so WHERE co_so_id = ? AND nha_cung_cap = ?', req.phien.co_so_id, req.params.ncc);
  res.json(await dsKetNoi(req.phien.co_so_id));
});

async function ketNoi(coSoId, ncc) {
  const k = await one('SELECT * FROM ket_noi_ky_so WHERE co_so_id = ? AND nha_cung_cap = ?', coSoId, String(ncc));
  if (!k) throw loi(400, `Quản trị chưa nhập kết nối ${NHA_CUNG_CAP[ncc]?.ten || 'ký số từ xa'}`);
  try {
    return { ...k, client_secret: giaiMa(k.client_secret).toString('utf8') };
  } catch {
    throw loi(400, 'Không giải mã được mật khẩu kết nối ký số (khóa APP_SECRET đã đổi). Quản trị cần nhập lại.');
  }
}

// ---------- Bác sĩ: tài khoản ----------
const taiKhoanCongKhai = async (p) => {
  const t = await kyso.taiKhoanTuXa(p.bac_si_id);
  if (!t) return null;
  const { chung_thu, ...o } = t;
  return { ...o, ten_nha_cung_cap: NHA_CUNG_CAP[t.nha_cung_cap].ten };
};
router.get('/tai-khoan', bacSi, async (req, res) =>
  res.json({
    tai_khoan: await taiKhoanCongKhai(req.phien),
    nha_cung_cap: (await dsKetNoi(req.phien.co_so_id)).filter((x) => x.da_luu).map((x) => ({ ma: x.nha_cung_cap, ten: x.ten, gia_lap: x.moi_truong === 'GIA_LAP' })),
  }),
);

const boDau = (v) => s(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();

async function layDs(req) {
  const ncc = s(req.body?.nha_cung_cap);
  const userId = s(req.body?.user_id);
  if (!Object.hasOwn(dichVu, ncc)) throw loi(400, 'Chọn nhà cung cấp');
  if (!/^[0-9A-Za-z_.:-]{5,50}$/.test(userId)) throw loi(400, 'Nhập số CCCD hoặc mã thuê bao đã đăng ký với nhà cung cấp');
  const ds = await dichVu[ncc].dsChungThu(await ketNoi(req.phien.co_so_id, ncc), userId);
  const ten = boDau((await one('SELECT ho_ten FROM bac_si WHERE id = ?', req.phien.bac_si_id)).ho_ten);
  const kq = ds.map((c) => ({ credential_id: c.credential_id, ct: docChungThu(c.der) })).filter((c) => c.ct);
  if (!kq.length) throw loi(422, 'Không tìm thấy chứng thư số nào còn dùng được của tài khoản này');
  return { ncc, userId, ds: kq.map((c) => ({ ...c, khop_ten: !ten || boDau(c.ct.chu_the).includes(ten) })) };
}
router.post('/chung-thu', bacSi, bat(async (req, res) => {
  const { ds } = await layDs(req);
  res.json(ds.map(({ credential_id, khop_ten, ct }) => ({ credential_id, khop_ten, chu_the: ct.chu_the, to_chuc_cap: ct.to_chuc_cap, serial: ct.serial, hieu_luc_tu: ct.hieu_luc_tu, hieu_luc_den: ct.hieu_luc_den })));
}));

router.put('/tai-khoan', bacSi, bat(async (req, res) => {
  const { ncc, userId, ds } = await layDs(req);
  const c = ds.find((x) => x.credential_id === s(req.body.credential_id));
  if (!c) throw loi(400, 'Chọn chứng thư số');
  if (c.ct.hieu_luc_den < nowStr()) throw loi(400, 'Chứng thư này đã hết hạn');
  const o = {
    nha_cung_cap: ncc, user_id: userId, credential_id: c.credential_id, chung_thu: c.ct.der, chu_the: c.ct.chu_the, to_chuc_cap: c.ct.to_chuc_cap,
    serial: c.ct.serial, hieu_luc_tu: c.ct.hieu_luc_tu, hieu_luc_den: c.ct.hieu_luc_den, updated_at: nowStr(),
  };
  const id = req.phien.bac_si_id;
  if (await kyso.taiKhoanTuXa(id)) await update('tai_khoan_ky_so', id, o, 'bac_si_id');
  else await run(`INSERT INTO tai_khoan_ky_so (bac_si_id, ${Object.keys(o).join(', ')}) VALUES (?${', ?'.repeat(Object.keys(o).length)})`, id, ...Object.values(o));
  res.json(await taiKhoanCongKhai(req.phien));
}));
router.delete('/tai-khoan', bacSi, async (req, res) => {
  await run('DELETE FROM tai_khoan_ky_so WHERE bac_si_id = ?', req.phien.bac_si_id);
  res.json({ ok: true });
});

// ---------- Giao dịch ký ----------
/** Dữ liệu ký hiện tại của một đơn, dựng lại từ CSDL để luôn khớp với nội dung sẽ gửi. */
async function duLieuDon(d, phien, ch) {
  const payload = taoPayload(d, await cauHinhLienThong(phien.co_so_id));
  return { bam: kyso.bamDuLieu(payload, ch), duLieu: kyso.duLieuKy(payload, ch) };
}

/** Lưu chữ ký vào các đơn sau khi đã kiểm tra bằng chứng thư. */
async function luuChuKy(phien, ds, chuKy, der) {
  const ch = await kyso.cauHinhCua(phien.co_so_id);
  const ct = docChungThu(der);
  await tx(async () => {
    for (const [i, x] of ds.entries()) {
      const d = await sv.napDon(x.id);
      if (!sv.duocXem(phien, d) || !['NHAP', 'LOI'].includes(d.trang_thai)) throw new Error(`Đơn ${x.ma} không còn ở trạng thái chờ gửi`);
      const { bam, duLieu } = await duLieuDon(d, phien, ch);
      if (bam !== x.bam) throw new Error(`Đơn ${x.ma} đã bị sửa trong lúc chờ ký. Hãy ký lại.`);
      const sig = gonB64(chuKy[i]);
      if (!chuKyDung(der, duLieu, sig)) throw new Error(`Chữ ký nhận về cho đơn ${x.ma} không khớp chứng thư, không sử dụng.`);
      await update('don_thuoc', d.id, {
        signature: kyso.dongGoi(sig, ct.der, 'sha256', ch), ky_so_bam: bam, ky_so_luc: nowStr(), ky_so_serial: ct.serial, ky_so_nguoi: ct.chu_the, ky_so_to_chuc: ct.to_chuc_cap,
      });
      await ghiLichSu(d.id, 'KY_SO', nguoi(phien), `Chứng thư serial ${ct.serial}`);
    }
  });
}

const THONG_BAO = { TU_CHOI: 'Bác sĩ đã từ chối ký trên ứng dụng', HET_HAN: 'Quá thời gian xác nhận, hãy ký lại', LOI: 'Ký số không thành công' };

/** Gửi yêu cầu ký cho một hoặc nhiều đơn; bác sĩ xác nhận một lần trên điện thoại. */
router.post('/bat-dau', bacSi, bat(async (req, res) => {
  const p = req.phien;
  const ch = await kyso.cauHinhCua(p.co_so_id);
  const tk = await kyso.taiKhoanTuXa(p.bac_si_id);
  if (ch.phuong_thuc !== 'TU_XA') throw loi(400, 'Cơ sở không dùng ký số từ xa');
  if (!tk) {
    if (ch.bat_buoc) throw loi(400, 'Bạn chưa khai báo tài khoản ký số từ xa (menu Chữ ký số)');
    return res.json({ trang_thai: 'XONG', so_don: 0 });
  }
  if (tk.hieu_luc_den < nowStr()) throw loi(400, `Chứng thư số đã hết hạn từ ${tk.hieu_luc_den}`);
  const ids = [...new Set((Array.isArray(req.body?.ids) ? req.body.ids : []).map(Number).filter(Number.isInteger))];
  if (!ids.length || ids.length > TOI_DA) throw loi(400, `Chọn từ 1 đến ${TOI_DA} đơn`);
  const ds = [];
  for (const id of ids) {
    const d = await sv.napDon(id);
    if (!sv.duocXem(p, d)) throw loi(404, 'Không tìm thấy đơn thuốc');
    // Đơn chưa đủ điều kiện gửi thì không ký; lúc gửi sẽ báo lỗi cụ thể
    if (!['NHAP', 'LOI'].includes(d.trang_thai) || kiemTra(d).errors.length) continue;
    const { bam } = await duLieuDon(d, p, ch);
    if (!d.signature || d.ky_so_bam !== bam) ds.push({ id, ma: d.ma_don_thuoc, bam });
  }
  if (!ds.length) return res.json({ trang_thai: 'XONG', so_don: 0 });

  const kn = await ketNoi(p.co_so_id, tk.nha_cung_cap);
  const r = await dichVu[tk.nha_cung_cap].guiKy(kn, tk, ds);
  if (r.chu_ky) {
    await luuChuKy(p, ds, r.chu_ky, tk.chung_thu);
    return res.json({ trang_thai: 'XONG', so_don: ds.length });
  }
  const id = await insert('giao_dich_ky', {
    bac_si_id: p.bac_si_id, nha_cung_cap: tk.nha_cung_cap, ma_giao_dich: r.ma_giao_dich, du_lieu: JSON.stringify(ds), chung_thu: tk.chung_thu,
    het_han: nowStr(new Date(Date.now() + CHO_PHUT * 60000)),
  });
  res.json({ trang_thai: 'CHO', id, so_don: ds.length, ma_don: ds.map((x) => x.ma), ten_nha_cung_cap: NHA_CUNG_CAP[tk.nha_cung_cap].ten });
}));

router.post('/giao-dich/:id/kiem-tra', bacSi, bat(async (req, res) => {
  const p = req.phien;
  const g = await one('SELECT * FROM giao_dich_ky WHERE id = ? AND bac_si_id = ?', Number(req.params.id), p.bac_si_id);
  if (!g) throw loi(404, 'Không tìm thấy giao dịch ký');
  const tra = (tt, ghiChu) => res.json({ trang_thai: tt, thong_bao: tt in THONG_BAO ? [THONG_BAO[tt], ghiChu].filter(Boolean).join(': ') : null });
  if (g.trang_thai !== 'CHO') return tra(g.trang_thai, g.ghi_chu);
  const ds = JSON.parse(g.du_lieu);
  const tk = await kyso.taiKhoanTuXa(p.bac_si_id);
  let r = { trang_thai: 'LOI', ghi_chu: 'tài khoản ký số đã thay đổi' };
  if (tk && tk.nha_cung_cap === g.nha_cung_cap && tk.chung_thu === g.chung_thu) r = await dichVu[g.nha_cung_cap].trangThai(await ketNoi(p.co_so_id, g.nha_cung_cap), tk, g.ma_giao_dich, ds);
  if (r.trang_thai === 'CHO') {
    if (g.het_han > nowStr()) return tra('CHO');
    r = { trang_thai: 'HET_HAN' };
  }
  // Chỉ một lần kiểm tra được chốt kết quả
  const chot = await run("UPDATE giao_dich_ky SET trang_thai = ?, ghi_chu = ? WHERE id = ? AND trang_thai = 'CHO'", r.trang_thai === 'XONG' ? 'DANG_LUU' : r.trang_thai, (r.ghi_chu || '').slice(0, 1000), g.id);
  if (!chot.changes) return tra('CHO');
  if (r.trang_thai === 'XONG') {
    try {
      await luuChuKy(p, ds, r.chu_ky, g.chung_thu);
      await update('giao_dich_ky', g.id, { trang_thai: 'XONG' });
    } catch (e) {
      r = { trang_thai: 'LOI', ghi_chu: e.message };
      await update('giao_dich_ky', g.id, { trang_thai: 'LOI', ghi_chu: e.message.slice(0, 1000) });
    }
  }
  if (r.trang_thai !== 'XONG') for (const x of ds) await ghiLichSu(x.id, 'KY_SO_LOI', nguoi(p), [THONG_BAO[r.trang_thai], r.ghi_chu].filter(Boolean).join(': ')).catch(() => {});
  tra(r.trang_thai, r.ghi_chu);
}));

module.exports = router;
