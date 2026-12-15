from pathlib import Path

stage = Path("target/mac-stage").resolve()
app = "Jira Quick Capture.app"
files = [str(stage / name) for name in (app, "Start Here.html", "Licenses")]
symlinks = {"Applications": "/Applications"}
icon = str(Path("icons/icon.icns").resolve())
background = str(stage / "background.png")
window_rect = ((160, 130), (640, 442))
icon_size = 88
text_size = 13
hide_extensions = ["Start Here.html"]
icon_locations = {app: (165, 157), "Applications": (475, 157),
                  "Start Here.html": (165, 349), "Licenses": (475, 349)}
format = "UDZO"
size = "65m"
