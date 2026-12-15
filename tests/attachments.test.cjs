const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const source = name => fs.readFileSync(require.resolve("../ui/" + name), "utf8");

function draft(capture) {
  const node = () => ({
    children:[], innerText:"", value:"", focus(){}, setAttribute(){},
    append(...items){this.children.push(...items);},
    replaceChildren(...items){this.children=items;},
    showModal(){this.open=true;}, close(){this.open=false;},
    click(){return this.onclick({});}
  });
  const elements=Object.fromEntries([...source("index.html").matchAll(/ id="([^"]+)"/g)].map(([,id])=>[id,node()]));
  const requests=[];
  const invoke=async (command,args)=>{
    if(command==="submit"){requests.push(args);return "TEST-23";}
    if(command==="capture" || command==="record_mac") return capture(command);
    return [];
  };
  const app=vm.createContext({
    editScreenshot(attachment){elements.preview.attachment=attachment;elements.preview.showModal();},
    document:{getElementById:id=>elements[id],querySelector:()=>({addEventListener(){}}),
      documentElement:{setAttribute(){},removeAttribute(){}},addEventListener(){},createElement:node},
    window:{__TAURI__:{core:{invoke}},addEventListener(){}},
    navigator:{userAgent:"Macintosh"},Option:class{},Image:class{},Blob,URL,
    FileReader:class {async readAsDataURL(blob){
      this.result="data:"+blob.type+";base64,"+Buffer.from(await blob.arrayBuffer()).toString("base64");
      this.onload();
    }},
    localStorage:{getItem:()=>JSON.stringify({code:"TEST",bugType:"Bug"})}
  });
  for(const file of ["app.js","recording.js"]) vm.runInContext(source(file),app);
  elements.title.value="Draft";
  return {elements,requests};
}

test("Mac screenshot and confirmed recording stay in the draft until uploaded to one ticket",async()=>{
  const {elements:e,requests}=draft(command=>command==="capture"?"cG5n":new Uint8Array([1,2,3]).buffer);
  await e.capture.click();
  assert.equal(e.images.children.length,1);
  assert.equal(e.images.children[0].children[0].children[0].src,"data:image/png;base64,cG5n");
  assert.equal(e.recordVideo.hidden,false);
  await e.recordVideo.click();
  assert.ok(e.playback.open);
  assert.equal(e.images.children.length,1);
  e.attach.click();
  assert.equal(e.images.children.length,2);
  assert.equal(requests.length,0);
  await e.send.click();
  assert.deepEqual(requests.map(r=>[r.key,r.image]),[[null,null],["TEST-23","cG5n"],["TEST-23","AQID"]]);
  assert.equal(requests[2].videoType,"video/quicktime");
  assert.equal(e.images.children.length,0);
});

test("denied capture offers Mac settings without losing earlier attachments",async()=>{
  let denied=false;
  const {elements:e}=draft(()=>{if(denied)throw "SCREEN_CAPTURE_DENIED";return "cG5n";});
  await e.capture.click();
  denied=true;
  await e.capture.click();
  assert.ok(e.capturePermission.open);
  assert.equal(e.images.children.length,1);
  assert.equal(e.capture.disabled,false);
});

test("selecting an existing MP4 only adds it after review and keeps its media type",async()=>{
  const {elements:e,requests}=draft(()=>{throw Error("Unexpected screen capture");});
  const file=new File([new Uint8Array([1,2,3])],"clip.mp4",{type:"video/mp4"});
  e.mediaFile.onchange({target:{files:[file],value:"clip.mp4"}});
  assert.ok(e.playback.open);
  assert.equal(e.images.children.length,0);
  e.attach.click();
  assert.equal(e.images.children.length,1);
  await e.send.click();
  assert.equal(requests[1].videoType,"video/mp4");
  assert.equal(requests[1].key,"TEST-23");
});

test("capturing immediately opens markup with the same image already attached",async()=>{
  const {elements:e,requests}=draft(()=>"cG5n");
  await e.capture.click();
  assert.equal(e.images.children.length,1);
  assert.ok(e.preview.open);
  assert.equal(e.preview.attachment.original,"cG5n");
  e.preview.attachment.png="ZWRpdA==";
  e.preview.close();
  await e.send.click();
  assert.equal(requests[1].image,"ZWRpdA==");
});
