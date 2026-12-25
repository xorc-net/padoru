const fs = require("fs");
const path = require("path");
const { builtinModules, createRequire } = require("module");

const REQUIRE_RE = /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
const BUILTINS = new Set([
  ...builtinModules,
  ...builtinModules.map((name) => `node:${name}`),
  "electron",
]);

function findResourcesDir(appOutDir) {
  const direct = path.join(appOutDir, "resources");
  if (fs.existsSync(path.join(direct, "app.asar")) || fs.existsSync(direct)) return direct;

  const entries = fs.readdirSync(appOutDir, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory() || !entry.name.endsWith(".app")) continue;
    const macResources = path.join(appOutDir, entry.name, "Contents", "Resources");
    if (fs.existsSync(macResources)) return macResources;
  }
  throw new Error(`Could not find packaged resources in ${appOutDir}`);
}

function walkJs(dir, files = []) {
  if (!fs.existsSync(dir)) return files;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkJs(full, files);
    else if (entry.isFile() && entry.name.endsWith(".js")) files.push(full);
  }
  return files;
}

function isBuiltin(specifier) {
  return BUILTINS.has(specifier) || specifier.startsWith("electron/");
}

function assertResolvable(file) {
  const source = fs.readFileSync(file, "utf8");
  const req = createRequire(file);
  const missing = [];
  for (const match of source.matchAll(REQUIRE_RE)) {
    const specifier = match[1];
    if (isBuiltin(specifier)) continue;
    try {
      req.resolve(specifier);
    } catch (err) {
      missing.push(`${specifier} (${err.message.split("\n")[0]})`);
    }
  }
  if (missing.length) {
    throw new Error(
      `Packaged file cannot resolve modules:\n  ${file}\n  ${missing.join("\n  ")}`
    );
  }
}

exports.default = async function afterPack(context) {
  const resources = findResourcesDir(context.appOutDir);
  const unpacked = path.join(resources, "app.asar.unpacked");
  const worker = path.join(unpacked, "workers", "io-search.bundle.js");

  if (!fs.existsSync(worker)) {
    throw new Error(`Packed app is missing unpacked worker: ${worker}`);
  }

  const unpackedJs = walkJs(unpacked);
  if (!unpackedJs.length) {
    throw new Error(`Packed app has no unpacked JavaScript under ${unpacked}`);
  }
  for (const file of unpackedJs) assertResolvable(file);
};
