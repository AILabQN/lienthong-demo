import { $, $$, api, esc, setCrumbs, pager, modal, json, alertBox, hashQuery, setHashQuery, safe } from '../core.js';

const APIS = ['dang-nhap-co-so', 'them-bac-si', 'xoa-bac-si', 'dang-nhap-bac-si', 'gui-don-thuoc', 'thong-tin-don-thuoc'];

export default async function nhatKy(view) {
  setCrumbs([['Cấu hình'], ['Nhật ký API']]);
  const f = { api: '', loi: '', tu: '', den: '', don_thuoc_id: '', page: 1, ...hashQuery() };
  view.innerHTML = `<div class="page-head"><div><h1>Nhật ký gọi API</h1><div class="sub">Mọi lượt gọi lên hệ thống Đơn thuốc quốc gia (mật khẩu, token và chữ ký đã được che)</div></div></div>
  <div class="card">
    <div class="filters">
      <div><label>API</label><select data-f="api"><option value="">Tất cả</option>${APIS.map((a) => `<option>${a}</option>`).join('')}</select></div>
      <div><label>Kết quả</label><select data-f="loi"><option value="">Tất cả</option><option value="1">Chỉ lỗi</option></select></div>
      <div><label>Từ ngày</label><input type="date" data-f="tu"></div>
      <div><label>Đến ngày</label><input type="date" data-f="den"></div>
      <div><label>ID đơn</label><input data-f="don_thuoc_id" style="width:90px"></div>
    </div>
    <div class="table-wrap"><table><thead><tr><th>Thời gian</th><th>API</th><th>HTTP</th><th>Người gọi</th><th class="num">Thời lượng</th><th>Đơn</th><th>Lỗi</th></tr></thead><tbody id="body"></tbody></table></div>
    <div class="pager" id="pager"></div></div>`;
  for (const i of $$('[data-f]', view)) i.value = f[i.dataset.f] ?? '';

  async function load() {
    setHashQuery(f);
    const r = await api('/api/admin/api-log?' + new URLSearchParams(Object.entries(f).filter(([, v]) => v !== '')));
    $('#body', view).innerHTML = r.items.map((l) => `<tr class="clickable" data-id="${l.id}">
      <td class="nowrap">${esc(l.thoi_gian)}</td><td class="mono">${esc(l.api)}</td>
      <td>${l.http_status ? `<span class="badge ${l.http_status < 300 ? 'DA_GUI' : 'LOI'}">${l.http_status}</span>` : '<span class="badge LOI">—</span>'}</td>
      <td class="small">${esc(l.nguoi_goi || '')}</td><td class="num small">${l.thoi_luong_ms} ms</td>
      <td>${l.don_thuoc_id ? `<a href="#/don-thuoc/${l.don_thuoc_id}">#${l.don_thuoc_id}</a>` : ''}</td><td class="small" style="color:var(--danger)">${esc(l.loi || '')}</td></tr>`).join('') ||
      '<tr><td colspan="7" class="empty">Không có bản ghi</td></tr>';
    pager($('#pager', view), r, (p) => ((f.page = p), load()));
  }
  $$('[data-f]', view).forEach((i) => (i.onchange = () => ((f[i.dataset.f] = i.value), (f.page = 1), load())));
  $('#body', view).onclick = safe(async (e) => {
    if (e.target.closest('a')) return;
    const tr = e.target.closest('tr[data-id]');
    if (!tr) return;
    const l = await api('/api/admin/api-log/' + tr.dataset.id);
    modal(`${l.method} ${l.api} · ${l.thoi_gian}`, `<p class="mono small" style="margin-top:0">${esc(l.url)}</p>${l.loi ? alertBox('error', l.loi) : ''}
      <h3>Request</h3>${json(l.request_body)}<h3 style="margin-top:12px">Response (HTTP ${l.http_status ?? '—'}, ${l.thoi_luong_ms} ms)</h3>${json(l.response_body)}`, { wide: true });
  });
  await load();
}
