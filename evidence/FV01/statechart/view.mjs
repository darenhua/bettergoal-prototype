const ACTOR = { queued: "Queued", running: "Running (holds slot)", waiting: "Waiting (slot released)", cancelReq: "Cancel requested", returned: "Returned", closed: "Closed", cancelled: "Cancelled" };
const STAND = { proposed: "Proposed", authorized: "Authorized (reversible)", accepted: "Accepted", stale: "Stale", falsified: "Falsified", rejected: "Rejected" };
export const title = "Contract v0 lifecycle: actor, reservation, subject version";
export const state = (v) => ({
  Actor: ACTOR[v.actor],
  Reservation: v.res === "open" ? "Escrow open" : "Settled",
  Subject: STAND[v.standing],
});
export const step = (a) => ({
  dispatch: "dispatch",
  yield: "yield (waits on child or message)",
  submitReturn: "submitReturn",
  submitReturnCancelled: "submitReturn (outcome cancelled)",
  fail: "fail (attempt failed)",
  cancelQueued: "cancel",
  cancel: "cancel or tick past deadline",
  tick: "cancel or tick past deadline",
  settle: "settle (charge once, refund rest)",
  proposePlan: "policy-granted proposal",
  recordJudgment: null,
  recordReject: "required reject",
  commit: "commit / integrate [all required applicable accepts]",
  revoke: "revoke, dependency invalid or superseded, contract superseded",
  falsify: "falsify",
  Done: null,
}[a] ?? null);
