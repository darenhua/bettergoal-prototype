/-
FV06 task 3: budget conservation of the reducer's escrow, for all naturals.

Source of truth (line numbers are of this worktree):
* docs/contract-v3.md:298-311 (§7). Conservation
  `free + reserve + Σ held(open) + Σ charged(all) = initial` and `spent = Σ charged`
  (I09.2, I09.3); child reservations carved from the parent's `held`; review
  reservations drawn from `reserve`; settle charges `actual` once and refunds
  `held − actual` to the source.
* contract/invariants.ts:80-81 (I09.2, I09.3 text), 978-979 (I09.2, I09.3 checks),
  84 and 985-986 (I09.6: settled holds nothing, open has charged 0).
* core/h-grow.ts:95-116 `seed`: root reservation, `source: "free"`, held = rootEnvelope,
  free = initial − reserve − rootEnvelope, guarded by reserve + rootEnvelope ≤ initial.
* core/h-actors.ts:41-92 `requestSpawn` (source selection 57-62, new reservation 77-81,
  carving 83-84).
* core/h-actors.ts:211-213 `submitReturn` (open check, overrun check `actual > held`).
* core/h-actors.ts:269-288 `settle`.
* core/h-actors.ts:313-333 `fail` (attempt actual = res.held, line 320).
* core/engine.ts:77 only a running actor may send an agent event (`sender-running`).

The abstraction keeps one record per reservation. Reservation `i` is `s.r i` for
`i < s.n`; values of `s.r` at indices `≥ s.n` are never read by the invariant.
-/
namespace Budget

/-- `Reservation.source` plus `Reservation.parent` (core/h-actors.ts:78). -/
inductive Src where
  | free
  | reserve
  | parent (p : Nat)
  deriving DecidableEq

/-- One reservation. `actual` is the actual of the reservation's attempt, if one was
recorded (`attemptOf(c, res.id)?.actual`, core/h-actors.ts:276). -/
structure Res where
  src : Src
  held : Nat
  charged : Nat
  actual : Option Nat
  isOpen : Bool

/-- The budget buckets (contract-v3 §7) and the reservation table. -/
structure St where
  initial : Nat
  free : Nat
  reserve : Nat
  spent : Nat
  n : Nat
  r : Nat → Res

/-! ## Sums over the reservation table -/

def sumTo (f : Nat → Nat) : Nat → Nat
  | 0 => 0
  | k + 1 => sumTo f k + f k

/-- `Σ_{j < n} w (r j)`. -/
def total (w : Res → Nat) (r : Nat → Res) (n : Nat) : Nat := sumTo (fun j => w (r j)) n

/-- The weight of a reservation in `Σ held(open)`. -/
def heldOpen (x : Res) : Nat := if x.isOpen then x.held else 0

/-- Point update of the table (`put(c.d.reservations, id, res)`). -/
def upd (r : Nat → Res) (i : Nat) (x : Res) : Nat → Res := fun j => if j = i then x else r j

theorem upd_self (r : Nat → Res) (i : Nat) (x : Res) : upd r i x i = x := by simp [upd]

theorem upd_ne (r : Nat → Res) (i : Nat) (x : Res) {j : Nat} (h : j ≠ i) : upd r i x j = r j := by
  simp [upd, h]

theorem sumTo_congr {f g : Nat → Nat} : ∀ k, (∀ j, j < k → f j = g j) → sumTo f k = sumTo g k
  | 0, _ => rfl
  | k + 1, h => by
    simp only [sumTo]
    rw [sumTo_congr k (fun j hj => h j (by omega)), h k (by omega)]

theorem total_upd_ge (w : Res → Nat) (r : Nat → Res) (i : Nat) (x : Res) (n : Nat) (h : n ≤ i) :
    total w (upd r i x) n = total w r n := by
  unfold total
  apply sumTo_congr
  intro j hj
  rw [upd_ne r i x (by omega)]

theorem total_upd_lt (w : Res → Nat) (r : Nat → Res) (i : Nat) (x : Res) (n : Nat) (h : i < n) :
    total w (upd r i x) n + w (r i) = total w r n + w x := by
  induction n with
  | zero => omega
  | succ n ih =>
    unfold total at *
    simp only [sumTo]
    by_cases hin : i < n
    · have := ih hin
      rw [upd_ne r i x (show n ≠ i by omega)]
      omega
    · have hni : n = i := by omega
      subst hni
      rw [upd_self]
      have := total_upd_ge w r n x n (Nat.le_refl _)
      unfold total at this
      omega

