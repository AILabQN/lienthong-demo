// BẢN DEMO — thay tầng SQL Server bằng SQLite (1 file, không cần máy chủ CSDL).
// Giữ NGUYÊN giao diện hàm của db.js bản chính (one/all/run/insert/update/tx...)
// để toàn bộ routes/nghiệp vụ bản chính chạy không cần sửa.
// Có bộ dịch nhỏ chuyển vài cú pháp riêng của SQL Server sang SQLite.
const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');
const config = require('./config');

let db = null;
let txDepth = 0;

/** Bỏ dấu tiếng Việt + thường hóa, để tìm gần đúng không phân biệt dấu/hoa thường. */
function khongDau(s) {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

// ------------------------------------------------------------------
// Dịch schema.sql (T-SQL) -> SQLite. Chạy khi khởi tạo CSDL.
// ------------------------------------------------------------------
function kieuSqlite(ddl) {
  return ddl
    .replace(/INT\s+IDENTITY\(1,1\)\s+NOT\s+NULL\s+CONSTRAINT\s+\w+\s+PRIMARY\s+KEY/gi, 'INTEGER PRIMARY KEY AUTOINCREMENT')
    .replace(/IDENTITY\(1,1\)/gi, '')
    .replace(/NVARCHAR\s*\(\s*MAX\s*\)/gi, 'TEXT')
    .replace(/N?VARCHAR\s*\(\s*\d+\s*\)/gi, 'TEXT')
    .replace(/DATETIME2\s*\(\s*\d+\s*\)/gi, 'TEXT')
    .replace(/\bDATETIME\b/gi, 'TEXT')
    .replace(/\bDATE\b/gi, 'TEXT')
    .replace(/\bTINYINT\b/gi, 'INTEGER')
    .replace(/\bBIT\b/gi, 'INTEGER')
    .replace(/DECIMAL\s*\(\s*\d+\s*,\s*\d+\s*\)/gi, 'REAL')
    .replace(/NUMERIC\s*\(\s*\d+\s*,\s*\d+\s*\)/gi, 'REAL')
    .replace(/DEFAULT\s+SYSDATETIME\(\)/gi, "DEFAULT (datetime('now','localtime'))")
    .replace(/SYSDATETIME\(\)/gi, "datetime('now','localtime')")
    .replace(/\bINCLUDE\s*\([^)]*\)/gi, '')
    .replace(/\bdbo\./gi, '')
    .replace(/\bN'/g, "'");
}

/** Tách file schema thành các câu lệnh SQLite chạy được, bỏ các khối điều khiển riêng của T-SQL. */
function cauLenhSchema(text) {
  const out = [];
  // Bỏ chú thích trước (chú thích có thể chứa dấu ';' làm tách câu sai).
  text = text
    .replace(/^\uFEFF/, '')
    .replace(/\/\*[\s\S]*?\*\//g, '') // /* ... */
    .replace(/--[^\n]*/g, ''); // -- đến hết dòng
  for (let batch of text.split(/^\s*GO\s*$/im)) {
    if (!batch.trim()) continue;
    // Bỏ hẳn các khối nâng cấp dựa vào bảng hệ thống SQL Server.
    if (/sys\.check_constraints|COL_LENGTH|OBJECT_ID|IF\s+NOT\s+EXISTS|IF\s+EXISTS/i.test(batch)) {
      // Giữ phần ALTER ... ADD hoặc INSERT bên trong, bỏ phần IF.
      batch = batch
        .replace(/IF\s+COL_LENGTH\([^)]*\)\s+IS\s+NULL\s+/gi, '')
        .replace(/IF\s+NOT\s+EXISTS\s*\([^;]*?\)\s*/gi, '')
        .replace(/IF\s+OBJECT_ID\([^)]*\)\s+IS\s+NULL\s*/gi, '');
      // Bỏ hẳn khối migration check_constraints (ALTER DROP/ADD CONSTRAINT).
      if (/sys\.check_constraints/i.test(batch)) continue;
    }
    batch = batch
      .replace(/IF\s+OBJECT_ID\([^)]*\)\s+IS\s+NULL\s*/gi, '')
      .replace(/^\s*BEGIN\s*$/gim, '')
      .replace(/^\s*END\s*$/gim, '')
      .replace(/CREATE\s+TABLE\s+/gi, 'CREATE TABLE IF NOT EXISTS ')
      .replace(/CREATE\s+INDEX\s+/gi, 'CREATE INDEX IF NOT EXISTS ')
      // ALTER TABLE x ADD col ...  ->  ALTER TABLE x ADD COLUMN col ...
      .replace(/ALTER\s+TABLE\s+(\w+)\s+ADD\s+(?!COLUMN)/gi, 'ALTER TABLE $1 ADD COLUMN ');
    batch = kieuSqlite(batch);
    // Mỗi câu kết thúc bằng ';'. Các chuỗi dữ liệu trong schema không chứa ';'.
    for (const c of batch.split(';')) if (c.trim()) out.push(c.trim());
  }
  return out;
}

