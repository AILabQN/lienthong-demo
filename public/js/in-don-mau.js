// Dựng đơn thuốc để in theo mẫu Phụ lục I (thường), II ("N"), III ("H") Thông tư 26/2025/TT-BYT.
// Hàm thuần, không dùng DOM để kiểm thử được.
import { maVachSvg } from './ma-vach.js';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const dmy = (s) => (s ? s.slice(0, 10).split('-').reverse().join('/') : '');

const CHU_SO = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
function docBaSo(n, day) {
  const t = Math.floor(n / 100), c = Math.floor((n % 100) / 10), d = n % 10;
  const r = [];
  if (t || day) r.push(CHU_SO[t], 'trăm');
  if (c > 1) r.push(CHU_SO[c], 'mươi');
  else if (c === 1) r.push('mười');
  else if (d && (t || day)) r.push('linh');
  if (d) r.push(d === 1 && c > 1 ? 'mốt' : d === 5 && c > 0 ? 'lăm' : CHU_SO[d]);
  return r.join(' ');
}
/** Đọc số lượng thành chữ (bắt buộc với thuốc gây nghiện – Điều 6 khoản 7). */
export function docSo(so) {
  const [nguyen, le] = String(Number(so)).split('.');
  const n = Number(nguyen);
  if (!(n >= 0 && n < 1e6)) return '';
  const ng = Math.floor(n / 1000);
  let s = n === 0 ? 'không' : [ng ? docBaSo(ng, false) + ' nghìn' : '', n % 1000 ? docBaSo(n % 1000, ng > 0) : ''].filter(Boolean).join(' ');
  if (le) s += ' phẩy ' + [...le].map((c) => CHU_SO[c]).join(' ');
  return s[0].toUpperCase() + s.slice(1);
}

/** Số lượng một chữ số thì thêm số 0 phía trước (Điều 6 khoản 7a). */
export const ghiSoLuong = (so) => {
  const n = Number(so);
  return n < 10 ? '0' + n : String(n);
};

/** Điều 6 khoản 5: một hoạt chất → "hoạt chất (tên thương mại) hàm lượng"; nhiều hoạt chất → tên thương mại. */
export function tenIn(t, loai) {
  const gon = (x) => (x || '').toLowerCase().replace(/\s+/g, '');
  const them = t.ham_luong && !gon(t.ten_thuoc).includes(gon(t.ham_luong)) ? ' ' + t.ham_luong : '';
  const hc = (t.biet_duoc || '').trim();
  const nhieuHc = /[+;]/.test(hc);
  if (loai === 'y' || !hc || gon(hc) === gon(t.ten_thuoc)) return t.ten_thuoc + them;
  return nhieuHc ? `${t.ten_thuoc}${them} (${hc})` : `${hc} (${t.ten_thuoc})${them}`;
}

export function soThang(ngaySinh, ngayKe) {
  const a = ngaySinh.split('-').map(Number);
  const b = ngayKe.slice(0, 10).split('-').map(Number);
  return (b[0] - a[0]) * 12 + b[1] - a[1] - (b[2] < a[2] ? 1 : 0);
}

const TIEU_DE = { c: 'ĐƠN THUỐC', n: 'ĐƠN THUỐC “N”', h: 'ĐƠN THUỐC “H”', y: 'ĐƠN THUỐC Y HỌC CỔ TRUYỀN' };

// ---------- Cấu hình mẫu in ----------
export const MAC_DINH = { mau: 'PHONG_KHAM', kho: 'A5', mau_chinh: '#c0282d', mau_phu: '#274b80', hien_chu_ky: 'KHI_KY_SO', hien_ky_so: '1', cho_bac_si: '1' };
const anhHopLe = (v) => (/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(v || '') ? v : null);

/**
 * Gộp cấu hình: mặc định ← cơ sở ← bác sĩ (ô để trống thì kế thừa cấp trên).
 * Chuyên khoa và ảnh chữ ký luôn là của riêng bác sĩ; phần còn lại chỉ áp dụng khi cơ sở cho phép.
 */
export function gopMau(coSo, bacSi) {
  const co = (o) => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v !== '' && v != null));
  const m = { ...MAC_DINH, ...co(coSo?.cau_hinh) };
  let logo = coSo?.logo;
  if (bacSi && m.cho_bac_si === '1') {
    const { cho_bac_si, ...rieng } = co(bacSi.cau_hinh);
    Object.assign(m, rieng);
    logo = bacSi.logo || logo;
  }
  for (const k of ['mau_chinh', 'mau_phu']) if (!/^#[0-9a-f]{6}$/i.test(m[k])) m[k] = MAC_DINH[k];
  return { ...m, chuyen_khoa: bacSi?.cau_hinh?.chuyen_khoa || '', logo: anhHopLe(logo), chu_ky: anhHopLe(bacSi?.chu_ky) };
}

