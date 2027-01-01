// Phiên làm việc: đăng nhập web = đăng nhập hệ thống quốc gia (API III / VI).
// Ứng dụng không lưu mật khẩu, chỉ lưu token (hạn 7 ngày) gắn với cookie phiên.
const crypto = require('node:crypto');
const express = require('express');
const config = require('./config');
const dtqg = require('./dtqg');
const { one, all, run, insert, update, maBhytMacDinh } = require('./db');
const { cauHinhLienThong } = require('./lien-thong');
const { nowStr } = require('./donthuoc');
const { maHoa, giaiMa } = require('./mahoa');
const { duocCoSo, loiCoSo } = require('./ban-quyen');

const COOKIE = 'ltdt_sid';

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

/** CSDL chỉ lưu mã băm của cookie: đọc được bảng phiên cũng không chiếm được phiên. */
const bam = (sid) => crypto.createHash('sha256').update(sid).digest('hex');

async function taoPhien(res, { loai, co_so_id, bac_si_id = null, token }) {
  const id = crypto.randomBytes(32).toString('hex');
  await insert('phien_lam_viec', { id: bam(id), loai, co_so_id, bac_si_id, token: maHoa(Buffer.from(token, 'utf8')), het_han: nowStr(new Date(Date.now() + config.tokenTtlMs)) });
  res.cookie(COOKIE, id, { httpOnly: true, sameSite: 'lax', secure: config.cookieSecure, maxAge: config.tokenTtlMs, path: '/' });
}

const donPhienHetHan = () => run('DELETE FROM phien_lam_viec WHERE het_han <= ?', nowStr());

async function napPhien(req, res, next) {
  const sid = parseCookies(req.headers.cookie)[COOKIE];
  if (sid) {
    const p = await one(
      `SELECT p.*, c.ma_lien_thong AS ma_co_so, c.ten AS ten_co_so, c.ma_bhyt,
              b.ma_lien_thong AS ma_bac_si, b.ho_ten AS ten_bac_si
         FROM phien_lam_viec p
         JOIN co_so_kcb c ON c.id = p.co_so_id
         LEFT JOIN bac_si b ON b.id = p.bac_si_id
        WHERE p.id = ?`,
      bam(sid),
    );
    if (p && !duocCoSo(req.banQuyen, p.ma_co_so)) return next(); // key không cấp cho cơ sở này
    if (p && p.het_han > nowStr()) {
      try {
        p.token = giaiMa(p.token).toString('utf8');
        req.phien = p;
      } catch {
        await run('DELETE FROM phien_lam_viec WHERE id = ?', p.id); // APP_SECRET đã đổi
      }
    } else if (p) await run('DELETE FROM phien_lam_viec WHERE id = ?', p.id);
  }
  next();
}

/** Nhãn người thao tác, dùng cho nhật ký & lịch sử đơn. */
const nguoi = (p) => (p.loai === 'BAC_SI' ? `bac_si:${p.ma_bac_si}` : `co_so:${p.ma_co_so}`);
const ctxCua = (p, donThuocId) => ({ coSoId: p.co_so_id, nguoiGoi: nguoi(p), donThuocId });

const canDangNhap = (loai) => (req, res, next) => {
  if (req.phien && (!loai || req.phien.loai === loai)) return next();
  res.status(401).json({ errors: ['Chưa đăng nhập hoặc phiên làm việc đã hết hạn'], can_dang_nhap: true });
};

/** Token bị hệ thống quốc gia từ chối -> hủy phiên để người dùng đăng nhập lại. */
async function huyPhienNeuTokenHong(req, apiRes) {
  if (apiRes.status === 401 || apiRes.status === 403) {
    await run('DELETE FROM phien_lam_viec WHERE id = ?', req.phien.id);
    return true;
  }
  return false;
}

const router = express.Router();

router.get('/co-so-list', async (req, res) => {
  res.json(await all('SELECT id, ma_lien_thong, ten FROM co_so_kcb ORDER BY id'));
});

