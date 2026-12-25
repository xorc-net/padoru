const fs = require("fs");
const path = require("path");

exports.default = async function beforePack() {
  const bundle = path.join(__dirname, "..", "workers", "io-search.bundle.js");
  if (!fs.existsSync(bundle)) {
    throw new Error("Missing workers/io-search.bundle.js. Run npm run build:renderer before packaging.");
  }
  const source = fs.readFileSync(bundle, "utf8");
  if (/\brequire\s*\(\s*['"]iconv-lite['"]\s*\)/.test(source)) {
    throw new Error("workers/io-search.bundle.js still requires iconv-lite. The worker must be bundled before packaging.");
  }
};
