const drawing = $("drawing");
const context = drawing.getContext("2d");
const viewport = $("viewport");
let editor;
let tool = "arrow";
let drag = null;

function resizeDrawing() {
  if (!editor || !preview.open) return;
  const scale = editor.actual ? 1 : Math.min(
    viewport.clientWidth / drawing.width,
    viewport.clientHeight / drawing.height
  );
  drawing.style.width = drawing.width * scale + "px";
  drawing.style.height = drawing.height * scale + "px";
  $("zoom").textContent = editor.actual ? "Fit to window" : "Actual size";
}
new ResizeObserver(resizeDrawing).observe(viewport);

function editScreenshot(attachment) {
  $("arrow").click();
  const image = new Image();
  editor = { attachment, image, marks: attachment.marks.slice(), actual: false, beforeReset: null };
  $("copyImage").disabled = $("done").disabled = $("undo").disabled = $("revert").disabled = true;
  $("copyStatus").textContent = "";
  drawing.hidden = true;
  preview.showModal();
  image.onload = () => {
    if (editor?.image !== image) return;
    drawing.hidden = false;
    redraw();
    updateEditorActions();
  };
  image.onerror = () => {
    if (editor?.image !== image) return;
    preview.close();
    $("message").textContent = "Unable to open this screenshot.";
  };
  image.src = "data:image/png;base64," + attachment.original;
}

function paint({kind, start, end, width, label}) {
  if (kind === "text") {
    context.font = "bold " + width * 5 + "px sans-serif";
    context.textBaseline = "top";
    context.lineJoin = "round";
    context.lineWidth = width;
    context.strokeStyle = "white";
    context.fillStyle = "#d00625";
    context.strokeText(label, start.x, start.y);
    context.fillText(label, start.x, start.y);
    return;
  }
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  context.beginPath();
  if (kind === "crop") {
    const {x,y} = editor.bounds;
    context.rect(x, y, drawing.width, drawing.height);
    context.rect(start.x, start.y, dx, dy);
    context.fillStyle = "rgba(12,22,40,.55)";
    context.fill("evenodd");
    context.strokeStyle = "white";
    context.lineWidth = width / 2;
    context.strokeRect(start.x, start.y, dx, dy);
    return;
  } else if (kind === "box") {
    context.rect(start.x, start.y, dx, dy);
  } else if (kind === "line") {
    context.moveTo(start.x, start.y);
    context.lineTo(end.x, end.y);
  } else {
    const angle = Math.atan2(dy, dx);
    const length = Math.min(width * 5, Math.hypot(dx, dy) * 0.5);
    context.moveTo(start.x, start.y);
    context.lineTo(end.x, end.y);
    for (const offset of [-0.5, 0.5]) {
      context.moveTo(end.x, end.y);
      context.lineTo(end.x - length * Math.cos(angle + offset),
                     end.y - length * Math.sin(angle + offset));
    }
  }
  context.lineJoin = context.lineCap = "round";
  context.lineWidth = width * 1.5;
  context.strokeStyle = "white";
  context.stroke();
  context.lineWidth = width;
  context.strokeStyle = "#ed203b";
  context.stroke();
}

function redraw() {
  $("copyStatus").textContent = "";
  // All marks stay in original image coordinates, even after multiple crops.
  const bounds = editor.marks.findLast(mark => mark.kind === "crop") || {
    x:0, y:0, w:editor.image.naturalWidth, h:editor.image.naturalHeight
  };
  if (!editor.bounds || drawing.width !== bounds.w || drawing.height !== bounds.h) {
    drawing.width = bounds.w;
    drawing.height = bounds.h;
    resizeDrawing();
  }
  editor.bounds = bounds;
  context.clearRect(0, 0, drawing.width, drawing.height);
  context.save();
  context.translate(-bounds.x, -bounds.y);
  context.drawImage(editor.image, 0, 0);
  for (const mark of editor.marks) if (mark.kind !== "crop") paint(mark);
  if (drag) paint(drag);
  context.restore();
  $("revert").disabled = !editor.marks.length;
  $("undo").disabled = !editor.marks.length && !editor.beforeReset;
}

function point(event) {
  const rect = drawing.getBoundingClientRect();
  return {
    x: editor.bounds.x + Math.max(0, Math.min(drawing.width, (event.clientX - rect.left) * drawing.width / rect.width)),
    y: editor.bounds.y + Math.max(0, Math.min(drawing.height, (event.clientY - rect.top) * drawing.height / rect.height))
  };
}

