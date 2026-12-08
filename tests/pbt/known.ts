// Failures FV05 has already found and logged in evidence/defects.md. A signature listed here is reported with its defect ID and status; any other
// failure is NEW. Listing a signature never hides it: `npm run fv05:props` exits 1 while any failure remains, known or new, and the manifest names it.
// A FIXED defect is not listed (it cannot recur). Add a row here in the same change that logs the defect.

export type Known = { readonly defect: string; readonly status: "open"; readonly rootCause: "core" | "oracle" | "contract"; readonly note: string };

export const KNOWN: Readonly<Record<string, Known>> = {
  "clause|I07|I07.2|revoke|I07.2": { defect: "D104", status: "open", rootCause: "contract", note: "I07.2 reads an authority judgment's applicability against the current revoked set; a later revocation of the experiment's key makes a legal falsification look unauthorized. Needs a coordinator decision (move the conjunct to a transition clause, or reverse the falsification)" },
  "clause|I05|I05.4|falsify|I05.4": { defect: "D110", status: "open", rootCause: "contract", note: "I05.4 reads the standing of a qualification's cited evidence now; a later falsify of what the evidence rests on makes a legal grant look unsupported. Same decision as D104" },
  "oracle|oracle|disagree|checkpoint|reject:snapshot_lineage / reject:malformed_payload": { defect: "D111", status: "open", rootCause: "oracle", note: "oracle shape table has no optional members (checkpoint.snapshot of the wrong type)" },
  "oracle|oracle|disagree|proposeSteering|accept / reject:malformed_payload": { defect: "D111", status: "open", rootCause: "oracle", note: "oracle shape table has no optional members (proposeSteering.changes of the wrong type)" },
  "oracle|oracle|disagree|proposePlan|reject:prerequisite_cycle / reject:stale_dependency": { defect: "D112", status: "open", rootCause: "oracle", note: "oracle lacks rule 9 (a DAG revision that depends on an invalid subject) before the cycle check; probable, not confirmed" },
};
