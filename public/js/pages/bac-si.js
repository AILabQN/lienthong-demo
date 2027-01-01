import { $, api, esc, badge, dmy, dmyHm, setCrumbs, modal, confirmDlg, toast, alertBox, safe, hieuLucChungThu, ApiError } from '../core.js';
import { bangDon } from './don-list.js';

function moFormBacSi(bs, onDone) {
  const them = !bs;
  const m = modal(them ? 'Thêm bác sĩ vào cơ sở' : 'Sửa thông tin bác sĩ', `
    ${them ? '<p class="small muted" style="margin-top:0">Bác sĩ phải được hệ thống Đơn thuốc quốc gia cấp mã liên thông trước. Thao tác gọi API <span class="mono">/api/v1/them-bac-si</span>.</p>' : ''}
    <div id="m"></div>
    <form class="grid" id="f">
      <div class="c8"><label>Mã liên thông bác sĩ ${them ? '<span class="req">*</span>' : ''}</label><input name="ma_lien_thong" ${them ? '' : 'disabled'}></div>
      <div class="c4"><label>Mã nhân viên (HIS)</label><input name="ma_nv" maxlength="50"></div>
      <div class="c8"><label>Họ tên</label><input name="ho_ten"></div>
      <div class="c4"><label>Chức danh</label><input name="chuc_danh" placeholder="BS, ThS.BS…"></div>
      ${them ? '<div class="c12"><label><input type="checkbox" name="da_co_tren_he_thong" value="1" style="width:auto"> Bác sĩ đã có trên hệ thống quốc gia, chỉ khai báo vào ứng dụng (không gọi API)</label></div>' : ''}
    </form>`, { foot: `<button data-close>Hủy</button><button class="primary" id="luu">${them ? 'Thêm vào cơ sở' : 'Lưu'}</button>` });
  const f = $('#f', m.el);
  if (bs) for (const k of ['ma_lien_thong', 'ma_nv', 'ho_ten', 'chuc_danh']) f.elements[k].value = bs[k] || '';
  $('#luu', m.el).onclick = async (e) => {
    e.target.disabled = true;
    try {
      const body = Object.fromEntries(new FormData(f));
      const r = them ? await api('/api/admin/bac-si', { method: 'POST', body }) : await api(`/api/admin/bac-si/${bs.id}`, { method: 'PUT', body });
      m.close();
      toast(r.message || 'Đã lưu');
      onDone();
    } catch (err) {
      $('#m', m.el).innerHTML = alertBox('error', 'Không thực hiện được', err instanceof ApiError ? err.errors : [err.message]);
    } finally {
      e.target.disabled = false;
    }
  };
}

async function xoaHoacThemLai(bs, onDone) {
  if (bs.trang_thai === 'DA_THEM') {
    if (!(await confirmDlg(`Xóa bác sĩ ${bs.ho_ten || bs.ma_lien_thong} khỏi cơ sở trên hệ thống quốc gia? Bác sĩ sẽ bị đăng xuất và không gửi đơn được nữa.`, { ok: 'Xóa khỏi cơ sở', danger: true }))) return;
    toast((await api(`/api/admin/bac-si/${bs.id}/xoa`, { method: 'POST', body: {} })).message);
  } else {
    toast((await api(`/api/admin/bac-si/${bs.id}/them-lai`, { method: 'POST', body: {} })).message);
  }
  onDone();
}

const ctBadge = (den) => {
  const hl = hieuLucChungThu(den);
  return `<span class="badge ${hl}">${{ CHUA_CAI: 'Chưa cài', HET_HAN: 'Hết hạn', SAP_HET: 'Sắp hết hạn', CON_HAN: 'Còn hạn' }[hl]}</span>${den ? `<div class="muted small">đến ${esc(dmy(den))}</div>` : ''}`;
};

export async function trangBacSi(view) {
  setCrumbs([['Danh mục'], ['Nhân viên (bác sĩ)']]);
  const ds = await api('/api/admin/bac-si');
  view.innerHTML = `
  <div class="page-head"><div><h1>Bác sĩ</h1><div class="sub">Bác sĩ thuộc cơ sở trên hệ thống Đơn thuốc quốc gia</div></div>
    <div class="actions"><button class="primary" id="them">＋ Thêm bác sĩ</button></div></div>
  <div class="card"><div class="card-body flush table-wrap"><table>
    <thead><tr><th>Bác sĩ</th><th>Mã liên thông</th><th>Trạng thái</th><th class="num">Tổng đơn</th><th class="num">Đã gửi</th><th class="num">Lỗi</th><th>Chứng thư số</th><th>Đăng nhập gần nhất</th><th></th></tr></thead>
    <tbody>${ds.map((b) => `<tr>
      <td><a href="#/bac-si/${b.id}"><b>${esc(b.ho_ten || '(chưa có tên)')}</b></a><div class="muted small">${esc([b.chuc_danh, b.ma_nv && 'Mã NV ' + b.ma_nv].filter(Boolean).join(' · '))}</div></td>
      <td class="mono">${esc(b.ma_lien_thong)}</td><td>${badge(b.trang_thai)}</td>
      <td class="num">${b.so_don}</td><td class="num">${b.so_da_gui}</td><td class="num">${b.so_loi ? `<a href="#/don-thuoc?bac_si_id=${b.id}&trang_thai=LOI" style="color:var(--danger)">${b.so_loi}</a>` : 0}</td>
      <td>${ctBadge(b.chung_thu_den)}</td><td class="small">${esc(dmyHm(b.lan_dang_nhap_cuoi))}</td>
      <td class="nowrap" style="text-align:right"><button class="sm" data-sua="${b.id}">Sửa</button>
        <button class="sm ${b.trang_thai === 'DA_THEM' ? 'danger' : ''}" data-xoa="${b.id}">${b.trang_thai === 'DA_THEM' ? 'Xóa khỏi cơ sở' : 'Thêm lại'}</button></td></tr>`).join('') ||
      '<tr><td colspan="9" class="empty">Chưa có bác sĩ. Bấm “Thêm bác sĩ”.</td></tr>'}</tbody></table></div></div>`;
  const reload = () => trangBacSi(view);
  $('#them', view).onclick = () => moFormBacSi(null, reload);
  view.querySelector('tbody').onclick = safe(async (e) => {
    const t = e.target;
    const b = ds.find((x) => x.id == (t.dataset.sua || t.dataset.xoa));
    if (!b) return;
    if (t.dataset.sua) moFormBacSi(b, reload);
    else await xoaHoacThemLai(b, reload);
  });
}

