import { $, api, esc, dmy, loaiBadge, setCrumbs, isBacSi, safe, homNay, hashQuery, setHashQuery } from '../core.js';

const COT = '<th class="num">Tổng đơn</th><th class="num">Đã gửi</th><th class="num">Gửi lỗi</th><th class="num">Chưa gửi</th>';
const dem = (r) => `<td class="num">${r.tong}</td><td class="num">${r.da_gui}</td><td class="num" style="${r.loi ? 'color:var(--danger);font-weight:600' : ''}">${r.loi}</td><td class="num">${r.chua_gui}</td>`;
const bang = (ten, dau, rows, socot) => `<div class="card"><div class="card-head"><h2>${ten}</h2></div><div class="card-body flush table-wrap"><table>
  <thead><tr>${dau}</tr></thead><tbody>${rows.join('') || `<tr><td colspan="${socot}" class="empty">Không có dữ liệu</td></tr>`}</tbody></table></div></div>`;

export default async function baoCao(view) {
  setCrumbs([['Báo cáo đơn thuốc']]);
  const q = hashQuery();
  const f = { tu: q.tu || homNay().slice(0, 8) + '01', den: q.den || homNay() };
  view.innerHTML = `
  <div class="page-head"><div><h1>Báo cáo đơn thuốc</h1><div class="sub">${isBacSi() ? 'Đơn do bạn kê' : 'Toàn bộ đơn của cơ sở'}, tính theo ngày kê đơn</div></div>
    <div class="actions"><a class="btn" id="xuat">⤓ Xuất Excel</a></div></div>
  <div class="card"><div class="filters" style="border:none"><div><label>Từ ngày</label><input type="date" id="tu"></div><div><label>Đến ngày</label><input type="date" id="den"></div></div></div>
  <div id="kq"></div>`;
  $('#tu', view).value = f.tu;
  $('#den', view).value = f.den;

  const load = safe(async () => {
    const p = new URLSearchParams(f);
    setHashQuery(f);
    $('#xuat', view).href = '/api/bao-cao/xuat?' + p;
    const r = await api('/api/bao-cao?' + p);
    const s = (k, v, bad) => `<div class="stat ${bad && v ? 'bad' : ''}"><div class="v">${v}</div><div class="k">${k}</div></div>`;
    $('#kq', view).innerHTML = `
      <div class="stats">${s('Tổng đơn', r.tong.tong)}${s('Đã gửi thành công', r.tong.da_gui)}${s('Gửi lỗi', r.tong.loi, true)}${s('Chưa gửi', r.tong.chua_gui)}</div>
      <div class="cols-2"><div>
        ${bang('Theo ngày', '<th>Ngày kê</th>' + COT, r.theo_ngay.map((x) => `<tr><td>${dmy(x.ngay)}</td>${dem(x)}</tr>`), 5)}
      </div><div>
        ${isBacSi() ? '' : bang('Theo bác sĩ', '<th>Bác sĩ</th>' + COT, r.theo_bac_si.map((x) => `<tr><td><a href="#/bac-si/${x.id}">${esc(x.ho_ten || x.ma_lien_thong)}</a></td>${dem(x)}</tr>`), 5)}
        ${bang('Theo loại đơn', '<th>Loại</th>' + COT, r.theo_loai.map((x) => `<tr><td>${loaiBadge(x.loai)}</td>${dem(x)}</tr>`), 5)}
      </div></div>
      ${bang('50 thuốc được kê nhiều nhất (đơn đã gửi)', '<th>Tên thuốc</th><th>Hàm lượng</th><th>ĐVT</th><th class="num">Số đơn</th><th class="num">Tổng số lượng</th>',
        r.thuoc.map((x) => `<tr><td>${esc(x.ten_thuoc)}</td><td>${esc(x.ham_luong)}</td><td>${esc(x.don_vi_tinh)}</td><td class="num">${x.so_don}</td><td class="num">${x.so_luong}</td></tr>`), 5)}`;
  });
  for (const k of ['tu', 'den']) $('#' + k, view).onchange = (e) => ((f[k] = e.target.value), load());
  await load();
}
