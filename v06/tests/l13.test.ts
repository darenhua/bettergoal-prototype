// L13 / U32 regression: "valid when recorded" is separate from "currently valid". A later legal revocation withholds current
// acceptance (derived from current refs) but never makes recorded history look unauthorized to a K-predicate.
import { describe, expect, it } from "vitest";
import { derive } from "../core/derive.js";
import { checkInvariants } from "../core/invariants.js";
import type { Artifact, State } from "../core/types.js";
import { canon, last, values } from "../core/util.js";
import { Director, rej } from "../world/director.js";
import { publish, review } from "../world/flows.js";
import { makeSeed, rref } from "../world/seed.js";
import { handSteps } from "./helpers.js";

const ok = (s: State) => checkInvariants(s).filter((x) => !x.ok);
const naive = (s: State): string[] => {
  // the v1 FV05 bug: re-judge every recorded acceptance and judgment against TODAY's qualifications
  const out: string[] = [];
  const cur = (id: string) => last(s.objects.qualifications[id]);
  for (const acc of values(s.acceptances)) for (const jid of acc.judgments) {
    const j = s.objects.judgments[jid]!;
    const q = cur(j.qualification.id);
    if (!q || !q.active || q.rev !== j.qualification.rev) out.push(`${acc.batch}/${j.slot} unauthorized now (${j.qualification.id})`);
  }
  for (const j of values(s.objects.judgments)) { const q = cur(j.qualification.id); if (j.counted.ok && (!q || !q.active)) out.push(`${j.id} counted but ${j.qualification.id} inactive now`); }
  return out;
};

function stageAccept(dir: Director, id: string, a: Artifact, contract: string, evaluation: string): void {
  dir.req("N0", { kind: "revise", mode: "stage", batch: { id, expects: [], contract: rref(contract), evidence: [], ops: [
    { op: "putObject", object: a }, { op: "setHead", artifact: a.id, level: "trial", rev: a.rev }, { op: "setHead", artifact: a.id, level: "accepted", rev: a.rev }] } }, `stage ${id}`);
  review(dir, "N0", { evaluation, batch: id });
  publish(dir, "N0", id);
}
function mini(): Director {
  const dir = new Director();
  dir.chapter("l13", "revocation after acceptance", ["U32"]);
  dir.rt({ kind: "seed", seed: JSON.parse(JSON.stringify(makeSeed())) }, "seed");
  dir.dispatch("N0");
  // A: S0 accepted with Q:codex-doc in its required slot
  const s0 = dir.headArtifact("S0");
  stageAccept(dir, "B:a", { ...s0, rev: s0.rev + 1, content: "spec", body: { kind: "spec", elements: [{ id: "S0#a", text: "a", criteria: ["c1"] }] }, needs: [] }, "C:trial", "ev.a.1");
  // B consumes A: D0 declares a need on the accepted anchor S0#a (it also depends on A through its own validity)
  const d0 = dir.headArtifact("D0");
  stageAccept(dir, "B:b", { ...d0, rev: d0.rev + 1, content: "plan", needs: [dir.need("S0#a")] }, "C:boundary", "ev.b.1");
  // C is independent: R0 accepted under different qualifications, no need on A
  const r0 = dir.headArtifact("R0");
  stageAccept(dir, "B:c", { ...r0, rev: r0.rev + 1, content: "results", needs: [] }, "C:boundary", "ev.c.1");
  return dir;
}
const revoke = (dir: Director, rev = 2): void => {
  dir.req("N0", { kind: "revise", mode: "stage", batch: { id: "B:revoke", expects: [], contract: rref("C:trial"), evidence: [], ops: [
    { op: "putObject", object: { kind: "qualification", id: "Q:codex-doc", rev, capability: "review:source-faithful", assessorVersion: "codex-astra-1", scope: "I0", evidence: [{ id: "J:ev.b.1.extraction", rev: 1 }], active: false, createdBy: "N0" } }] } }, "stage the revocation, citing an independent runner judgment");
  publish(dir, "N0", "B:revoke", "publish the trust revision (independent evidence, trust authority, no self-qualification)");
};