/** Thông tin dùng chung cho các mẫu, tính sẵn từ đơn. */
function chuanBi(d) {
  const thang = d.ngay_sinh_benh_nhan ? soThang(d.ngay_sinh_benh_nhan, d.ngay_gio_ke_don) : null;
  let taiKham = '';
  if (d.ngay_tai_kham) {
    const [y, m, dd] = d.ngay_gio_ke_don.slice(0, 10).split('-').map(Number);
    const x = new Date(y, m - 1, dd + d.ngay_tai_kham);
    taiKham = [x.getDate(), x.getMonth() + 1].map((v) => String(v).padStart(2, '0')).join('/') + '/' + x.getFullYear();
  }
  return {
    thang, taiKham,
    tre: thang !== null && thang < 72,
    ngayKy: dmy(d.ngay_gio_ke_don).split('/'),
    chanDoan: d.chan_doan.map((c) => esc([c.ma_chan_doan, c.ten_chan_doan].filter(Boolean).join(' - ')) + (c.ket_luan && c.ket_luan !== c.ten_chan_doan ? ` (${esc(c.ket_luan)})` : '')).join('; '),
    dot: d.dot_dung.map((x) => `<div>Đợt ${esc(x.dot)}: Từ ngày ${dmy(x.tu_ngay)} đến hết ngày ${dmy(x.den_ngay)}${x.so_thang_thuoc ? ` – ${esc(x.so_thang_thuoc)} thang` : ''}</div>`).join(''),
    loiDan: esc([d.loi_dan, d.luu_y !== d.loi_dan && d.luu_y].filter(Boolean).join('\n')),
  };
}

/** Mã vạch của mã đơn thuốc, góc trên bên phải. */
const maVach = (d, nhan = '') => `<div class="o-mavach">${maVachSvg(d.ma_don_thuoc)}<div>${nhan}${esc(d.ma_don_thuoc)}</div></div>`;
const logoHtml = (m) => (m.logo ? `<img class="logo" src="${m.logo}" alt="">` : '');

/** Ảnh chữ ký tay, nếu có. */
function anhChuKy(d, m) {
  const anh = m.chu_ky && (m.hien_chu_ky === 'LUON' || (m.hien_chu_ky === 'KHI_KY_SO' && d.ky_so_luc));
  return `<div class="cho">${anh ? `<img class="chuky" src="${m.chu_ky}" alt="">` : ''}</div>`;
}

/** Khung thông tin ký số, chỉ khi đơn thật sự đã ký số. */
function khungKySo(d, m) {
  if (!d.ky_so_luc || m.hien_ky_so !== '1') return '';
  const dong = (k, v) => (v ? `<div>${k}: ${esc(v)}</div>` : '');
  return `<div class="kyso"><b>ĐÃ KÝ SỐ</b>${dong('Người ký', d.ky_so_nguoi || d.bac_si?.ho_ten)}${dong('Ngày ký', `${dmy(d.ky_so_luc)} ${d.ky_so_luc.slice(11, 16)}`)}${dong('Cấp bởi', d.ky_so_to_chuc)}${d.ky_so_serial !== 'THU_CONG' ? dong('Serial', d.ky_so_serial) : ''}</div>`;
}

/**
 * Dựng HTML đơn thuốc. Đơn gây nghiện (n), hướng thần (h) luôn theo mẫu Thông tư vì có mẫu riêng (Phụ lục II, III).
 * @param m kết quả của gopMau()
 */
export function dungDon(d, m = gopMau()) {
  const kieu = m.mau === 'PHONG_KHAM' && !['n', 'h'].includes(d.loai_don_thuoc) ? mauPhongKham : mauThongTu;
  return `<div class="to-don" style="--chinh:${m.mau_chinh};--phu:${m.mau_phu}">${kieu(d, m)}</div>`;
}

