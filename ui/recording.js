const windowsRecording = /Windows/.test(navigator.userAgent);
const macRecording = /Macintosh/.test(navigator.userAgent);
$("recordVideo").hidden = !windowsRecording && !macRecording;
$("recordSettings").hidden = !windowsRecording;
let session = null;
let reviewing = null;

function readVideo(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(",")[1]);
    reader.onerror = () => reject("Could not read the recording.");
    reader.readAsDataURL(blob);
  });
}

function previewVideo(file) {
  reviewing = file;
  $("movie").src = file.url;
  const attached = images.includes(file);
  $("attach").textContent = attached ? "Close" : "Attach video";
  $("discard").hidden = attached;
  $("playback").showModal();
}
$("attach").onclick = () => {
  if (!images.includes(reviewing)) images.push(reviewing);
  $("playback").close();
  refresh();
};
$("discard").onclick = () => $("playback").close();
$("playback").onclose = () => {
  $("movie").removeAttribute("src");
  $("movie").load();
  if (!images.includes(reviewing)) URL.revokeObjectURL(reviewing.url);
  reviewing = null;
};

function setMic(enabled) {
  session.mic = enabled;
  $("mic").textContent = enabled ? "Mic on" : "Mic off";
  $("mic").setAttribute("aria-pressed", String(enabled));
}

function timeLabel(ms) {
  const seconds = Math.floor(ms / 1000);
  return [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, "0")).join(":");
}

async function drawFrame(current, canvas, area) {
  const buffer = await invoke("frame");
  if (current !== session || current.closing) return;
  const selecting = canvas === $("screen");
  const scale = Math.min(1, 1920 / area.w, 1080 / area.h);
  const width = selecting ? area.w : Math.floor(area.w * scale) & ~1;
  const height = selecting ? area.h : Math.floor(area.h * scale) & ~1;
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const pixels = new Uint8ClampedArray(buffer);
  canvas.getContext("2d").putImageData(new ImageData(pixels, width, height), 0, 0);
}

async function finish(current, message = "", blob = null) {
  if (!current || current !== session || current.closing) return;
  current.closing = true;
  current.startPoint = null;
  if (current.pointerId != null && selector.hasPointerCapture(current.pointerId)) {
    selector.releasePointerCapture(current.pointerId);
  }
  clearInterval(current.timer);
  clearTimeout(current.nextFrame);
  current.stream?.getTracks().forEach(track => track.stop());
  $("screen").width = $("screen").height = 1;
  $("bar").hidden = $("selection").hidden = true;
  document.body.classList.remove("recording");
  try {
    await invoke("restore");
  } finally {
    busy = false;
    session = null;
    refresh();
    $("message").textContent = String(message);
    if (blob) previewVideo({video:blob, url:URL.createObjectURL(blob)});
  }
}

function cancelRecording() {
  if (!session) return;
  if (session.recorder?.state === "recording" || session.recorder?.state === "paused") {
    session.recorder.stop();
  } else if (!session.recorder) {
    finish(session);
  }
}

$("recordVideo").onclick = async () => {
  if (busy || pending) return;
  if (!macRecording) return selectArea("video");
  busy = true;
  refresh();
  $("message").textContent = "";
  try {
    const data = await invoke("record_mac");
    const video = new Blob([data], {type:"video/quicktime"});
    previewVideo({video, url:URL.createObjectURL(video)});
  } catch (error) {
    captureError(error);
  } finally {
    busy = false;
    refresh();
  }
};
$("capture").onclick = event => {
  if (!windowsRecording || event.shiftKey) return addImage(() => invoke("capture"), true);
  return selectArea("image");
};
if (windowsRecording) $("capture").title = "Shift-click to use Windows Snipping Tool";

async function selectArea(kind) {
  if (busy) return;
  if (kind === "video" && (!window.MediaRecorder || !MediaRecorder.isTypeSupported("video/mp4"))) {
    $("message").textContent = "MP4 recording needs a newer Microsoft Edge WebView2 Runtime.";
    return;
  }
  busy = true;
  refresh();
  const current = session = {kind, accumulated:0, started:null};
  try {
    current.display = await invoke("select_screen");
    await new Promise(resolve => setTimeout(resolve, 220));
    if (current !== session || current.closing) return;
    await drawFrame(current, $("screen"), current.display);
    if (current !== session || current.closing) return;
    document.body.classList.add("recording");
    $("selection").hidden = false;
    $("areaBox").hidden = true;
    $("selectHelp").hidden = false;
    await invoke("toolbar", {area:null});
    if (session === current && !current.closing) selector.focus({preventScroll:true});
  } catch (error) { await finish(current, error); }
}

