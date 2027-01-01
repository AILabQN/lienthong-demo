// Đơn mẫu do từng bác sĩ tự tạo. Chỉ giữ chẩn đoán, thuốc, dặn dò; không nhận thông tin bệnh nhân.
const express = require('express');
const { one, all, run, insert, update, trungKhoa } = require('../db');
const { canDangNhap } = require('../auth');
const { docBody, kiemTraDoDai } = require('../don-service');
const { LOAI_DON, nowStr, parseIsoDate } = require('../donthuoc');

const router = express.Router();
router.use(canDangNhap('BAC_SI'));

const NGAY = 86400000;
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const ms = (v) => Date.parse(v + 'T00:00:00Z');

/** Ngày cụ thể -> số ngày tính từ đợt đầu, để lần dùng sau tính lại theo ngày kê. */
function dotTuongDoi(ds) {
  const dau = Math.min(...ds.filter((d) => d.tu_ngay).map((d) => ms(d.tu_ngay)));
  return ds.map((d, i) => ({
    dot: d.dot ?? i + 1,
    bat_dau: d.tu_ngay ? (ms(d.tu_ngay) - dau) / NGAY : null,
    so_ngay: d.tu_ngay && d.den_ngay && d.den_ngay >= d.tu_ngay ? (ms(d.den_ngay) - ms(d.tu_ngay)) / NGAY + 1 : null,
    so_thang_thuoc: d.so_thang_thuoc,
  }));
}
function dotTheoNgay(ds, homNay) {
  return ds.map((d) => {
    const tu = d.bat_dau == null ? null : ms(homNay) + d.bat_dau * NGAY;
    return { dot: d.dot, tu_ngay: tu == null ? null : iso(tu), den_ngay: tu == null || !d.so_ngay ? null : iso(tu + (d.so_ngay - 1) * NGAY), so_thang_thuoc: d.so_thang_thuoc };
  });
}

function docMau(body) {
  const ten = String(body?.ten || '').trim().replace(/\s+/g, ' ');
  const ghi_chu = String(body?.ghi_chu || '').trim() || null;
  const b = docBody(body || {});
  const errors = [];
  if (!ten) errors.push('Nhập tên đơn mẫu');
  if (ten.length > 200) errors.push('Tên đơn mẫu tối đa 200 ký tự');
  if (ghi_chu?.length > 500) errors.push('Ghi chú tối đa 500 ký tự');
  if (!LOAI_DON[b.don.loai_don_thuoc]) errors.push('Chọn loại đơn thuốc');
  if (!b.thuoc.length) errors.push('Đơn mẫu cần ít nhất 1 thuốc');
  if (errors.length) return { errors };
  kiemTraDoDai(b);
  const c = b.don.loai_don_thuoc === 'c';
  return {
    o: {
      ten, ghi_chu, loai_don_thuoc: b.don.loai_don_thuoc, updated_at: nowStr(),
      noi_dung: JSON.stringify({
        hinh_thuc_dieu_tri: c ? b.don.hinh_thuc_dieu_tri : null, loi_dan: b.don.loi_dan, luu_y: b.don.luu_y, ngay_tai_kham: b.don.ngay_tai_kham,
        // "Kết luận" là nhận định riêng cho một bệnh nhân nên không đưa vào mẫu
        chan_doan: b.chan_doan.filter((x) => x.ma_chan_doan || x.ten_chan_doan).map(({ ma_chan_doan, ten_chan_doan }) => ({ ma_chan_doan, ten_chan_doan })),
        thuoc: b.thuoc, dot_dung: c ? [] : dotTuongDoi(b.dot_dung),
      }),
    },
  };
}

