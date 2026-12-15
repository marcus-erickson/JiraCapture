#![windows_subsystem = "windows"]
#[cfg(windows)]
mod recording;
use base64::{engine::general_purpose::STANDARD, Engine};
use serde_json::{json, Value};
use tauri::{
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Manager,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

type ResultText<T> = Result<T, String>;
fn error(e: impl std::fmt::Display) -> String {
    e.to_string()
}

fn token_error(err: keyring::Error) -> String {
    match err {
        keyring::Error::NoEntry => "Save a Jira API token in Settings first.".into(),
        _ if cfg!(target_os = "macos") => {
            "Couldn’t access the saved Jira token. Check Keychain permissions and try again.".into()
        }
        _ => "Couldn’t access the saved Jira token. Check your credential manager.".into(),
    }
}

#[derive(serde::Deserialize)]
struct Settings {
    #[serde(rename = "chromeProfile")]
    chrome_profile: Option<String>,
    site: String,
    email: String,
    project: String,
    kind: String,
}
impl Settings {
    fn host(&self) -> ResultText<String> {
        if self.site.is_empty()
            || self.site.len() > 63
            || self.site.starts_with('-')
            || self.site.ends_with('-')
            || !self
                .site
                .bytes()
                .all(|c| c.is_ascii_alphanumeric() || c == b'-')
        {
            return Err("Enter the site name before .atlassian.net".into());
        }
        Ok(format!("https://{}.atlassian.net", self.site))
    }
    fn credential(&self) -> ResultText<keyring::Entry> {
        keyring::Entry::new(
            "Jira Quick Capture",
            &format!("{}:{}", self.host()?, self.email),
        )
        .map_err(error)
    }
}
#[tauri::command]
fn save_token(settings: Settings, token: String) -> ResultText<()> {
    settings.credential()?.set_password(&token).map_err(error)
}

#[tauri::command]
async fn priorities(settings: Settings) -> ResultText<Vec<String>> {
    let host = settings.host()?;
    let token = settings.credential()?.get_password().map_err(token_error)?;
    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(std::time::Duration::from_secs(15))
        .build()
        .map_err(error)?;
    let get = |path: &str| {
        client
            .get(format!("{host}/rest/api/3/{path}"))
            .basic_auth(&settings.email, Some(&token))
    };
    if !settings
        .project
        .bytes()
        .all(|b| b.is_ascii_alphanumeric() || b == b'_')
    {
        return Err("Invalid project key".into());
    }
    let project = get(&format!("project/{}", settings.project))
        .send()
        .await
        .map_err(error)?
        .error_for_status()
        .map_err(error)?
        .json::<Value>()
        .await
        .map_err(error)?;
    let id = project["id"].as_str().ok_or("Missing project ID")?;
    let mut names = Vec::new();
    let mut start = 0;
    loop {
        let page = get("priority/search")
            .query(&[("projectId", id), ("startAt", &start.to_string())])
            .send()
            .await
            .map_err(error)?
            .error_for_status()
            .map_err(error)?
            .json::<Value>()
            .await
            .map_err(error)?;
        let values = page["values"].as_array().ok_or("Missing priorities")?;
        names.extend(
            values
                .iter()
                .filter_map(|v| v["name"].as_str().map(String::from)),
        );
        start += values.len();
        if values.is_empty() || page["isLast"] != false {
            break;
        }
    }
    Ok(names)
}

#[tauri::command]
async fn recent(settings: Settings) -> ResultText<Value> {
    let host = settings.host()?;
    let project = &settings.project;
    if project.is_empty()
        || !project
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_')
    {
        return Err("Invalid project key".into());
    }
    let token = settings.credential()?.get_password().map_err(token_error)?;
    let response = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(std::time::Duration::from_secs(15))
        .build().map_err(error)?
        .post(format!("{host}/rest/api/3/search/jql"))
        .basic_auth(&settings.email, Some(&token))
        .json(&json!({
            "jql": format!(r#"project = "{project}" AND creator = currentUser() ORDER BY created DESC"#),
            "fields": ["summary"],
            "maxResults": 5
        }))
        .send().await.map_err(error)?
        .error_for_status().map_err(error)?
        .json::<Value>().await.map_err(error)?;
    Ok(response["issues"].clone())
}

#[tauri::command]
async fn submit(
    settings: Settings,
    note: String,
    description: Option<Value>,
    title: Option<String>,
    priority: Option<String>,
    key: Option<String>,
    image: Option<String>,
    video: Option<bool>,
    video_type: Option<String>,
) -> ResultText<String> {
    let host = settings.host()?;
    let password = settings.credential()?.get_password().map_err(token_error)?;
    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(std::time::Duration::from_secs(40))
        .build()
        .map_err(error)?;
    let request = |path: String| {
        client
            .post(format!("{host}/rest/api/3/{path}"))
            .basic_auth(&settings.email, Some(&password))
    };
    let response = if let Some(issue) = &key {
        if !issue
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-')
        {
            return Err("Invalid issue key".into());
        }
        let data = STANDARD
            .decode(image.ok_or("Missing attachment")?)
            .map_err(error)?;
        let (name, mime) = if video == Some(true) && video_type.as_deref() == Some("video/quicktime") {
            ("recording.mov", "video/quicktime")
        } else if video.unwrap_or(false) {
            ("recording.mp4", "video/mp4")
        } else {
            ("capture.png", "image/png")
        };
        let file = reqwest::multipart::Part::bytes(data)
            .file_name(name)
            .mime_str(mime)
            .map_err(error)?;
        request(format!("issue/{issue}/attachments"))
            .header("X-Atlassian-Token", "no-check")
            .multipart(reqwest::multipart::Form::new().part("file", file))
    } else {
        let fallback = note
            .trim()
            .lines()
            .next()
            .unwrap_or_default()
            .chars()
            .take(125)
            .collect::<String>();
        let summary = title.filter(|s| !s.trim().is_empty()).unwrap_or(fallback);
        if summary.is_empty() {
            return Err("Enter a title or note".into());
        }
        let mut fields = json!({
            "project":{"key":settings.project},
            "issuetype":{"name":settings.kind},
            "summary":summary
        });
        if let Some(document) = description {
            fields["description"] = document;
        }
        if let Some(name) = priority.filter(|s| !s.trim().is_empty()) {
            fields["priority"] = json!({"name":name});
        }
        request("issue".into()).json(&json!({"fields":fields}))
    }
    .send()
    .await
    .map_err(|_| "Connection interrupted. Check Jira before retrying.")?;
    let status = response.status();
    let body = response.json::<Value>().await.unwrap_or(Value::Null);
    if !status.is_success() {
        let hint = match status.as_u16() {
            401 => "Check your Jira email and API token.",
            403 => "Check project and attachment permissions.",
            400 | 404 => "Check the site, project, issue type, priority and required fields.",
            413 => "The attachment exceeds the upload limit.",
            429 => "Wait before retrying.",
            _ => "Check Jira before retrying.",
        };
        return Err(format!("Jira {status} · {hint}"));
    }
    if let Some(issue) = key {
        return Ok(issue);
    }
    body["key"]
        .as_str()
        .map(String::from)
        .ok_or("Check Jira before retrying. No issue key returned.".into())
}

fn clipboard_image(width: usize, height: usize, rgba: &[u8]) -> ResultText<arboard::ImageData<'_>> {
    let size = width.checked_mul(height).and_then(|n| n.checked_mul(4));
    if rgba.is_empty() || size != Some(rgba.len()) {
        return Err("Invalid screenshot dimensions.".into());
    }
    Ok(arboard::ImageData {
        width,
        height,
        bytes: rgba.into(),
    })
}

#[tauri::command]
fn copy_image(request: tauri::ipc::Request<'_>) -> ResultText<()> {
    let dimension = |name: &str| {
        request
            .headers()
            .get(name)
            .and_then(|value| value.to_str().ok()?.parse::<usize>().ok())
            .ok_or("Missing screenshot dimensions.")
    };
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("Missing screenshot pixels.".into());
    };
    let image = clipboard_image(dimension("x-width")?, dimension("x-height")?, bytes)?;
    arboard::Clipboard::new()
        .and_then(|mut clipboard| clipboard.set_image(image))
        .map_err(error)
}