/-- Appending reservation `x` at index `n`. -/
theorem total_push (w : Res → Nat) (r : Nat → Res) (n : Nat) (x : Res) :
    total w (upd r n x) (n + 1) = total w r n + w x := by
  have := total_upd_ge w r n x n (Nat.le_refl _)
  unfold total at *
  simp only [sumTo]
  rw [upd_self]
  omega

/-! ## Conservation (I09.2, I09.3) -/

/-- contract-v3 §7 (docs/contract-v3.md:300), invariants.ts:978-979. -/
def Conserved (s : St) : Prop :=
  s.free + s.reserve + total heldOpen s.r s.n + total Res.charged s.r s.n = s.initial ∧
  s.spent = total Res.charged s.r s.n

/-! ## Operations -/

/-- A freshly reserved record: held = envelope, charged = 0, open, no attempt
(core/h-actors.ts:77-81, core/h-grow.ts:113-114). -/
def fresh (src : Src) (env : Nat) : Res := ⟨src, env, 0, none, true⟩

/-- `seed` (core/h-grow.ts:95-116): one root reservation drawing `env` from `free`.
The guard `reserve + env ≤ initial` is h-grow.ts:95. -/
def seedSt (initial reserve env : Nat) : St :=
  { initial, free := initial - reserve - env, reserve, spent := 0, n := 1, r := fun _ => fresh .free env }

/-- The settled record (core/h-actors.ts:278): held := 0, charged += actual, settled. -/
def settled (x : Res) : Res :=
  { x with held := 0, charged := x.charged + x.actual.getD 0, isOpen := false }

/-- `held − actual` (core/h-actors.ts:277, open branch). -/
def refund (x : Res) : Nat := x.held - x.actual.getD 0

/-- `settle` (core/h-actors.ts:269-288). The refund goes to `free`, `reserve`, or the
parent's `held` (279-284); `spent += actual` (285). The parent is read from the
pre-state; the invariant gives `p ≠ i`, so this equals the reducer's post-state read. -/
def settleSt (s : St) (i : Nat) : St :=
  let x := s.r i
  let s1 : St := { s with r := upd s.r i (settled x), spent := s.spent + x.actual.getD 0 }
  match x.src with
  | .free => { s1 with free := s.free + refund x }
  | .reserve => { s1 with reserve := s.reserve + refund x }
  | .parent p => { s1 with r := upd s1.r p { s.r p with held := (s.r p).held + refund x } }

/-- One accepted budget-relevant reducer step. -/
inductive Step : St → St → Prop
  /-- `requestSpawn` drawing from the review reserve (h-actors.ts:58, 60, 83):
  guard `reserve ≥ envelope`. The model allows it for any purpose (wider than 58). -/
  | spawnReserve (s : St) (env : Nat) (hcov : env ≤ s.reserve) :
      Step s { s with reserve := s.reserve - env, n := s.n + 1,
                      r := upd s.r s.n (fresh .reserve env) }
  /-- `requestSpawn` carved from the sender's reservation `p` (h-actors.ts:59-61, 84):
  guard `envelope ≤ held` (`budget-escrow`, 59-61). `hopen` and `hrun` abstract
  engine.ts:77 (the sender is `running`): a running actor's reservation is open and has
  no attempt yet, because submitReturn/fail move it to returned/cancelled
  (h-actors.ts:245, 325), `dispatch` only starts queued/waiting actors (h-actors.ts:98),
  and settle needs returned/cancelled (h-actors.ts:274). -/
  | spawnParent (s : St) (p env : Nat) (hp : p < s.n) (hopen : (s.r p).isOpen = true)
      (hrun : (s.r p).actual = none) (hcov : env ≤ (s.r p).held) :
      Step s { s with n := s.n + 1,
                      r := upd (upd s.r p { s.r p with held := (s.r p).held - env }) s.n
                             (fresh (.parent p) env) }
  /-- `submitReturn` (h-actors.ts:208-265): open (211), single return (212, the
  `single-return` attempt check), no overrun `actual ≤ held` (213). -/
  | submitReturn (s : St) (i a : Nat) (hi : i < s.n) (hopen : (s.r i).isOpen = true)
      (hnone : (s.r i).actual = none) (hcap : a ≤ (s.r i).held) :
      Step s { s with r := upd s.r i { s.r i with actual := some a } }
  /-- `fail` (h-actors.ts:313-333): open and no attempt (315), attempt actual = held (320). -/
  | fail (s : St) (i : Nat) (hi : i < s.n) (hopen : (s.r i).isOpen = true)
      (hnone : (s.r i).actual = none) :
      Step s { s with r := upd s.r i { s.r i with actual := some (s.r i).held } }
  /-- `settle` (h-actors.ts:269-288): open (272, `settle-once`), every child settled
  (275). The actor-status guard (274) is dropped, which only widens the model. -/
  | settle (s : St) (i : Nat) (hi : i < s.n) (hopen : (s.r i).isOpen = true)
      (hkids : ∀ j, j < s.n → (s.r j).src = .parent i → (s.r j).isOpen = false) :
      Step s (settleSt s i)

