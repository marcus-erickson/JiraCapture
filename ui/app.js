const {invoke} = window.__TAURI__.core;
const $ = id => document.getElementById(id);
const dialog = document.querySelector("dialog");
const fields = ["site","email","code","bugType","featureType"];
const keychainHint = /Macintosh/.test(navigator.userAgent) ? " Check for a Keychain prompt." : "";
let config = JSON.parse(localStorage.getItem("jira") || "null");
let type = "bug";
let pending = null;
let busy = false;
const images = [];
const preview = $("preview");
$("about").onclick = async () => {
  const info = await invoke("about");
  $("version").textContent = "Version " + info.version + " · " + info.license.split("\n")[2];
  $("repo").title = info.repository;
  $("license").textContent = info.license;
  $("notices").textContent = info.notices;
  $("info").showModal();
};
$("repo").onclick = () => invoke("open_repository");
$("dismiss").onclick = () => $("info").close();
dialog.addEventListener("close", () => { $("token").value = ""; });
function clearDraft() {
  for (const file of images) {
    if (file.video) URL.revokeObjectURL(file.url);
  }
  images.length = 0;
  for (const id of ["title","priority","customPriority"]) $(id).value = "";
  $("customPriority").hidden = true;
  $("labelText").value = "";
  $("note").replaceChildren();
}
$("clear").onclick = () => {
  if (busy) return;
  $("message").textContent = pending ? pending + " is saved. Pending uploads discarded." : "";
  pending = null;
  clearDraft();
  refresh();
  $("note").focus();
};
const priorityMenu = $("priority");
priorityMenu.onchange = () => {
  $("customPriority").hidden = priorityMenu.value !== "__custom";
  if (!$("customPriority").hidden) $("customPriority").focus();
};
async function loadPriorities() {
  const account = config;
  const fallback = ["Highest", "High", "Medium", "Low", "Lowest"];
  function populate(names) {
    const selected = priorityMenu.value;
    if (selected && selected !== "__custom" && !names.includes(selected)) names.push(selected);
    priorityMenu.replaceChildren(new Option("Jira default", ""),
      ...names.map(name => new Option(name, name)), new Option("Other…", "__custom"));
    priorityMenu.value = selected;
  }
  populate(fallback);
  if (!account) return;
  const settings = {...account, project:account.code, kind:account.bugType};
  try {
    const names = await invoke("priorities", {settings});
    if (account === config && names.length) populate(names);
  } catch {
    // Keep manual entry available when Jira metadata is inaccessible.
  }
}
let recentIssues = [];
function showRecent(settings) {
  $("retryRecent").hidden = true;
  const list = $("recent");
  list.replaceChildren();
  for (const {key, fields} of recentIssues) {
    const row = document.createElement("button");
    const link = document.createElement("b");
    const title = document.createElement("span");
    link.textContent = key + " ↗";
    title.textContent = row.title = fields.summary;
    row.append(link, title);
    row.onclick = () => invoke("visit", {settings, key}).catch(error => {
      $("message").textContent = String(error);
    });
    const copy = document.createElement("button");
    copy.textContent = "Copy URL";
    copy.setAttribute("aria-label", "Copy URL for " + key);
    copy.onclick = async () => {
      try {
        await invoke("copy_url", {settings, key});
        copy.textContent = "Copied";
        setTimeout(() => { copy.textContent = "Copy URL"; }, 1600);
      } catch (error) {
        $("message").textContent = "Couldn’t copy the link. " + error;
      }
    };
    const item = document.createElement("div");
    item.append(row, copy);
    list.append(item);
  }
  if (!recentIssues.length) list.textContent = "No tickets created yet.";
}
async function loadRecent() {
  const account = config;
  $("retryRecent").hidden = true;
  recentIssues = [];
  $("recent").textContent = account ? "Loading tickets…" + keychainHint : "Connect Jira in Settings to see your tickets.";
  if (!account) return;
  const settings = {...account, project:account.code, kind:account.bugType};
  try {
    const issues = await invoke("recent", {settings});
    if (account !== config) return;
    const keys = new Set(recentIssues.map(issue => issue.key));
    recentIssues = recentIssues.concat(issues.filter(issue => !keys.has(issue.key))).slice(0,5);
    showRecent(settings);
  } catch (error) {
    if (account !== config || recentIssues.length) return;
    $("recent").textContent = "Couldn’t load recent tickets from Jira. " + String(error);
    $("retryRecent").hidden = false;
  }
}
$("retryRecent").onclick = loadRecent;
function refresh() {
  $("clear").disabled = busy;
  $("clear").textContent = pending ? "Discard uploads" : "Clear";
  $("send").textContent = busy ? "Working…" : pending ? "Retry upload" : "Save";
  $("go").textContent = pending ? "Retry and Go ↗" : "Save and Go ↗";
  $("go").disabled = busy;
  for (const id of ["title","priority","customPriority","capture","recordVideo","chooseFile","bug","feature","settings"]) {
    $(id).disabled = busy || !!pending;
  }
  $("description").inert = busy || !!pending;
  $("send").disabled = busy;
  $("images").replaceChildren(...images.map((attachment,index)=>{
    const item = document.createElement("div");
    const thumbnail = document.createElement("button");
    const img = attachment.video ? document.createElement("video") : new Image();
    img.src = attachment.video ? attachment.url : "data:image/png;base64," + attachment.png;
    const kind = attachment.video ? "video" : "screenshot";
    thumbnail.setAttribute("aria-label", "Preview " + kind + " " + (index + 1));
    if (attachment.video) thumbnail.className = "video-thumbnail";
    thumbnail.append(img);
    thumbnail.disabled = busy;
    thumbnail.onclick = () => attachment.video ? previewVideo(attachment) : editScreenshot(attachment);
    const button = document.createElement("button");
    button.textContent = "×";
    button.title = "Remove attachment " + (index + 1);
    button.setAttribute("aria-label", button.title);
    button.disabled = busy;
    button.onclick = ()=>{
      if (attachment.video) URL.revokeObjectURL(attachment.url);
      images.splice(index,1);
      if (!images.length && pending) {
        pending = null;
        clearDraft();
        $("message").textContent = "Ticket created. Remaining uploads discarded.";
      }
      refresh();
    };
    item.append(thumbnail, button);
    return item;
  }));
}
async function openSettings() {
  $("defaultMic").value = config?.defaultMic || "off";
  $("defaultLimit").value = config?.defaultLimit || "60";
  if (config) for (const field of fields) $(field).value = config[field];
  $("token").value = "";
  const menu = $("chromeProfile");
  const saved = config?.chromeProfile || "";
  menu.replaceChildren(new Option("System default browser", ""));
  if (saved) menu.add(new Option("Saved profile (unavailable)", saved));
  menu.value = saved;
  menu.disabled = true;
  $("error").textContent = "Loading Chrome profiles…";
  dialog.showModal();
  try {
    const profiles = await invoke("chrome_profiles");
    for (const [dir, name] of profiles) {
      if (dir === saved) menu.selectedOptions[0].textContent = name;
      else menu.add(new Option(name, dir));
    }
    $("error").textContent = profiles.length
      ? "Used for Save and Go and recent ticket links."
      : "No local Chrome profiles found.";
  } catch {
    $("error").textContent = "Couldn’t load Chrome profiles. Check your Chrome installation.";
  } finally {
    menu.disabled = false;
  }
}
$("settings").onclick = openSettings;
$("backToDraft").onclick = () => $("setupRequired").close();
$("openSettings").onclick = () => {
  $("setupRequired").close();
  return openSettings();
};
$("cancel").onclick = ()=>dialog.close();
document.querySelector("form").onsubmit = async event=>{
  event.preventDefault();
  const next = Object.fromEntries(fields.map(id=>[id,$(id).value.trim()]));
  next.chromeProfile = $("chromeProfile").value;
  next.defaultMic = $("defaultMic").value;
  next.defaultLimit = $("defaultLimit").value;
  next.site = next.site.toLowerCase().replace(/^https:\/\//,"").replace(/\.atlassian\.net\/?$/,"");
  next.code = next.code.toUpperCase();
  const token = $("token").value.trim();
  try {
    if (!token && (next.site !== config?.site || next.email !== config?.email)) throw "Enter your API token.";
    if (token) await invoke("save_token",{settings:{...next,project:next.code,kind:next.bugType},token});
    localStorage.setItem("jira",JSON.stringify(next));
    config = next;
    loadPriorities();
    loadRecent();
    $("token").value = "";
    dialog.close();
    refresh();
    $("note").focus();
  } catch(e) { $("error").textContent = String(e); }
};
for (const id of ["bug","feature"]) $(id).onclick = ()=>{
  type = id;
  for (const option of ["bug","feature"]) $(option).setAttribute("aria-pressed",String(option===type));
  $("note").dataset.placeholder = type==="bug" ? "What happened?" : "What would you like to see?";
  $("note").focus();
};
function captureError(error) {
  if (error === "SCREEN_CAPTURE_DENIED") {
    $("capturePermission").showModal();
    $("message").textContent = "macOS blocked screen capture. Paste an image or use Attach file.";
  } else $("message").textContent = String(error);
}
$("closePermission").onclick = () => $("capturePermission").close();
$("screenSettings").onclick = async () => {
  $("capturePermission").close();
  try { await invoke("screen_settings"); }
  catch (error) { $("message").textContent = String(error); }
};
function attachScreenshot(png) {
  const attachment = {original:png, png, marks:[]};
  images.push(attachment);
  return attachment;
}
async function addImage(getImage, openEditor = false) {
  if (busy || pending) return;
  let attachment;
  busy = true;
  refresh();
  try {
    const png = await getImage();
    attachment = attachScreenshot(png);
    $("message").textContent = "";
  } catch(e) { captureError(e); }
  finally { busy=false; refresh(); $("note").focus(); }
  if (openEditor && attachment) editScreenshot(attachment);
}
document.addEventListener("paste",event=>{
  const file = [...event.clipboardData.files].find(f=>f.type.startsWith("image/"));
  if (!file || busy || pending || document.querySelector("dialog[open]")) return;
  event.preventDefault();
  addImageFile(file);
});
function addImageFile(file) {
  return addImage(async ()=>{
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    canvas.getContext("2d").drawImage(bitmap,0,0);
    bitmap.close();
    return canvas.toDataURL().split(",")[1];
  });
}
$("chooseFile").onclick = () => $("mediaFile").click();
$("mediaFile").onchange = event => {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file || busy || pending) return;
  if (file.type.startsWith("image/")) return addImageFile(file);
  if (["video/mp4","video/quicktime"].includes(file.type) || /\.mov$/i.test(file.name)) {
    return previewVideo({video:file, url:URL.createObjectURL(file)});
  }
  $("message").textContent = "Choose an image, MOV or MP4 file.";
};
$("send").onclick = () => saveTicket(false);
$("go").onclick = () => saveTicket(true);
$("dismissError").onclick = () => $("saveError").close();
function showSaveError(reason) {
  $("saveErrorTitle").textContent = pending ? "Attachment upload failed" : "Couldn’t save ticket";
  $("saveReason").textContent = pending ? pending + " was created. " + reason : String(reason);
  $("saveError").showModal();
}
async function saveTicket(openTicket) {
  if (busy) return;
  if (!config) return $("setupRequired").showModal();
  const note = $("note").innerText.trim();
  const title = $("title").value.trim();
  const priority = priorityMenu.value === "__custom" ? $("customPriority").value.trim() : priorityMenu.value;
  if (!note && !title) return showSaveError("Enter a title or note before saving.");
  const settings = {...config,project:config.code,kind:config[type+"Type"]};
  busy = true;
  document.documentElement.setAttribute("aria-busy", "true");
  try {
    $("message").textContent = (pending ? "Uploading attachments…" : "Saving to Jira…") + keychainHint;
    refresh();
    if (!pending) {
      const description = note ? jiraDescription($("note")) : null;
      pending = await invoke("submit",{settings,note,description,title,priority,key:null,image:null});
      const summary = title || Array.from(note.split(/\r?\n/)[0]).slice(0,125).join("");
      recentIssues.unshift({key:pending, fields:{summary}});
      recentIssues = recentIssues.slice(0,5);
      showRecent(settings);
    }
    while (images.length) {
      const file = images[0];
      const image = file.video ? await readVideo(file.video) : file.png;
      await invoke("submit",{settings,note,key:pending,image,video:!!file.video,
        videoType:file.video?.type || (/\.mov$/i.test(file.video?.name) ? "video/quicktime" : null)});
      if (file.video) URL.revokeObjectURL(file.url);
      images.shift();
    }
    const key = pending;
    pending = null;
    clearDraft();
    $("message").textContent = key + " saved in Jira";
    if (openTicket) {
      try {
        await invoke("visit", {settings, key});
      } catch (error) {
        $("message").textContent = key + " saved. " + error + " Use Copy URL below.";
      }
    }
  } catch(e) {
    $("message").textContent = (pending ? "Ticket created. Upload failed. " : "") + String(e);
    showSaveError(e);
  } finally {
    document.documentElement.removeAttribute("aria-busy");
    busy = false;
    refresh();
    $("note").focus();
  }
}
document.addEventListener("keydown",event=>{
  if (!document.querySelector("dialog[open]") && (event.ctrlKey || event.metaKey) && event.key==="Enter") {
    event.preventDefault();
    $("send").click();
  }
});
refresh();
loadPriorities();
loadRecent();
