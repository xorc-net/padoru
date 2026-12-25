const { spawnSync } = require("child_process");
const { projectRoot, resolveTools } = require("./platform");

const tools = resolveTools();

function build(entry, outfile) {
  return spawnSync(
    tools.esbuildExec,
    [
      ...tools.esbuildLeadArgs,
      entry,
      "--bundle",
      `--outfile=${outfile}`,
      "--format=iife",
      "--platform=browser",
    ],
    { cwd: projectRoot, stdio: "inherit" }
  );
}

const app = build("renderer/js/app.js", "renderer/js/bundle.js");
if (app.status !== 0) process.exit(app.status == null ? 1 : app.status);
const dialog = build("renderer/js/dialog-app.js", "renderer/js/dialog-bundle.js");
if (dialog.status !== 0) process.exit(dialog.status == null ? 1 : dialog.status);

const worker = spawnSync(
  tools.esbuildExec,
  [
    ...tools.esbuildLeadArgs,
    "workers/io-search.js",
    "--bundle",
    "--outfile=workers/io-search.bundle.js",
    "--format=cjs",
    "--platform=node",
  ],
  { cwd: projectRoot, stdio: "inherit" }
);
process.exit(worker.status == null ? 1 : worker.status);