function chaySchema() {
  const text = fs.readFileSync(path.join(__dirname, '..', 'sql', 'schema.sql'), 'utf8');
  for (const cau of cauLenhSchema(text)) {
    try {
      db.exec(cau + ';');
    } catch (e) {
      // Bỏ qua lỗi do chạy lại (cột đã tồn tại, khóa trùng khi seed...).
      if (!/duplicate column|already exists|UNIQUE constraint/i.test(e.message)) {
        throw new Error(`Lỗi tạo CSDL SQLite ở câu:\n${cau}\n-> ${e.message}`);
      }
    }
  }
}

// ------------------------------------------------------------------
// Dịch câu truy vấn lúc chạy: TOP, OFFSET/FETCH, COLLATE, N'...'
// Trả về { text, params } đã hợp SQLite.
// ------------------------------------------------------------------
function dichTruyVan(text, params) {
  let p = params.slice();
  text = text
    .replace(/\bN'/g, "'")
    .replace(/COLLATE\s+\w+/gi, '')
    .replace(/\bSUBSTRING\s*\(/gi, 'substr(') // SQL Server SUBSTRING -> SQLite substr
    .replace(/\[[^\]]+\]/g, '_') // lớp ký tự LIKE của SQL Server ([0-9]) -> 1 ký tự bất kỳ (_)
    .replace(/\s\+\s*'/g, " || '") // nối chuỗi: ? + 'x' -> ? || 'x'
    .replace(/'\s*\+\s/g, "' || ") // nối chuỗi: 'x' + ? -> 'x' || ?
    // Ngày tháng: DATEADD(DAY, n, CAST(x AS DATE)) -> date(x, '+n day')
    .replace(/DATEADD\s*\(\s*DAY\s*,\s*(\d+)\s*,\s*CAST\s*\(\s*([^)]+?)\s+AS\s+DATE\s*\)\s*\)/gi, "date($2, '+$1 day')")
    // CAST(x AS DATE) -> date(x)
    .replace(/CAST\s*\(\s*([^)]+?)\s+AS\s+DATE\s*\)/gi, 'date($1)');

  // SELECT TOP (?) ...  -> ... LIMIT ?  (tham số TOP là tham số ĐẦU tiên, chuyển xuống cuối)
  if (/SELECT\s+TOP\s*\(\s*\?\s*\)/i.test(text)) {
    text = text.replace(/SELECT\s+TOP\s*\(\s*\?\s*\)\s+/i, 'SELECT ') + ' LIMIT ?';
    p = [...p.slice(1), p[0]];
  }
  // SELECT TOP n ...  -> ... LIMIT n
  const topN = /SELECT\s+TOP\s+(\d+)\s+/i.exec(text);
  if (topN) text = text.replace(/SELECT\s+TOP\s+\d+\s+/i, 'SELECT ') + ` LIMIT ${topN[1]}`;

  // OFFSET ? ROWS FETCH NEXT ? ROWS ONLY -> LIMIT ? OFFSET ? (đảo 2 tham số cuối)
  if (/OFFSET\s+\?\s+ROWS\s+FETCH\s+NEXT\s+\?\s+ROWS\s+ONLY/i.test(text)) {
    text = text.replace(/OFFSET\s+\?\s+ROWS\s+FETCH\s+NEXT\s+\?\s+ROWS\s+ONLY/i, 'LIMIT ? OFFSET ?');
    const n = p.length;
    [p[n - 2], p[n - 1]] = [p[n - 1], p[n - 2]];
  }
  return { text, params: p };
}

const clean = (v) => {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v instanceof Date) return v.toISOString().slice(0, 19).replace('T', ' ');
  if (Buffer.isBuffer(v)) return v;
  if (typeof v === 'object') return JSON.stringify(v);
  return v;
};

