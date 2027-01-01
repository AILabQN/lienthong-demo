// Danh mục tra cứu (thuốc, ICD10, hình thức điều trị) và tìm bệnh nhân.
const express = require('express');
const { one, all, run, insert, update, tx, like, timTheo } = require('../db');
const excel = require('../excel');
const { canDangNhap } = require('../auth');

const router = express.Router();
router.use(canDangNhap());
const quanTri = canDangNhap('CO_SO');
const s = (v) => (v == null ? null : String(v).trim() || null);

/** Tách CSV đơn giản (hỗ trợ dấu ngoặc kép, dấu phẩy hoặc chấm phẩy). */
function parseCsv(text) {
  const rows = [];
  for (const line of String(text || '').split(/\r?\n/)) {
    if (!line.trim()) continue;
    const sep = line.includes(';') && !line.includes(',') ? ';' : ',';
    const cells = [];
    let cur = '';
    let q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) {
        if (ch === '"' && line[i + 1] === '"') (cur += '"'), i++;
        else if (ch === '"') q = false;
        else cur += ch;
      } else if (ch === '"') q = true;
      else if (ch === sep) cells.push(cur.trim()), (cur = '');
      else cur += ch;
    }
    cells.push(cur.trim());
    rows.push(cells);
  }
  return rows;
}

function danhMuc(path, { table, key, cols, dai, search, required, keyIsInt = false, tien = [] }) {
  const getKey = (v) => (keyIsInt ? Number(v) : s(v));
  const docCot = (c, v) => (c === key ? getKey(v) : tien.includes(c) ? excel.docTien(v) : s(v));
  /** @returns true nếu là bản ghi mới */
  const upsert = async (o) => {
    const { [key]: ma, ...conLai } = o;
    if (await update(table, ma, conLai, key)) return false;
    await insert(table, o);
    return true;
  };
  /** @returns chuỗi lỗi hoặc null */
  const kiemTra = (o) => {
    for (const c of required) if (o[c] == null || o[c] === '' || Number.isNaN(o[c])) return `thiếu ${c}`;
    if (keyIsInt && !Number.isInteger(o[key])) return `${key} phải là số nguyên`;
    for (const c of tien) if (Number.isNaN(o[c])) return `${c} phải là số từ 0 trở lên`;
    for (const c of cols) if (typeof o[c] === 'string' && o[c].length > dai[c]) return `${c} tối đa ${dai[c]} ký tự`;
    return null;
  };

  router.get(path, async (req, res) => {
    const q = s(req.query.q);
    const limit = Math.min(500, Number(req.query.limit) || 20);
    if (!q) return res.json(await all(`SELECT TOP (?) * FROM ${table} ORDER BY ${key}`, limit));
    res.json(await all(`SELECT TOP (?) * FROM ${table} WHERE ${timTheo(search)} ORDER BY ${key}`, limit, ...search.map(() => like(q))));
  });

  router.post(path, quanTri, async (req, res) => {
    const o = {};
    for (const c of cols) o[c] = docCot(c, req.body?.[c]);
    const loi = kiemTra(o);
    if (loi) return res.status(400).json({ errors: [`Dữ liệu không hợp lệ: ${loi}`] });
    await upsert(o);
    res.json({ ok: true });
  });

  router.delete(`${path}/:ma`, quanTri, async (req, res) => {
    await run(`DELETE FROM ${table} WHERE ${key} = ?`, getKey(req.params.ma));
    res.json({ ok: true });
  });

  // Nhập CSV: các cột theo đúng thứ tự `cols`; dòng tiêu đề (nếu có) được bỏ qua.
  router.post(`${path}/import`, quanTri, async (req, res) => {
    const rows = parseCsv(req.body?.csv);
    let ok = 0;
    const loi = [];
    await tx(async () => {
      for (const [i, r] of rows.entries()) {
        if (i === 0 && r[0] && r[0].replace(/^\uFEFF/, '').toLowerCase() === key) continue;
        const o = {};
        cols.forEach((c, j) => (o[c] = docCot(c, r[j])));
        const e = kiemTra(o);
        if (e) {
          loi.push(`Dòng ${i + 1}: ${e}`);
          continue;
        }
        await upsert(o);
        ok++;
      }
    });
    res.json({ ok: true, so_dong: ok, loi });
  });
  return { upsert };
}

