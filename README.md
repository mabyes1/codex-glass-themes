# Codex Glass Themes

**Soft glass. Your colors. A whole ocean of ideas.**

[English](README.md) · [繁體中文](README.zh-TW.md) · [Download v7.1.0 EXE](https://github.com/mabyes1/codex-glass-themes/releases/download/v7.1.0/ChatGPT-Glass-Themes-Setup-7.1.0-win-x64.exe) · [Build from source](packaging/README.md)

Make the Windows Codex app feel like your workspace. Choose clear glass, a favorite image, a quiet aquarium, or the Milky Way. Keep text readable, save your preferences, and launch Codex from its usual icon.

## v7.1.0 · Play with Astra

Right-click Astra above the composer or hover over her and click the gamepad to play while Codex works.

- **Orbital Slingshot** — Pull back to aim and release to launch Astra. Click once in midair for an extra dash across each of eight courses.
- **Star Chase** — Drag the star out of reach of Astra’s claws. The menu keeps your longest escape time.

Pet her, toss her in the air, offer bubble tea or cake, or let her breathe fire. Astra replies with kaomoji. Course progress, personal bests and seven trophies stay on your device.

[Download the offline playground](https://github.com/mabyes1/codex-glass-themes/releases/download/v7.1.0/Astra-Playground.html) and open it in a browser. The playground saves progress separately from the desktop app.

## v7.0.3 · Windows installer fix

A missing closing brace in the PowerShell startup script prevented the bundled watcher from loading in v7.0.1 and v7.0.2. If installation failed, retry with the latest EXE above. The in-app renderer update cannot replace the Windows startup script.

## v7.0.2 · Controls below the composer

The 5-hour and weekly quotas and reset credits now sit on the left, with accounts and themes on the right. The bar follows the input width, leaving room for the conversation title and Codex update button. The theme panel opens upward when there is space.

Choose **佈景 → 檢查更新** for renderer updates or wait for the automatic six-hour check.

## v7.0.1 · Astra Companion, silver shoals and planetary rings

[![Astra in the offline playground with simulated activity](docs/images/astra-preview.png)](https://github.com/mabyes1/codex-glass-themes/releases/download/v7.0.1/Astra-Companion.mp4)

[Watch the 27-second demo](https://github.com/mabyes1/codex-glass-themes/releases/download/v7.0.1/Astra-Companion.mp4) · [Download the Astra playground](https://github.com/mabyes1/codex-glass-themes/releases/download/v7.0.1/Astra-Playground.html) · [Download the aquarium](https://github.com/mabyes1/codex-glass-themes/releases/download/v7.0.1/Silver-Shoal.html)

Pet Astra above the composer or drag and release her. She jumps when a command succeeds and flips her laptop after repeated failures. A slider beside the model picker lets you change reasoning effort by dragging, clicking, scrolling or using arrow keys. The choices follow your model. The native picker stays available in narrow windows.

![Blue fish and a whale shark in front of a silver shoal](docs/images/silver-shoal.jpg)

- **Aquarium** now features blue schools with occasional colorful reef fish. A separate school of 544 silver sardines gathers, spirals and stretches into a ribbon. Toggle it independently of the fish count.
- **Cosmos** adds a ringed planet, orbiting moons and meteor showers driven by local token usage. Previews leave your totals unchanged.
- **Window switching** keeps the last frame visible while the app resumes. Aquarium animation slows to 6 FPS when unfocused and stops when hidden.
- **Updates and data** have separate controls for Astra, the slider and automatic updates. The companion receives action categories and usage metadata from local sessions. By default, the helper checks GitHub Releases at startup and every six hours. It verifies the renderer package against the release manifest’s SHA-256 and attempts a rollback if mounting fails. This covers UI scripts, styles and character artwork. Scene engines, account features and Windows helpers ship with full installers.

Both HTML demos run offline without changing Codex. To upgrade from v2.x, uninstall the old theme first, then run the new EXE.

![Codex running the deep-sea aquarium, with a demo document and the real theme controls](docs/images/aquarium.png)

*The actual Windows Codex app, showing a [demo document](docs/demo.md). Four ocean scenes, adjustable fish density, and a pause control live in the theme panel.*


## v2.1.0 · Accounts and quota cards

Open **帳號** next to **佈景** in Codex. Save the current login and add another account through the official ChatGPT sign-in. Choose a saved account to restart Codex from its original Windows entry. Account cards show remaining 5-hour and weekly quotas, available reset credits, and the last refresh time. Each card can refresh separately. Saved credentials are encrypted by Windows for the current user. Account switching supports file-based ChatGPT sign-ins on Windows.

The login watcher starts in the background without opening a command window.

## v2.0.1: Prevent runaway background helpers

A very large session could delay startup long enough for the watcher to repeatedly launch new helpers. This update claims a single-instance lock and registers the PID before initialization, remembers helpers still starting, and saves a separate token-reading checkpoint for each session. Uncached history reads only its last 256 KiB; all sessions share a 2 MiB read budget per poll.

**Existing v2.0.0 installation:** [Download the repair ZIP](https://github.com/mabyes1/codex-glass-themes/releases/download/v2.0.1/glass-theme-helper-repair-2.0.1.zip), extract it, and run `Repair.cmd` using the Windows account that installed the theme. It backs up changed files and removes only that installation's duplicate helpers, keeping Codex, preferences, and wallpaper in place. [Release notes and custom paths](docs/releases/v2.0.1.md).

## v2.0.0: Feed the fish with your tokens

[![Four-panel recording of Astra, Sol, Terra and Luna feeding reactions](docs/images/token-aquarium-v2.png)](https://github.com/mabyes1/codex-glass-themes/releases/download/v2.0.0/codex-glass-themes-v2.0.0-four-feeds.mp4)

**[Watch / download the 33-second demo](https://github.com/mabyes1/codex-glass-themes/releases/download/v2.0.0/codex-glass-themes-v2.0.0-four-feeds.mp4)** · [Release notes](docs/releases/v2.0.0.md)

- **Token feeding:** new usage written by local Codex sessions becomes engraved token chips, at 10,000 tokens per pellet with separate balances per model family. Astra 🥹💖✨, Sol 😋💕, Terra 😑💭, and Luna 🤢🤮. Luna briefly turns fish green and makes them spit out green crumbs.
- **Competition:** up to three nearby fish chase one pellet. The first mouth to begin a suction strike wins; the others coast past the empty spot, pause, show 🥺💨, and swim away. Arowanas turn more slowly and can miss.
- **Manual tasting:** choose any of the four foods in Theme → Aquarium. Six test pellets, with no change to token accounting.
- **Quota shortcuts:** see remaining five-hour and weekly percentages, reset times on hover, and available reset credits. Open native usage details or the native reset confirmation; no credit is redeemed automatically.
- **Less repeated work:** skip unchanged session contents and unrelated tool output; reuse small emoji/token textures and select only the nearest three contenders. Fish density, the 24 FPS cap, and all feeding effects remain available.

The recording uses an isolated test scene and manual food, without conversations, account data or model calls. Token totals start when the helper starts and reset on helper restart; account quota percentages are a separate measurement. [Counting and feeding details](docs/token-feeding.md).

## Make it yours

| Mode | What it brings |
| --- | --- |
| **Clear** | A neutral glass workspace with adjustable background strength. |
| **Colors** | Six palettes, from warm cream and matcha to deep blue and lilac, plus three editable colors. |
| **Image** | Your own PNG, JPEG, WebP, or AVIF wallpaper, stored locally; up to 12 MB per image. |
| **Aquarium** | Four deep-sea scenes, sixteen fish species, 14–90 swimming slots, bubbles, and a pause switch. |
| **Cosmos** | A ringed planet or the Milky Way, with usage-driven meteor showers. |

### Warm mornings or late-night galaxies

![The real color controls in Codex, showing six palettes and the warm cream preset](docs/images/colors.png)

*Six starting points, your own finishing touches. Background strength and reading surfaces are separate controls.*

![The real Cosmos controls over the animated Milky Way background](docs/images/cosmos.png)

*Cosmos has its own night-strength and pause settings. Conversation content is hidden in these two controls screenshots for privacy; the background and panel are captured from the running app. [Screenshot notes](docs/images/README.md).*

Animations pause when you change modes, hide the window, pause them manually, or enable reduced motion. Aquarium rendering is capped at 24 FPS; Cosmos at 18 FPS. The aquarium is a fantasy scene mixing freshwater and marine animals. Its environment and fish artwork are AI-generated; the [art prompts](docs/art/) are included.

## Get started

You need the official **Windows x64 Codex package, `OpenAI.Codex`**, installed for the account that will use the theme.

| Version | Windows support |
| --- | --- |
| **v7.1.0 / latest source** | Windows 10 22H2 / Windows 11, build 19045+. Builds below 22621 use an opaque renderer with simulated glass. |
| **Older v1.2.0 installer** | Windows 11 x64, build 22621+. This older installer does not contain the Windows 10 fallback. |

Windows 11 build 22621+ uses native background effects. On older supported builds, the compatibility mode softens the theme inside the window; it does not blur the desktop. ARM64 is not supported by this installer.

1. [Download the v7.1.0 installer](https://github.com/mabyes1/codex-glass-themes/releases/download/v7.1.0/ChatGPT-Glass-Themes-Setup-7.1.0-win-x64.exe), or [build from source](packaging/README.md).
2. Run the installer under your normal Windows account. Click **「安裝並啟用」** — Install and enable. The default folder is `%USERPROFILE%\CodexGlass`.
3. If Codex was already running during installation, finish your work and **fully quit it once**, then reopen it from its usual Start menu or taskbar icon.
4. Click **「佈景」** — Theme — below the composer. Choose a mode and make it yours.

The installer includes Node.js; end users do not need developer tools. It runs without administrator elevation and is currently unsigned, so Windows may show an unknown-publisher warning. Keep the installation folder in place while using the theme.

For the v2.0.0 → v2.0.1 helper fix, use the repair ZIP above. Already using another version or a development helper? Remove it with its own uninstaller or restore script first. The installer reports conflicting startup/debugger settings instead of overwriting another installation.

## A few useful controls

- **Keep text and buttons opaque:** adjust the background without fading the foreground. Turning this off enables whole-window opacity, including text.
- **Reading comfort:** adds coverage behind content, cards, and the composer.
- **Restore original appearance:** removes the current theme immediately while leaving the helper installed.

Preferences stay in the existing Codex browser profile. Wallpaper data stays in local IndexedDB. This project does not provide a hosted wallpaper service or upload your chosen image.

## Updates and removal

The helper discovers the installed Codex package and checks for updates every five seconds. New source builds start the helper at sign-in and include a one-minute recovery trigger if it exits. A process that started before the callback was ready may still need one full close/reopen; that diagnosis should be based on missing CDP arguments, not a slow-loading window.

The v2.0.1 repair ZIP updates an existing v2.0.0 installation in place. Other full theme-tool updates currently use **uninstall, then reinstall**. Open **Settings → Apps → Installed apps → ChatGPT Glass Themes（Codex） → Uninstall**, then install the newer build. Saved preferences and wallpaper remain in Codex's profile. Uninstall before moving or deleting the installation folder.

## If the theme is missing

The latest source retries a temporarily missing native window and can retry again when the window becomes active. Check the actual state before restarting Codex:

| Diagnostic file in `.runtime-auto/` | What to look for |
| --- | --- |
| `watcher-health.json` | A recent timestamp and a live helper PID. An old `armed` file alone does not prove the helper is running. |
| `attach-status.json` | Whether it is waiting for CDP, the main page, the theme, or the native background; native failures are recorded separately. |
| `host-error.log` | The failed native command and retry messages. |
| `startup-trace.jsonl` | Which startup phase took time. |

If the running process really lacks its CDP startup argument, wait until the helper is armed, finish your work, fully quit, and reopen. Reinstalling or restarting repeatedly will not explain a failed native request. [Startup investigation and verification](docs/startup-recovery.md).

When [reporting a bug](https://github.com/mabyes1/codex-glass-themes/issues), include the Windows build, Codex version, source/release version, and the relevant error. Review logs before sharing them; they can contain local paths and process details.

## What is verified

v2.0.0 passes **37 Node tests**, **42 Chromium checks** under both appearance policies, and **13 isolated installer checks**. The real Codex renderer was checked for automatic token feeding, manual tasting, food competition, disappointed losers, and Luna vomiting. See the [v2.0.0 release notes](docs/releases/v2.0.0.md) and earlier [startup verification](docs/startup-recovery.md#verification).

The installer checks cover extraction/deployment, native helper and package paths, conflict protection and removal. Full sign-out/sign-in, normal cold-launch and install/start/remove on another clean Windows 10/11 computer remain unverified. Chromium checks use a stubbed native bridge; they do not replace Windows DWM acceptance.

## Under the glass

This is an independent community project, unaffiliated with OpenAI. It targets `ChatGPT.exe` inside the official `OpenAI.Codex` package; another app with the same executable name is not supported.

A current-user helper uses Windows package-debug callbacks to add a loopback CDP argument on fresh activation. The theme host styles the main renderer and applies the native window effect when supported. Official package files are not patched. Package debugging changes Windows suspend/resume/termination behavior while enabled; [Microsoft documents that behavior](https://learn.microsoft.com/en-us/windows/win32/api/shobjidl_core/nf-shobjidl_core-ipackagedebugsettings-enabledebugging).

Source layout, build commands, rollback boundaries, and the bundled Node.js license are covered in **[Building and testing](packaging/README.md)**.
