const noteEditor = $("note");
const formatButtons = $("format").querySelectorAll("[data-command]");
const linkDialog = $("linkDialog");
let linkRange;

function selectedRange() {
  const selection = window.getSelection();
  if (!selection.rangeCount) return null;
  const range = selection.getRangeAt(0);
  return noteEditor.contains(range.commonAncestorContainer) ? range : null;
}

function updateToolbar() {
  const range = selectedRange();
  for (const button of formatButtons) {
    button.setAttribute("aria-pressed", String(!!range && document.queryCommandState(button.dataset.command)));
  }
}

// Keep the text selection when clicking the toolbar. Native editing commands
// participate in the webview's undo stack, including list changes.
$("format").onmousedown = event => event.preventDefault();
document.addEventListener("selectionchange", updateToolbar);
function formatSelection(command) {
  noteEditor.focus();
  document.execCommand(command);
  updateToolbar();
}
for (const button of formatButtons) button.onclick = () => formatSelection(button.dataset.command);
$("clearFormat").onclick = () => {
  formatSelection("unlink");
  formatSelection("removeFormat");
};

$("linkButton").onclick = () => {
  noteEditor.focus();
  linkRange = selectedRange()?.cloneRange();
  if (!linkRange) return;
  const start = linkRange.startContainer;
  const anchor = (start.parentElement?.closest("a") || start.closest?.("a"));
  if (anchor && anchor.contains(linkRange.endContainer)) linkRange.selectNode(anchor);
  $("removeLink").hidden = !anchor;
  $("linkText").value = linkRange.toString();
  $("linkUrl").value = anchor?.href || "";
  $("linkUrl").setCustomValidity("");
  linkDialog.showModal();
  $("linkUrl").focus();
  $("linkUrl").select();
};
function restoreLinkSelection() {
  linkDialog.close();
  noteEditor.focus();
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(linkRange);
}
$("cancelLink").onclick = restoreLinkSelection;
$("removeLink").onclick = () => {
  restoreLinkSelection();
  formatSelection("unlink");
};
$("linkUrl").oninput = () => $("linkUrl").setCustomValidity("");
$("linkForm").onsubmit = event => {
  event.preventDefault();
  const href = webLink($("linkUrl").value.trim());
  if (!href) {
    $("linkUrl").setCustomValidity("Enter an http:// or https:// address.");
    return $("linkUrl").reportValidity();
  }
  const anchor = document.createElement("a");
  anchor.href = href;
  anchor.textContent = $("linkText").value.trim() || href;
  restoreLinkSelection();
  document.execCommand("insertHTML", false, anchor.outerHTML);
};
noteEditor.onclick = event => {
  if (event.target.closest("a")) event.preventDefault();
};
noteEditor.onkeydown = event => {
  if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey || event.isComposing) return;
  const key = event.key.toLowerCase();
  const command = {b:"bold", i:"italic", u:"underline"}[key];
  if (!command && key !== "k") return;
  event.preventDefault();
  if (command) formatSelection(command);
  else $("linkButton").click();
};

// Rebuild pasted markup from a small allowlist. Never insert external HTML,
// images, styles or event handlers into the app's privileged document.
function cleanPaste(html) {
  const template = document.createElement("template");
  template.innerHTML = html;
  const safe = document.createElement("div");
  const allowed = new Set(["P","DIV","BR","B","STRONG","I","EM","U","S","STRIKE","UL","OL","LI","A"]);
  function copy(parent, target) {
    for (const item of parent.childNodes) {
      if (item.nodeType === 3) {
        target.append(item.nodeValue);
        continue;
      }
      if (item.nodeType !== 1 || ["STYLE","SCRIPT","TEMPLATE","SVG"].includes(item.tagName)) continue;
      const href = item.tagName === "A" && webLink(item.getAttribute("href"));
      if (!allowed.has(item.tagName) || (item.tagName === "A" && !href)) {
        copy(item,target);
        continue;
      }
      const child = document.createElement(item.tagName);
      if (href) child.href = href;
      copy(item,child);
      target.append(child);
    }
  }
  copy(template.content,safe);
  return safe.textContent.trim() ? safe.innerHTML : "";
}
noteEditor.onpaste = event => {
  if ([...event.clipboardData.files].some(file=>file.type.startsWith("image/"))) return;
  event.preventDefault();
  const html = cleanPaste(event.clipboardData.getData("text/html"));
  if (html) document.execCommand("insertHTML",false,html);
  else document.execCommand("insertText",false,event.clipboardData.getData("text/plain"));
};
noteEditor.ondrop = event => event.preventDefault();
