const fs = require("fs");
const { spawn, spawnSync } = require("child_process");
const path = require("path");
const { projectRoot, isWSL, onWindowsMount, resolveTools } = require("./platform");

function wslpathW(target) {
  const result = spawnSync("wslpath", ["-w", path.resolve(target)], { encoding: "utf8" });
  if (result.status !== 0) return null;
  const converted = String(result.stdout || "").trim();
  return converted || null;
}

function windowsElectronExe() {
  const exe = path.join(projectRoot, "node_modules", "electron", "dist", "electron.exe");
  return fs.existsSync(exe) ? exe : null;
}

function toWindowsArg(arg) {
  if (!arg || arg.startsWith("-") || !arg.startsWith("/")) return arg;
  return wslpathW(arg) || arg;
}

function launchWindowsElectronFromWsl(extra) {
  if (!isWSL() || !onWindowsMount(projectRoot) || !fs.existsSync("/init")) return null;
  const linuxExe = windowsElectronExe();
  const winExe = linuxExe && wslpathW(linuxExe);
  const winRoot = wslpathW(projectRoot);
  if (!winExe || !winRoot) return null;
  return spawn(
    "/init",
    ["/mnt/c/Windows/System32/cmd.exe", "/d", "/c", winExe, winRoot, ...extra.map(toWindowsArg)],
    { cwd: projectRoot, stdio: "inherit" }
  );
}

function wslGuiEnv() {
  const env = { ...process.env };
  if (!isWSL()) return env;
  env.DISPLAY = env.DISPLAY || ":0";
  env.WAYLAND_DISPLAY = env.WAYLAND_DISPLAY || "wayland-0";
  if (!env.XDG_RUNTIME_DIR && fs.existsSync("/mnt/wslg/runtime-dir")) {
    env.XDG_RUNTIME_DIR = "/mnt/wslg/runtime-dir";
  }
  return env;
}

function electronArgs(extra) {
  const args = [];
  if (isWSL()) {
    args.push("--no-sandbox");
    if (fs.existsSync("/mnt/wslg/runtime-dir/wayland-0")) {
      args.push("--ozone-platform=wayland");
    }
  }
  args.push(".");
  return args.concat(extra);
}

const build = spawnSync(process.execPath, [path.join(__dirname, "build-renderer.js")], {
  cwd: projectRoot,
  stdio: "inherit",
});
if (build.status !== 0) process.exit(build.status == null ? 1 : build.status);

const extra = process.argv.slice(2);
let child = launchWindowsElectronFromWsl(extra);
if (!child) {
  const tools = resolveTools();
  const env = wslGuiEnv();
  const args = electronArgs(extra);
  child = tools.electronBin
    ? spawn(tools.electronBin, args, { cwd: projectRoot, stdio: "inherit", env })
    : spawn(process.execPath, [tools.electronCli, ...args], { cwd: projectRoot, stdio: "inherit", env });
}

child.on("exit", (code, signal) => {
  if (signal) process.exit(1);
  process.exit(code == null ? 1 : code);
});