const selector = $("selection");
selector.onpointerdown = event => {
  if (!session || session.closing || event.button !== 0 || session.startPoint) return;
  selector.setPointerCapture(event.pointerId);
  session.pointerId = event.pointerId;
  $("selectHelp").hidden = true;
  session.startPoint = {x:event.clientX, y:event.clientY};
  $("areaBox").hidden = false;
  selector.onpointermove(event);
};
selector.onpointermove = event => {
  const start = session?.startPoint;
  if (!start) return;
  Object.assign($("areaBox").style, {
    left: Math.min(start.x,event.clientX) + "px",
    top: Math.min(start.y,event.clientY) + "px",
    width: Math.abs(start.x-event.clientX) + "px",
    height: Math.abs(start.y-event.clientY) + "px"
  });
};
selector.onpointercancel = () => {
  if (session) session.startPoint = null;
  $("areaBox").hidden = true;
  $("selectHelp").hidden = false;
};
selector.onpointerup = async event => {
  const current = session;
  if (!current?.startPoint) return;
  const area = region(current.startPoint, {x:event.clientX,y:event.clientY}, current.display, innerWidth, innerHeight);
  current.startPoint = null;
  const minimum = current.kind === "video" ? 32 : 1;
  if (area.w < minimum || area.h < minimum) {
    selector.onpointercancel();
    return;
  }
  if (current.kind === "image") {
    let attachment;
    // Crop the original frame, which contains neither the hint nor the selection border.
    try {
      const crop = document.createElement("canvas");
      crop.width = area.w;
      crop.height = area.h;
      crop.getContext("2d").drawImage($("screen"), current.display.x - area.x, current.display.y - area.y);
      const png = crop.toDataURL("image/png").split(",")[1];
      if (!png) throw new Error("Could not capture this area.");
      attachment = attachScreenshot(png);
    } catch (error) {
      return finish(current, error);
    }
    await finish(current);
    editScreenshot(attachment);
    return;
  }
  current.area = area;
  selector.hidden = true;
  $("screen").width = $("screen").height = 1;
  $("bar").hidden = $("start").hidden = $("limit").hidden = false;
  $("pause").hidden = $("clock").hidden = true;
  $("start").disabled = $("mic").disabled = $("limit").disabled = false;
  $("stop").textContent = "Cancel";
  $("stop").classList.remove("live");
  $("pause").textContent = "Pause";
  $("limit").value = config?.defaultLimit || "60";
  setMic(config?.defaultMic === "on");
  try {
    await invoke("toolbar", {area});
  } catch (error) { await finish(current, error); }
};

$("grip").onmousedown = () => invoke("move_bar");
$("mic").onclick = () => setMic(!session.mic);
$("stop").onclick = cancelRecording;
window.addEventListener("keydown", event => {
  if (!session || event.key !== "Escape") return;
  event.preventDefault();
  event.stopPropagation();
  cancelRecording();
}, true);

$("pause").onclick = () => {
  const current = session;
  const paused = current.recorder.state === "paused";
  if (paused) {
    current.recorder.resume();
    current.started = performance.now();
  } else {
    current.recorder.pause();
    current.accumulated = elapsed(current.accumulated, current.started, performance.now());
    current.started = null;
  }
  current.stream.getAudioTracks().forEach(track => track.enabled = paused);
  $("pause").textContent = paused ? "Pause" : "Resume";
};

$("start").onclick = async () => {
  const current = session;
  const limit = Number($("limit").value) * 1000;
  $("start").disabled = $("limit").disabled = $("mic").disabled = true;
  const canvas = document.createElement("canvas");
  try {
    current.stream = new MediaStream();
    if (current.mic) {
      const audio = await navigator.mediaDevices.getUserMedia({audio:true,video:false});
      if (current !== session || current.closing) {
        audio.getTracks().forEach(track => track.stop());
        return;
      }
      audio.getAudioTracks().forEach(track => current.stream.addTrack(track));
    }
    $("start").hidden = $("limit").hidden = true;
    $("clock").hidden = false;
    for (let seconds = 3; seconds > 0; seconds--) {
      $("clock").textContent = "Starting in " + seconds;
      await new Promise(resolve => setTimeout(resolve, 1000));
      if (current !== session || current.closing) return;
    }
    await drawFrame(current, canvas, current.area);
    if (current !== session || current.closing) return;
    current.stream.addTrack(canvas.captureStream(15).getVideoTracks()[0]);
    const recorder = current.recorder = new MediaRecorder(current.stream, {
      mimeType:"video/mp4",videoBitsPerSecond:2500000,audioBitsPerSecond:96000
    });
    const parts = [];
    recorder.ondataavailable = event => { if (event.data.size) parts.push(event.data); };
    recorder.onerror = () => finish(current, "Recording failed. Try again with the microphone off.");
    recorder.onstop = () => {
      if (!parts.length) return finish(current, "No video was recorded.");
      finish(current, "", new Blob(parts, {type:"video/mp4"}));
    };
    recorder.start();
    current.started = performance.now();
    $("pause").hidden = false;
    $("stop").textContent = "Stop";
    $("stop").classList.add("live");
    const tick = () => {
      const ms = elapsed(current.accumulated, current.started, performance.now());
      $("clock").textContent = timeLabel(ms) + " / " + timeLabel(limit);
      if (ms >= limit && recorder.state !== "inactive") recorder.stop();
    };
    tick();
    current.timer = setInterval(tick, 100);
    async function pump() {
      if (current.closing || recorder.state === "inactive") return;
      const start = performance.now();
      try {
        if (recorder.state === "recording") await drawFrame(current, canvas, current.area);
        current.nextFrame = setTimeout(pump, Math.max(0, 1000 / 15 - (performance.now() - start)));
      } catch (error) { finish(current, error); }
    }
    pump();
  } catch (error) {
    await finish(current, error.name === "NotAllowedError" ? "Microphone access denied. Try recording with Mic off." : error);
  }
};
