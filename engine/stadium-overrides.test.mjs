import test from "node:test";
import assert from "node:assert/strict";
import { getStadiumObjectPath } from "./stadium-overrides.mjs";
test("stable object path is relative to the imported stadium root", () => {
  const root = { children: [], traverse(fn) { fn(this); } };
  const group = { name: "North Stand", type: "Group", parent: root, children: [] };
  const mesh = { name: "Seat Row", type: "Mesh", parent: group, children: [] };
  root.children.push(group); group.children.push(mesh);
  assert.equal(getStadiumObjectPath(mesh, root), "North Stand[0]/Seat Row[0]");
});
test("objects outside the root have no stadium path", () => {
  const root = { children: [] };
  const other = { name: "Other", type: "Mesh", parent: null };
  assert.equal(getStadiumObjectPath(other, root), "");
});
