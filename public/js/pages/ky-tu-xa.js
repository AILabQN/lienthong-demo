// Cấu hình ký số từ xa: thẻ kết nối (quản trị) và thẻ tài khoản (bác sĩ), nhúng trong trang ký số.
import { $, $$, api, esc, dmy, dmyHm, alertBox, toast, confirmDlg, safe, hieuLucChungThu, ApiError } from '../core.js';

const MOI_TRUONG = { THAT: 'Chính thức', THU: 'Thử nghiệm của nhà cung cấp', GIA_LAP: 'Giả lập (chỉ để chạy thử)' };
const TEN_O = { VNPT: ['sp_id', 'sp_password'], VIETTEL: ['client_id', 'client_secret'] };
const GOI_Y = {
  VNPT: 'VNPT cấp sp_id và sp_password cho phòng khám khi đăng ký tích hợp SmartCA.',
  VIETTEL: 'Viettel-CA cấp client_id, client_secret và profile_id. Hãy ký thử một đơn trước khi dùng thật.',
};
const loiCua = (e) => (e instanceof ApiError ? e.errors : [e.message]);

/** Quản trị: tham số kết nối của từng nhà cung cấp. */
export async function theKetNoi(el) {
  const ve = (ds) => {
    el.innerHTML = ds.map((k) => `<form class="card" data-ncc="${k.nha_cung_cap}" autocomplete="off"><div class="card-head"><h2>Kết nối ${esc(k.ten)}</h2>
      <span class="badge ${k.da_luu ? 'CON_HAN' : 'CHUA_CAI'}">${k.da_luu ? 'Đã nhập' : 'Chưa nhập'}</span></div>
      <div class="card-body"><div data-msg></div><div class="grid">
        <div class="c12"><label>Môi trường</label><select name="moi_truong">${k.moi_truong_co.map((m) => `<option value="${m}" ${m === k.moi_truong ? 'selected' : ''}>${MOI_TRUONG[m]}</option>`).join('')}</select></div>
        <div class="c6"><label>${TEN_O[k.nha_cung_cap][0]}</label><input name="client_id" maxlength="200" value="${esc(k.client_id)}"></div>
        <div class="c6"><label>${TEN_O[k.nha_cung_cap][1]}</label><input name="client_secret" type="password" maxlength="500" autocomplete="new-password" placeholder="${k.da_luu ? '•••••• (đã lưu, để trống thì giữ)' : ''}"></div>
        ${k.nha_cung_cap === 'VIETTEL' ? `<div class="c12"><label>profile_id</label><input name="profile_id" maxlength="100" value="${esc(k.profile_id)}" placeholder="adss:ras:profile:…"></div>` : ''}
        <div class="c12 hint">${GOI_Y[k.nha_cung_cap]}</div>
        <div class="c12"><button class="primary">Lưu kết nối</button> ${k.da_luu ? '<button type="button" class="danger" data-xoa>Xóa</button>' : ''}</div>
      </div></div></form>`).join('');
    for (const f of $$('form', el)) {
      const url = '/api/ky-so/tu-xa/ket-noi/' + f.dataset.ncc;
      f.onsubmit = async (e) => {
        e.preventDefault();
        try {
          ve(await api(url, { method: 'PUT', body: Object.fromEntries(new FormData(f)) }));
          toast('Đã lưu kết nối');
        } catch (err) {
          $('[data-msg]', f).innerHTML = alertBox('error', '', loiCua(err));
        }
      };
      if ($('[data-xoa]', f))
        $('[data-xoa]', f).onclick = safe(async () => {
          if (await confirmDlg('Xóa kết nối này? Các bác sĩ dùng nhà cung cấp này sẽ không ký được.', { ok: 'Xóa', danger: true })) ve(await api(url, { method: 'DELETE' }));
        });
    }
  };
  ve(await api('/api/ky-so/tu-xa/ket-noi'));
}

