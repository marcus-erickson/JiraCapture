const test = require("node:test");
const assert = require("node:assert/strict");
const {jiraDescription, webLink} = require("../ui/description.js");

const text = value => ({nodeType:3, nodeValue:value});
const el = (tagName,...childNodes) => ({tagName, childNodes, nodeType:1});
const paragraph = (...content) => ({type:"paragraph", content});
const plain = value => ({type:"text",text:value});

test("rich description keeps nested marks, hard breaks and separate paragraphs",()=>{
  const draft=el("DIV",el("B",el("I",text("Expected"))),el("BR"),text("One"),
    el("DIV",el("U",text("Two")),el("STRIKE",text("Three"))));
  assert.deepEqual(jiraDescription(draft),{type:"doc",version:1,content:[
    paragraph({...plain("Expected"),marks:[{type:"strong"},{type:"em"}]},{type:"hardBreak"},plain("One")),
    paragraph({...plain("Two"),marks:[{type:"underline"}]},{...plain("Three"),marks:[{type:"strike"}]})
  ]});
});

test("ordered and nested bullet items have Jira paragraph children",()=>{
  const list=el("OL",el("LI",text("One"),el("UL",el("LI",text("Two")))));
  assert.deepEqual(jiraDescription(el("DIV",list)).content,[{type:"orderedList",content:[
    {type:"listItem",content:[paragraph(plain("One")),{type:"bulletList",content:[
      {type:"listItem",content:[paragraph(plain("Two"))]}
    ]}]}
  ]}]);
});

test("only absolute web links become Jira links",()=>{
  const link=href=>({...el("A",text("open")),getAttribute:()=>href});
  const href="https://example.com/details";
  assert.equal(webLink("javascript:alert(1)"),null);
  assert.deepEqual(jiraDescription(el("DIV",link(href),link("file:///private"))).content,[
    paragraph({...plain("open"),marks:[{type:"link",attrs:{href}}]},plain("open"))
  ]);
});
