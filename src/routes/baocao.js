// Báo cáo đơn thuốc theo khoảng ngày kê; xem trên web hoặc xuất Excel.
const express = require('express');
const ExcelJS = require('exceljs');
const { all } = require('../db');
const { canDangNhap } = require('../auth');
const { nowStr, parseIsoDate, LOAI_DON } = require('../donthuoc');

const router = express.Router();
router.use(canDangNhap());

const DEM = `COUNT(*) AS tong,
  SUM(CASE WHEN d.trang_thai = 'DA_GUI' THEN 1 ELSE 0 END) AS da_gui,
  SUM(CASE WHEN d.trang_thai = 'LOI' THEN 1 ELSE 0 END) AS loi,
  SUM(CASE WHEN d.trang_thai IN ('NHAP','DANG_GUI') THEN 1 ELSE 0 END) AS chua_gui`;

async function lapBaoCao(phien, query) {
  const homNay = nowStr().slice(0, 10);
  const tu = parseIsoDate(query.tu) ? query.tu : homNay.slice(0, 8) + '01';
  const den = parseIsoDate(query.den) ? query.den : homNay;
  const cot = phien.loai === 'CO_SO' ? 'co_so_id' : 'bac_si_id';
  const tuDon = `FROM don_thuoc d JOIN bac_si b ON b.id = d.bac_si_id
    WHERE d.${cot} = ? AND d.ngay_gio_ke_don >= ? AND d.ngay_gio_ke_don < DATEADD(DAY, 1, CAST(? AS DATE))`;
  const p = [phien[cot], tu, den];
  const [theo_ngay, theo_bac_si, theo_loai, thuoc] = await Promise.all([
    all(`SELECT CAST(d.ngay_gio_ke_don AS DATE) AS ngay, ${DEM} ${tuDon} GROUP BY CAST(d.ngay_gio_ke_don AS DATE) ORDER BY ngay`, ...p),
    all(`SELECT b.id, b.ma_lien_thong, b.ho_ten, ${DEM} ${tuDon} GROUP BY b.id, b.ma_lien_thong, b.ho_ten ORDER BY tong DESC`, ...p),
    all(`SELECT d.loai_don_thuoc AS loai, ${DEM} ${tuDon} GROUP BY d.loai_don_thuoc ORDER BY loai`, ...p),
    all(
      `SELECT TOP 50 t.ten_thuoc, t.ham_luong, t.don_vi_tinh, COUNT(DISTINCT d.id) AS so_don, SUM(t.so_luong) AS so_luong
         FROM don_thuoc_thuoc t JOIN don_thuoc d ON d.id = t.don_thuoc_id
        WHERE d.${cot} = ? AND d.ngay_gio_ke_don >= ? AND d.ngay_gio_ke_don < DATEADD(DAY, 1, CAST(? AS DATE)) AND d.trang_thai = 'DA_GUI'
        GROUP BY t.ten_thuoc, t.ham_luong, t.don_vi_tinh ORDER BY so_don DESC, t.ten_thuoc`,
      ...p,
    ),
  ]);
  const cong = (k) => theo_ngay.reduce((a, r) => a + r[k], 0);
  return { tu, den, tong: { tong: cong('tong'), da_gui: cong('da_gui'), loi: cong('loi'), chua_gui: cong('chua_gui') }, theo_ngay, theo_bac_si, theo_loai, thuoc };
}

router.get('/', async (req, res) => res.json(await lapBaoCao(req.phien, req.query)));

router.get('/xuat', async (req, res) => {
  const r = await lapBaoCao(req.phien, req.query);
  const wb = new ExcelJS.Workbook();
  const dmy = (x) => x.split('-').reverse().join('/');
  const sheet = (ten, cot, rows) => {
    const ws = wb.addWorksheet(ten);
    ws.addRow([`Báo cáo đơn thuốc từ ${dmy(r.tu)} đến ${dmy(r.den)}`]).font = { bold: true, size: 13 };
    ws.addRow(cot.map((c) => c[0])).font = { bold: true };
    rows.forEach((x) => ws.addRow(cot.map((c) => c[1](x))));
    cot.forEach((c, i) => (ws.getColumn(i + 1).width = c[2] || 14));
  };
  const dem = [['Tổng đơn', (x) => x.tong], ['Đã gửi', (x) => x.da_gui], ['Gửi lỗi', (x) => x.loi], ['Chưa gửi', (x) => x.chua_gui]];
  sheet('TheoNgay', [['Ngày', (x) => dmy(x.ngay)], ...dem], r.theo_ngay);
  sheet('TheoBacSi', [['Mã liên thông', (x) => x.ma_lien_thong, 24], ['Bác sĩ', (x) => x.ho_ten, 28], ...dem], r.theo_bac_si);
  sheet('TheoLoai', [['Loại đơn', (x) => `${x.loai} - ${LOAI_DON[x.loai]}`, 34], ...dem], r.theo_loai);
  sheet('Thuoc', [['Tên thuốc', (x) => x.ten_thuoc, 34], ['Hàm lượng', (x) => x.ham_luong, 18], ['ĐVT', (x) => x.don_vi_tinh], ['Số đơn', (x) => x.so_don], ['Tổng số lượng', (x) => x.so_luong, 16]], r.thuoc);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="bao-cao-don-thuoc-${r.tu}-${r.den}.xlsx"`);
  res.send(Buffer.from(await wb.xlsx.writeBuffer()));
});

module.exports = router;