// ---------- Mẫu phòng khám: bố cục theo toa in sẵn, thêm các mục Thông tư 26/2025 yêu cầu ----------
function mauPhongKham(d, m) {
  const cs = d.co_so || {};
  const bs = d.bac_si || {};
  const x = chuanBi(d);
  const tuoi = x.thang == null ? '' : x.tre ? `${x.thang} tháng` : String(Math.floor(x.thang / 12));
  const o = (nhan, v, co = '') => `<span class="o-dien ${co}"><span>${nhan}</span><span class="cham">${v || '&nbsp;'}</span></span>`;
  const neu = (v, ...a) => (v ? o(...a) : '');
  return `<div class="pk">
  <div class="dau">${logoHtml(m)}<div class="ten">
    ${(m.dong_tren ?? cs.don_vi_chu_quan) ? `<div class="t1">${esc(m.dong_tren ?? cs.don_vi_chu_quan)}</div>` : ''}
    <div class="t2">${esc(m.ten_lon || cs.ten)}</div>
    ${m.dong_duoi ? `<div class="t3">${esc(m.dong_duoi)}</div>` : ''}</div></div>
  <div class="lienhe">${maVach(d, 'Mã đơn thuốc: ')}${m.giay_phep ? `<div>Giấy phép số: ${esc(m.giay_phep)}</div>` : ''}<div>Địa chỉ: ${esc(m.dia_chi || cs.dia_chi)}</div>
    <div>Điện thoại: ${esc(m.dien_thoai || cs.so_dien_thoai)}</div></div>
  <div class="bs"><div>${esc((bs.chuc_danh || 'Bác sĩ').toUpperCase())}: <b>${esc((bs.ho_ten || '').toUpperCase())}</b></div>${m.chuyen_khoa ? `<div class="ck">${esc(m.chuyen_khoa)}</div>` : ''}</div>
  <h1>${TIEU_DE[d.loai_don_thuoc]}</h1>
  <div class="dong">${o('Họ và tên:', `<b>${esc((d.ho_ten_benh_nhan || '').toUpperCase())}</b>`, 'dai')}${o('Tuổi:', tuoi)}</div>
  <div class="dong">${o('Ngày sinh:', dmy(d.ngay_sinh_benh_nhan))}${o('Giới tính:', { 2: 'Nam', 3: 'Nữ' }[d.gioi_tinh])}${neu(d.can_nang != null, 'Cân nặng:', esc(d.can_nang) + ' kg')}</div>
  ${d.ma_dinh_danh_cong_dan || d.ma_the_bhyt ? `<div class="dong">${neu(d.ma_dinh_danh_cong_dan, 'Số định danh/CCCD/hộ chiếu:', esc(d.ma_dinh_danh_cong_dan))}${neu(d.ma_the_bhyt, 'Mã số BHYT:', esc(d.ma_the_bhyt))}</div>` : ''}
  <div class="dong">${o('Địa chỉ:', esc(d.dia_chi), 'dai')}</div>
  <div class="dong">${o('Chẩn đoán:', x.chanDoan, 'dai')}</div>
  <h2>CHỈ ĐỊNH DÙNG THUỐC</h2>
  ${x.dot}
  <ol class="ds">${d.thuoc.map((t) => `<li><div class="hang"><b>${esc(tenIn(t, d.loai_don_thuoc))}</b><span class="sl">${ghiSoLuong(t.so_luong)} ${esc(t.don_vi_tinh)}</span></div>
    <div class="cd">${esc(t.cach_dung)}${t.so_ngay ? ` – dùng ${esc(t.so_ngay)} ngày` : ''}</div></li>`).join('')}</ol>
  <div class="cuoi"><div>${x.loiDan ? `<div><i>Lời dặn:</i> <span class="pre">${x.loiDan}</span></div>` : ''}${x.taiKham ? `<div><i>Hẹn: ${esc(d.ngay_tai_kham)} ngày sau tái khám (${x.taiKham})</i></div>` : ''}${khungKySo(d, m)}</div>
    <div class="ky"><i>Ngày ${x.ngayKy[0]} tháng ${x.ngayKy[1]} năm ${x.ngayKy[2]}</i>${anhChuKy(d, m)}<b class="tenky">${esc([(bs.chuc_danh || 'Bác sĩ') + ':', bs.ho_ten].filter(Boolean).join(' '))}</b></div></div>
  <div class="chan nho">
    ${x.tre ? `<div>Họ và tên người đưa trẻ đến khám bệnh, chữa bệnh: ${esc(d.thong_tin_nguoi_giam_ho)}</div>` : ''}
    ${d.so_dien_thoai_nguoi_kham_benh ? `<div>Số điện thoại liên hệ: ${esc(d.so_dien_thoai_nguoi_kham_benh)}</div>` : ''}
    <div>Khám bệnh lại xin mang theo đơn này. Lĩnh thuốc trong thời hạn tối đa 05 ngày kể từ ngày kê đơn.</div></div></div>`;
}