drawing.onpointerdown = event => {
  if (event.button !== 0 || drag) return;
  const start = point(event);
  const width = Math.max(2, 3 * drawing.width / drawing.getBoundingClientRect().width);
  if (tool === "text") {
    const label = $("labelText").value.trim();
    context.font = "bold " + width * 5 + "px sans-serif";
    const size = width * Math.min(1, drawing.width / (context.measureText(label).width + width), drawing.height / (width * 7));
    context.font = "bold " + size * 5 + "px sans-serif";
    const {x,y,w,h} = editor.bounds;
    start.x = Math.max(x + size/2, Math.min(start.x, x + w - context.measureText(label).width - size/2));
    start.y = Math.max(y, Math.min(start.y, y + h - size * 7));
    editor.marks.push({kind:"text", start, label, width:size});
    $("arrow").click();
    redraw();
    return;
  }
  drawing.setPointerCapture(event.pointerId);
  drag = {kind: tool, start, end: start, width, pointer: event.pointerId};
};
drawing.onpointermove = event => {
  if (drag?.pointer !== event.pointerId) return;
  drag.end = point(event);
  redraw();
};
drawing.onpointerup = event => {
  if (drag?.pointer !== event.pointerId) return;
  drag.end = point(event);
  const {start, end, width} = drag;
  if (drag.kind === "crop") {
    const x = Math.round(Math.min(start.x, end.x));
    const y = Math.round(Math.min(start.y, end.y));
    const w = Math.round(Math.max(start.x, end.x)) - x;
    const h = Math.round(Math.max(start.y, end.y)) - y;
    if (w > 1 && h > 1) editor.marks.push({kind:"crop", x, y, w, h});
  } else if (Math.hypot(end.x - start.x, end.y - start.y) > width) {
    editor.marks.push(drag);
  }
  drag = null;
  redraw();
};
drawing.onlostpointercapture = event => {
  if (drag?.pointer !== event.pointerId) return;
  drag = null;
  redraw();
};

$("labelDialog").querySelector("form").onsubmit = event => {
  event.preventDefault();
  if (!$("labelText").value.trim()) return $("labelText").focus();
  $("labelDialog").close();
  updateEditorActions();
};
$("cancelLabel").onclick = () => {
  $("labelDialog").close();
  $("arrow").click();
};
$("labelDialog").oncancel = () => $("arrow").click();
const modes = ["arrow", "box", "line", "text", "crop"];
function updateEditorActions() {
  $("done").disabled = !editor?.bounds || tool === "text";
  $("copyImage").disabled = $("done").disabled || !!editor?.copying;
}
for (const id of modes) {
  $(id).onclick = () => {
    tool = id;
    updateEditorActions();
    if (id === "text") {
      $("labelText").value = "";
      $("labelDialog").showModal();
      $("labelText").focus();
    }
    for (const mode of modes) $(mode).setAttribute("aria-pressed", String(mode === tool));
    const hints = {text:"Click where you want the label.", crop:"Drag around the area to keep. Release to crop."};
    $("toolHint").hidden = !hints[id];
    $("toolHint").textContent = hints[id] || "";
  };
}
$("undo").onclick = () => {
  if (editor.marks.length) editor.marks.pop();
  else {
    editor.marks = editor.beforeReset;
    editor.beforeReset = null;
  }
  redraw();
};
$("revert").onclick = () => {
  editor.beforeReset = editor.marks;
  editor.marks = [];
  redraw();
};
$("zoom").onclick = () => {
  editor.actual = !editor.actual;
  resizeDrawing();
};
$("closePreview").onclick = () => preview.close();
$("copyImage").onclick = async () => {
  if (!editor?.bounds || drag || $("copyImage").disabled) return;
  const current = editor;
  current.copying = true;
  updateEditorActions();
  $("copyStatus").textContent = "Copying…";
  try {
    const {width, height} = drawing;
    const pixels = context.getImageData(0, 0, width, height);
    await invoke("copy_image", pixels.data.buffer, {
      headers: {"x-width":String(width), "x-height":String(height)}
    });
    if (editor === current) $("copyStatus").textContent = "Image copied to clipboard.";
  } catch (error) {
    if (editor === current) $("copyStatus").textContent = "Couldn’t copy image. " + error;
  } finally {
    current.copying = false;
    if (editor === current) updateEditorActions();
  }
};
preview.onkeydown = event => {
  if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "c") {
    event.preventDefault();
    if (!event.repeat) $("copyImage").click();
  }
};
$("done").onclick = () => {
  const {attachment, marks} = editor;
  const png = marks.length ? drawing.toDataURL("image/png").split(",")[1] : attachment.original;
  if (!png) return;
  attachment.png = png;
  attachment.marks = marks;
  preview.close();
  refresh();
};
preview.onclose = () => {
  editor = null;
  drag = null;
  drawing.width = drawing.height = 1;
};