describe("U32 revocation after acceptance (L13)", () => {
  it("before the revocation A, B and C are all currently accepted", () => {
    const d = derive(mini().s);
    for (const a of ["S0", "D0", "R0"]) expect(d.validAccepted(a), a).toBe(true);
  });
  it("revocation withholds A and its declared consumer B, leaves independent C valid, and no K predicate flags the legal history", () => {
    const dir = mini();
    const before = dir.s;
    expect(ok(before)).toEqual([]);
    expect(naive(before)).toEqual([]);
    revoke(dir);
    const after = dir.s;
    const d = derive(after);
    // derived current validity
    expect(d.validAccepted("S0")).toBe(false);
    expect(d.validAccepted("D0")).toBe(false); // B consumes A
    expect(d.validAccepted("R0")).toBe(true); // C is independent
    expect(d.invalidReasons({ id: "S0", rev: 2 }).join()).toContain("Q:codex-doc");
    expect(d.invalidReasons({ id: "D0", rev: 2 }).join()).toContain("S0#a");
    // history is untouched: heads, acceptance records and judgments are byte-equal
    expect(after.refs.head["S0"]!.accepted).toBe(2);
    expect(canon(after.acceptances)).toBe(canon(before.acceptances));
    expect(canon(after.objects.judgments)).toBe(canon(before.objects.judgments));
    expect(Object.values(after.objects.judgments).every((j) => j.counted.ok)).toBe(true);
    // every K group still holds (L13: invariants do not re-judge recorded authority)
    expect(ok(after)).toEqual([]);
    // the naive predicate (judging history against today's revocations) would have raised a false violation
    expect(naive(after).length).toBeGreaterThan(0);
    // M8 reached the owner
    expect(Object.values(after.messages).some((m) => m.rule === "M8")).toBe(true);
    // the evidence is retained and a favorable optional judgment cannot substitute: re-requesting the revoked slot is refused
    const s0 = dir.headArtifact("S0");
    dir.req("N0", { kind: "revise", mode: "stage", batch: { id: "B:a2", expects: [], contract: rref("C:trial"), evidence: [], ops: [{ op: "putObject", object: { ...s0, rev: s0.rev + 1, content: "spec2" } }] } }, "stage a new candidate");
    dir.req("N0", { kind: "review", evaluation: "ev.a2.1", subject: dir.batchPin("B:a2"), contract: dir.cpin(rref("C:trial")), slots: ["faithful"], budget: { units: 3, steps: 2, deadline: 100_000 } }, "review under the revoked qualification", rej("K5-slot-authority"));
  });
  it("a judgment recorded after the revocation is stored as not counted (authority checked once, at recording time)", () => {
    const dir = new Director();
    dir.chapter("l13b", "revocation while the review is in flight (U33)", ["U33"]);
    dir.rt({ kind: "seed", seed: JSON.parse(JSON.stringify(makeSeed())) }, "seed");
    dir.dispatch("N0");
    const m = mini; void m;
    // run the same A/B/C setup inside this director
    const s0 = dir.headArtifact("S0");
    stageAccept(dir, "B:a", { ...s0, rev: s0.rev + 1, content: "spec", body: { kind: "spec", elements: [{ id: "S0#a", text: "a", criteria: ["c1"] }] }, needs: [] }, "C:trial", "ev.a.1");
    const d0 = dir.headArtifact("D0");
    stageAccept(dir, "B:b", { ...d0, rev: d0.rev + 1, content: "plan", needs: [dir.need("S0#a")] }, "C:boundary", "ev.b.1");
    const s1 = dir.headArtifact("S0");
    dir.req("N0", { kind: "revise", mode: "stage", batch: { id: "B:a2", expects: [], contract: rref("C:trial"), evidence: [], ops: [
      { op: "putObject", object: { ...s1, rev: s1.rev + 1, content: "spec2" } }, { op: "setHead", artifact: "S0", level: "trial", rev: s1.rev + 1 }, { op: "setHead", artifact: "S0", level: "accepted", rev: s1.rev + 1 }] } }, "stage S0 rev 3");
    dir.req("N0", { kind: "review", evaluation: "ev.a2.1", subject: dir.batchPin("B:a2"), contract: dir.cpin(rref("C:trial")), slots: ["faithful"], budget: { units: 3, steps: 2, deadline: 100_000 } }, "request the review while Q:codex-doc is active");
    revoke(dir);
    const at = dir.s.attempts["A:ev.a2.1.faithful"]!;
    dir.dispatch(at.actor);
    dir.rt({ kind: "effectResult", review: { attempt: at.id, assessor: at.actor, qualification: { id: "Q:codex-doc", rev: 1 }, verdict: "accept", findings: [], evidence: [], usage: { units: 1, steps: 1 } } }, "the review returns after the revocation");
    const j = dir.s.objects.judgments["J:ev.a2.1.faithful"]!;
    expect(j.verdict).toBe("accept");
    expect(j.counted.ok).toBe(false);
    expect(j.counted.reasons.join(" ")).toMatch(/revoked/);
    publish(dir, "N0", "B:a2", "publish on an uncounted judgment", rej("K5-acceptance-complete"));
    expect(ok(dir.s)).toEqual([]);
  });
  it("in the real world, any qualification revision keeps every frame K-clean and withholds acceptance by derivation only", () => {
    const steps = handSteps();
    const fin = steps[steps.length - 1]!.res.state;
    const revised = Object.keys(fin.objects.qualifications).filter((q) => fin.objects.qualifications[q]!.length > 1);
    if (revised.length === 0) return; // chapter 9 (trust) not yet in the world: the mini cases above carry the regression
    const d = derive(fin);
    const withheld = Object.keys(fin.refs.head).filter((a) => fin.refs.head[a]!.accepted !== undefined && !d.validAccepted(a));
    expect(withheld.length).toBeGreaterThan(0);
    expect(ok(fin)).toEqual([]);
    for (const st of steps) expect(checkInvariants(st.res.state).filter((x) => !x.ok)).toEqual([]);
  });
});
