use crate::{error, ResultText};
use std::{
    ptr::{null, null_mut},
    sync::Mutex,
};
use tauri::{PhysicalPosition, PhysicalSize, WebviewWindow};
use windows_sys::Win32::{Graphics::Gdi::*, UI::WindowsAndMessaging::*};

#[derive(Clone, Copy, serde::Serialize, serde::Deserialize)]
pub struct Area {
    x: i32,
    y: i32,
    w: i32,
    h: i32,
}

impl Area {
    fn output(self, selecting: bool) -> (i32, i32) {
        if selecting {
            return (self.w, self.h);
        }
        let scale = (1920.0 / self.w as f64)
            .min(1080.0 / self.h as f64)
            .min(1.0);
        let even = |n: i32| ((n as f64 * scale) as i32 & !1).max(2);
        (even(self.w), even(self.h))
    }
}

struct Session {
    display: Area,
    area: Area,
    position: PhysicalPosition<i32>,
    size: PhysicalSize<u32>,
    maximized: bool,
    border: usize,
}

static SESSION: Mutex<Option<Session>> = Mutex::new(None);

pub fn active() -> bool {
    SESSION.lock().unwrap().is_some()
}

#[tauri::command]
pub fn select_screen(window: WebviewWindow) -> ResultText<Area> {
    let monitor = window
        .current_monitor()
        .map_err(error)?
        .ok_or("Display unavailable")?;
    let display = Area {
        x: monitor.position().x,
        y: monitor.position().y,
        w: monitor.size().width as i32,
        h: monitor.size().height as i32,
    };
    let maximized = window.is_maximized().map_err(error)?;
    if maximized {
        window.unmaximize().map_err(error)?;
    }
    let session = Session {
        display,
        area: display,
        position: window.outer_position().map_err(error)?,
        size: window.inner_size().map_err(error)?,
        maximized,
        border: 0,
    };
    *SESSION.lock().unwrap() = Some(session);
    window.hide().map_err(error)?;
    window.set_decorations(false).map_err(error)?;
    window.set_min_size(None::<tauri::Size>).map_err(error)?;
    window.set_always_on_top(true).map_err(error)?;
    Ok(display)
}

// The hollow, non-activating window sits just outside the selected pixels.
unsafe fn outline(a: Area) -> ResultText<usize> {
    let hwnd = CreateWindowExW(
        WS_EX_TOOLWINDOW | WS_EX_TOPMOST | WS_EX_NOACTIVATE | WS_EX_TRANSPARENT,
        windows_sys::w!("STATIC"),
        null(),
        WS_POPUP | WS_BORDER | 6,
        a.x - 4,
        a.y - 4,
        a.w + 8,
        a.h + 8,
        null_mut(),
        null_mut(),
        null_mut(),
        null(),
    );
    if hwnd.is_null() {
        return Err("Could not show recording border".into());
    }
    let outer = CreateRectRgn(0, 0, a.w + 8, a.h + 8);
    let inner = CreateRectRgn(4, 4, a.w + 4, a.h + 4);
    let ok = CombineRgn(outer, outer, inner, RGN_DIFF) != 0 && SetWindowRgn(hwnd, outer, 1) != 0;
    DeleteObject(inner);
    if !ok {
        DeleteObject(outer);
        DestroyWindow(hwnd);
        return Err("Could not create recording border".into());
    }
    ShowWindow(hwnd, SW_SHOWNOACTIVATE);
    Ok(hwnd as usize)
}

#[tauri::command]
pub fn toolbar(window: WebviewWindow, area: Option<Area>) -> ResultText<()> {
    let mut state = SESSION.lock().unwrap();
    let session = state.as_mut().ok_or("Recording closed")?;
    let d = session.display;
    let mut rect = d;
    if let Some(a) = area {
        if a.w < 32
            || a.h < 32
            || a.x < d.x
            || a.y < d.y
            || a.x.saturating_add(a.w) > d.x + d.w
            || a.y.saturating_add(a.h) > d.y + d.h
            || session.border != 0
        {
            return Err("Select a larger area within the display.".into());
        }
        let scale = window.scale_factor().map_err(error)?;
        let w = (460.0 * scale).ceil() as i32;
        let h = (66.0 * scale).ceil() as i32;
        let mut x = a.x.min(d.x + d.w - w).max(d.x);
        let mut y = a.y - h - 10;
        if y < d.y {
            y = (a.y + a.h + 10).min(d.y + d.h - h - 8);
            if y < a.y + a.h {
                if a.x - w - 10 >= d.x {
                    x = a.x - w - 10
                } else if a.x + a.w + w + 10 <= d.x + d.w {
                    x = a.x + a.w + 10
                }
            }
        }
        rect = Area { x, y, w, h };
        let hwnd = window.hwnd().map_err(error)?.0;
        unsafe {
            if SetWindowDisplayAffinity(hwnd, WDA_EXCLUDEFROMCAPTURE) == 0 {
                return Err("Windows could not exclude the toolbar from capture.".into());
            }
            session.border = outline(a)?;
        }
        session.area = a;
    }
    drop(state);
    window
        .set_position(PhysicalPosition::new(rect.x, rect.y))
        .map_err(error)?;
    window
        .set_size(PhysicalSize::new(rect.w as u32, rect.h as u32))
        .map_err(error)?;
    window.show().map_err(error)?;
    window.set_focus().map_err(error)
}

