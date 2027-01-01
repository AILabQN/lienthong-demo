import {
  $, $$, api, esc, badge, loaiBadge, dmy, dmyHm, debounce, pager, hashQuery, setHashQuery, isBacSi, setCrumbs, modal, safe, baoDonThayDoi, LOAI_DON, state,
} from '../core.js';
import { kyTuXa, SO_DON_MOT_LAN } from '../ky-tu-xa.js';

/**
 * Gửi nhiều đơn lên hệ thống quốc gia, hiển thị tiến độ & kết quả từng đơn.
 * @returns {Promise<{thanh_cong, that_bai}>}
 */
export async function guiNhieu(ids) {
  const m = modal(`Gửi ${ids.length} đơn lên hệ thống quốc gia`, `
    <div class="row" style="margin-bottom:10px"><progress id="gnProg" max="${ids.length}" value="0" style="flex:1"></progress><span id="gnTxt" class="small">0/${ids.length}</span></div>
    <div class="table-wrap"><table><thead><tr><th>Mã đơn</th><th>Kết quả</th></tr></thead><tbody id="gnBody"></tbody></table></div>`, { wide: true });
  let ok = 0, fail = 0, done = 0;
  for (let i = 0; i < ids.length; i += 10) {
    const chunk = ids.slice(i, i + 10);
    let r;
    try {
      // Ký từ xa: xác nhận một lần cho mỗi 50 đơn
      if (state.me.ky_so.phuong_thuc === 'TU_XA' && i % SO_DON_MOT_LAN === 0) await kyTuXa(ids.slice(i, i + SO_DON_MOT_LAN));
      r = await api('/api/don-thuoc/gui-nhieu', { method: 'POST', body: { ids: chunk } });
    } catch (e) {
      $('#gnBody', m.el).insertAdjacentHTML('beforeend', `<tr><td colspan="2"><div class="alert error" style="margin:0">${esc((e.errors || [e.message]).join('; '))}</div></td></tr>`);
      r = e.body;
      if (!r?.ket_qua) break;
    }
    for (const x of r.ket_qua) {
      done++;
      x.ok ? ok++ : fail++;
      $('#gnBody', m.el).insertAdjacentHTML('beforeend', `<tr><td class="mono"><a href="#/don-thuoc/${x.id}">${esc(x.ma_don_thuoc || x.id)}</a></td>
        <td>${x.ok ? badge('DA_GUI') : `${badge('LOI')}<div class="small" style="color:var(--danger)">${esc(x.errors.join('; '))}</div>`}</td></tr>`);
    }
    $('#gnProg', m.el).value = done;
    $('#gnTxt', m.el).textContent = `${done}/${ids.length}`;
    if (r.can_dang_nhap) break;
  }
  $('#gnTxt', m.el).innerHTML = `<b style="color:var(--ok)">${ok} thành công</b> · <b style="color:var(--danger)">${fail} lỗi</b>`;
  baoDonThayDoi();
  return { thanh_cong: ok, that_bai: fail };
}

/**
 * Bảng đơn thuốc có lọc, phân trang, chọn & gửi hàng loạt.
 * @param el      phần tử chứa
 * @param opts.fixed  bộ lọc cố định (vd {bac_si_id: 3})
 * @param opts.syncUrl  đồng bộ bộ lọc lên URL (trang danh sách chính)
 */
