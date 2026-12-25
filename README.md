# Padoru

Padoru is a Windows 7 Notepad-style text editor for Windows, Linux, and macOS. Current version: **1.1**.

## Download

Get the latest packages from the [Padoru releases page](https://github.com/xorc-net/padoru/releases).

## Requirements

To run a packaged build, use the installer or package for your operating system from [Releases](https://github.com/xorc-net/padoru/releases).

To run or build from source, install [Node.js](https://nodejs.org/) 18 or later and npm.

## Run from source

From the project folder:

```bash
npm install
npm start
```

`npm start` builds the renderer and launches the app.

## Features

- Classic Notepad menus: File, Edit, Format, Config, and Help
- Word wrap, status bar, dark mode, current-line highlight, and symbol highlight
- **New** / Ctrl+N opens a new window by default; change this in **Config → Settings...**
- **Config → Settings...** can also turn on Remote Sync automatically for each new document
- Large files (about 8 MB and up) open in Large File Mode
- Optional Remote Sync with a GitHub personal access token (`gist` scope)
  - **File → Set up Remote Sync...**
  - **File → Open from Remote...**
  - **Config → Remote Sync** turns sync on or off for the current document
  - Sync runs in the background on save and does not block editing

## Windows

### Install

1. Open the [releases page](https://github.com/xorc-net/padoru/releases).
2. Download `Padoru.Setup.1.1.0.exe` to install Padoru. The installer lets you choose the install folder and creates a Start menu shortcut named Padoru.
3. To run without installing, download `Padoru.Portable.1.1.0.exe`.

After setup, launch Padoru from the Start menu.

### Uninstall

Use Windows Settings → Apps → Installed apps, then uninstall Padoru.

## Linux

The Linux package is the Flatpak `Padoru-1.1.0-x86_64.flatpak`.

### Flatpak

Install the package:

```bash
flatpak install --user ./Padoru-1.1.0-x86_64.flatpak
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

Build the DMG on a Mac with `npm run dist:mac`. The package name is `Padoru-1.1.0.dmg`.

### Install

1. Open `Padoru-1.1.0.dmg`.
2. Drag Padoru into the Applications folder.
3. Open Padoru from Applications.

This build is unsigned. The first time you open it, macOS Gatekeeper may block the app. Right-click Padoru, choose Open, then confirm Open.

### Uninstall

Drag Padoru from Applications to the Trash.

## Build from source

These commands are for packaging a local build. Published packages are on the [releases page](https://github.com/xorc-net/padoru/releases).

| OS | Command |
| --- | --- |
| Windows | `npm run dist` |
| Linux | `npm run dist:linux` |
| macOS | `npm run dist:mac` |

Windows packaging writes `Padoru Setup 1.1.0.exe` and `Padoru Portable 1.1.0.exe`. Linux packaging writes an AppImage and `Padoru-1.1.0-x86_64.flatpak`. macOS packaging writes `Padoru-1.1.0.dmg`.

Build each package on the matching operating system. A Mac is required to produce the DMG. Flatpak packaging requires `flatpak` and `flatpak-builder`.

### AppImage

If you built an AppImage locally:

1. Make it executable:

   ```bash
   chmod +x Padoru-1.1.0.AppImage
   ```

2. Run it:

   ```bash
   ./Padoru-1.1.0.AppImage
   ```

If the AppImage does not start because FUSE is unavailable, run:

```bash
./Padoru-1.1.0.AppImage --appimage-extract-and-run
```
