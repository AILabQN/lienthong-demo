import { $, api, upload, esc, debounce, setCrumbs, modal, confirmDlg, toast, alertBox, safe, ApiError } from '../core.js';

const DM = {
  thuoc: {
    ten: 'Thuốc vật tư', key: 'ma_thuoc', excel: 'Nhập Excel', xuat: '/api/dm/thuoc/xuat-excel',
    cols: [['ma_thuoc', 'Mã nội bộ *', 'c4'], ['ma_quoc_gia', 'Mã quốc gia', 'c4'], ['don_vi_tinh', 'Đơn vị tính', 'c4'], ['ten_thuoc', 'Tên thuốc *', 'c12'], ['biet_duoc', 'Hoạt chất', 'c8'], ['ham_luong', 'Hàm lượng', 'c4'],
      ['duong_dung', 'Đường dùng', 'c4'], ['gia_dich_vu', 'Giá dịch vụ', 'c4'], ['gia_bao_hiem', 'Giá bảo hiểm', 'c4'], ['cach_dung_mac_dinh', 'Cách dùng mặc định', 'c12']],
    an: ['cach_dung_mac_dinh', 'gia_dich_vu', 'gia_bao_hiem'], // chỉ hiện trong form Sửa để bảng gọn
    csv: ['ma_thuoc', 'ma_quoc_gia', 'ten_thuoc', 'biet_duoc', 'ham_luong', 'don_vi_tinh', 'duong_dung', 'cach_dung_mac_dinh', 'gia_dich_vu', 'gia_bao_hiem'],
    mo_ta: 'Mã nội bộ là mã của HIS (maview), chỉ dùng để tra cứu. Mã quốc gia do Cục Quản lý Dược cấp (tối đa 20 ký tự) là mã được gửi lên hệ thống. Nhập được file mẫu hoặc file xuất từ HIS; thuốc trùng mã được cập nhật, ô trống giữ giá trị cũ.',
  },
  icd10: { ten: 'ICD10', key: 'ma', excel: 'Nhập Excel', cols: [['ma', 'Mã ICD10 *', 'c4'], ['ten', 'Tên bệnh *', 'c8']], mo_ta: 'Dùng để gợi ý chẩn đoán. Có sẵn các mã thường gặp; nhập thêm bằng file .xlsx có cột “Mã bệnh” và “Tên bệnh”.' },
  'hinh-thuc-dieu-tri': {
    ten: 'Hình thức điều trị', key: 'ma', cols: [['ma', 'Mã (số) *', 'c4'], ['ten', 'Tên hình thức *', 'c8']],
    mo_ta: 'Bắt buộc với đơn thuốc cơ bản (loại c).',
    canh_bao: 'Tài liệu API không liệt kê giá trị danh mục này. Giá trị khởi tạo chỉ là tạm, cần đối chiếu danh mục do Bộ Y tế ban hành.',
  },
};