/-- States reachable from any seed, for all naturals. -/
inductive Reachable : St → Prop
  | seed (initial reserve env : Nat) (h : reserve + env ≤ initial) :
      Reachable (seedSt initial reserve env)
  | step {s s' : St} : Reachable s → Step s s' → Reachable s'

/-! ## The inductive invariant

Conservation alone is not inductive. It is strengthened with:
* `cap`: an open reservation's recorded actual is at most its held, so the settle
  refund `held − actual` never truncates;
* `parentLt`, `parentOpen`: a parent index precedes its child, and an open child's
  parent is open, so a child's refund lands in a `held` that `Σ held(open)` counts;
* `settledEmpty`, `openUncharged`: the I09.6 halves (invariants.ts:985-986).
-/
structure Inv (s : St) : Prop where
  cons : Conserved s
  cap : ∀ i, i < s.n → (s.r i).isOpen = true → (s.r i).actual.getD 0 ≤ (s.r i).held
  parentLt : ∀ i p, i < s.n → (s.r i).src = .parent p → p < i
  parentOpen : ∀ i p, i < s.n → (s.r i).src = .parent p → (s.r i).isOpen = true →
    (s.r p).isOpen = true
  settledEmpty : ∀ i, i < s.n → (s.r i).isOpen = false → (s.r i).held = 0
  openUncharged : ∀ i, i < s.n → (s.r i).isOpen = true → (s.r i).charged = 0

theorem seed_inv (initial reserve env : Nat) (h : reserve + env ≤ initial) :
    Inv (seedSt initial reserve env) := by
  refine ⟨?_, ?_, ?_, ?_, ?_, ?_⟩
  · simp [Conserved, seedSt, total, sumTo, heldOpen, fresh]
    omega
  · intro i _ _; simp [seedSt, fresh]
  · intro i p _ hs; simp [seedSt, fresh] at hs
  · intro i p _ hs; simp [seedSt, fresh] at hs
  · intro i _ ho; simp [seedSt, fresh] at ho
  · intro i _ _; simp [seedSt, fresh]


/-! ## Each operation preserves the invariant -/

theorem spawnReserve_inv (s : St) (env : Nat) (hcov : env ≤ s.reserve) (h : Inv s) :
    Inv { s with reserve := s.reserve - env, n := s.n + 1,
                 r := upd s.r s.n (fresh .reserve env) } := by
  obtain ⟨⟨hc, hsp⟩, hcap, hlt, hpo, hse, hou⟩ := h
  have th := total_push heldOpen s.r s.n (fresh .reserve env)
  have tc := total_push Res.charged s.r s.n (fresh .reserve env)
  refine ⟨⟨?_, ?_⟩, ?_, ?_, ?_, ?_, ?_⟩
  · dsimp only at *  
    rw [th, tc]; simp [heldOpen, fresh]; omega
  · dsimp only at *  
    rw [tc]; simp [fresh]; omega
  · intro j hj ho; dsimp only at hj ho ⊢
    by_cases hjn : j = s.n
    · subst hjn; simp [upd_self, fresh]
    · simp only [upd_ne _ _ _ hjn] at ho ⊢; exact hcap j (by omega) ho
  · intro j p hj hs; dsimp only at hj hs ⊢
    by_cases hjn : j = s.n
    · subst hjn; simp [upd_self, fresh] at hs
    · simp only [upd_ne _ _ _ hjn] at hs; exact hlt j p (by omega) hs
  · intro j p hj hs ho; dsimp only at hj hs ho ⊢
    by_cases hjn : j = s.n
    · subst hjn; simp [upd_self, fresh] at hs
    · simp only [upd_ne _ _ _ hjn] at hs ho
      have := hlt j p (by omega) hs
      rw [upd_ne _ _ _ (show p ≠ s.n by omega)]
      exact hpo j p (by omega) hs ho
  · intro j hj ho; dsimp only at hj ho ⊢
    by_cases hjn : j = s.n
    · subst hjn; simp [upd_self, fresh] at ho
    · simp only [upd_ne _ _ _ hjn] at ho ⊢; exact hse j (by omega) ho
  · intro j hj ho; dsimp only at hj ho ⊢
    by_cases hjn : j = s.n
    · subst hjn; simp [upd_self, fresh]
    · simp only [upd_ne _ _ _ hjn] at ho ⊢; exact hou j (by omega) ho

theorem spawnParent_inv (s : St) (p env : Nat) (hp : p < s.n) (hopen : (s.r p).isOpen = true)
    (hrun : (s.r p).actual = none) (hcov : env ≤ (s.r p).held) (h : Inv s) :
    Inv { s with n := s.n + 1,
                 r := upd (upd s.r p { s.r p with held := (s.r p).held - env }) s.n
                        (fresh (.parent p) env) } := by
  obtain ⟨⟨hc, hsp⟩, hcap, hlt, hpo, hse, hou⟩ := h
  have th1 := total_push heldOpen (upd s.r p { s.r p with held := (s.r p).held - env }) s.n
    (fresh (.parent p) env)
  have tc1 := total_push Res.charged (upd s.r p { s.r p with held := (s.r p).held - env }) s.n
    (fresh (.parent p) env)
  have th2 := total_upd_lt heldOpen s.r p { s.r p with held := (s.r p).held - env } s.n hp
  have tc2 := total_upd_lt Res.charged s.r p { s.r p with held := (s.r p).held - env } s.n hp
  have hpn : p ≠ s.n := by omega
  -- the three kinds of index in the post-state
  have rn : upd (upd s.r p { s.r p with held := (s.r p).held - env }) s.n (fresh (.parent p) env) s.n
      = fresh (.parent p) env := upd_self _ _ _
  have rp : upd (upd s.r p { s.r p with held := (s.r p).held - env }) s.n (fresh (.parent p) env) p
      = { s.r p with held := (s.r p).held - env } := by rw [upd_ne _ _ _ hpn, upd_self]
  have ro : ∀ j, j ≠ s.n → j ≠ p →
      upd (upd s.r p { s.r p with held := (s.r p).held - env }) s.n (fresh (.parent p) env) j
        = s.r j := fun j h1 h2 => by rw [upd_ne _ _ _ h1, upd_ne _ _ _ h2]
  refine ⟨⟨?_, ?_⟩, ?_, ?_, ?_, ?_, ?_⟩
  · dsimp only at *
    rw [th1, tc1]
    simp only [heldOpen, fresh, hopen, ↓reduceIte] at th2 tc2 ⊢
    omega
  · dsimp only at *
    rw [tc1]; simp only [fresh] at tc2 ⊢; omega
  · intro j hj ho; dsimp only at hj ho ⊢
    by_cases hjn : j = s.n
    · subst hjn; rw [rn]; simp [fresh]
    · by_cases hjp : j = p
      · subst hjp; rw [rp]; simp [hrun]
      · rw [ro j hjn hjp] at ho ⊢; exact hcap j (by omega) ho
  · intro j q hj hs; dsimp only at hj hs ⊢
    by_cases hjn : j = s.n
    · subst hjn; rw [rn] at hs; simp [fresh] at hs; omega
    · by_cases hjp : j = p
      · subst hjp; rw [rp] at hs; exact hlt j q (by omega) hs
      · rw [ro j hjn hjp] at hs; exact hlt j q (by omega) hs
  · intro j q hj hs ho; dsimp only at hj hs ho ⊢
    by_cases hjn : j = s.n
    · subst hjn; rw [rn] at hs; simp [fresh] at hs; subst hs; rw [rp]; exact hopen
    · have hjr : (upd (upd s.r p { s.r p with held := (s.r p).held - env }) s.n
          (fresh (.parent p) env) j).src = (s.r j).src ∧
          (upd (upd s.r p { s.r p with held := (s.r p).held - env }) s.n
          (fresh (.parent p) env) j).isOpen = (s.r j).isOpen := by
        by_cases hjp : j = p
        · subst hjp; rw [rp]; exact ⟨rfl, rfl⟩
        · rw [ro j hjn hjp]; exact ⟨rfl, rfl⟩
      rw [hjr.1] at hs; rw [hjr.2] at ho
      have hqj := hlt j q (by omega) hs
      have hq := hpo j q (by omega) hs ho
      by_cases hqp : q = p
      · subst hqp; rw [rp]; exact hq
      · rw [ro q (by omega) hqp]; exact hq
  · intro j hj ho; dsimp only at hj ho ⊢
    by_cases hjn : j = s.n
    · subst hjn; rw [rn] at ho; simp [fresh] at ho
    · by_cases hjp : j = p
      · subst hjp; rw [rp] at ho; simp [hopen] at ho
      · rw [ro j hjn hjp] at ho ⊢; exact hse j (by omega) ho
  · intro j hj ho; dsimp only at hj ho ⊢
    by_cases hjn : j = s.n
    · subst hjn; rw [rn]; simp [fresh]
    · by_cases hjp : j = p
      · subst hjp; rw [rp] at ho ⊢; exact hou j hp ho
      · rw [ro j hjn hjp] at ho ⊢; exact hou j (by omega) ho

/-- `submitReturn` and `fail` only record an attempt actual `a ≤ held`. -/
theorem record_inv (s : St) (i a : Nat) (hi : i < s.n) (hcap : a ≤ (s.r i).held) (h : Inv s) :
    Inv { s with r := upd s.r i { s.r i with actual := some a } } := by
  obtain ⟨⟨hc, hsp⟩, hcap0, hlt, hpo, hse, hou⟩ := h
  have th := total_upd_lt heldOpen s.r i { s.r i with actual := some a } s.n hi
  have tc := total_upd_lt Res.charged s.r i { s.r i with actual := some a } s.n hi
  have same : ∀ j, (upd s.r i { s.r i with actual := some a } j).src = (s.r j).src ∧
      (upd s.r i { s.r i with actual := some a } j).isOpen = (s.r j).isOpen ∧
      (upd s.r i { s.r i with actual := some a } j).held = (s.r j).held ∧
      (upd s.r i { s.r i with actual := some a } j).charged = (s.r j).charged := by
    intro j
    by_cases hji : j = i
    · subst hji; rw [upd_self]; exact ⟨rfl, rfl, rfl, rfl⟩
    · rw [upd_ne _ _ _ hji]; exact ⟨rfl, rfl, rfl, rfl⟩
  refine ⟨⟨?_, ?_⟩, ?_, ?_, ?_, ?_, ?_⟩
  · dsimp only at *
    simp only [heldOpen] at th ⊢
    omega
  · dsimp only at *; omega
  · intro j hj ho; dsimp only at hj ho ⊢
    by_cases hji : j = i
    · subst hji; rw [upd_self]; simpa using hcap
    · rw [upd_ne _ _ _ hji] at ho ⊢; exact hcap0 j hj ho
  · intro j q hj hs; dsimp only at hj hs ⊢
    rw [(same j).1] at hs; exact hlt j q hj hs
  · intro j q hj hs ho; dsimp only at hj hs ho ⊢
    rw [(same j).1] at hs; rw [(same j).2.1] at ho; rw [(same q).2.1]
    exact hpo j q hj hs ho
  · intro j hj ho; dsimp only at hj ho ⊢
    rw [(same j).2.1] at ho; rw [(same j).2.2.1]; exact hse j hj ho
  · intro j hj ho; dsimp only at hj ho ⊢
    rw [(same j).2.1] at ho; rw [(same j).2.2.2]; exact hou j hj ho

theorem heldOpen_open {x : Res} (h : x.isOpen = true) : heldOpen x = x.held := by
  simp [heldOpen, h]

theorem heldOpen_settled (x : Res) : heldOpen (settled x) = 0 := by simp [heldOpen, settled]

theorem charged_settled (x : Res) : (settled x).charged = x.charged + x.actual.getD 0 := rfl

/-- Settle of a reservation whose refund goes to a bucket (`free` or `reserve`). -/
theorem settle_bucket_inv (s s' : St) (i : Nat) (hi : i < s.n) (hopen : (s.r i).isOpen = true)
    (hkids : ∀ j, j < s.n → (s.r j).src = .parent i → (s.r j).isOpen = false) (h : Inv s)
    (hn : s'.n = s.n) (hinit : s'.initial = s.initial) (hr : s'.r = upd s.r i (settled (s.r i)))
    (hsp : s'.spent = s.spent + (s.r i).actual.getD 0)
    (hfr : s'.free + s'.reserve = s.free + s.reserve + refund (s.r i)) : Inv s' := by
  obtain ⟨⟨hc, hsp0⟩, hcap, hlt, hpo, hse, hou⟩ := h
  have hai := hcap i hi hopen
  have th := total_upd_lt heldOpen s.r i (settled (s.r i)) s.n hi
  have tc := total_upd_lt Res.charged s.r i (settled (s.r i)) s.n hi
  have agree : ∀ j, j ≠ i → upd s.r i (settled (s.r i)) j = s.r j := fun j hj => upd_ne _ _ _ hj
  have ri : upd s.r i (settled (s.r i)) i = settled (s.r i) := upd_self _ _ _
  refine ⟨⟨?_, ?_⟩, ?_, ?_, ?_, ?_, ?_⟩
  · rw [hn, hr, hinit]
    rw [heldOpen_open hopen, heldOpen_settled] at th
    rw [charged_settled] at tc
    simp only [refund] at hfr
    omega
  · rw [hn, hr, hsp]
    rw [charged_settled] at tc
    omega
  · intro j hj ho; rw [hn] at hj; rw [hr] at ho ⊢
    by_cases hji : j = i
    · subst hji; rw [ri] at ho; simp [settled] at ho
    · rw [agree j hji] at ho ⊢; exact hcap j hj ho
  · intro j q hj hs; rw [hn] at hj; rw [hr] at hs
    by_cases hji : j = i
    · subst hji; rw [ri] at hs; exact hlt j q hj hs
    · rw [agree j hji] at hs; exact hlt j q hj hs
  · intro j q hj hs ho; rw [hn] at hj; rw [hr] at hs ho ⊢
    by_cases hji : j = i
    · subst hji; rw [ri] at ho; simp [settled] at ho
    · rw [agree j hji] at hs ho
      by_cases hqi : q = i
      · subst hqi; have := hkids j hj hs; rw [this] at ho; cases ho
      · rw [agree q hqi]; exact hpo j q hj hs ho
  · intro j hj ho; rw [hn] at hj; rw [hr] at ho ⊢
    by_cases hji : j = i
    · subst hji; rw [ri]; rfl
    · rw [agree j hji] at ho ⊢; exact hse j hj ho
  · intro j hj ho; rw [hn] at hj; rw [hr] at ho ⊢
    by_cases hji : j = i
    · subst hji; rw [ri] at ho; simp [settled] at ho
    · rw [agree j hji] at ho ⊢; exact hou j hj ho

/-- Settle of a child reservation: the refund goes to the parent's `held`. -/
theorem settle_parent_inv (s s' : St) (i p : Nat) (hi : i < s.n) (hopen : (s.r i).isOpen = true)
    (hkids : ∀ j, j < s.n → (s.r j).src = .parent i → (s.r j).isOpen = false) (h : Inv s)
    (hsrc : (s.r i).src = .parent p)
    (hn : s'.n = s.n) (hinit : s'.initial = s.initial)
    (hr : s'.r = upd (upd s.r i (settled (s.r i))) p
                   { s.r p with held := (s.r p).held + refund (s.r i) })
    (hsp : s'.spent = s.spent + (s.r i).actual.getD 0)
    (hfree : s'.free = s.free) (hres : s'.reserve = s.reserve) : Inv s' := by
  obtain ⟨⟨hc, hsp0⟩, hcap, hlt, hpo, hse, hou⟩ := h
  have hai := hcap i hi hopen
  have hpi : p < i := hlt i p hi hsrc
  have hpn : p < s.n := by omega
  have hpne : p ≠ i := by omega
  have hpopen : (s.r p).isOpen = true := hpo i p hi hsrc hopen
  have th1 := total_upd_lt heldOpen s.r i (settled (s.r i)) s.n hi
  have tc1 := total_upd_lt Res.charged s.r i (settled (s.r i)) s.n hi
  have th2 := total_upd_lt heldOpen (upd s.r i (settled (s.r i))) p
    { s.r p with held := (s.r p).held + refund (s.r i) } s.n hpn
  have tc2 := total_upd_lt Res.charged (upd s.r i (settled (s.r i))) p
    { s.r p with held := (s.r p).held + refund (s.r i) } s.n hpn
  rw [upd_ne _ _ _ hpne] at th2 tc2
  have hPh : ({ s.r p with held := (s.r p).held + refund (s.r i) } : Res).held
      = (s.r p).held + refund (s.r i) := rfl
  have hPc : ({ s.r p with held := (s.r p).held + refund (s.r i) } : Res).charged
      = (s.r p).charged := rfl
  have ri : upd (upd s.r i (settled (s.r i))) p
      { s.r p with held := (s.r p).held + refund (s.r i) } i = settled (s.r i) := by
    rw [upd_ne _ _ _ hpne.symm, upd_self]
  have rp : upd (upd s.r i (settled (s.r i))) p
      { s.r p with held := (s.r p).held + refund (s.r i) } p
        = { s.r p with held := (s.r p).held + refund (s.r i) } := upd_self _ _ _
  have ro : ∀ j, j ≠ i → j ≠ p → upd (upd s.r i (settled (s.r i))) p
      { s.r p with held := (s.r p).held + refund (s.r i) } j = s.r j := fun j h1 h2 => by
    rw [upd_ne _ _ _ h2, upd_ne _ _ _ h1]
  -- away from `i`, src, isOpen, charged and actual are unchanged
  have keep : ∀ j, j ≠ i →
      (upd (upd s.r i (settled (s.r i))) p
        { s.r p with held := (s.r p).held + refund (s.r i) } j).src = (s.r j).src ∧
      (upd (upd s.r i (settled (s.r i))) p
        { s.r p with held := (s.r p).held + refund (s.r i) } j).isOpen = (s.r j).isOpen ∧
      (upd (upd s.r i (settled (s.r i))) p
        { s.r p with held := (s.r p).held + refund (s.r i) } j).charged = (s.r j).charged := by
    intro j hji
    by_cases hjp : j = p
    · subst hjp; rw [rp]; exact ⟨rfl, rfl, rfl⟩
    · rw [ro j hji hjp]; exact ⟨rfl, rfl, rfl⟩
  refine ⟨⟨?_, ?_⟩, ?_, ?_, ?_, ?_, ?_⟩
  · rw [hn, hr, hinit, hfree, hres]
    rw [heldOpen_open hopen, heldOpen_settled] at th1
    rw [charged_settled] at tc1
    rw [heldOpen_open hpopen,
      heldOpen_open (x := { s.r p with held := (s.r p).held + refund (s.r i) }) hpopen] at th2
    have hrf : refund (s.r i) + (s.r i).actual.getD 0 = (s.r i).held := by unfold refund; omega
    rw [hPh] at th2; rw [hPc] at tc2
    omega
  · rw [hn, hr, hsp]
    rw [charged_settled] at tc1
    rw [hPc] at tc2
    omega
  · intro j hj ho; rw [hn] at hj; rw [hr] at ho ⊢
    by_cases hji : j = i
    · subst hji; rw [ri] at ho; simp [settled] at ho
    · by_cases hjp : j = p
      · subst hjp; rw [rp]
        have := hcap j hpn hpopen
        dsimp only; omega
      · rw [ro j hji hjp] at ho ⊢; exact hcap j hj ho
  · intro j q hj hs; rw [hn] at hj; rw [hr] at hs
    by_cases hji : j = i
    · subst hji; rw [ri] at hs; exact hlt j q hj hs
    · rw [(keep j hji).1] at hs; exact hlt j q hj hs
  · intro j q hj hs ho; rw [hn] at hj; rw [hr] at hs ho ⊢
    by_cases hji : j = i
    · subst hji; rw [ri] at ho; simp [settled] at ho
    · rw [(keep j hji).1] at hs; rw [(keep j hji).2.1] at ho
      by_cases hqi : q = i
      · subst hqi; have := hkids j hj hs; rw [this] at ho; cases ho
      · rw [(keep q hqi).2.1]; exact hpo j q hj hs ho
  · intro j hj ho; rw [hn] at hj; rw [hr] at ho ⊢
    by_cases hji : j = i
    · subst hji; rw [ri]; rfl
    · by_cases hjp : j = p
      · subst hjp; rw [rp] at ho; dsimp only at ho; rw [hpopen] at ho; cases ho
      · rw [ro j hji hjp] at ho ⊢; exact hse j hj ho
  · intro j hj ho; rw [hn] at hj; rw [hr] at ho ⊢
    by_cases hji : j = i
    · subst hji; rw [ri] at ho; simp [settled] at ho
    · rw [(keep j hji).2.1] at ho; rw [(keep j hji).2.2]; exact hou j hj ho

theorem settle_inv (s : St) (i : Nat) (hi : i < s.n) (hopen : (s.r i).isOpen = true)
    (hkids : ∀ j, j < s.n → (s.r j).src = .parent i → (s.r j).isOpen = false) (h : Inv s) :
    Inv (settleSt s i) := by
  unfold settleSt
  dsimp only
  split
  · exact settle_bucket_inv s _ i hi hopen hkids h rfl rfl rfl rfl (by dsimp only; omega)
  · exact settle_bucket_inv s _ i hi hopen hkids h rfl rfl rfl rfl (by dsimp only; omega)
  · rename_i p hsrc
    exact settle_parent_inv s _ i p hi hopen hkids h hsrc rfl rfl rfl rfl rfl rfl

/-! ## Main theorems -/

/-- Every reducer step preserves the strengthened invariant. -/
theorem step_preserves {s s' : St} (h : Inv s) (hs : Step s s') : Inv s' := by
  cases hs with
  | spawnReserve env hcov => exact spawnReserve_inv s env hcov h
  | spawnParent p env hp hopen hrun hcov => exact spawnParent_inv s p env hp hopen hrun hcov h
  | submitReturn i a hi _ _ hcap => exact record_inv s i a hi hcap h
  | fail i hi _ _ => exact record_inv s i _ hi (Nat.le_refl _) h
  | settle i hi hopen hkids => exact settle_inv s i hi hopen hkids h

/-- I09.2 and I09.3 are preserved by every step from a state satisfying the invariant. -/
theorem step_conserves {s s' : St} (h : Inv s) (hs : Step s s') : Conserved s' :=
  (step_preserves h hs).cons

theorem reachable_inv {s : St} (h : Reachable s) : Inv s := by
  induction h with
  | seed initial reserve env hle => exact seed_inv initial reserve env hle
  | step _ hs ih => exact step_preserves ih hs

/-- I09.2 and I09.3 hold in every reachable state, for any initial budget, any seeded
reserve, any envelopes and any number of reservations. -/
theorem reachable_conserves {s : St} (h : Reachable s) :
    s.free + s.reserve + total heldOpen s.r s.n + total Res.charged s.r s.n = s.initial ∧
    s.spent = total Res.charged s.r s.n :=
  (reachable_inv h).cons

/-- No truncated subtraction fires: in a reachable state the settle refund
`held − actual` of an open reservation is exact. (The spawn subtractions are exact by
their guards `env ≤ reserve`, `env ≤ held`, and the seed's by `reserve + env ≤ initial`.) -/
theorem reachable_refund_exact {s : St} (h : Reachable s) (i : Nat) (hi : i < s.n)
    (hopen : (s.r i).isOpen = true) : refund (s.r i) + (s.r i).actual.getD 0 = (s.r i).held := by
  have := (reachable_inv h).cap i hi hopen
  unfold refund; omega

/-- I09.6 halves in every reachable state. -/
theorem reachable_I09_6 {s : St} (h : Reachable s) (i : Nat) (hi : i < s.n) :
    ((s.r i).isOpen = false → (s.r i).held = 0) ∧ ((s.r i).isOpen = true → (s.r i).charged = 0) :=
  ⟨(reachable_inv h).settledEmpty i hi, (reachable_inv h).openUncharged i hi⟩

/-! ## Non-vacuity: a concrete trace is reachable

seed (initial 100, reserve 10, root envelope 50) → root carves a child of 20 →
the child returns actual 5 → the child settles (refund 15 to the root's held). -/

def tr0 : St := seedSt 100 10 50
def tr1 : St :=
  { tr0 with n := tr0.n + 1,
             r := upd (upd tr0.r 0 { tr0.r 0 with held := (tr0.r 0).held - 20 }) tr0.n
                    (fresh (.parent 0) 20) }
def tr2 : St := { tr1 with r := upd tr1.r 1 { tr1.r 1 with actual := some 5 } }
def tr3 : St := settleSt tr2 1

theorem tr3_reachable : Reachable tr3 := by
  have h0 : Reachable tr0 := Reachable.seed 100 10 50 (by decide)
  have h1 : Reachable tr1 := Reachable.step h0 (Step.spawnParent tr0 0 20 (by decide) rfl rfl (by decide))
  have h2 : Reachable tr2 := Reachable.step h1 (Step.submitReturn tr1 1 5 (by decide) rfl rfl (by decide))
  refine Reachable.step h2 (Step.settle tr2 1 (by decide) rfl ?_)
  intro j hj hs
  have : j = 0 ∨ j = 1 := by simp [tr2, tr1, tr0, seedSt] at hj; omega
  rcases this with rfl | rfl <;> simp [tr2, tr1, tr0, seedSt, upd, fresh] at hs ⊢

/-- The trace's buckets: free 40, reserve 10, root holds 45, child charged 5, spent 5. -/
example : tr3.free = 40 ∧ tr3.reserve = 10 ∧ (tr3.r 0).held = 45 ∧ (tr3.r 1).charged = 5 ∧
    (tr3.r 1).isOpen = false ∧ tr3.spent = 5 := by decide

example : Conserved tr3 := by unfold Conserved; decide

/-- Sensitivity: dropping settle's `open` guard (the `settle-once` check,
h-actors.ts:272) lets the settled child settle again, which charges its actual a second
time, and conservation fails. `Step.settle` excludes this state by its `hopen` guard. -/
example : ¬ Conserved (settleSt tr3 1) := by unfold Conserved; decide

end Budget

#print axioms Budget.step_preserves
#print axioms Budget.step_conserves
#print axioms Budget.reachable_refund_exact
#print axioms Budget.reachable_I09_6
#print axioms Budget.reachable_conserves
