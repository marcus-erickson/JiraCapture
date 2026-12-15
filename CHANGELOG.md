# Release notes

## 0.3.0 Mac preview 1

Universal DMG for macOS 13 and later. This preview uses an ad hoc signature and is not notarized by Apple. Includes rich descriptions, automatic screenshot markup, clipboard copy, silent MOV capture, file attachments and Jira error messages. See the [Mac guide](docs/mac.html) before installing.

## 0.3.0 — Windows recording preview

Record part of a display, optionally narrate with the system microphone, pause and resume from the floating toolbar, then preview and attach the MP4 alongside screenshots. Choose the default recording limit in Settings.

Screenshots and video share an area selector on Windows. Press Esc to cancel, even while dragging. Shift-click Capture area for Windows Snipping Tool. Video thumbnails have a play icon. Clear discards the draft and its attachments, and a wait cursor shows when a save is in progress.

## 0.2.0 — Windows x64 preview

First public preview. Create Jira Cloud bugs and feature requests from the tray, annotate and crop screenshots, choose a priority, retry uploads and reopen recent tickets in a selected Chrome profile. About includes offline license and dependency notices.

Download the Windows x64 ZIP and compare its SHA-256 with the matching checksum. Extract it and launch JiraQuickCapture.exe. See the [setup guide](https://github.com/marcus-erickson/JiraCapture#connect-jira-cloud) for Jira configuration. This unsigned preview requires WebView2, an unscoped Jira Cloud token and standard issue creation fields. Windows can retain clipboard images. Quit discards drafts. No macOS package is available.