#[tauri::command]
fn copy_url(settings: Settings, key: String) -> ResultText<()> {
    let url = format!("{}/browse/{}", settings.host()?, key);
    arboard::Clipboard::new()
        .and_then(|mut clipboard| clipboard.set_text(url))
        .map_err(error)
}

#[tauri::command]
fn chrome_profiles() -> ResultText<Vec<(String, String)>> {
    #[cfg(windows)]
    let (base, suffix) = ("LOCALAPPDATA", "Google/Chrome/User Data");
    #[cfg(target_os = "macos")]
    let (base, suffix) = ("HOME", "Library/Application Support/Google/Chrome");
    let root = std::path::PathBuf::from(std::env::var_os(base).ok_or("Chrome data unavailable")?)
        .join(suffix);
    let state =
        std::fs::read(root.join("Local State")).map_err(|_| "Couldn’t read Chrome profiles.")?;
    let data: Value = serde_json::from_slice(&state).map_err(error)?;
    let profiles = data["profile"]["info_cache"]
        .as_object()
        .ok_or("No Chrome profiles found.")?;
    let mut choices = Vec::new();
    for (dir, info) in profiles {
        let standard = dir == "Default"
            || dir
                .strip_prefix("Profile ")
                .is_some_and(|id| !id.is_empty() && id.bytes().all(|b| b.is_ascii_digit()));
        if !standard || !root.join(dir).is_dir() {
            continue;
        }
        let name = info["name"].as_str().unwrap_or(dir);
        let account = info["user_name"]
            .as_str()
            .filter(|s| !s.is_empty())
            .unwrap_or(dir);
        choices.push((dir.clone(), format!("{name} ({account})")));
    }
    Ok(choices)
}

