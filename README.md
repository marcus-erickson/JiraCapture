# Jira Quick Capture

File a bug while testing a product or capture a customer request during a call. This small Windows tray app sends a note and optional annotated screenshots to your Jira Cloud project.

## Download and run

1. Open [JiraCapture releases](https://github.com/marcus-erickson/JiraCapture/releases). Download the Windows x64 ZIP and its matching `.sha256` file.
2. In PowerShell, run `Get-FileHash .\JiraQuickCapture-*.zip -Algorithm SHA256` in the download folder. Compare the result with the matching checksum.
3. Extract the entire ZIP into a permanent folder. Open **JiraQuickCapture.exe**. Create a shortcut if you like. Closing the window keeps the app in the tray. Right-click the tray icon and select **Quit** before replacing the files.

Target platform is Windows 11 x64 with [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) and Windows Snipping Tool. You can also paste an image. The executable is unsigned. Windows may display an unknown publisher or SmartScreen warning. Verify the source and checksum and follow your organization’s software policy. The ZIP needs no development tools. macOS code is experimental and has no tested release. Linux is unsupported.

## Connect Jira Cloud

This preview uses a new application identifier. If upgrading from an earlier local build, quit the old tray app and enter your settings again.

In **Settings**, enter the site name from `your-team.atlassian.net`, your Atlassian email, and an [Atlassian API token](https://support.atlassian.com/atlassian-account/docs/manage-api-tokens-for-your-atlassian-account/) created using **Create API token** without scopes. Use your own account. Scoped tokens require a different API route. Enter the project key and the exact issue type names for bugs and requests, for example Bug and Story. Choose a Chrome profile or keep the system browser. Save and check that your recent issues load.

Your account needs project access and permission to create issues and add attachments. Projects with extra required fields may reject creation. Jira Data Center and custom domains are unsupported.

## Quick demonstration

1. Click the tray icon or press **Ctrl+Shift+J**. Choose **Bug**. Type “Export drops the last row” as the title and describe the missing row. Without a title, the first line of your note becomes the summary.
2. Choose **Capture area**, drag around the result and click its thumbnail. Draw an arrow or box, add a line, or click **Text**, type a label and place it. Crop to the relevant area. Undo or revert before clicking **Done**.
3. Choose priority or leave Jira’s default. **Save** or **Ctrl+Enter** creates a real issue. **Save and Go** also opens it. To share the link, use **Copy URL** beside a recent ticket.
4. For a customer request, choose **Feature request** and type just the note. Screenshots are optional.

If uploads fail after creation, retry the remaining attachments on the existing ticket. After a timeout check Jira before retrying. A request may already have succeeded. Drafts and pending uploads are lost on quit.

## Privacy

The app contacts the configured Atlassian Cloud site for project priorities, recent tickets, submissions and uploads. There is no analytics service. The token uses Windows Credential Manager. Site, email, project, issue types and Chrome profile folder persist in the current user’s local WebView storage. Deleting the ZIP does not clear these settings. The profile menu reads local Chrome profile names and account labels. Opening links uses your browser.

The editor retains originals in memory while editing. Only the saved PNG is uploaded. Capture waits up to 45 seconds for a new clipboard image, so review the thumbnail before saving. Windows clipboard history, sync and Snipping Tool may keep additional copies. See [Security](SECURITY.md).

## Build

Install [Tauri Windows prerequisites](https://v2.tauri.app/start/prerequisites/), including MSVC C++ build tools, a Windows SDK, WebView2 and stable Rust x64 MSVC. No Node build is needed. Run from the project root in PowerShell 7.4 or newer.

```powershell
git clone https://github.com/marcus-erickson/JiraCapture.git
Set-Location JiraCapture
cargo test --locked
cargo run --locked
# Quit the tray application before packaging
./scripts/package.ps1
```

The package script writes the ZIP and checksum under `dist`. Use `-Draft` for local previews before publication metadata is complete. Version comes from Cargo.toml. The UI is plain HTML, CSS and JavaScript embedded by Tauri 2. Rust handles Jira REST API v3, credentials, tray controls, capture and browser launch.

## License and support

[MIT License](LICENSE). Provided as is, without warranty or guaranteed support, updates or maintenance. Keep the license and [third-party notices](THIRD_PARTY_NOTICES.md) with redistributed copies. This independent project is not affiliated with or endorsed by Atlassian.
