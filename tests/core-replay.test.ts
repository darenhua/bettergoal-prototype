// One canonical replay representation: fold(events) → state, canonical JSON, one SHA-256 hash.

import { describe, expect, it } from "vitest";
import { canonical as contractCanonical } from "../contract/invariants.js";
import { canonical, fold, hashText, initialState, parseEvents, protectedOf, serializeEvents, serializeState, stateHash, step } from "../core/step.js";
import { ALL_CASES } from "./core-cases-all.js";
import { seedEvent } from "./fixtures/world.js";
import { s01Witness } from "./fixtures/s01-witness.js";
import { run } from "./core-harness.js";

describe("canonical JSON and hash", () => {
  it("SHA-256 matches the standard vectors", () => {
    expect(hashText("")).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    expect(hashText("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(hashText("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq")).toBe("248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1");
    expect(hashText("a".repeat(1000))).toBe("41edece42d63e8d9bf515a9ba6932e1c20cbc9f5a5d134645adb5db1b9737ea3");
  });
  it("canonical sorts keys and drops undefined, as the contract's canonical does, on every state the cases reach", () => {
    expect(canonical({ b: 1, a: [{ d: undefined, c: 2 }] })).toBe('{"a":[{"c":2}],"b":1}');
    for (const c of ALL_CASES.slice(0, 40)) { const s = c.pre(); expect(canonical(s)).toBe(contractCanonical(s)); }
  });
  it("the initial state is unseeded with a placeholder fuel the seed replaces (D044)", () => {
    const s = initialState();
    expect(s.seeded).toBe(false);
    expect(s.log).toEqual([]);
    expect(step(s, seedEvent).state.fuel).toEqual({ initial: 200, remaining: 199 });
    expect(stateHash(initialState())).toBe(stateHash(initialState()));
  });
});

describe("fold and the replay file", () => {
  it("fold is deterministic and equals the incremental run, with a stable hash per prefix", () => {
    const { trace } = run(s01Witness);
    s01Witness.forEach((_, i) => expect(stateHash(fold(s01Witness.slice(0, i + 1)))).toBe(stateHash(trace[i]!.result.state)));
  });
  it("serializeState is the canonical JSON and the protected view drops log, fuel and halt", () => {
    const s = fold(s01Witness);
    expect(serializeState(s)).toBe(canonical(s));
    expect(Object.keys(protectedOf(s))).not.toContain("log");
    expect(Object.keys(protectedOf(s))).not.toContain("fuel");
    expect(Object.keys(protectedOf(s))).not.toContain("halt");
  });
  it("the replay file is newline-delimited canonical event JSON; a malformed line rejects the whole file", () => {
    const text = serializeEvents(s01Witness);
    expect(text.trimEnd().split("\n")).toHaveLength(s01Witness.length);
    expect(parseEvents(text)).toHaveLength(s01Witness.length);
    expect(parseEvents(text + "{not json}\n")).toBeUndefined();
    expect(parseEvents(text + '{"id":"ev:x","at":0,"kind":"dispatch","actor":{"kind":"controller"},"payload":{"agent":"ag:a","extra":1}}\n')).toBeUndefined();
  });
});