export async function bangDon(el, { fixed = {}, syncUrl = false, title = 'Đơn thuốc', size = 20 } = {}) {
  const bs = isBacSi();
  const f = { q: '', trang_thai: '', loai: '', tu: '', den: '', bac_si_id: '', ky_so: '', page: 1, ...(syncUrl ? hashQuery() : {}) };
  f.page = Number(f.page) || 1;
  const chon = new Set();
  let items = [];

  const bacSiList = !bs && !fixed.bac_si_id ? await api('/api/admin/bac-si') : [];

  el.innerHTML = `
  <div class="card">
    <div class="card-head"><h2>${esc(title)}</h2><span class="muted small" data-total></span>
      <div class="actions"><button class="sm" data-reload>⟳ Làm mới</button></div></div>
    <div class="chips">${[['', 'Tất cả'], ['NHAP', 'Nháp'], ['LOI', 'Gửi lỗi'], ['DA_GUI', 'Đã gửi']]
      .map(([v, t]) => `<span class="chip" data-tt="${v}">${t}</span>`).join('')}</div>
    <div class="filters">
      <div style="flex:1;min-width:220px"><label>Tìm kiếm</label><input data-f="q" placeholder="Mã đơn, tên bệnh nhân, CCCD, mã BHYT"></div>
      <div><label>Loại đơn</label><select data-f="loai"><option value="">Tất cả</option>${Object.entries(LOAI_DON).map(([k, v]) => `<option value="${k}">${k} · ${v}</option>`).join('')}</select></div>
      ${bacSiList.length ? `<div><label>Bác sĩ</label><select data-f="bac_si_id"><option value="">Tất cả</option>${bacSiList.map((b) => `<option value="${b.id}">${esc(b.ho_ten || b.ma_lien_thong)}</option>`).join('')}</select></div>` : ''}
      <div><label>Kê từ ngày</label><input type="date" data-f="tu"></div>
      <div><label>Đến ngày</label><input type="date" data-f="den"></div>
      <div><label>Ký số</label><select data-f="ky_so"><option value="">Tất cả</option><option value="1">Đã ký số</option></select></div>
      <div style="min-width:0"><button class="sm" data-clear>Xóa lọc</button></div>
    </div>
    ${bs ? `<div class="bulkbar hidden" data-bulk><b data-nchon></b><button class="sm primary" data-guichon>Gửi các đơn đã chọn</button><button class="sm" data-bochon>Bỏ chọn</button></div>` : ''}
    <div class="table-wrap"><table>
      <thead><tr>${bs ? '<th style="width:32px"><input type="checkbox" data-all title="Chọn tất cả đơn có thể gửi trên trang"></th>' : ''}
        <th>Mã đơn</th><th>Bệnh nhân</th><th>Loại</th>${bs ? '' : '<th>Bác sĩ</th>'}<th class="num">Số thuốc</th><th>Ngày kê</th><th>Trạng thái</th><th></th></tr></thead>
      <tbody data-body></tbody></table></div>
    <div class="pager" data-pager></div>
  </div>`;

  for (const inp of $$('[data-f]', el)) inp.value = f[inp.dataset.f] ?? '';

  const coTheGui = (d) => d.trang_thai === 'NHAP' || d.trang_thai === 'LOI';
  const capNhatBulk = () => {
    if (!bs) return;
    $('[data-bulk]', el).classList.toggle('hidden', !chon.size);
    $('[data-nchon]', el).textContent = `Đã chọn ${chon.size} đơn`;
  };

  async function load() {
    $$('.chip', el).forEach((c) => c.classList.toggle('active', c.dataset.tt === (f.trang_thai || '')));
    if (syncUrl) setHashQuery(f);
    const q = new URLSearchParams({ ...Object.fromEntries(Object.entries(f).filter(([, v]) => v !== '')), ...fixed, size });
    const r = await api('/api/don-thuoc?' + q);
    items = r.items;
    $('[data-total]', el).textContent = `${r.total} đơn`;
    $('[data-body]', el).innerHTML =
      items.map((d) => `<tr class="clickable" data-id="${d.id}">
        ${bs ? `<td>${coTheGui(d) ? `<input type="checkbox" data-chon="${d.id}" ${chon.has(d.id) ? 'checked' : ''}>` : ''}</td>` : ''}
        <td class="mono nowrap"><a href="#/don-thuoc/${d.id}">${esc(d.ma_don_thuoc)}</a>
          ${d.import_lo_id ? `<div class="small"><a href="#/lo-import/${d.import_lo_id}" class="muted">Lô #${d.import_lo_id}</a></div>` : ''}</td>
        <td>${esc(d.ho_ten_benh_nhan)}<div class="muted small">${esc(dmy(d.ngay_sinh_benh_nhan))}</div></td>
        <td>${loaiBadge(d.loai_don_thuoc)}</td>
        ${bs ? '' : `<td class="small">${esc(d.ten_bac_si || d.ma_bac_si)}</td>`}
        <td class="num">${d.so_thuoc}</td>
        <td class="nowrap">${esc(dmyHm(d.ngay_gio_ke_don))}</td>
        <td>${badge(d.trang_thai)}${d.ky_so_luc ? ' <span title="Đã ký số" class="badge loai">✎ ký số</span>' : ''}
          ${d.so_lan_gui ? `<div class="muted small">${d.so_lan_gui} lần gửi${d.http_status ? ` · HTTP ${d.http_status}` : ''}</div>` : ''}</td>
        <td class="nowrap" style="text-align:right">${bs && coTheGui(d) ? `<a class="btn sm" href="#/don-thuoc/${d.id}/sua">Sửa</a>` : ''}</td></tr>`).join('') ||
      `<tr><td colspan="9" class="empty">Không có đơn thuốc phù hợp</td></tr>`;
    pager($('[data-pager]', el), r, (p) => ((f.page = p), load()));
    if (bs) $('[data-all]', el).checked = items.filter(coTheGui).length > 0 && items.filter(coTheGui).every((d) => chon.has(d.id));
    capNhatBulk();
  }

  const reload = () => ((f.page = 1), load());
  $$('.chip', el).forEach((c) => (c.onclick = () => ((f.trang_thai = c.dataset.tt), reload())));
  $$('[data-f]', el).forEach((inp) =>
    inp.addEventListener(inp.tagName === 'INPUT' && inp.type !== 'date' ? 'input' : 'change', debounce(() => ((f[inp.dataset.f] = inp.value), reload()), 300)),
  );
  $('[data-clear]', el).onclick = () => {
    for (const k of ['q', 'trang_thai', 'loai', 'tu', 'den', 'bac_si_id', 'ky_so']) f[k] = '';
    $$('[data-f]', el).forEach((i) => (i.value = ''));
    reload();
  };
  $('[data-reload]', el).onclick = safe(load);
  $('[data-body]', el).addEventListener('click', (e) => {
    if (e.target.closest('a, input, button')) return;
    const tr = e.target.closest('tr[data-id]');
    if (tr) location.hash = `#/don-thuoc/${tr.dataset.id}`;
  });
  if (bs) {
    $('[data-body]', el).addEventListener('change', (e) => {
      const id = Number(e.target.dataset.chon);
      if (!id) return;
      e.target.checked ? chon.add(id) : chon.delete(id);
      capNhatBulk();
    });
    $('[data-all]', el).onchange = (e) => {
      items.filter(coTheGui).forEach((d) => (e.target.checked ? chon.add(d.id) : chon.delete(d.id)));
      load();
    };
    $('[data-bochon]', el).onclick = () => (chon.clear(), load());
    $('[data-guichon]', el).onclick = safe(async () => {
      await guiNhieu([...chon]);
      chon.clear();
      load();
    });
  }
  await load();
  return { reload: load };
}

export async function trangDanhSachDon(view) {
  setCrumbs([['Đơn thuốc']]);
  view.innerHTML = `<div class="page-head"><div><h1>Đơn thuốc</h1>
      <div class="sub">${isBacSi() ? 'Chọn nhiều đơn nháp/lỗi để gửi hàng loạt. Bấm vào dòng để xem chi tiết.' : 'Toàn bộ đơn thuốc của cơ sở (chỉ xem).'}</div></div>
    <div class="actions">${isBacSi() ? '<a class="btn" href="#/import">⇪ Import Excel</a><a class="btn primary" href="#/ke-don">＋ Kê đơn mới</a>' : ''}</div></div>
    <div id="bang"></div>`;
  await bangDon($('#bang', view), { syncUrl: true, title: 'Danh sách đơn' });
}