const dmThuoc = danhMuc('/thuoc', {
  table: 'dm_thuoc', key: 'ma_thuoc',
  cols: ['ma_thuoc', 'ma_quoc_gia', 'ten_thuoc', 'biet_duoc', 'ham_luong', 'don_vi_tinh', 'duong_dung', 'cach_dung_mac_dinh', 'gia_dich_vu', 'gia_bao_hiem'],
  tien: ['gia_dich_vu', 'gia_bao_hiem'],
  dai: { ma_thuoc: 50, ma_quoc_gia: 20, ten_thuoc: 500, biet_duoc: 1500, ham_luong: 1500, don_vi_tinh: 100, duong_dung: 200, cach_dung_mac_dinh: 500 },
  search: ['ma_thuoc', 'ma_quoc_gia', 'ten_thuoc', 'biet_duoc'], required: ['ma_thuoc', 'ten_thuoc'],
});

// Tải danh mục hiện có (hoặc file mẫu trống với ?mau=1) để sửa, bổ sung rồi nhập lại
router.get('/thuoc/xuat-excel', quanTri, async (req, res) => {
  const mau = req.query.mau === '1';
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${mau ? 'mau-danh-muc-thuoc' : 'danh-muc-thuoc'}.xlsx"`);
  res.send(await excel.taoFileThuoc(mau ? [] : await all('SELECT * FROM dm_thuoc ORDER BY ten_thuoc')));
});

// Nhập file mẫu hoặc file xuất từ HIS (sheet dmthuoc). Cột không có trong file và ô trống giữ nguyên giá trị cũ.
router.post('/thuoc/import-excel', quanTri, express.raw({ type: 'application/octet-stream', limit: '10mb' }), async (req, res) => {
  if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ errors: ['Chưa chọn file Excel'] });
  const { rows, loi } = await excel.docDanhMucThuoc(req.body);
  let them_moi = 0;
  await tx(async () => {
    for (const o of rows) if (await dmThuoc.upsert(o)) them_moi++;
  });
  res.json({ ok: true, so_dong: rows.length, them_moi, loi });
});

// Danh mục đầy đủ có hơn chục nghìn mã nên ghi theo lô
router.post('/icd10/import-excel', quanTri, express.raw({ type: 'application/octet-stream', limit: '10mb' }), async (req, res) => {
  if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ errors: ['Chưa chọn file Excel'] });
  const { rows, loi } = await excel.docDanhMucIcd10(req.body);
  await tx(async () => {
    for (let i = 0; i < rows.length; i += 500) {
      const lo = rows.slice(i, i + 500);
      await run(
        `MERGE dm_icd10 WITH (HOLDLOCK) AS d USING (VALUES ${lo.map(() => '(?,?)').join(',')}) AS s(ma, ten) ON d.ma = s.ma
         WHEN MATCHED THEN UPDATE SET ten = s.ten WHEN NOT MATCHED THEN INSERT (ma, ten) VALUES (s.ma, s.ten);`,
        ...lo.flatMap((o) => [o.ma, o.ten]),
      );
    }
  });
  res.json({ ok: true, so_dong: rows.length, loi });
});

danhMuc('/icd10', { table: 'dm_icd10', key: 'ma', cols: ['ma', 'ten'], dai: { ma: 20, ten: 1000 }, search: ['ma', 'ten'], required: ['ma', 'ten'] });
danhMuc('/hinh-thuc-dieu-tri', {
  table: 'dm_hinh_thuc_dieu_tri', key: 'ma', cols: ['ma', 'ten'], dai: { ten: 200 }, search: ['ten'], required: ['ma', 'ten'], keyIsInt: true,
});

module.exports = { router, parseCsv };
