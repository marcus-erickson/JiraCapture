const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

function openEditor(invoke) {
  const html = fs.readFileSync(require.resolve("../ui/index.html"), "utf8");
  const elements = Object.fromEntries([...html.matchAll(/ id="([^"]+)"/g)].map(([,id]) =>
    [id, {style:{}, setAttribute(){}, querySelector(){return {};}, click(){return this.onclick();},
      showModal(){this.open=true;}, close(){this.open=false;}}]));
  const {drawing, preview} = elements;
  drawing.getContext = () => ({
    clearRect(){}, save(){}, translate(){}, drawImage(){}, restore(){},
    getImageData(x,y,w,h) {
      assert.deepEqual([x,y,w,h], [0,0,2,3]);
      return {data:new Uint8ClampedArray(w*h*4).fill(123)};
    }
  });
  const app = {
    $:id=>elements[id], preview, invoke, refresh(){},
    ResizeObserver:class { observe(){} },
    Image:class { set src(value){this.onload();} }
  };
  vm.runInNewContext(fs.readFileSync(require.resolve("../ui/editor.js"),"utf8"), app);
  const attachment = {original:"original",png:"original",marks:[{kind:"crop",x:1,y:2,w:2,h:3}]};
  app.editScreenshot(attachment);
  return {elements, attachment};
}

test("copy uses full canvas pixels after cropping and leaves the draft open", async () => {
  const calls = [];
  const {elements,attachment} = openEditor((...args)=>calls.push(args));
  assert.ok(elements.copyImage, "Copy image button is available");
  await elements.copyImage.click();
  assert.equal(calls.length,1);
  const [cmd,bytes,options] = calls[0];
  assert.equal(cmd,"copy_image");
  assert.deepEqual([...new Uint8Array(bytes)],Array(24).fill(123));
  assert.equal(options.headers["x-width"],"2");
  assert.equal(options.headers["x-height"],"3");
  assert.ok(elements.preview.open);
  assert.equal(attachment.png,"original");
  assert.match(elements.copyStatus.textContent,/copied/i);
});

test("clipboard errors are visible and allow retry", async () => {
  const {elements} = openEditor(async ()=>{throw "Clipboard unavailable";});
  await elements.copyImage.click();
  assert.match(elements.copyStatus.textContent,/Clipboard unavailable/);
  assert.equal(elements.copyImage.disabled,false);
  assert.ok(elements.preview.open);
});

test("Command-C and Ctrl-C copy once each without intercepting other keys", async () => {
  const calls = [];
  const {elements} = openEditor(cmd => calls.push(cmd));
  for (const modifier of ["metaKey","ctrlKey"]) {
    let prevented = false;
    elements.preview.onkeydown({key:"c", [modifier]:true, preventDefault(){prevented=true;}});
    assert.ok(prevented);
    await new Promise(resolve=>setImmediate(resolve));
  }
  elements.preview.onkeydown({key:"c"});
  assert.deepEqual(calls,["copy_image","copy_image"]);
});

test("Copy leaves the attachment editable and Done keeps the rendered PNG for Jira", async () => {
  const {elements,attachment} = openEditor(async ()=>{});
  elements.drawing.toDataURL = () => "data:image/png;base64,edited";
  await elements.copyImage.click();
  assert.equal(attachment.png,"original");
  elements.done.click();
  assert.equal(attachment.png,"edited");
  assert.equal(attachment.original,"original");
  assert.equal(elements.preview.open,false);
});
