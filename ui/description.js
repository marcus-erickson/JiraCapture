// Convert only the formatting supported by the toolbar into Jira document nodes.
function webLink(value) {
  try {
    const url = new URL(value);
    if (["http:", "https:"].includes(url.protocol)) return url.href;
  } catch {}
  return null;
}

function jiraDescription(root) {
  const tags = {B:"strong",STRONG:"strong",I:"em",EM:"em",U:"underline",S:"strike",STRIKE:"strike",DEL:"strike"};
  const paragraph = content => ({type:"paragraph", content});

  function blocks(parent, inherited = []) {
    const result = [];
    let line = [];
    function flush() {
      if (line.length) result.push(paragraph(line));
      line = [];
    }
    function visit(node, marks) {
      if (node.nodeType === 3) {
        const parts = node.nodeValue.split(/\r?\n/);
        parts.forEach((text,i) => {
          if (i) line.push({type:"hardBreak"});
          if (text) line.push(marks.length ? {type:"text",text,marks} : {type:"text",text});
        });
        return;
      }
      const tag = node.tagName;
      if (!tag) return;
      if (tag === "BR") {
        if (node !== parent.lastChild) line.push({type:"hardBreak"});
        return;
      }
      if (tag === "OL" || tag === "UL") {
        flush();
        const content = [];
        for (const child of node.childNodes) {
          if (child.tagName !== "LI") continue;
          const items = blocks(child, marks);
          if (items[0]?.type !== "paragraph") items.unshift(paragraph([]));
          content.push({type:"listItem",content:items});
        }
        if (content.length) result.push({type:tag==="OL" ? "orderedList" : "bulletList",content});
        return;
      }
      if (["DIV","P","LI","BLOCKQUOTE","PRE","H1","H2","H3"].includes(tag)) {
        flush();
        const children = blocks(node, marks);
        result.push(...(children.length ? children : [paragraph([])]));
        return;
      }
      const next = new Map(marks.map(mark=>[mark.type,mark]));
      function mark(type) { next.set(type,{type}); }
      if (tags[tag]) mark(tags[tag]);
      const style = node.style;
      if (style?.fontWeight === "bold" || Number(style?.fontWeight) >= 600) mark("strong");
      if (style?.fontStyle === "italic") mark("em");
      if (style?.textDecorationLine?.includes("underline")) mark("underline");
      if (style?.textDecorationLine?.includes("line-through")) mark("strike");
      if (tag === "A") {
        const href = webLink(node.getAttribute("href"));
        if (href) next.set("link",{type:"link",attrs:{href}});
      }
      for (const child of node.childNodes) visit(child,[...next.values()]);
    }
    for (const node of parent.childNodes) visit(node,inherited);
    flush();
    return result;
  }
  return {type:"doc", version:1, content:blocks(root)};
}

if (typeof module !== "undefined") module.exports = {jiraDescription, webLink};