#[tauri::command]
fn visit(settings: Settings, key: String) -> ResultText<()> {
    let url = format!("{}/browse/{}", settings.host()?, key);
    let Some(profile) = settings.chrome_profile.filter(|p| !p.is_empty()) else {
        return open::that(url).map_err(error);
    };
    if !chrome_profiles()?.iter().any(|(dir, _)| dir == &profile) {
        return Err("Chrome profile missing. Choose another profile in Settings.".into());
    }
    #[cfg(windows)]
    let paths = ["ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"]
        .into_iter()
        .filter_map(std::env::var_os)
        .map(|base| std::path::PathBuf::from(base).join("Google/Chrome/Application/chrome.exe"));
    #[cfg(target_os = "macos")]
    let paths = std::iter::once(std::path::PathBuf::from("/Applications"))
        .chain(
            std::env::var_os("HOME")
                .map(|home| std::path::PathBuf::from(home).join("Applications")),
        )
        .map(|base| base.join("Google Chrome.app/Contents/MacOS/Google Chrome"));
    let chrome = paths
        .into_iter()
        .find(|path| path.is_file())
        .ok_or("Chrome not found. Check Settings.")?;
    std::process::Command::new(chrome)
        .arg(format!("--profile-directory={profile}"))
        .arg(url)
        .spawn()
        .map(|_| ())
        .map_err(error)
}

