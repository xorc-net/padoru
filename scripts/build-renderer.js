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
process.exit(dialog.status == null ? 1 : dialog.status);
