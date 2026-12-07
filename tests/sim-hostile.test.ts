// The hostile-class catalogue: every class of sub-spec §6 (and the coordinator's and carry-forward lists)
// generates instances, none is filtered out, and the independent oracle predicts each hand-written label.

import { describe, expect, it } from "vitest";
import { buildCatalogue, renderHistogram } from "../sim/catalogue.js";
import { CLASSES, generateAll, labelsOf, traceOf } from "../sim/hostile.js";
import { makeRng } from "../sim/prng.js";

const seeds = Array.from({ length: 40 }, (_, i) => i + 1);
const cat = buildCatalogue(seeds);

const SECTION_6 = ["late", "duplicate", "contradictory", "invalid_role", "wrong_scope", "misclassified_failure", "fabricated_evidence", "unqualified_confidence"];
const COORDINATOR = ["stale_epoch", "double_settle", "unknown_id", "malformed_payload", "overspend", "self_delegation", "reviewer_write"];
const CARRY_FORWARD = ["commit_writer", "recommit", "dag_no_independent", "reviewer_impersonation", "falsify_uncertainty", "seed_two_class", "free_identity", "spawn_contract_mismatch", "refine_after_work"];

describe("hostile-class catalogue", () => {
  it("names every class of sub-spec §6, the coordinator's list and the carry-forward rows", () => {
    const ids = CLASSES.map((c) => c.id as string);
    for (const id of [...SECTION_6, ...COORDINATOR, ...CARRY_FORWARD]) expect(ids, id).toContain(id);
  });

  it("every class generated instances over 40 seeds: none is zero", () => {
    for (const r of cat.rows) {
      expect(r.instances, r.id).toBeGreaterThanOrEqual(seeds.length);
      expect(r.steps, r.id).toBeGreaterThan(0);
    }
    expect(cat.rows.length).toBe(CLASSES.length);
  });

  it("hostile events are possible, not filtered: most labelled steps are rejections, and some are accepted by the written text", () => {
    const sum = (k: "reject" | "accept" | "duplicate" | "openGap"): number => cat.rows.reduce((s, r) => s + r[k], 0);
    expect(sum("reject")).toBeGreaterThan(1000);
    expect(sum("accept")).toBeGreaterThan(100);
    expect(sum("duplicate")).toBeGreaterThan(20);
    expect(sum("openGap")).toBeGreaterThan(0);
  });

  it("the oracle, written independently, predicts every label exactly: no mismatch, no bracketing by an unmodelled check", () => {
    expect(cat.mismatches).toEqual([]);
    for (const r of cat.rows) expect(r.agree, r.id).toBe(r.steps);
  });

  it("the labels exercise all 39 rejection reasons of the contract", () => {
    expect(Object.entries(cat.reasons).filter(([, n]) => n === 0).map(([k]) => k)).toEqual([]);
  });

  it("the histogram the script writes is this same catalogue", () => {
    const md = renderHistogram(cat);
    for (const c of CLASSES) expect(md).toContain(`\`${c.id}\``);
    expect(md).toContain("Reasons with no labelled instance: none.");
  });
});

describe("instances are well formed", () => {
  it("every instance replays from its honest prefix with fresh event IDs", () => {
    for (const seed of [1, 2, 3]) {
      const { scripts, instances } = generateAll(seed, makeRng(seed));
      for (const i of instances) {
        const tr = traceOf(scripts.find((s) => s.name === i.script)!, i);
        const ids = tr.map((e) => e.id);
        const labelled = labelsOf(i).map((l) => tr[l.index]!);
        // only a `duplicate` label may reuse an ID, and only one that is in the prefix
        const dupLabels = i.steps.filter((s) => s.expect.kind === "duplicate").length;
        expect(ids.length - new Set(ids).size, `${i.class}: ${i.note}`).toBe(dupLabels);
        expect(labelled.length).toBe(i.steps.length);
      }
    }
  });
});
