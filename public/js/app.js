// Khung ứng dụng: menu theo vai trò + điều hướng theo hash (#/duong-dan/:id?query).
import { $, esc, api, state, dmyHm, toast, ApiError, setCrumbs } from './core.js';
import tongQuan from './pages/tong-quan.js';
import { trangDanhSachDon } from './pages/don-list.js';
import keDon from './pages/don-form.js';
import trangDonMau from './pages/don-mau.js';
import chiTietDon from './pages/don-detail.js';
import { trangImport, trangLoImport, trangDanhSachLo } from './pages/import.js';
import { trangBenhNhan, trangChiTietBenhNhan } from './pages/benh-nhan.js';
import { trangBacSi, trangChiTietBacSi } from './pages/bac-si.js';
import danhMuc from './pages/danh-muc.js';
import coSo from './pages/co-so.js';
import { trangCauHinhKySo, trangChuKySo } from './pages/ky-so.js';
import trangMauIn from './pages/mau-in.js';
import nhatKy from './pages/nhat-ky.js';
import baoCao from './pages/bao-cao.js';

const MENU = {
  BAC_SI: [
    ['Làm việc'],
    ['#/', '▦', 'Tổng quan'],
    ['#/ke-don', '＋', 'Kê đơn mới'],
    ['#/don-thuoc', '☰', 'Đơn thuốc', 'loi'],
    ['#/don-mau', '❐', 'Đơn mẫu'],
    ['#/import', '⇪', 'Import Excel'],
    ['#/benh-nhan', '☺', 'Bệnh nhân'],
    ['#/bao-cao', '▥', 'Báo cáo'],
    ['Cá nhân'],
    ['#/mau-in', '▣', 'Mẫu in đơn'],
    ['#/chu-ky-so', '✎', 'Chữ ký số'],
  ],
  CO_SO: [
    ['Hệ thống'],
    ['#/', '▦', 'Tổng quan'],
    ['#/co-so', '⌂', 'Cơ sở KCB'],
    ['#/mau-in', '▣', 'Mẫu in đơn'],
    ['#/cau-hinh-ky-so', '✎', 'Cấu hình ký số'],
    ['#/nhat-ky', '⟲', 'Nhật ký API'],
    ['Danh mục'],
    ['#/danh-muc/thuoc', '▤', 'Thuốc vật tư'],
    ['#/bac-si', '⚕', 'Nhân viên (bác sĩ)'],
    ['#/danh-muc/icd10', '▤', 'Bệnh ICD10'],
    ['#/danh-muc/hinh-thuc-dieu-tri', '▤', 'Hình thức điều trị'],
    ['#/benh-nhan', '☺', 'Bệnh nhân'],
    ['Đơn thuốc'],
    ['#/don-thuoc', '☰', 'Danh sách đơn', 'loi'],
    ['#/lo-import', '⇪', 'Lô import'],
    ['Báo cáo'],
    ['#/bao-cao', '▥', 'Báo cáo đơn thuốc'],
  ],
};

// [mẫu, trang, vai trò được phép (bỏ trống = cả hai)]
const ROUTES = [
  [/^\/$/, tongQuan],
  [/^\/ke-don$/, keDon, 'BAC_SI'],
  [/^\/don-thuoc$/, trangDanhSachDon],
  [/^\/don-thuoc\/(\d+)$/, chiTietDon],
  [/^\/don-thuoc\/(\d+)\/sua$/, keDon, 'BAC_SI'],
  [/^\/don-mau$/, trangDonMau, 'BAC_SI'],
  [/^\/don-mau\/moi$/, (view) => keDon(view, null, true), 'BAC_SI'],
  [/^\/don-mau\/(\d+)\/sua$/, (view, id) => keDon(view, id, true), 'BAC_SI'],
  [/^\/import$/, trangImport, 'BAC_SI'],
  [/^\/lo-import$/, trangDanhSachLo],
  [/^\/lo-import\/(\d+)$/, trangLoImport],
  [/^\/benh-nhan$/, trangBenhNhan],
  [/^\/benh-nhan\/(\d+)$/, trangChiTietBenhNhan],
  [/^\/bac-si$/, trangBacSi, 'CO_SO'],
  [/^\/bac-si\/(\d+)$/, trangChiTietBacSi, 'CO_SO'],
  ...['thuoc', 'icd10', 'hinh-thuc-dieu-tri'].map((l) => [new RegExp(`^/danh-muc/${l}$`), (view) => danhMuc(view, l), 'CO_SO']),
  [/^\/bao-cao$/, baoCao],
  [/^\/co-so$/, coSo, 'CO_SO'],
  [/^\/cau-hinh-ky-so$/, trangCauHinhKySo, 'CO_SO'],
  [/^\/chu-ky-so$/, trangChuKySo, 'BAC_SI'],
  [/^\/mau-in$/, trangMauIn],
  [/^\/nhat-ky$/, nhatKy, 'CO_SO'],
];