router.get('/me', async (req, res) => {
  if (!req.phien) return res.json(null);
  const p = req.phien;
  res.json({
    loai: p.loai,
    het_han: p.het_han,
    co_so: { id: p.co_so_id, ma_lien_thong: p.ma_co_so, ten: p.ten_co_so, ma_bhyt: p.ma_bhyt },
    bac_si: p.bac_si_id ? { id: p.bac_si_id, ma_lien_thong: p.ma_bac_si, ho_ten: p.ten_bac_si } : null,
    mock: config.mock,
    co_tra_cuu: (await cauHinhLienThong(p.co_so_id)).coTraCuu,
    ky_so: (await one('SELECT phuong_thuc, bat_buoc FROM cau_hinh_ky_so WHERE co_so_id = ?', p.co_so_id)) || { phuong_thuc: 'TAT', bat_buoc: false },
  });
});

// III. Đăng nhập cơ sở KCB
router.post('/co-so', async (req, res) => {
  const ma = String(req.body?.ma_lien_thong || '').trim();
  const password = String(req.body?.password || '');
  if (!ma || !password) return res.status(400).json({ errors: ['Nhập mã liên thông cơ sở và mật khẩu'] });
  if (config.dsCoSo.length && !config.dsCoSo.includes(ma))
    return res.status(403).json({ errors: ['Mã cơ sở này chưa được cho phép. Người cài đặt thêm mã vào MA_LIEN_THONG_CO_SO trong file .env rồi khởi động lại.'] });

  if (!duocCoSo(req.banQuyen, ma)) return res.status(403).json({ errors: [loiCoSo(ma)] });

  const r = await dtqg.dangNhapCoSo(ma, password);
  const token = dtqg.tokenOf(r.data);
  if (!r.ok || !token) return res.status(r.status === 422 ? 422 : 502).json({ errors: dtqg.flattenErrors(r) });

  const cs = await one('SELECT id FROM co_so_kcb WHERE ma_lien_thong = ?', ma);
  const id = cs ? cs.id : await insert('co_so_kcb', { ma_lien_thong: ma, ma_bhyt: maBhytMacDinh(ma) });
  if (r.logId) await run('UPDATE api_log SET co_so_id = ? WHERE id = ?', id, r.logId);
  await taoPhien(res, { loai: 'CO_SO', co_so_id: id, token });
  res.json({ ok: true, loai: 'CO_SO' });
});

// VI. Đăng nhập bác sĩ
router.post('/bac-si', async (req, res) => {
  const maBs = String(req.body?.ma_lien_thong || '').trim();
  const password = String(req.body?.password || '');
  const cs = await one('SELECT * FROM co_so_kcb WHERE id = ?', Number(req.body?.co_so_id));
  if (!cs) return res.status(400).json({ errors: ['Chưa có cơ sở khám chữa bệnh. Quản trị cơ sở cần đăng nhập và cấu hình trước.'] });
  if (!maBs || !password) return res.status(400).json({ errors: ['Nhập mã liên thông bác sĩ và mật khẩu'] });

  if (!duocCoSo(req.banQuyen, cs.ma_lien_thong)) return res.status(403).json({ errors: [loiCoSo(cs.ma_lien_thong)] });

  const r = await dtqg.dangNhapBacSi(maBs, cs.ma_lien_thong, password, { coSoId: cs.id });
  const token = dtqg.tokenOf(r.data);
  if (!r.ok || !token) return res.status(r.status === 422 ? 422 : 502).json({ errors: dtqg.flattenErrors(r) });

  let bs = await one('SELECT id FROM bac_si WHERE co_so_id = ? AND ma_lien_thong = ?', cs.id, maBs);
  const now = nowStr();
  // Đăng nhập thành công chứng tỏ bác sĩ đang thuộc cơ sở trên hệ thống quốc gia.
  if (bs) await update('bac_si', bs.id, { trang_thai: 'DA_THEM', lan_dang_nhap_cuoi: now, updated_at: now });
  else bs = { id: await insert('bac_si', { co_so_id: cs.id, ma_lien_thong: maBs, trang_thai: 'DA_THEM', lan_dang_nhap_cuoi: now }) };
  await taoPhien(res, { loai: 'BAC_SI', co_so_id: cs.id, bac_si_id: bs.id, token });
  res.json({ ok: true, loai: 'BAC_SI' });
});

router.post('/dang-xuat', async (req, res) => {
  if (req.phien) await run('DELETE FROM phien_lam_viec WHERE id = ?', req.phien.id);
  res.clearCookie(COOKIE, { path: '/' });
  res.json({ ok: true });
});

module.exports = { router, napPhien, donPhienHetHan, canDangNhap, huyPhienNeuTokenHong, nguoi, ctxCua };