#[tauri::command]
pub fn move_bar(window: WebviewWindow) {
    if active() {
        let _ = window.start_dragging();
    }
}

#[tauri::command]
pub fn restore(window: WebviewWindow) {
    let Some(session) = SESSION.lock().unwrap().take() else {
        return;
    };
    unsafe {
        if session.border != 0 {
            DestroyWindow(session.border as _);
        }
        if let Ok(hwnd) = window.hwnd() {
            SetWindowDisplayAffinity(hwnd.0, WDA_NONE);
        }
    }
    let _ = window.hide();
    let _ = window.set_always_on_top(false);
    let _ = window.set_decorations(true);
    let _ = window.set_min_size(Some(tauri::LogicalSize::new(420., 490.)));
    let _ = window.set_position(session.position);
    let _ = window.set_size(session.size);
    if session.maximized {
        let _ = window.maximize();
    }
    crate::show(&window);
}

#[tauri::command]
pub async fn frame() -> ResultText<tauri::ipc::Response> {
    let (a, selecting) = {
        let state = SESSION.lock().unwrap();
        let session = state.as_ref().ok_or("Recording closed")?;
        (session.area, session.border == 0)
    };
    let (w, h) = a.output(selecting);
    let mut info = BITMAPINFO::default();
    info.bmiHeader.biSize = size_of::<BITMAPINFOHEADER>() as u32;
    info.bmiHeader.biWidth = w;
    info.bmiHeader.biHeight = -h;
    info.bmiHeader.biPlanes = 1;
    info.bmiHeader.biBitCount = 32;
    let mut bits = null_mut();
    // Each read uses a top-down 32-bit bitmap. Restore the selected object before freeing it.
    unsafe {
        let screen = GetDC(null_mut());
        if screen.is_null() {
            return Err("Display unavailable".into());
        }
        let dc = CreateCompatibleDC(screen);
        let bitmap = CreateDIBSection(screen, &info, DIB_RGB_COLORS, &mut bits, null_mut(), 0);
        let result = if dc.is_null() || bitmap.is_null() || bits.is_null() {
            None
        } else {
            let previous = SelectObject(dc, bitmap);
            let ok = if selecting {
                BitBlt(dc, 0, 0, w, h, screen, a.x, a.y, SRCCOPY | CAPTUREBLT)
            } else {
                SetStretchBltMode(dc, COLORONCOLOR);
                StretchBlt(
                    dc,
                    0,
                    0,
                    w,
                    h,
                    screen,
                    a.x,
                    a.y,
                    a.w,
                    a.h,
                    SRCCOPY | CAPTUREBLT,
                )
            };
            let mut cursor = CURSORINFO {
                cbSize: size_of::<CURSORINFO>() as u32,
                ..Default::default()
            };
            if !selecting && GetCursorInfo(&mut cursor) != 0 && cursor.flags == CURSOR_SHOWING {
                let mut icon = ICONINFO::default();
                if GetIconInfo(cursor.hCursor, &mut icon) != 0 {
                    let x = (cursor.ptScreenPos.x - a.x - icon.xHotspot as i32) * w / a.w;
                    let y = (cursor.ptScreenPos.y - a.y - icon.yHotspot as i32) * h / a.h;
                    DrawIconEx(dc, x, y, cursor.hCursor, 0, 0, 0, null_mut(), DI_NORMAL);
                    DeleteObject(icon.hbmMask);
                    DeleteObject(icon.hbmColor);
                }
            }
            GdiFlush();
            let bytes = (ok != 0).then(|| {
                std::slice::from_raw_parts(bits.cast::<u8>(), (w * h * 4) as usize).to_vec()
            });
            SelectObject(dc, previous);
            bytes
        };
        DeleteObject(bitmap);
        DeleteDC(dc);
        ReleaseDC(null_mut(), screen);
        let mut pixels = result.ok_or("Cannot read this display")?;
        for pixel in pixels.chunks_exact_mut(4) {
            pixel.swap(0, 2);
            pixel[3] = 255;
        }
        Ok(tauri::ipc::Response::new(pixels))
    }
}

#[test]
fn fits_even_encoder_dimensions() {
    let a = Area {
        x: 0,
        y: 0,
        w: 3840,
        h: 2160,
    };
    assert_eq!(a.output(false), (1920, 1080));
    let wide = Area {
        w: 5120,
        h: 1440,
        ..a
    };
    assert_eq!(wide.output(true), (5120, 1440));
    assert_eq!(wide.output(false), (1920, 540));
    assert_eq!(
        Area {
            w: 501,
            h: 303,
            ..a
        }
        .output(false),
        (500, 302)
    );
}