function veMenu(soLoi = 0) {
  const path = (location.hash.slice(1).split('?')[0] || '/').replace(/\/\d+.*$/, '');
  $('#nav').innerHTML = MENU[state.me.loai]
    .map(([href, ic, ten, dem]) => {
      if (!ic) return `<div class="grp">${esc(href)}</div>`;
      const p = href.slice(1);
      const active = p === '/' ? path === '/' : path.startsWith(p);
      return `<a href="${href}" class="${active ? 'active' : ''}"><span class="ic">${ic}</span>${esc(ten)}${
        dem === 'loi' && soLoi ? `<span class="cnt" title="Đơn gửi lỗi">${soLoi}</span>` : ''
      }</a>`;
    })
    .join('');
}

let soLoiCache = 0;
async function capNhatDemLoi() {
  try {
    const tk = await api('/api/thong-ke');
    soLoiCache = tk.LOI;
  } catch {}
  veMenu(soLoiCache);
}

async function route() {
  const path = location.hash.slice(1).split('?')[0] || '/';
  veMenu(soLoiCache);
  const view = $('#view');
  for (const [re, page, role] of ROUTES) {
    const m = re.exec(path);
    if (!m) continue;
    if (role && role !== state.me.loai) break;
    view.innerHTML = '<p class="muted">Đang tải…</p>';
    window.scrollTo(0, 0);
    try {
      await page(view, ...m.slice(1).map(Number));
    } catch (e) {
      console.error(e);
      view.innerHTML = `<div class="alert error"><strong>Không tải được trang</strong><ul>${(e instanceof ApiError ? e.errors : [e.message])
        .map((x) => `<li>${esc(x)}</li>`)
        .join('')}</ul></div>`;
    }
    return;
  }
  setCrumbs([['Không tìm thấy']]);
  view.innerHTML = '<div class="alert warn">Trang không tồn tại hoặc bạn không có quyền truy cập. <a href="#/">Về tổng quan</a></div>';
}

(async () => {
  const me = await api('/api/auth/me');
  if (!me) return (location.href = '/');
  state.me = me;
  $('#sbCoSo').textContent = me.co_so.ten || me.co_so.ma_lien_thong;
  $('#sbUser').textContent = me.loai === 'BAC_SI' ? me.bac_si.ho_ten || me.bac_si.ma_lien_thong : 'Quản trị cơ sở';
  $('#sbRole').textContent = me.loai === 'BAC_SI' ? `Bác sĩ · ${me.bac_si.ma_lien_thong}` : me.co_so.ma_lien_thong;
  $('#sbHan').textContent = `Phiên hết hạn: ${dmyHm(me.het_han)}`;
  if (me.mock) $('#mockFlag').classList.remove('hidden');
  $('#btnLogout').onclick = async () => {
    await api('/api/auth/dang-xuat', { method: 'POST', body: {} });
    location.href = '/';
  };
  api('/api/ban-quyen').then((k) => {
    if (k.thong_bao) $('#view').insertAdjacentHTML('beforebegin', `<div class="alert warn" style="margin:12px 24px 0">${esc(k.thong_bao)} <a href="/ban-quyen">Tải key mới</a></div>`);
  }).catch(() => {});
  window.addEventListener('hashchange', route);
  window.addEventListener('don-thay-doi', capNhatDemLoi);
  window.addEventListener('unhandledrejection', (e) => {
    if (e.reason instanceof ApiError) toast(e.reason.errors, 'error', 7000);
  });
  await route();
  capNhatDemLoi();
})();
