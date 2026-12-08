# ChatGPT Glass Themes (Codex)

Add colour palettes, custom image backgrounds and glass effects to the Windows Codex desktop application (`ChatGPT.exe`).

## Installation

1. Install the official Windows x64 Codex desktop application first.
2. Run `ChatGPT-Glass-Themes-Setup-*-win-x64.exe` and select **Install and enable**.
3. If Codex is running, exit it completely, then reopen it using the usual Start menu or taskbar shortcut.
4. Select **Theme** in the window to choose a colour palette or your own background image.

The background helper starts automatically at sign-in using the current user's ordinary permissions. It uses native Windows APIs to locate the package, and its package helpers are precompiled. You do not need to install Node.js or development tools separately.

The source also includes a once-per-minute recovery trigger and limited retries when the main window has not appeared yet. A loaded settings panel does not necessarily mean native glass is working. `watcher-health.json` records recent heartbeats, while `attach-status.json` separately records failures or pending native backdrop changes.

Supported systems: Windows 10 22H2 and Windows 11 x64, build 19045 or later. Builds below 22621 use simulated glass inside the window; background blur does not blur the desktop. Builds 22621 and later retain native glass. The supported official package is `OpenAI.Codex`; other products with an executable named `ChatGPT.exe` require separate compatibility work. Unsupported environments are reported before installation.

The default installation location is `%USERPROFILE%\CodexGlass`. To use another drive, select **Browse…** or enter a dedicated folder on a fixed local NTFS drive, such as `D:\Utilities\CodexGlass`. This folder contains the background helper and startup callback. If another version of the automatic theme helper is installed, uninstall it using its original removal feature first.

Put PNG, JPEG, WebP, or AVIF wallpapers in the `themes` subfolder. In Codex, open **Theme → Image → Local themes gallery**, then preview an image and select **Use this background**. Select **Refresh themes** after changing the folder contents. Animated WebP is supported. The manual **Choose background image…** button is also available.

## Uninstallation

Open Windows **Settings > Apps > Installed apps**, locate **ChatGPT Glass Themes (Codex)** and uninstall it.

Uninstallation stops the background helper, removes this package's startup callback, removes automatic startup at sign-in, and deletes its program files. The `themes` folder stays in place for reuse. Personal theme preferences and the selected background image remain in Codex's browser data.

## Updates and data

The helper dynamically locates the official package and reattaches after version changes. Installation does not depend on a particular official version number or disk location. Future changes to the official startup mechanism or interface may require a theme update.

Each user retains their own original Codex data directory. The installer contains no developer chats, accounts, images, personal preferences, registry backups or runtime logs.

This tool applies themes using local CDP and does not modify the official executable. It is an independent community tool, not an official OpenAI feature. The installer is not code-signed; Windows may report an unknown publisher.

## Runtime and licensing

The package bundles the unmodified official [Node.js 24.21.0 Windows x64 runtime](https://nodejs.org/dist/v24.21.0/). See `runtime/NODE-LICENSE.txt` for its licence and third-party notices.

## Installation diagnostics

In the installation directory, `.runtime-auto/auto.log` contains background helper logs; `startup-trace.jsonl` records the timing of startup phases; `package-hook-status.json` reports callback state; `attach-status.json` distinguishes arguments, CDP, main-window and theme states; and `live-acceptance.json` records actual instances that automatically attach the theme while using the original data directory. Instances already carrying CDP arguments continue waiting for the main window rather than requesting a restart after 20 seconds.

For technical users, the installer supports `--check-only` to check the environment, `--extract-only <empty directory>` to extract the bundled files, and `--stage-only --install-root <empty directory within the user profile>` to test file deployment. The latter two do not enable startup callbacks or automatic startup at sign-in. `--silent` performs an actual installation; use it only in an authorised deployment process.
