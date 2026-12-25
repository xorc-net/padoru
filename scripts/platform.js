const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const projectRoot = path.join(__dirname, "..");

function isWSL() {
  if (process.platform !== "linux") return false;
  try {
    return /microsoft|wsl/i.test(fs.readFileSync("/proc/version", "utf8"));
  } catch {
    return false;
  }
}

function onWindowsMount(dir) {
  return path.resolve(dir || projectRoot).startsWith("/mnt/");
}

function canExecute(filePath) {
  try {
    fs.accessSync(filePath, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function readProjectPackage() {
  return JSON.parse(fs.readFileSync(path.join(projectRoot, "package.json"), "utf8"));
}

function pinnedVersion(range) {
  return String(range || "").replace(/^[^\d]*/, "");
}

function wslToolsRoot() {
  return path.join(os.homedir(), ".cache", "padoru", "wsl-tools");
}

function localElectronBin() {
  const unixBin = path.join(projectRoot, "node_modules", "electron", "dist", "electron");
  if (canExecute(unixBin)) return unixBin;
  return null;
}

function isNativeBinary(filePath) {
  try {
    const fd = fs.openSync(filePath, "r");
    const buf = Buffer.alloc(4);
    fs.readSync(fd, buf, 0, 4, 0);
    fs.closeSync(fd);
    return buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46 || buf[0] === 0x4d && buf[1] === 0x5a;
  } catch {
    return false;
  }
}

function esbuildLaunch(esbuildPath) {
  if (isNativeBinary(esbuildPath) && canExecute(esbuildPath)) {
    return { esbuildExec: esbuildPath, esbuildLeadArgs: [] };
  }
  return { esbuildExec: process.execPath, esbuildLeadArgs: [esbuildPath] };
}

function ensureWslTools() {
  const root = wslToolsRoot();
  const pkg = readProjectPackage();
  const electronVer = pinnedVersion(pkg.devDependencies && pkg.devDependencies.electron);
  const esbuildVer = pinnedVersion(pkg.devDependencies && pkg.devDependencies.esbuild);
  const markerPath = path.join(root, "padoru-wsl-tools.json");
  const electronBin = path.join(root, "node_modules", "electron", "dist", "electron");
  const esbuildJs = path.join(root, "node_modules", "esbuild", "bin", "esbuild");
  const esbuildBin = path.join(root, "node_modules", "@esbuild", "linux-x64", "bin", "esbuild");

  let needInstall = true;
  try {
    const marker = JSON.parse(fs.readFileSync(markerPath, "utf8"));
    needInstall =
      marker.electron !== electronVer ||
      marker.esbuild !== esbuildVer ||
      !canExecute(electronBin) ||
      !canExecute(esbuildBin) ||
      !fs.existsSync(esbuildJs);
  } catch {
    needInstall = true;
  }

  if (needInstall) {
    fs.mkdirSync(root, { recursive: true });
    fs.writeFileSync(
      path.join(root, "package.json"),
      JSON.stringify({ name: "padoru-wsl-tools", private: true, version: "1.0.0" }, null, 2)
    );
    const result = spawnSync(
      "npm",
      ["install", "--no-fund", "--no-audit", `electron@${electronVer}`, `esbuild@${esbuildVer}`],
      { cwd: root, stdio: "inherit", env: process.env }
    );
    if (result.status !== 0) process.exit(result.status || 1);
    fs.writeFileSync(markerPath, JSON.stringify({ electron: electronVer, esbuild: esbuildVer }, null, 2));
  }

  return { root, electronBin, ...esbuildLaunch(esbuildJs) };
}

function resolveTools() {
  if (isWSL() && onWindowsMount(projectRoot) && !localElectronBin()) {
    return ensureWslTools();
  }
  const electronCli = path.join(projectRoot, "node_modules", "electron", "cli.js");
  const esbuildPath = path.join(projectRoot, "node_modules", "esbuild", "bin", "esbuild");
  return {
    root: projectRoot,
    electronCli,
    electronBin: localElectronBin(),
    ...esbuildLaunch(esbuildPath),
  };
}

module.exports = {
  projectRoot,
  isWSL,
  onWindowsMount,
  resolveTools,
};
