import { expect, it } from "vitest";
import { holesFor, MAX_HOLES } from "../../v06/web/server/ticket-holes.js";

it.each(["researcher", "founder", "indie-hacker"])(
  "retains a two-pixel strip of paper between neighboring punches on the %s ticket",
  (id) => {
    const punches = holesFor(id, MAX_HOLES);
    expect(punches).toHaveLength(MAX_HOLES);
    for (const [i, a] of punches.entries()) {
      for (const b of punches.slice(i + 1)) {
        const horizontalGap = Math.max(a.x - (b.x + b.size), b.x - (a.x + a.size));
        const verticalGap = Math.max(a.y - (b.y + b.size), b.y - (a.y + a.size));
        expect(Math.max(horizontalGap, verticalGap)).toBeGreaterThanOrEqual(2);
      }
    }
  },
);