/** Lấy lại thông tin thuốc từ danh mục hiện tại; thay đổi nào ảnh hưởng tới liều thì báo bác sĩ. */
async function doiChieuDanhMuc(thuoc) {
  const canh_bao = [];
  const ra = [];
  for (const [i, t] of thuoc.entries()) {
    const dm = t.ma_noi_bo && (await one('SELECT * FROM dm_thuoc WHERE ma_thuoc = ?', t.ma_noi_bo));
    const ten = `Thuốc #${i + 1} ${t.ten_thuoc || t.biet_duoc}`;
    if (!dm) {
      if (t.ma_noi_bo) canh_bao.push(`${ten}: không còn trong danh mục thuốc`);
      ra.push(t);
      continue;
    }
    const moi = { ...t, ma_thuoc: dm.ma_quoc_gia || t.ma_thuoc };
    for (const [k, nhan] of [['ten_thuoc', 'tên'], ['biet_duoc', 'hoạt chất'], ['ham_luong', 'hàm lượng'], ['don_vi_tinh', 'đơn vị tính']]) {
      if (!dm[k] || dm[k] === t[k]) continue;
      if (t[k]) canh_bao.push(`${ten}: ${nhan} trong danh mục là "${dm[k]}", mẫu lưu "${t[k]}". Đã lấy theo danh mục, kiểm tra lại liều`);
      moi[k] = dm[k];
    }
    ra.push(moi);
  }
  return { thuoc: ra, canh_bao };
}

const cuaToi = (req) => one('SELECT * FROM don_thuoc_mau WHERE id = ? AND bac_si_id = ?', Number(req.params.id) || 0, req.phien.bac_si_id);
const khongCo = (res) => res.status(404).json({ errors: ['Không tìm thấy đơn mẫu'] });
async function trungTen(req, res, ten, e) {
  if (!trungKhoa(e)) throw e;
  const cu = await one('SELECT id FROM don_thuoc_mau WHERE bac_si_id = ? AND ten = ?', req.phien.bac_si_id, ten);
  res.status(409).json({ errors: [`Đã có đơn mẫu tên "${ten}"`], trung_id: cu?.id });
}

const boDau = (v) => String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');

router.get('/', async (req, res) => {
  const q = boDau(req.query.q).trim();
  const ds = (await all('SELECT * FROM don_thuoc_mau WHERE bac_si_id = ? ORDER BY ten', req.phien.bac_si_id)).map(({ noi_dung, ...m }) => {
    const n = JSON.parse(noi_dung);
    return { ...m, chan_doan: n.chan_doan, thuoc: n.thuoc.map(({ ten_thuoc, biet_duoc, so_luong, don_vi_tinh }) => ({ ten_thuoc, biet_duoc, so_luong, don_vi_tinh })) };
  });
  res.json(ds.filter((m) => boDau([m.ten, m.ghi_chu, ...[...m.chan_doan, ...m.thuoc].flatMap(Object.values)].join(' ')).includes(q)));
});

router.get('/:id', async (req, res) => {
  const m = await cuaToi(req);
  if (!m) return khongCo(res);
  const n = JSON.parse(m.noi_dung);
  // Ngày kê theo máy của bác sĩ; thiếu thì theo máy chủ
  const homNay = parseIsoDate(req.query.ngay) ? req.query.ngay : nowStr().slice(0, 10);
  const { thuoc, canh_bao } = await doiChieuDanhMuc(n.thuoc);
  res.json({ mau: { id: m.id, ten: m.ten, ghi_chu: m.ghi_chu, loai_don_thuoc: m.loai_don_thuoc, ...n, thuoc, dot_dung: dotTheoNgay(n.dot_dung, homNay) }, canh_bao });
});

router.post('/', async (req, res) => {
  const { errors, o } = docMau(req.body);
  if (errors) return res.status(400).json({ errors });
  try {
    res.json({ ok: true, id: await insert('don_thuoc_mau', { bac_si_id: req.phien.bac_si_id, ...o }) });
  } catch (e) {
    await trungTen(req, res, o.ten, e);
  }
});

router.put('/:id', async (req, res) => {
  const m = await cuaToi(req);
  if (!m) return khongCo(res);
  const { errors, o } = docMau(req.body);
  if (errors) return res.status(400).json({ errors });
  try {
    await update('don_thuoc_mau', m.id, o);
    res.json({ ok: true, id: m.id });
  } catch (e) {
    await trungTen(req, res, o.ten, e);
  }
});

router.delete('/:id', async (req, res) => {
  const m = await cuaToi(req);
  if (!m) return khongCo(res);
  await run('DELETE FROM don_thuoc_mau WHERE id = ?', m.id);
  res.json({ ok: true });
});

module.exports = router;
