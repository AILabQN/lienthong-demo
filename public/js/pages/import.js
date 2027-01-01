import { $, $$, api, upload, esc, loaiBadge, alertBox, toast, dmyHm, setCrumbs, isBacSi, safe, baoDonThayDoi, ApiError } from '../core.js';
import { bangDon, guiNhieu } from './don-list.js';

function bangLo(ds) {
  return `<table><thead><tr><th>Lô</th><th>Thời gian</th><th>File</th>${isBacSi() ? '' : '<th>Bác sĩ</th>'}
    <th class="num">Số đơn</th><th class="num">Hợp lệ khi nhập</th><th class="num">Đã gửi</th><th class="num">Lỗi</th><th class="num">Chưa gửi</th></tr></thead><tbody>
    ${ds.map((l) => `<tr class="clickable" onclick="location.hash='#/lo-import/${l.id}'"><td><a href="#/lo-import/${l.id}">#${l.id}</a></td><td class="nowrap">${esc(dmyHm(l.created_at))}</td>
      <td>${esc(l.ten_file)}</td>${isBacSi() ? '' : `<td>${esc(l.ten_bac_si || l.ma_bac_si)}</td>`}
      <td class="num">${l.so_don}</td><td class="num">${l.so_hop_le}</td><td class="num">${l.so_da_gui}</td>
      <td class="num" style="${l.so_loi ? 'color:var(--danger);font-weight:600' : ''}">${l.so_loi}</td><td class="num">${l.so_nhap}</td></tr>`).join('') ||
    '<tr><td colspan="9" class="empty">Chưa có lô import nào</td></tr>'}</tbody></table>`;
}

