const test = require("node:test");
const assert = require("node:assert/strict");
const {region, elapsed} = require("../ui/region.js");

test("reverse drag on a scaled negative-coordinate display", () => {
  const area = region({x:900,y:550},{x:100,y:50},{x:-2000,y:0,w:2000,h:1200},1000,600);
  assert.deepEqual(area,{x:-1800,y:100,w:1600,h:1000});
});
test("limit playback time excludes pauses", () => {
  assert.equal(elapsed(5000, 1000, 3500), 7500);
  assert.equal(elapsed(5000, null, 3500), 5000);
});