// ---------- Mẫu Phụ lục Thông tư 26/2025 ----------
function mauThongTu(d, m) {
  const loai = d.loai_don_thuoc;
  const cs = d.co_so || {};
  const bs = d.bac_si || {};
  const x = chuanBi(d);
  const { thang, tre, taiKham } = x;
  const [ngay, th, nam] = x.ngayKy;
  const o = (chon) => `<span class="o">${chon ? 'x' : '&nbsp;'}</span>`;
  return `
  <div class="dau-tt">${logoHtml(m)}<div class="chu">${maVach(d)}<div class="ma">Mã đơn thuốc: <b>${esc(d.ma_don_thuoc)}</b></div>
  ${cs.don_vi_chu_quan ? `<div>${esc(cs.don_vi_chu_quan)}</div>` : ''}
  <div><b class="ten-dv">${esc(m.ten_lon || cs.ten)}</b></div>
  <div>Địa chỉ: ${esc(m.dia_chi || cs.dia_chi)}</div>
  <div>Điện thoại: ${esc(m.dien_thoai || cs.so_dien_thoai)}</div></div></div>
  <h1 class="do">${TIEU_DE[loai]}</h1>
  <div>Họ tên: <b>${esc((d.ho_ten_benh_nhan || '').toUpperCase())}</b></div>
  <div>Số định danh cá nhân/số căn cước công dân/số căn cước/số hộ chiếu của người bệnh (nếu có): ${esc(d.ma_dinh_danh_cong_dan)}</div>
  <div class="hang"><span>Ngày sinh: ${dmy(d.ngay_sinh_benh_nhan)}${tre ? ` (${thang} tháng tuổi)` : ''}</span><span>Cân nặng: ${d.can_nang != null ? esc(d.can_nang) + ' kg' : ''}</span>
    <span>Giới tính: ${o(d.gioi_tinh === 2)} Nam ${o(d.gioi_tinh === 3)} Nữ</span></div>
  <div>Mã số bảo hiểm y tế (nếu có): ${esc(d.ma_the_bhyt)}</div>
  <div>Nơi thường trú/nơi tạm trú/nơi ở hiện tại: ${esc(d.dia_chi)}</div>
  <div>Chẩn đoán: ${x.chanDoan}</div>
  ${x.dot}
  <div><b>Thuốc điều trị:</b></div>
  <table><thead><tr><th style="width:34px">STT</th><th>Tên thuốc, nồng độ/hàm lượng, cách dùng</th><th style="width:60px">ĐVT</th><th style="width:${loai === 'n' ? 130 : 55}px">SL</th></tr></thead><tbody>
  ${d.thuoc.map((t, i) => `<tr><td class="g">${i + 1}</td><td><b>${esc(tenIn(t, loai))}</b><div class="cd">${esc(t.cach_dung)}${t.so_ngay ? ` – dùng ${esc(t.so_ngay)} ngày` : ''}</div></td>
    <td class="g">${esc(t.don_vi_tinh)}</td><td class="g">${ghiSoLuong(t.so_luong)}${loai === 'n' ? `<div class="cd">(${docSo(t.so_luong)})</div>` : ''}</td></tr>`).join('')}
  </tbody></table>
  <div class="cuoi"><div><b>Lời dặn:</b> <span class="pre">${x.loiDan}</span></div>
    <div class="ky"><i>Ngày ${ngay} tháng ${th} năm ${nam}</i><br><b>Bác sỹ khám bệnh</b><br><span class="nho">(Ký, ghi rõ họ tên)</span>
      ${anhChuKy(d, m)}${khungKySo(d, m)}<b>${esc([/^bs\.?$/i.test(bs.chuc_danh || '') ? 'Bác sĩ' : bs.chuc_danh, bs.ho_ten].filter(Boolean).join(' '))}</b></div></div>
  <div class="chan">
    <div>- Khám bệnh lại xin mang theo đơn này.</div>
    ${taiKham ? `<div>- Ngày hẹn tái khám: ${taiKham}</div>` : ''}
    <div>- Số điện thoại liên hệ: ${esc(d.so_dien_thoai_nguoi_kham_benh)}</div>
    <div>- Họ và tên người đưa trẻ đến khám bệnh, chữa bệnh: ${tre ? esc(d.thong_tin_nguoi_giam_ho) : ''}</div>
    ${loai === 'n' || loai === 'h' ? '<div>- Số định danh cá nhân/số căn cước công dân/số căn cước/số hộ chiếu của người nhận thuốc: ................................</div>' : ''}
    <div>- Lĩnh thuốc trong thời hạn tối đa 05 ngày kể từ ngày kê đơn.</div>
  </div>`;
}