/** Bác sĩ: khai báo tài khoản và chọn chứng thư. */
export async function theTaiKhoan(el) {
  const { tai_khoan: t, nha_cung_cap: ncc } = await api('/api/ky-so/tu-xa/tai-khoan');
  const kv = (k, v) => `<dt>${k}</dt><dd>${v}</dd>`;
  const hl = hieuLucChungThu(t?.hieu_luc_den);
  el.innerHTML = `<div class="cols-2">
    <div class="card"><div class="card-head"><h2>Chứng thư đang dùng</h2>${t ? '<div class="actions"><button class="sm danger" id="txGo">Gỡ</button></div>' : ''}</div><div class="card-body">${
      t
        ? `<dl class="kv">${kv('Nhà cung cấp', esc(t.ten_nha_cung_cap))}${kv('Tài khoản', esc(t.user_id))}${kv('Chủ thể', esc(t.chu_the))}${kv('Tổ chức cấp', esc(t.to_chuc_cap))}
           ${kv('Serial', `<span class="mono small">${esc(t.serial)}</span>`)}${kv('Hiệu lực đến', `${esc(dmy(t.hieu_luc_den))} <span class="badge ${hl}">${{ HET_HAN: 'Hết hạn', SAP_HET: 'Sắp hết hạn', CON_HAN: 'Còn hạn' }[hl]}</span>`)}${kv('Khai báo lúc', esc(dmyHm(t.updated_at)))}</dl>`
        : '<p class="muted" style="margin:0">Chưa khai báo.</p>'
    }</div></div>
    <form class="card" id="txF" autocomplete="off"><div class="card-head"><h2>${t ? 'Đổi tài khoản' : 'Khai báo tài khoản ký số'}</h2></div><div class="card-body"><div id="txMsg"></div>${
      ncc.length
        ? `<div style="margin-bottom:12px"><label>Nhà cung cấp</label><select name="nha_cung_cap">${ncc.map((n) => `<option value="${n.ma}" ${n.ma === t?.nha_cung_cap ? 'selected' : ''}>${esc(n.ten)}${n.gia_lap ? ' (giả lập)' : ''}</option>`).join('')}</select></div>
           <div style="margin-bottom:12px"><label>Số CCCD / mã thuê bao</label><input name="user_id" maxlength="50" value="${esc(t?.user_id)}"><div class="hint">Đúng mã đã đăng ký với nhà cung cấp; với Viettel là tên tài khoản MySign. Nhập đủ 12 số CCCD, kể cả số 0 ở đầu. Ứng dụng không hỏi mật khẩu hay mã PIN của bạn.</div></div>
           <button class="primary" id="txLay">Lấy danh sách chứng thư</button><div id="txDs" style="margin-top:14px"></div>`
        : '<p class="muted" style="margin:0">Quản trị chưa nhập kết nối nhà cung cấp nào (menu Cấu hình ký số).</p>'
    }</div></form></div>`;
  const f = $('#txF', el);
  const msg = (e) => ($('#txMsg', el).innerHTML = e ? alertBox('error', '', loiCua(e)) : '');
  if ($('#txGo', el))
    $('#txGo', el).onclick = safe(async () => {
      if (!(await confirmDlg('Gỡ tài khoản ký số này?', { ok: 'Gỡ', danger: true }))) return;
      await api('/api/ky-so/tu-xa/tai-khoan', { method: 'DELETE' });
      theTaiKhoan(el);
    });
  f.addEventListener('input', (e) => ['nha_cung_cap', 'user_id'].includes(e.target.name) && ($('#txDs', el).innerHTML = ''));
  f.onsubmit = async (e) => {
    e.preventDefault();
    if (!ncc.length) return;
    const nut = $('#txLay', el);
    const body = { nha_cung_cap: f.elements.nha_cung_cap.value, user_id: f.elements.user_id.value };
    nut.disabled = true;
    msg();
    try {
      const ds = await api('/api/ky-so/tu-xa/chung-thu', { method: 'POST', body });
      $('#txDs', el).innerHTML = ds.map((c, i) => `<label class="radio-card"><span class="t"><input type="radio" name="ct" value="${i}" ${i ? '' : 'checked'}> ${esc(c.chu_the)}</span>
        <div class="d">${esc(c.to_chuc_cap)} · đến ${esc(dmy(c.hieu_luc_den))}<br><span class="mono">${esc(c.serial)}</span>${c.khop_ten ? '' : '<br><b style="color:var(--warn)">Tên trên chứng thư khác tên bác sĩ. Kiểm tra lại số CCCD.</b>'}</div></label>`).join('') +
        '<button type="button" class="primary" id="txDung">Dùng chứng thư này</button>';
      $('#txDung', el).onclick = async () => {
        try {
          await api('/api/ky-so/tu-xa/tai-khoan', { method: 'PUT', body: { ...body, credential_id: ds[Number(f.elements.ct.value)].credential_id } });
          toast('Đã lưu tài khoản ký số');
          await theTaiKhoan(el);
        } catch (err) {
          msg(err);
        }
      };
    } catch (err) {
      msg(err);
    } finally {
      nut.disabled = false;
    }
  };
}
