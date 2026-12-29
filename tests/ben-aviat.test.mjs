// El que encara no s'obre (src/lib/soon.ts): ni per la pestanya ni per l'adreça, i l'ajuda no hi porta.
import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./support/app.mjs";

const { SOON } = await load("lib/soon.ts");
const { mainTabs } = await load("lib/my-groups.ts");
const { TASKS } = await load("lib/help-tasks.ts");

test("la pestanya d'Estadístiques avisa, i la resta s'obren", () => {
  const group = { id: "g", area: "artist", sections: ["inici", "cancons", "equip", "documents"] };
  for (const pages of [mainTabs(group, "artist"), mainTabs(null, "manager")]) assert.deepEqual(pages.filter((p) => p.soon).map((p) => p.key), SOON.stats ? ["estadistiques"] : []);
});

test("l'ajuda no envia ningú a un lloc tancat", () => {
  const marks = TASKS.flatMap((t) => t.steps.map((s) => s.help));
  if (SOON.stats) assert.deepEqual(TASKS.filter((t) => t.route.includes("/estadistiques")).map((t) => t.id), []);
  if (SOON.newRider) assert.ok(!marks.includes("grup-rider-nou"));
  if (SOON.contracts) assert.ok(!marks.includes("bolo-contracte"));
});