#[cfg(windows)]
fn snip() -> ResultText<String> {
    #[link(name = "user32")]
    extern "system" {
        fn GetClipboardSequenceNumber() -> u32;
    }
    let sequence = unsafe { GetClipboardSequenceNumber() };
    open::that("ms-screenclip:").map_err(error)?;
    for _ in 0..300 {
        std::thread::sleep(std::time::Duration::from_millis(150));
        if unsafe { GetClipboardSequenceNumber() } != sequence {
            if let Ok(img) = arboard::Clipboard::new().and_then(|mut c| c.get_image()) {
                let mut bytes = Vec::new();
                let mut encoder =
                    png::Encoder::new(&mut bytes, img.width as u32, img.height as u32);
                encoder.set_color(png::ColorType::Rgba);
                encoder
                    .write_header()
                    .map_err(error)?
                    .write_image_data(&img.bytes)
                    .map_err(error)?;
                return Ok(STANDARD.encode(bytes));
            }
        }
    }
    Err("Capture timed out. You can also paste a snip.".into())
}
#[cfg(target_os = "macos")]
#[link(name = "CoreGraphics", kind = "framework")]
extern "C" {
    fn CGPreflightScreenCaptureAccess() -> bool;
    fn CGRequestScreenCaptureAccess() -> bool;
}

#[cfg(target_os = "macos")]
#[tauri::command]
fn screen_settings() -> ResultText<()> {
    open::that("x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture")
        .map_err(error)
}

#[cfg(target_os = "macos")]
fn mac_media(video: bool) -> ResultText<Vec<u8>> {
    // Both functions take no pointers. Only prompt after an explicit capture action.
    if !unsafe { CGPreflightScreenCaptureAccess() || CGRequestScreenCaptureAccess() } {
        return Err("SCREEN_CAPTURE_DENIED".into());
    }
    let file = std::env::temp_dir().join(format!(
        "jira-{}-{}.{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_err(error)?
            .as_nanos(),
        if video { "mov" } else { "png" }
    ));
    let mut command = std::process::Command::new("/usr/sbin/screencapture");
    command.args(["-i", "-x"]);
    if video {
        command.args(["-v", "-V", "60", "-J", "video"]);
    } else {
        command.args(["-t", "png"]);
    }
    let result = command.arg(&file).output().map_err(error)?;
    let media = std::fs::read(&file);
    let _ = std::fs::remove_file(file);
    if !result.status.success() || !matches!(&media, Ok(data) if !data.is_empty()) {
        if !unsafe { CGPreflightScreenCaptureAccess() } {
            return Err("SCREEN_CAPTURE_DENIED".into());
        }
        if let Err(e) = &media {
            if e.kind() != std::io::ErrorKind::NotFound {
                return Err(format!("Couldn’t read the capture: {e}"));
            }
        }
        return Err("No capture received. Try again or use Attach file.".into());
    }
    media.map_err(error)
}

#[cfg(target_os = "macos")]
fn snip() -> ResultText<String> {
    mac_media(false).map(|data| STANDARD.encode(data))
}

#[cfg(target_os = "macos")]
#[tauri::command]
async fn record_mac(window: tauri::WebviewWindow) -> ResultText<tauri::ipc::Response> {
    window.hide().map_err(error)?;
    let result = tauri::async_runtime::spawn_blocking(|| mac_media(true)).await;
    show(&window);
    result.map_err(error)?.map(tauri::ipc::Response::new)
}
fn show(window: &tauri::WebviewWindow) {
    let _ = window.unminimize();
    let _ = window.show();
    let _ = window.set_focus();
}
#[tauri::command]
async fn capture(window: tauri::WebviewWindow) -> ResultText<String> {
    window.hide().map_err(error)?;
    let result = tauri::async_runtime::spawn_blocking(snip).await;
    show(&window);
    result.map_err(error)?
}
#[tauri::command]
fn about() -> Value {
    json!({
        "version": env!("CARGO_PKG_VERSION"),
        "repository": env!("CARGO_PKG_REPOSITORY"),
        "license": include_str!("../LICENSE"),
        "notices": include_str!("../THIRD_PARTY_NOTICES.md")
    })
}

