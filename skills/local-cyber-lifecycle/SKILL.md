# Local cyber lifecycle

## Run the stages in order

- Start with the portfolio inventory. Name the application, its repository and the exact commit the run covers before any review begins.

- Run the Protect Me 2 defensive review next. Check the change against the infrastructure protection rules for the target application and record every rule it touches.

- Hand the result to Sarissa for assessment. Score the finding or change with the evidence on hand and name what could not be assessed.

- Hand the assessment to Medusa for independent scrutiny. Argue the strongest case against proceeding and record the objections that survive.

- Hand surviving objections and findings to Aegis for a remediation proposal. Keep each proposal the smallest reversible change that answers one finding.

- Hand the proposals to Chief AI for prioritization. Rank by evidence of harm and revenue exposure, not by how loud the finding is.

- Run the chosen work through PromptOS as a governed workflow. Keep the instruction set, the inputs and the expected output written down before execution.

- Stop at the FCR authorization gate. Nothing merges, deploys or activates without the founder gate or a standing authorization that names this exact item.

- Run approved work through CI/CD on the exact head. Read the checks fresh on that head and classify every skipped check before calling anything green.

- Verify independently after the run. A second read of the deployed state, against the exact commit, outranks the pipeline's own success message.

- Close with SolContinuity recovery validation. Show the rollback path works, or record recovery as unproven for this change.

- Write one evidence receipt per stage into the evidence ledger, then loop back to the inventory with the new state.

## Handle the receipts

- Use the evidence receipt skill for the receipt format, the status discipline and the hash rule.

- Treat every receipt as non-authorizing. A receipt records what was observed and never grants the next stage permission to run.

- Mark a stage BLOCKED when its input is missing and name the missing input in the receipt instead of skipping the stage silently.

## Available connectors

- [GitHub](/opt/hatch/connectors/github/CONNECTOR.md) for repository state, pull requests, checks and merge evidence across the portfolio.

- [Cloudflare](~/workspace/custom-connectors/custom.legacy-cloudflare/CONNECTOR.md) for Worker settings, zone state and deployment readbacks on Cloudflare-hosted applications.

- Use `muse.connector_search` to find other connectors and `muse.skill_search` to find related skills.

- If nothing here fits, look on the web for a maintained API or MCP server and set it up with [Custom Connectors and MCPs](/opt/muse/skills/custom-connector-setup/SKILL.md), or build a custom connector.

## Executable enforcement

Stage → executable mapping (status as of 2026-12-02: stages 2–4 per ~/workspace/ecosystem-build-20261202/CYBER-ENGINES-REPORT.md, stages 5–7 per ~/workspace/ecosystem-build-20261202/CYBER-STAGES-5-7-REPORT.md, stages 1/9/10/11/12 per ~/workspace/ecosystem-build-20261202/SKILLS-RUNTIME-REPORT.md):

- Inventory → evidence-contract checker, inventory criterion — EXECUTED (FCR, Truth Weaver, Sync Party).
- Protect Me 2 defensive review → zero-dependency scanner in juss-protect-me-2 (`review/scan.mjs`), five criteria, one receipt per criterion per target — EXECUTED (FCR + Sekret-Bip at the audited heads: 10 receipts, 8 VERIFIED / 2 INFERRED; tests 6/6). Landing: engine commit 7f95ad38 staged on feat/protect-me-2-defensive-review-20261202 (push approval declined, not retried); skill export PR juss-protect-me-2 #21.
- Sarissa assessment → structured scorer in the sarissa repo (`engine/`), seven dimensions under the law that presence is never proof — EXECUTED (7 re-audited repos: 56 receipts, all valid; tests 9/9; re-run byte-identical; extended to 53 repos in SARISSA-PORTFOLIO-REPORT.md — 424 receipts). Landing: engine branch pushed (e0d34867); PR creation declined, draft staged in SARISSA-REPORT.md; skill export PR sarissa #4.
- Medusa scrutiny → adversarial claim-checker in the medusa repo (`src/scrutiny.mjs`) that reproduces each claim's evidence and classifies it CONFIRMED / CONTRADICTED / UNVERIFIABLE — EXECUTED (38 claims against the portfolio audit: 34/3/1, 38 receipts, tests 10/10; second pass against commercial readiness: 44 claims, 36/6/2). Landing: engine branch pushed (bb80da5e); PR creation declined, draft staged in MEDUSA-REPORT.md; skill export PR medusa #4.
- Aegis remediation proposal → work-order ingester + proposal generator in the aegis repo (`remediation/`) — EXECUTED (46 work orders from Protect Me 2 + Sarissa → 47 proposals: 1 mechanical patch, 40 plan-only, 6 BLOCKED — including the Bip untrack BLOCKED-sequenced behind the founder Pages-settings relocation; 93 receipts, re-validated 93/93; tests 9/9). Landing: PR https://github.com/jussray/aegis/pull/9 OPEN. Proposals are staged, never executed — execution routes through the stage-7 workflow into the stage-8 founder gate.
- Chief AI prioritization → exposure-weighted prioritizer consuming Sarissa's assessments (workspace artifact; Chief itself read-only and untouched) — EXECUTED (v1: 40 queue items from the 7 assessed repos, 40 receipts, tests 10/10; v2: 291 items across the 53-repo portfolio pass — PRIORITY-QUEUE-V2.md; top item StoryEngine × authTenancy). Chief's native consumption of the queue is unbuilt.
- PromptOS governed workflow → hash-linked receipt-chain demonstration + workflow spec (workspace artifacts; the promptos repo is untouched) — EXECUTED as a demonstration (3-link chain valid under both validators; both tamper forms caught; tests 12/12). The chain halts by design at the scrutiny hop when a premise cannot be machine-reproduced — "Sarissa scored JussPay recovery 90" returned UNVERIFIABLE because Medusa has no reproducer kind for assessment records — and downstream hops are never minted past a failed gate. Named unblock: the Medusa assessment-record reproducer (in flight). PromptOS's native implementation awaits the six founder structural decisions in PROMPTOS-WORKFLOW-SPEC.md.
- FCR authorization gate → FOUNDER GATE by design — no executable may pass it; FCR's CI gates (PR Continuity, Repo Reality) are its machine surface and run in GitHub, not from this skill.
- Approved CI/CD → GitHub Actions; readbacks via the GitHub connector + the Actions failure watch — executable as verification reads, not triggered by this skill.
- Independent verification → evidence-contract checker + package suite (`node --test "test/*.test.mjs"` in packages/evidence-contract) — EXECUTED, 15/15 on PR head 331388d605dc (clean worktree).
- SolContinuity recovery validation → checker recovery criterion — EXECUTED as a scan (honest INFERRED/UNKNOWN); a demonstrated rollback is not executable from this seat.
- Evidence ledger → checker-emitted receipts, each passed through validateReceipt before emission — EXECUTED (21 receipts across 3 repos, ~/workspace/ecosystem-build-20261202/skills-runtime/).
