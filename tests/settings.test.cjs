const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

function startApp(config = null, invoke = async () => []) {
  const html = fs.readFileSync(require.resolve("../ui/index.html"), "utf8");
  const elements = Object.fromEntries([...html.matchAll(/ id="([^"]+)"/g)].map(([,id]) =>
    [id, {childNodes:[], innerText:"", value:"", append(){}, focus(){}, replaceChildren(){}, click(){ return this.onclick(); },
      showModal(){ this.open = true; }, close(){ this.open = false; }}]));
  const settings = {addEventListener(){}, showModal(){ this.open = true; }};
  const calls = [];
  const document = {
    documentElement:{setAttribute(){},removeAttribute(){}},
    createElement:()=>({append(){}, setAttribute(){}}),
    getElementById: id => elements[id],
    querySelector: selector => selector === "dialog" ? settings : selector === "form" ? {} : null,
    addEventListener(event, handler){ this[event] = handler; }
  };
  vm.runInNewContext(fs.readFileSync(require.resolve("../ui/app.js"), "utf8"), {
    jiraDescription:require("../ui/description.js").jiraDescription, document, navigator:{userAgent:"Macintosh"}, Option: class {}, localStorage:{getItem:()=>JSON.stringify(config)},
    window:{__TAURI__:{core:{invoke:async command => { calls.push(command); return invoke(command); }}}}
  });
  return {elements, settings, calls, document};
}

test("saving without Jira setup warns before opening settings and keeps the draft", async () => {
  const {elements,settings,calls,document} = startApp();
  elements.note.innerText = "Draft";
  for (const button of [elements.send, elements.go]) {
    await button.click();
    assert.ok(elements.setupRequired?.open, "show the missing settings warning");
    elements.backToDraft.click();
    assert.equal(elements.setupRequired.open, false);
  }
  document.keydown({key:"Enter", metaKey:true, preventDefault(){}});
  assert.ok(elements.setupRequired.open);
  assert.deepEqual(calls, []);
  await elements.openSettings.click();
  assert.equal(elements.setupRequired.open, false);
  assert.ok(settings.open);
  assert.equal(elements.note.innerText, "Draft");
  assert.ok(!calls.includes("submit"));
});

const account = {site:"example", code:"TEST", bugType:"Bug"};

test("recent tickets show the failure reason and allow retry", async () => {
  let offline = true;
  const {elements} = startApp(account, async command => {
    if (command === "recent" && offline) throw "Jira 403";
    return [];
  });
  await new Promise(resolve => setImmediate(resolve));
  assert.match(elements.recent.textContent, /403/);
  assert.equal(elements.retryRecent.hidden, false);
  offline = false;
  await elements.retryRecent.click();
  assert.equal(elements.retryRecent.hidden, true);
  assert.match(elements.recent.textContent, /No tickets/);
});

test("failed save shows the reason and keeps the draft without resubmitting", async () => {
  const {elements,calls} = startApp(account, async command => {
    if (command === "submit") throw "Jira 400";
    return [];
  });
  elements.note.innerText = "Draft";
  await elements.go.click();
  assert.ok(elements.saveError.open);
  assert.match(elements.saveReason.textContent, /400/);
  elements.dismissError.click();
  assert.equal(elements.note.innerText, "Draft");
  assert.equal(calls.filter(c => c === "submit").length, 1);
});

test("empty save explains what to enter without contacting Jira to submit", async () => {
  const {elements,calls} = startApp(account);
  await elements.send.click();
  assert.ok(elements.saveError.open);
  assert.match(elements.saveReason.textContent, /title or note/i);
  assert.ok(!calls.includes("submit"));
});

test("while saving, show progress and prevent double submission", async () => {
  let reject;
  const {elements,calls} = startApp(account, command => command === "submit"
    ? new Promise((_, fail) => { reject = fail; }) : []);
  elements.title.value = "Draft";
  const saving = elements.send.click();
  assert.match(elements.message.textContent, /Saving/);
  await elements.send.click();
  assert.equal(calls.filter(c => c === "submit").length, 1);
  reject("Connection interrupted");
  await saving;
  assert.equal(elements.send.disabled, false);
  assert.match(elements.saveReason.textContent, /Connection interrupted/);
});

test("successful save clears the draft and confirms the returned Jira key", async () => {
  const {elements,calls} = startApp(account, command => command === "submit" ? "TEST-42" : []);
  await new Promise(resolve => setImmediate(resolve));
  elements.title.value = "Example";
  await elements.send.click();
  assert.equal(elements.title.value, "");
  assert.match(elements.message.textContent, /TEST-42 saved/);
  assert.equal(calls.filter(c => c === "submit").length, 1);
});
