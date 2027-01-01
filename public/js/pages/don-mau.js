import { $, api, esc, debounce, setCrumbs, confirmDlg, toast, safe, dmyHm } from '../core.js';
import { tomTatMau } from '../don-mau.js';

export default async function trangDonMau(view) {
  setCrumbs([['Đơn mẫu']]);
  view.innerHTML = `<div class="page-head"><div><h1>Đơn mẫu của tôi</h1>
      <div class="sub">Soạn sẵn đơn hay dùng, khi kê chỉ cần chọn rồi sửa theo từng bệnh nhân. Chỉ bạn thấy các mẫu này.</div></div>
      <div class="actions"><a class="btn primary" href="#/don-mau/moi">＋ Tạo đơn mẫu</a></div></div>
    <div class="card"><div class="filters"><div style="flex:1"><label>Tìm kiếm</label><input id="q" placeholder="Tên mẫu, chẩn đoán, thuốc"></div></div>
      <div class="table-wrap"><table><thead><tr><th>Đơn mẫu</th><th>Cập nhật</th><th></th></tr></thead><tbody id="body"></tbody></table></div></div>`;
  let ds = [];
  const ve = async () => {
    const q = $('#q', view).value.trim();
    ds = await api('/api/don-mau?q=' + encodeURIComponent(q));
    $('#body', view).innerHTML = ds.map((m, i) => `<tr><td>${tomTatMau(m)}</td><td class="nowrap">${esc(dmyHm(m.updated_at))}</td>
      <td class="nowrap" style="text-align:right"><a class="btn sm primary" href="#/ke-don?mau=${m.id}">Kê đơn từ mẫu</a> <a class="btn sm" href="#/don-mau/${m.id}/sua">Sửa</a> <button class="sm danger" data-xoa="${i}">Xóa</button></td></tr>`).join('')
      || `<tr><td colspan="3" class="empty">${q ? 'Không tìm thấy' : 'Chưa có đơn mẫu. Bấm “Tạo đơn mẫu”, hoặc mở một đơn đã kê rồi bấm “Lưu thành đơn mẫu”.'}</td></tr>`;
  };
  $('#q', view).oninput = debounce(ve, 300);
  $('#body', view).onclick = safe(async (e) => {
    const m = ds[e.target.dataset.xoa];
    if (!m || !(await confirmDlg(`Xóa đơn mẫu “${m.ten}”? Các đơn đã kê từ mẫu này không bị ảnh hưởng.`, { ok: 'Xóa', danger: true }))) return;
    await api('/api/don-mau/' + m.id, { method: 'DELETE' });
    toast('Đã xóa đơn mẫu');
    ve();
  });
  await ve();
}