const laSelect = (t) => /^\s*(select|with|pragma)/i.test(t);

async function query(text, params) {
  if (!db) throw new Error('Chưa kết nối CSDL');
  // SQL Server advisory lock: SQLite chạy đơn tiến trình nên không cần -> bỏ qua.
  if (/^\s*EXEC\b/i.test(text)) return { rows: [], changes: 0 };
  const d = dichTruyVan(text, params);
  const soHoi = (d.text.match(/\?/g) || []).length;
  if (soHoi !== d.params.length) throw new Error(`Số tham số không khớp (${soHoi} ≠ ${d.params.length}): ${d.text}`);
  const args = d.params.map(clean);
  const stmt = db.prepare(d.text);
  if (laSelect(d.text)) return { rows: stmt.all(...args), changes: 0 };
  const r = stmt.run(...args);
  return { rows: [], changes: r.changes, lastId: Number(r.lastInsertRowid) };
}

const all = async (text, ...p) => (await query(text, p)).rows;
const one = async (text, ...p) => (await query(text, p)).rows[0];
const run = async (text, ...p) => ({ changes: (await query(text, p)).changes });

async function insert(table, obj) {
  const keys = Object.keys(obj);
  const r = await query(`INSERT INTO ${table} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`, keys.map((k) => obj[k]));
  return r.lastId;
}

async function update(table, id, obj, idCol = 'id') {
  const keys = Object.keys(obj);
  if (!keys.length) return 0;
  return (await query(`UPDATE ${table} SET ${keys.map((k) => `${k}=?`).join(',')} WHERE ${idCol}=?`, [...keys.map((k) => obj[k]), id])).changes;
}

/** Giao dịch: SQLite chạy đồng bộ, dùng BEGIN/COMMIT với cờ lồng nhau. */
async function tx(fn) {
  if (txDepth > 0) return fn();
  txDepth++;
  db.exec('BEGIN');
  try {
    const r = await fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch {}
    throw e;
  } finally {
    txDepth--;
  }
}

const trungKhoa = (e) => /UNIQUE constraint/i.test(e.message || '') || e.code === 'SQLITE_CONSTRAINT_UNIQUE';
const like = (q) => `%${khongDau(q)}%`;
const timTheo = (cols) => `(${cols.map((c) => `KHONGDAU(${c}) LIKE ?`).join(' OR ')})`;
const ghiLichSu = (don_thuoc_id, hanh_dong, nguoi, ghi_chu = null, api_log_id = null) =>
  insert('don_thuoc_lich_su', { don_thuoc_id, hanh_dong, nguoi, ghi_chu, api_log_id });

const maBhytMacDinh = (ma) => (/^(\d{2})?\d{5}$/.test(ma) ? ma.slice(-5) : null);

async function init() {
  if (db) return;
  const file = path.join(config.dataDir, 'demo.sqlite');
  fs.mkdirSync(config.dataDir, { recursive: true });
  db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = OFF'); // demo: không ép khóa ngoại để tránh vướng thứ tự chèn
  db.function('KHONGDAU', { deterministic: true }, (v) => khongDau(v));
  chaySchema();
  // Đơn kẹt DANG_GUI khi server dừng giữa chừng -> LOI.
  await run(
    "UPDATE don_thuoc SET trang_thai = 'LOI', phan_hoi = ? WHERE trang_thai = 'DANG_GUI'",
    JSON.stringify({ canh_bao: 'Không xác định được kết quả lần gửi trước (máy chủ bị gián đoạn).' }),
  );
}

async function taoCsdl() { return false; } // SQLite tự tạo file
async function dong() { if (db) { db.close(); db = null; } }

module.exports = { maBhytMacDinh, init, taoCsdl, dong, insert, update, tx, one, all, run, ghiLichSu, trungKhoa, like, timTheo, _db: () => db };