export async function trangImport(view) {
  setCrumbs([['Import Excel']]);
  view.innerHTML = `
  <div class="page-head"><div><h1>Import đơn thuốc từ Excel</h1>
    <div class="sub">Nhập nhiều đơn cùng lúc từ file Excel theo mẫu, kiểm tra trước khi nhập, rồi gửi hàng loạt lên hệ thống quốc gia.</div></div>
    <div class="actions"><a class="btn" href="/api/import/mau">⤓ Tải file mẫu (.xlsx)</a></div></div>
  <div class="steps"><div data-s="1" class="on">1. Chọn file</div><div data-s="2">2. Kiểm tra &amp; chọn đơn</div><div data-s="3">3. Kết quả</div></div>
  <div id="step"></div>
  <div class="card"><div class="card-head"><h2>Lịch sử import</h2></div><div class="card-body flush table-wrap" id="lichSu"></div></div>`;

  const setStep = (n) => $$('.steps div', view).forEach((d) => {
    d.classList.toggle('on', Number(d.dataset.s) === n);
    d.classList.toggle('done', Number(d.dataset.s) < n);
  });
  const napLichSu = async () => ($('#lichSu', view).innerHTML = bangLo(await api('/api/import/lo')));

  // ---- Bước 1 ----
  function buoc1() {
    setStep(1);
    $('#step', view).innerHTML = `<div class="card"><div class="card-body">
      <div class="drop" id="drop"><div class="big">Kéo thả file Excel vào đây hoặc bấm để chọn</div>
        <div class="muted small">Chỉ nhận .xlsx theo mẫu (4 sheet: DonThuoc, ChanDoan, Thuoc, DotDung), tối đa 10MB</div>
        <input type="file" id="file" accept=".xlsx" class="hidden"></div>
      <div id="upMsg" style="margin-top:12px"></div>
      <details style="margin-top:8px"><summary class="small" style="cursor:pointer">Cấu trúc file mẫu</summary>
        <ul class="small muted">
          <li><b>DonThuoc</b>: mỗi đơn 1 dòng, cột <i>STT đơn</i> là khóa liên kết. Mã đơn để trống sẽ được tự sinh.</li>
          <li><b>ChanDoan</b>, <b>Thuoc</b>, <b>DotDung</b>: nhiều dòng cho một đơn, ghi đúng <i>STT đơn</i>.</li>
          <li>Ngày dạng dd/mm/yyyy; giới tính Nam/Nữ/Chưa rõ; loại đơn c/n/h/y.</li>
        </ul></details>
    </div></div>`;
    const drop = $('#drop', view);
    const input = $('#file', view);
    drop.onclick = () => input.click();
    drop.ondragover = (e) => (e.preventDefault(), drop.classList.add('over'));
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = (e) => {
      e.preventDefault();
      drop.classList.remove('over');
      if (e.dataTransfer.files[0]) doc(e.dataTransfer.files[0]);
    };
    input.onchange = () => input.files[0] && doc(input.files[0]);
  }

  async function doc(file) {
    if (!/\.xlsx$/i.test(file.name)) return ($('#upMsg', view).innerHTML = alertBox('error', 'Chỉ hỗ trợ file .xlsx'));
    $('#upMsg', view).innerHTML = alertBox('info', `Đang đọc ${file.name}…`);
    try {
      buoc2(await upload('/api/import/doc', file));
    } catch (e) {
      $('#upMsg', view).innerHTML = alertBox('error', 'Không đọc được file', e instanceof ApiError ? e.errors : [e.message]);
    }
  }

  // ---- Bước 2 ----
  function buoc2(kq) {
    setStep(2);
    const loi = kq.don.length - kq.hop_le;
    $('#step', view).innerHTML = `
    ${alertBox('error', kq.loi_file.length ? 'Lỗi cấu trúc file (các dòng này bị bỏ qua):' : '', kq.loi_file)}
    <div class="stats">
      <div class="stat"><div class="v">${kq.don.length}</div><div class="k">Đơn đọc được từ ${esc(kq.ten_file)}</div></div>
      <div class="stat"><div class="v" style="color:var(--ok)">${kq.hop_le}</div><div class="k">Hợp lệ, sẵn sàng gửi</div></div>
      <div class="stat ${loi ? 'bad' : ''}"><div class="v">${loi}</div><div class="k">Có lỗi</div></div>
    </div>
    <div class="card"><div class="card-head"><h2>Danh sách đơn trong file</h2>
      <div class="actions"><label class="check"><input type="checkbox" id="chonLoi"> Chọn cả đơn có lỗi (nhập thành nháp để sửa sau)</label></div></div>
      <div class="card-body flush table-wrap"><table><thead><tr><th style="width:32px"><input type="checkbox" id="chonAll" checked></th>
        <th>STT</th><th>Dòng</th><th>Bệnh nhân</th><th>Loại</th><th class="num">Chẩn đoán</th><th class="num">Thuốc</th><th>Mã đơn</th><th>Kiểm tra</th></tr></thead>
      <tbody>${kq.don.map((d, i) => `<tr>
        <td><input type="checkbox" data-i="${i}" ${d.errors.length ? '' : 'checked'}></td>
        <td>${esc(d.stt)}</td><td class="muted">${d.dong}</td><td>${esc(d.ho_ten_benh_nhan)}</td>
        <td>${'cnhy'.includes(d.loai_don_thuoc) && d.loai_don_thuoc ? loaiBadge(d.loai_don_thuoc) : `<span class="badge LOI">${esc(d.loai_don_thuoc || '?')}</span>`}</td>
        <td class="num">${d.so_chan_doan}</td><td class="num">${d.so_thuoc}</td>
        <td class="mono small">${esc(d.ma_don_thuoc || 'tự sinh')}</td>
        <td>${d.errors.length ? `<details><summary style="color:var(--danger);cursor:pointer">${d.errors.length} lỗi</summary><ul class="small" style="color:var(--danger);margin:4px 0;padding-left:18px">${d.errors.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></details>` : '<span class="badge DA_GUI">✓ Hợp lệ</span>'}
          ${d.warnings.length ? `<div class="small" style="color:var(--warn)">${d.warnings.map(esc).join('<br>')}</div>` : ''}</td></tr>`).join('') ||
        '<tr><td colspan="9" class="empty">Không có đơn nào</td></tr>'}</tbody></table></div></div>
    <div class="sticky-actions">
      <label class="check" style="margin-right:auto"><input type="checkbox" id="guiNgay" checked> Gửi ngay các đơn hợp lệ lên hệ thống sau khi nhập</label>
      <button id="huy">Chọn file khác</button><button class="primary" id="nhap"></button>
    </div>`;
    const boxes = () => $$('[data-i]', view);
    const capNhat = () => ($('#nhap', view).textContent = `Nhập ${boxes().filter((b) => b.checked).length} đơn`);
    $('#chonLoi', view).onchange = (e) => {
      boxes().forEach((b) => kq.don[b.dataset.i].errors.length && (b.checked = e.target.checked));
      capNhat();
    };
    $('#chonAll', view).onchange = (e) => {
      boxes().forEach((b) => (b.checked = e.target.checked && (!kq.don[b.dataset.i].errors.length || $('#chonLoi', view).checked)));
      capNhat();
    };
    view.addEventListener('change', (e) => e.target.dataset.i !== undefined && capNhat());
    capNhat();
    $('#huy', view).onclick = buoc1;
    $('#nhap', view).onclick = safe(async (e) => {
      const chon = boxes().filter((b) => b.checked).map((b) => kq.don[b.dataset.i]);
      if (!chon.length) return toast('Chưa chọn đơn nào', 'warn');
      e.target.disabled = true;
      try {
        const r = await api('/api/import/xac-nhan', {
          method: 'POST',
          body: { ten_file: kq.ten_file, don: chon.map(({ stt, ma_don_thuoc, ngay_gio_ke_don, data }) => ({ stt, ma_don_thuoc, ngay_gio_ke_don, data })) },
        });
        await buoc3(r, $('#guiNgay', view).checked);
      } finally {
        e.target.disabled = false;
      }
    });
  }

  // ---- Bước 3 ----
  async function buoc3(r, guiNgay) {
    setStep(3);
    baoDonThayDoi();
    const hopLe = r.ket_qua.filter((x) => x.ok && x.hop_le).map((x) => x.id);
    let gui = null;
    if (guiNgay && hopLe.length) gui = await guiNhieu(hopLe);
    $('#step', view).innerHTML = `
      ${alertBox('ok', `Đã nhập ${r.da_nhap}/${r.ket_qua.length} đơn vào lô #${r.lo_id}.${gui ? ` Đã gửi: ${gui.thanh_cong} thành công, ${gui.that_bai} lỗi.` : ''}`)}
      <div class="card"><div class="card-head"><h2>Kết quả nhập</h2><div class="actions">
        <a class="btn primary" href="#/lo-import/${r.lo_id}">Mở lô #${r.lo_id}</a><button id="lai">Import file khác</button></div></div>
      <div class="card-body flush table-wrap"><table><thead><tr><th>STT</th><th>Mã đơn</th><th>Kết quả</th></tr></thead><tbody>
      ${r.ket_qua.map((x) => `<tr><td>${esc(x.stt)}</td><td class="mono">${x.ok ? `<a href="#/don-thuoc/${x.id}">${esc(x.ma_don_thuoc)}</a>` : '—'}</td>
        <td>${x.ok ? (x.hop_le ? '<span class="badge DA_GUI">Đã nhập</span>' : '<span class="badge NHAP">Đã nhập (cần sửa)</span>') : `<span class="badge LOI">Không nhập được</span> <span class="small" style="color:var(--danger)">${esc(x.errors.join('; '))}</span>`}</td></tr>`).join('')}
      </tbody></table></div></div>`;
    $('#lai', view).onclick = buoc1;
    napLichSu();
  }

  buoc1();
  await napLichSu();
}

export async function trangDanhSachLo(view) {
  setCrumbs([['Lô import']]);
  view.innerHTML = `<div class="page-head"><div><h1>Lô import Excel</h1><div class="sub">Các lần bác sĩ nhập đơn từ file Excel</div></div></div>
    <div class="card"><div class="card-body flush table-wrap">${bangLo(await api('/api/import/lo'))}</div></div>`;
}

export async function trangLoImport(view, id) {
  const lo = await api('/api/import/lo/' + id);
  setCrumbs([[isBacSi() ? 'Import Excel' : 'Lô import', isBacSi() ? '#/import' : '#/lo-import'], [`Lô #${id}`]]);
  view.innerHTML = `
  <div class="page-head"><div><h1>Lô import #${id}</h1><div class="sub">${esc(lo.ten_file)} · ${esc(dmyHm(lo.created_at))} · ${esc(lo.ten_bac_si || lo.ma_bac_si)}</div></div>
    <div class="actions">${isBacSi() && lo.so_nhap + lo.so_loi ? `<button class="primary" id="guiLo">Gửi ${lo.so_nhap + lo.so_loi} đơn chưa gửi của lô</button>` : ''}</div></div>
  <div class="stats">
    <div class="stat"><div class="v">${lo.so_don}</div><div class="k">Đơn đã nhập</div></div>
    <div class="stat"><div class="v" style="color:var(--ok)">${lo.so_da_gui}</div><div class="k">Đã gửi</div></div>
    <div class="stat ${lo.so_loi ? 'bad' : ''}"><div class="v">${lo.so_loi}</div><div class="k">Gửi lỗi</div></div>
    <div class="stat"><div class="v">${lo.so_nhap}</div><div class="k">Chưa gửi</div></div>
  </div>
  <div id="bang"></div>`;
  await bangDon($('#bang', view), { fixed: { import_lo_id: id }, title: 'Đơn trong lô', size: 50 });
  if ($('#guiLo', view))
    $('#guiLo', view).onclick = safe(async () => {
      const ids = [];
      for (const tt of ['NHAP', 'LOI']) {
        const r = await api(`/api/don-thuoc?import_lo_id=${id}&trang_thai=${tt}&size=200`);
        ids.push(...r.items.map((d) => d.id));
      }
      await guiNhieu(ids);
      await trangLoImport(view, id);
    });
}
