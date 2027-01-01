// Sinh/đồng bộ bản DEMO từ bản chính.
// Chạy: node tao-ban-demo.js   (hoặc: npm run dong-bo)
//
// Cách làm: COPY nguyên public/ src/ sql/ từ bản chính sang đây, rồi PHỦ các file
// trong overlay/ lên trên (db.js SQLite, ban-quyen.js tắt khóa, ...). Nhờ vậy mỗi
// lần bản chính nâng cấp, chạy lại script này là bản demo tự giống bản chính,
// mà KHÔNG phải sửa gì trong bản chính.
const fs = require('node:fs');
const path = require('node:path');

const DEMO = __dirname;
const CHINH = path.resolve(DEMO, '..', 'LIENTHONGDONTHUOC');

if (!fs.existsSync(path.join(CHINH, 'src', 'server.js'))) {
  console.error(`Không thấy bản chính ở ${CHINH}. Đặt thư mục demo cạnh thư mục bản chính.`);
  process.exit(1);
}

// 1) Copy code bản chính.
for (const thu_muc of ['public', 'src', 'sql']) {
  const dest = path.join(DEMO, thu_muc);
  fs.rmSync(dest, { recursive: true, force: true });
  fs.cpSync(path.join(CHINH, thu_muc), dest, { recursive: true });
  console.log(`Đã copy ${thu_muc}/ từ bản chính`);
}

// 2) Phủ overlay/ lên trên (ghi đè).
function phu(tuMuc, den) {
  for (const ten of fs.readdirSync(tuMuc)) {
    const src = path.join(tuMuc, ten);
    const dst = path.join(den, ten);
    if (fs.statSync(src).isDirectory()) {
      fs.mkdirSync(dst, { recursive: true });
      phu(src, dst);
    } else {
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(src, dst);
      console.log(`  phủ ${path.relative(DEMO, dst)}`);
    }
  }
}
phu(path.join(DEMO, 'overlay'), DEMO);

// 3) Chèn script demo vào app.html (giữ nguyên app.html bản chính, chỉ thêm 1 dòng).
const appHtml = path.join(DEMO, 'public', 'app.html');
let html = fs.readFileSync(appHtml, 'utf8');
const theScript = '<script type="module" src="/js/demo-ky.js"></script>';
if (!html.includes('demo-ky.js')) {
  html = html.replace('</body>', `${theScript}\n</body>`);
  fs.writeFileSync(appHtml, html);
  console.log('  chèn demo-ky.js vào app.html');
}

console.log('\nXong. Bản demo đã đồng bộ với bản chính.');
console.log('Chạy:  npm install  &&  npm start   (mở http://localhost:3000)');