export async function trangChiTietBacSi(view, id) {
  const b = await api('/api/admin/bac-si/' + id);
  setCrumbs([['Bác sĩ', '#/bac-si'], [b.ho_ten || b.ma_lien_thong]]);
  const kv = (k, v) => `<dt>${k}</dt><dd>${v || '—'}</dd>`;
  view.innerHTML = `
  <div class="page-head"><div><h1>${esc(b.chuc_danh ? b.chuc_danh + ' ' : '')}${esc(b.ho_ten || b.ma_lien_thong)}</h1>
    <div class="sub row" style="gap:6px">${badge(b.trang_thai)} <span class="mono">${esc(b.ma_lien_thong)}</span></div></div>
    <div class="actions"><button id="sua">Sửa thông tin</button><button id="xoa" class="${b.trang_thai === 'DA_THEM' ? 'danger' : ''}">${b.trang_thai === 'DA_THEM' ? 'Xóa khỏi cơ sở' : 'Thêm lại vào cơ sở'}</button></div></div>
  <div class="stats">
    <a class="stat" href="#/don-thuoc?bac_si_id=${b.id}"><div class="v">${b.so_don}</div><div class="k">Tổng đơn</div></a>
    <a class="stat" href="#/don-thuoc?bac_si_id=${b.id}&trang_thai=DA_GUI"><div class="v">${b.so_da_gui}</div><div class="k">Đã gửi</div></a>
    <a class="stat ${b.so_loi ? 'bad' : ''}" href="#/don-thuoc?bac_si_id=${b.id}&trang_thai=LOI"><div class="v">${b.so_loi}</div><div class="k">Gửi lỗi</div></a>
  </div>
  <div class="cols-2">
    <div class="card"><div class="card-head"><h2>Thông tin</h2></div><div class="card-body"><dl class="kv">
      ${kv('Mã liên thông', `<span class="mono">${esc(b.ma_lien_thong)}</span>`)}${kv('Thêm vào lúc', esc(dmyHm(b.created_at)))}
      ${kv('Đăng nhập gần nhất', esc(dmyHm(b.lan_dang_nhap_cuoi)))}${kv('Kê đơn gần nhất', esc(dmyHm(b.lan_ke_cuoi)))}</dl></div></div>
    <div class="card"><div class="card-head"><h2>Chứng thư số</h2><div class="actions"><a class="btn sm" href="#/cau-hinh-ky-so">Cấu hình ký số</a></div></div><div class="card-body">
      ${b.chung_thu ? `<dl class="kv">${kv('Trạng thái', ctBadge(b.chung_thu.hieu_luc_den))}${kv('Chủ thể', esc(b.chung_thu.chu_the))}${kv('Tổ chức cấp', esc(b.chung_thu.to_chuc_cap))}
        ${kv('Serial', `<span class="mono small">${esc(b.chung_thu.serial)}</span>`)}${kv('Hiệu lực', `${esc(dmy(b.chung_thu.hieu_luc_tu))} → ${esc(dmy(b.chung_thu.hieu_luc_den))}`)}</dl>`
        : '<span class="muted">Bác sĩ chưa cài chứng thư số. Bác sĩ tự cài ở menu “Chữ ký số” sau khi đăng nhập.</span>'}</div></div>
  </div>
  <div id="bang"></div>
  <div class="card"><div class="card-head"><h2>Nhật ký API liên quan</h2></div><div class="card-body flush table-wrap"><table>
    <thead><tr><th>Thời gian</th><th>API</th><th>HTTP</th><th>Lỗi</th></tr></thead><tbody>
    ${b.nhat_ky.map((l) => `<tr><td class="nowrap">${esc(l.thoi_gian)}</td><td class="mono">${esc(l.api)}</td>
      <td>${l.http_status ? `<span class="badge ${l.http_status < 300 ? 'DA_GUI' : 'LOI'}">${l.http_status}</span>` : '<span class="badge LOI">—</span>'}</td><td class="small">${esc(l.loi || '')}</td></tr>`).join('') ||
      '<tr><td colspan="4" class="empty">Chưa có</td></tr>'}</tbody></table></div></div>`;
  const reload = () => trangChiTietBacSi(view, id);
  $('#sua', view).onclick = () => moFormBacSi(b, reload);
  $('#xoa', view).onclick = safe(() => xoaHoacThemLai(b, reload));
  await bangDon($('#bang', view), { fixed: { bac_si_id: id }, title: 'Đơn thuốc của bác sĩ' });
}