export default async function danhMuc(view, loai) {
  setCrumbs([['Danh mục'], [DM[loai].ten]]);
  let rows = [];
  view.innerHTML = `<div class="page-head"><div><h1>Danh mục ${esc(DM[loai].ten)}</h1><div class="sub">${esc(DM[loai].mo_ta)}</div></div></div>
    <div id="pane"></div>`;

  async function load() {
    const cfg = DM[loai];
    const cot = cfg.cols.filter(([k]) => !cfg.an?.includes(k));
    $('#pane', view).innerHTML = `${cfg.canh_bao ? alertBox('warn', cfg.canh_bao) : ''}
      <div class="card"><div class="card-head"><h2>Danh sách</h2>
        <div class="actions">${cfg.excel ? `<button class="sm" id="xl">⇪ ${cfg.excel}</button><input type="file" id="xlFile" accept=".xlsx" class="hidden">` : ''}${cfg.xuat ? `<a class="btn sm" href="${cfg.xuat}?mau=1">⤓ Tải file mẫu</a><a class="btn sm" href="${cfg.xuat}">⤓ Xuất danh mục</a>` : ''}<button class="sm" id="imp">Nhập CSV</button><button class="sm primary" id="add">＋ Thêm</button></div></div>
        <div class="filters"><div style="flex:1"><label>Tìm kiếm</label><input id="q" placeholder="Mã hoặc tên"></div><div class="muted small" id="cnt" style="min-width:0"></div></div>
        <div class="table-wrap"><table><thead><tr>${cot.map(([, t]) => `<th>${t.replace(' *', '')}</th>`).join('')}<th></th></tr></thead><tbody id="body"></tbody></table></div></div>`;
    const ve = async () => {
      rows = await api(`/api/dm/${loai}?limit=300&q=` + encodeURIComponent($('#q', view).value));
      $('#cnt', view).textContent = `${rows.length}${rows.length >= 300 ? '+' : ''} bản ghi`;
      $('#body', view).innerHTML = rows.map((r, i) => `<tr>${cot.map(([k]) => `<td class="${k === cfg.key ? 'mono' : ''}">${esc(r[k])}</td>`).join('')}
        <td class="nowrap" style="text-align:right"><button class="sm" data-edit="${i}">Sửa</button> <button class="sm danger" data-del="${i}">Xóa</button></td></tr>`).join('') ||
        `<tr><td colspan="${cot.length + 1}" class="empty">Trống</td></tr>`;
    };
    $('#q', view).oninput = debounce(ve, 300);
    $('#add', view).onclick = () => form(null, ve);
    $('#imp', view).onclick = () => nhapCsv(ve);
    if (cfg.excel) {
      $('#xl', view).onclick = () => $('#xlFile', view).click();
      $('#xlFile', view).onchange = safe(async (e) => {
        const file = e.target.files[0];
        e.target.value = '';
        if (!file) return;
        toast(`Đang nhập ${file.name}…`);
        const r = await upload(`/api/dm/${loai}/import-excel`, file);
        modal(`Kết quả nhập danh mục ${cfg.ten}`, alertBox(r.loi.length ? 'warn' : 'ok', `Đã nhập/cập nhật ${r.so_dong} ${loai === 'thuoc' ? `thuốc (${r.them_moi} thuốc mới)` : 'mã bệnh'}${r.loi.length ? `, bỏ qua ${r.loi.length} dòng` : ''}`, r.loi.slice(0, 50)));
        ve();
      });
    }
    $('#body', view).onclick = safe(async (e) => {
      const r = rows[e.target.dataset.edit ?? e.target.dataset.del];
      if (!r) return;
      if (e.target.dataset.edit) return form(r, ve);
      if (!(await confirmDlg(`Xóa ${r[cfg.key]}?`, { ok: 'Xóa', danger: true }))) return;
      await api(`/api/dm/${loai}/${encodeURIComponent(r[cfg.key])}`, { method: 'DELETE' });
      ve();
    });
    await ve();
  }

  function form(r, done) {
    const cfg = DM[loai];
    const m = modal(r ? `Sửa ${cfg.ten}` : `Thêm ${cfg.ten}`, `<div id="m"></div><form class="grid" id="f">${cfg.cols.map(([k, t, c]) => `<div class="${c}"><label>${t}</label><input name="${k}" ${r && k === cfg.key ? 'readonly' : ''}></div>`).join('')}</form>`,
      { foot: '<button data-close>Hủy</button><button class="primary" id="luu">Lưu</button>' });
    const f = $('#f', m.el);
    if (r) for (const [k] of cfg.cols) f.elements[k].value = r[k] ?? '';
    $('#luu', m.el).onclick = async () => {
      try {
        await api(`/api/dm/${loai}`, { method: 'POST', body: Object.fromEntries(new FormData(f)) });
        m.close();
        toast('Đã lưu');
        done();
      } catch (e) {
        $('#m', m.el).innerHTML = alertBox('error', '', e instanceof ApiError ? e.errors : [e.message]);
      }
    };
  }

  function nhapCsv(done) {
    const cfg = DM[loai];
    const m = modal(`Nhập danh mục ${cfg.ten} từ CSV`, `
      <p class="small muted" style="margin-top:0">Mỗi dòng một bản ghi, các cột theo thứ tự: <b class="mono">${(cfg.csv || cfg.cols.map((c) => c[0])).join(', ')}</b>.
        Phân cách bằng dấu phẩy hoặc chấm phẩy; giá trị có dấu phẩy đặt trong ngoặc kép. Bản ghi trùng mã sẽ được cập nhật.</p>
      <input type="file" id="file" accept=".csv,.txt" style="margin-bottom:8px">
      <textarea id="csv" class="mono" style="min-height:220px" placeholder="${(cfg.csv || cfg.cols.map((c) => c[0])).join(',')}"></textarea>
      <div id="m" style="margin-top:10px"></div>`, { wide: true, foot: '<button data-close>Đóng</button><button class="primary" id="go">Nhập</button>' });
    $('#file', m.el).onchange = async (e) => ($('#csv', m.el).value = await e.target.files[0].text());
    $('#go', m.el).onclick = async () => {
      try {
        const r = await api(`/api/dm/${loai}/import`, { method: 'POST', body: { csv: $('#csv', m.el).value } });
        $('#m', m.el).innerHTML = alertBox(r.loi.length ? 'warn' : 'ok', `Đã nhập ${r.so_dong} dòng`, r.loi.slice(0, 20));
        done();
      } catch (e) {
        $('#m', m.el).innerHTML = alertBox('error', '', e instanceof ApiError ? e.errors : [e.message]);
      }
    };
  }

  await load();
}
