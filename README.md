# Padoru

Padoru is a Windows 7 Notepad-style text editor for Windows, Linux, and macOS.

## Requirements

To run a packaged build, use the installer or package for your operating system.

To run or build from source, install [Node.js](https://nodejs.org/) 18 or later and npm.

## Run from source

From the project folder:

```bash
npm install
npm start
```

`npm start` builds the renderer and launches the app.

## Windows

### Install

1. Build the Windows packages on a Windows machine, or use packages that were already built:

   ```bat
   npm install
   npm run dist
   ```

2. Open the `dist` folder.
3. Run `Padoru Setup 1.0.0.exe` to install Padoru. The installer lets you choose the install folder and creates a Start menu shortcut named Padoru.
4. To run without installing, open `Padoru 1.0.0.exe`.

After setup, launch Padoru from the Start menu.

### Uninstall

Use Windows Settings → Apps → Installed apps, then uninstall Padoru.

## Linux

Build Linux packages on a Linux machine. `npm run dist:linux` creates both an AppImage and a Flatpak.

```bash
npm install
npm run dist:linux
```

The packages are written to `dist`.

### AppImage

1. Make the AppImage executable:

   ```bash
   chmod +x dist/Padoru-1.0.0.AppImage
   ```

2. Run it:

   ```bash
   ./dist/Padoru-1.0.0.AppImage
   ```

If the AppImage does not start because FUSE is unavailable, run:

```bash
./dist/Padoru-1.0.0.AppImage --appimage-extract-and-run
```

You can copy the AppImage to a folder on your `PATH` if you want to launch it from anywhere.

### Flatpak

Flatpak builds need `flatpak` and `flatpak-builder` installed on the Linux machine.

Install the built package:

```bash
flatpak install --user dist/Padoru-1.0.0-x86_64.flatpak
```

If Flatpak asks for a runtime, install it from Flathub when prompted.

Launch Padoru:

```bash
flatpak run com.padoru.app
```

The Flatpak is allowed to read and write files in your home folder so Open and Save can reach your documents.

Uninstall:

```bash
flatpak uninstall com.padoru.app
```

## macOS

Build the DMG on a Mac:

```bash
npm install
npm run dist:mac
```

### Install

1. Open `dist/Padoru-1.0.0.dmg`.
2. Drag Padoru into the Applications folder.
3. Open Padoru from Applications.

This build is unsigned. The first time you open it, macOS Gatekeeper may block the app. Right-click Padoru, choose Open, then confirm Open.

### Uninstall

Drag Padoru from Applications to the Trash.

## Build notes

| OS | Command | Output |
| --- | --- | --- |
| Windows | `npm run dist` | `Padoru Setup 1.0.0.exe`, `Padoru 1.0.0.exe` |
| Linux | `npm run dist:linux` | `Padoru-1.0.0.AppImage`, `Padoru-1.0.0-x86_64.flatpak` |
| macOS | `npm run dist:mac` | `Padoru-1.0.0.dmg` |

Build each package on the matching operating system. A Mac is required to produce the DMG. Flatpak packaging requires `flatpak` and `flatpak-builder`.