#[tauri::command]
fn open_repository() -> ResultText<()> {
    let url = env!("CARGO_PKG_REPOSITORY");
    if !url.starts_with("https://github.com/") {
        return Err("Invalid GitHub repository URL.".into());
    }
    open::that(url).map_err(error)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clipboard_preserves_rgba_and_rejects_invalid_sizes() {
        let pixels = [255, 0, 0, 255, 0, 128, 255, 128];
        let image = clipboard_image(2, 1, &pixels).unwrap();
        assert_eq!((image.width, image.height), (2, 1));
        assert_eq!(image.bytes.as_ref(), pixels);
        assert!(clipboard_image(2, 2, &pixels).is_err());
        assert!(clipboard_image(0, 1, &[]).is_err());
        assert!(clipboard_image(usize::MAX, 2, &pixels).is_err());
    }

    #[test]
    fn credential_access_failure_is_not_a_missing_token() {
        let missing = token_error(keyring::Error::NoEntry);
        assert!(missing.contains("Settings"));
        let denied = token_error(keyring::Error::NoStorageAccess(Box::new(
            std::io::Error::from(std::io::ErrorKind::PermissionDenied),
        )));
        assert!(denied.contains("access"));
        assert_ne!(denied, missing);
    }

    #[test]
    fn credentials_are_scoped_to_a_single_cloud_site() {
        let mut settings: Settings = serde_json::from_value(json!({
            "site":"example", "email":"", "project":"TEST", "kind":"Bug"
        }))
        .unwrap();
        assert_eq!(settings.host().unwrap(), "https://example.atlassian.net");
        for invalid in [
            "",
            "-bad",
            "bad-",
            "host.example",
            "name@host",
            "host/path",
            "host:443",
        ] {
            settings.site = invalid.into();
            assert!(settings.host().is_err());
        }
    }

    #[test]
    fn offline_about_includes_distribution_notices() {
        let info = about();
        assert_eq!(info["version"], env!("CARGO_PKG_VERSION"));
        assert!(info["license"].as_str().unwrap().contains("MIT License"));
        assert!(info["notices"]
            .as_str()
            .unwrap()
            .contains("Microsoft WebView2 SDK"));
    }
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(window) = app.get_webview_window("main") {
                show(&window);
            }
        }))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _, event| {
                    if event.state() == ShortcutState::Pressed {
                        show(&app.get_webview_window("main").unwrap())
                    }
                })
                .build(),
        )
        .setup(|app| {
            let quit = tauri::menu::MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let new =
                tauri::menu::MenuItem::with_id(app, "new", "Quick capture", true, None::<&str>)?;
            let menu = tauri::menu::Menu::with_items(app, &[&new, &quit])?;
            TrayIconBuilder::new()
                .tooltip("Jira Quick Capture")
                .icon(app.default_window_icon().unwrap().clone())
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "quit" => app.exit(0),
                    "new" => show(&app.get_webview_window("main").unwrap()),
                    _ => (),
                })
                .on_tray_icon_event(|tray, event| {
                    if matches!(
                        event,
                        TrayIconEvent::Click {
                            button: MouseButton::Left,
                            button_state: MouseButtonState::Up,
                            ..
                        }
                    ) {
                        show(&tray.app_handle().get_webview_window("main").unwrap())
                    }
                })
                .build(app)?;
            if app
                .global_shortcut()
                .register("CommandOrControl+Shift+J")
                .is_err()
            {
                app.get_webview_window("main")
                    .unwrap()
                    .set_title("Shortcut unavailable · Use tray icon")?;
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                #[cfg(windows)]
                if recording::active() {
                    if let Some(view) = window.get_webview_window("main") {
                        let _ = view.eval("cancelRecording()");
                    }
                    return;
                }
                let _ = window.hide();
            }
        })
        .invoke_handler(tauri::generate_handler![
            #[cfg(windows)]
            recording::select_screen,
            #[cfg(windows)]
            recording::toolbar,
            #[cfg(windows)]
            recording::frame,
            #[cfg(windows)]
            recording::restore,
            #[cfg(windows)]
            recording::move_bar,
            about,
            open_repository,
            capture,
            #[cfg(target_os = "macos")]
            record_mac,
            #[cfg(target_os = "macos")]
            screen_settings,
            save_token,
            submit,
            visit,
            copy_url,
            copy_image,
            recent,
            priorities,
            chrome_profiles
        ])
        .run(tauri::generate_context!())
        .expect("Unable to start Quick Capture");
}
