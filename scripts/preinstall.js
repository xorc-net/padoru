const { isWSL, onWindowsMount, projectRoot } = require("./platform");

if (isWSL() && onWindowsMount(projectRoot)) {
  console.error(
    "This checkout is on a Windows drive. Run npm install from Windows so node_modules keeps the Windows Electron and esbuild binaries. WSL npm start uses a separate Linux tool cache."
  );
  process.exit(1);
}
