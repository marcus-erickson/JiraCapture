# Jira Quick Capture

File a bug while testing a product or capture a customer request during a call. Send a note, set a priority and attach annotated screenshots to a Jira Cloud ticket. Open the new ticket in your preferred Chrome profile or copy its URL from **Recently created**.

[Project page](https://marcus-erickson.github.io/JiraCapture/) · [Download the Mac preview](https://github.com/marcus-erickson/JiraCapture/releases/tag/mac-v0.3.0-preview.1) · [Install on Windows](#download-and-run) · [Build on Windows](#build-on-windows) · [Build and install on Mac](#build-and-install-on-mac)

| Version | Availability |
| --- | --- |
| [0.2.0 preview](https://github.com/marcus-erickson/JiraCapture/releases/tag/v0.2.0) | Portable Windows 11 x64 ZIP. Includes screenshot editing and Jira submission. |
| 0.3.0 in development | Windows area selector, video with optional narration, Clear and a wait cursor while saving. These changes are not in the preview ZIP. |
| [0.3.0 Mac preview 1](https://github.com/marcus-erickson/JiraCapture/releases/tag/mac-v0.3.0-preview.1) | Universal DMG for Apple Silicon and Intel, macOS 13+. Locally signed and **not notarized by Apple**. |

## Download and run

1. Open the [Windows preview](https://github.com/marcus-erickson/JiraCapture/releases/tag/v0.2.0). Download the Windows x64 ZIP and its matching `.sha256` file.
2. In PowerShell, run `Get-FileHash .\JiraQuickCapture-0.2.0-windows-x64.zip -Algorithm SHA256` in the download folder. Compare the result with the matching checksum.
3. Extract the entire ZIP into a permanent folder. Open **JiraQuickCapture.exe**. Create a shortcut if you like. Closing the window keeps the app in the tray. Right-click the tray icon and select **Quit** before replacing the files.

Target platform is Windows 11 x64 with [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) and Windows Snipping Tool. You can also paste an image. The executable is unsigned. Windows may display an unknown publisher or SmartScreen warning. Verify the source and checksum and follow your organization’s software policy. The ZIP needs no development tools. Linux is unsupported.

## Connect Jira Cloud

This preview uses a new application identifier. If upgrading from an earlier local build, quit the old tray app and enter your settings again.

In **Settings**, enter the site name from `your-team.atlassian.net`, your Atlassian email, and an [Atlassian API token](https://support.atlassian.com/atlassian-account/docs/manage-api-tokens-for-your-atlassian-account/) created using **Create API token** without scopes. Use your own account. Scoped tokens require a different API route. Enter the project key and the exact issue type names for bugs and requests, for example Bug and Story. Choose a Chrome profile or keep the system browser. Save and check that your recent issues load.

Your account needs project access and permission to create issues and add attachments. Projects with extra required fields may reject creation. Jira Data Center and custom domains are unsupported.

## Quick demonstration

1. Click the tray icon or press **Ctrl+Shift+J**. Choose **Bug**. Type “Export drops the last row” as the title and describe the missing row. Without a title, the first line of your note becomes the summary.
2. Choose **Capture area** and drag over the part you want to show, or paste a screenshot. The Windows preview uses Snipping Tool. Click the thumbnail to add arrows, boxes, lines or text, crop, undo or revert. Click **Done** to keep the edits.
3. To use the image outside Jira, select **Copy image** in the editor or press **⌘ C** on Mac or **Ctrl+C** on Windows. This copies the full-resolution image with the current crop and markup. **Done** keeps the edits in your draft. **Cancel** discards the edits without changing the clipboard.
4. Choose priority or leave Jira’s default. **Save** or **Ctrl+Enter** creates a real issue. **Save and Go** also opens it. To share the link, use **Copy URL** beside a recent ticket.
5. For a customer request, choose **Feature request** and type just the note. Screenshots are optional.

If uploads fail after creation, retry the remaining attachments on the existing ticket. After a timeout check Jira before retrying. A request may already have succeeded. Drafts and pending uploads are lost on quit.

## Windows 0.3.0 in development

These instructions apply to the development build with **Record video**. The public preview and its source tag do not include these controls.

- For a screenshot or video, move the app to the target display and drag when prompted. Press **Esc** before or during the drag to return to your draft. Shift-click **Capture area** for Windows Snipping Tool across displays.
- **Clear** immediately removes the title, note, priority and attachments. After a partial upload, **Discard uploads** leaves the Jira ticket in place.
- A play icon distinguishes videos from still images. The wait cursor indicates that a save is underway.

### Record a short video

Move Quick Capture to the display you want to record. Click **Record video** and drag across the area to keep. Use the grip to move the floating toolbar. Choose 30, 60 or 120 seconds, turn **Mic on** for narration if desired, then click **Record**. Recording starts after three seconds. **Pause** stops the timer and **Resume** continues. Click **Stop** or let the timer finish. Preview the MP4 and choose **Discard** or **Attach video**. You can include screenshots on the same ticket.

Settings → Recording controls the initial time limit and whether to use your system microphone. The defaults are 60 seconds and microphone off. System audio is excluded. Recording requires MP4 encoding in WebView2 and targets 15 frames per second at up to 1920 × 1080. Protected content may appear blank. Review the full clip, including notifications and narration, before saving. Windows recordings stay in memory until removed, uploaded or the app quits. The Mac capture utility uses a temporary file which the app removes after reading. Jira attachment limits apply.

## Privacy

The app contacts the configured Atlassian Cloud site for project priorities, recent tickets, submissions and uploads. There is no analytics service. The token uses Windows Credential Manager or macOS Keychain. Site, email, project, issue types and Chrome profile folder persist in the current user’s local WebView storage. Deleting the ZIP does not clear these settings. The profile menu reads local Chrome profile names and account labels. Opening links uses your browser.

The editor retains originals in memory while editing. Only the saved PNG is uploaded. The Windows Snipping Tool flow waits up to 45 seconds for a new clipboard image. Windows clipboard history, sync and Snipping Tool may keep additional copies. See [Security](SECURITY.md).

## Build on Windows

Use Windows 11 x64. Install Git, PowerShell 7.4 or later and the [Tauri Windows prerequisites](https://v2.tauri.app/start/prerequisites/). In Visual Studio Build Tools select **Desktop development with C++** with MSVC and the Windows SDK. Install WebView2 and [Rust](https://rustup.rs/) with the stable x64 MSVC toolchain. Reopen PowerShell and check that `rustc -vV` shows `x86_64-pc-windows-msvc` as the host.

Run these commands in PowerShell 7 to reproduce the preview. Omit `--branch v0.2.0` to build the current public branch instead. Neither platform requires Node.js to build the app.

```powershell
git clone --branch v0.2.0 https://github.com/marcus-erickson/JiraCapture.git
Set-Location JiraCapture
./scripts/package.ps1
Invoke-Item ./dist
```

The script runs Rust tests, builds the executable and writes a ZIP and SHA-256 file. Extract the ZIP and run **JiraQuickCapture.exe** as described [above](#download-and-run). For development, run `cargo run --locked` from the repository and quit from the tray before rebuilding.

## Build and install on Mac

For the prebuilt app, download the [unnotarized DMG and checksum](https://github.com/marcus-erickson/JiraCapture/releases/tag/mac-v0.3.0-preview.1). Review the [Mac setup guide](https://marcus-erickson.github.io/JiraCapture/mac.html) and your organization’s software policy. Drag Jira Quick Capture into Applications, eject the disk and open it from Applications.

To build from source, follow the steps below.

1. In Terminal run `xcode-select --install` and finish the installer if prompted. Follow the [Tauri macOS prerequisites](https://v2.tauri.app/start/prerequisites/) to install stable Rust with rustup. Reopen Terminal and check `cargo --version`.
2. Build the latest source from `main` with the [Tauri 2 CLI](https://v2.tauri.app/reference/cli/). For the older preview source, add `--branch v0.2.0` after `git clone`.

```sh
git clone https://github.com/marcus-erickson/JiraCapture.git
cd JiraCapture
cargo install tauri-cli --version '^2' --locked
cargo test --locked
./scripts/mac/create-identity.sh  # once per checkout for local signing
cargo tauri build --bundles app
open target/release/bundle/macos
```

The setup script creates or reuses a self-signed **Jira Quick Capture Local** identity in your default user keychain and writes a Git-ignored `tauri.macos.conf.json`. Keep the keychain identity and use `cargo tauri build --bundles app` for subsequent builds. A new checkout can reuse the same key by running the setup script again. Skip this setup if you already use your own signing identity. Without a configured identity, ad-hoc builds can require fresh screen capture approval whenever the binary changes.

3. In Finder, drag **Jira Quick Capture.app** into **Applications** and open it. This local build has no Developer ID signature or notarization. Follow your Mac’s security policy.
4. [Connect Jira Cloud](#connect-jira-cloud). Click **Capture area** and allow screen recording if prompted. In **System Settings → Privacy & Security → Screen & System Audio Recording** (called **Screen Recording** on older versions), enable the app and quit and reopen it if requested. On Mac, **Capture area** adds the selection as a thumbnail and opens markup automatically. **Done** keeps edits, **Cancel** retains the original, and **Copy image** works independently. Use the description toolbar for emphasis, lists and links. Press **⌘ Shift J** to bring the running app forward. **Record video** uses the system selector for a silent MOV clip of up to 60 seconds. Review it and choose **Attach video**. You can also paste a screenshot or use **Attach file** for images, MOV or MP4 clips. When switching signing identities, preserve your draft and quit from the menu bar. If the old approval persists, remove the old entry in screen recording settings and add the installed app from Applications again.
5. To check setup without filing a real issue, confirm that recent tickets load and that clicking a screenshot thumbnail opens the editor. Quit from the menu bar before replacing the app.

### Package the universal Mac preview

On a Mac with the tools above, Node.js 20+ and Python 3.9+, run the following from the repository root. The script signs the app with `APPLE_SIGNING_IDENTITY`, the local Tauri signing configuration, or an ad-hoc signature if neither is set. It creates an unnotarized DMG and SHA-256 file in `dist/`, then mounts the DMG read-only to verify its contents.

```sh
rustup target add aarch64-apple-darwin x86_64-apple-darwin
python3 -m venv .tools/dmg-env
.tools/dmg-env/bin/python -m pip install dmgbuild==1.6.5
./scripts/package-mac.sh
```

## License and support

[MIT License](LICENSE). Provided as is, without warranty or guaranteed support, updates or maintenance. Keep the license and [third-party notices](THIRD_PARTY_NOTICES.md) with redistributed copies. This independent project is not affiliated with or endorsed by Atlassian.
