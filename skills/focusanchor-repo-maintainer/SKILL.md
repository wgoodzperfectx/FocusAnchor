---
name: focusanchor-repo-maintainer
description: Audit, consolidate, and maintain FocusAnchor Git worktrees and integration branches with verified recovery points and evidence. Use for explicit repository cleanup or multi-branch integration requests, not ordinary code edits.
---

# FocusAnchor repository maintenance

Choose `audit` for read-only inventory, `consolidate` for authorized integration and local commits, or `maintain` for routine branch/worktree health. Never infer permission to delete or merge from ordinary code work.

Read the project `AGENTS.md`, Architecture Charter, current integration spec, and [consolidation policy](references/consolidation-policy.md). Treat Git and files as authoritative over reports. Run `python scripts/inventory.py --repo <main-repo> --output <inventory.json>` to capture branch, HEAD, and worktree status before mutations.

In `consolidate`, first preserve every source HEAD and all staged, unstaged, and untracked content with independently verified recovery files. Keep sensitive backups local. Create a separate integration worktree and branch. Integrate only semantically compatible, verified changes; keep experimental work on its original branch. Do not change shared contracts, authorization, task state ownership, or platform deployment without explicit approval. Execute relevant tests and builds, record actual commands and results, and make scoped local commits only after validation. Do not push or merge main by default.

Use Git worktree commands for lifecycle operations. Remove a tree only after proving unique commits and dirty content are recoverable, it is unused, and its results are integrated or archived. Keep historical branches. The independent `8_Drive` clone is outside automatic integration and cleanup.

Record inventory, decisions, integration commits, validation, cleanup, recovery commands, and blockers in `10_Codex/reports/repository-consolidation/`. For project-specific roles and exceptions, read [consolidation policy](references/consolidation-policy.md). After each substantial run, update the skill from observed reusable lessons and validate it again.

For repository publication preparation, read [README lifecycle](references/readme-lifecycle.md). Audit tracked secrets, signing files, personal data, model weights, restricted datasets, large files, license and third-party assets before proposing a public push. Write a status matrix with evidence and a publication check report. Do not create a public repository, push, release, or change remote visibility/default branch without explicit authorization.

Run `python scripts/publication_scan.py --repo <repo> --output <local-report.json>` for tracked-file triage. It flags path/size/known secret patterns, but cannot establish rights or guarantee absence of secrets; review media, license and provenance separately. Keep scan reports local until checked for sensitive paths.

For signing recovery in a new worktree, inspect the original and target `build-profile.json5` without printing password fields. Check existing CER/Profile/P12 metadata and Bundle Name before changing local configuration. Reuse existing identity and files in their managed location; never generate or copy private keys into Git. Keep machine paths and passwords out of committed files. If matching material or a supported local configuration method is unverified, retain unsigned builds and report signed build, identity verification and installation separately as NOT_RUN/BLOCKED.

For GitHub collaboration, verify the actual remote URL, visibility, default branch and remote heads before publishing. Follow the user's latest visibility decision and audit public branches as public disclosures. If a source has no common ancestor with target `main`, follow the task history policy. Prefer a reviewed snapshot candidate based on target `main`; never connect unrelated histories merely to enable a PR when the task forbids it. Audit every reachable candidate commit, including intermediate commits, before publication. Never force push or overwrite `main`. After each push, verify the remote SHA. Keep failed-test branches marked WIP; a clean `git status` does not make them stable. Exclude DevEco `.preview` caches and inspect all files staged by path before commit. When original research history contains machine paths, preserve it locally and publish a separately sanitized snapshot only after checking the snapshot's full reachable history.

When this skill is explicitly invoked for another project, apply its publication safety and verification workflow while treating that project's own `AGENTS.md`, Git tree and approval rules as authoritative. Inspect the *reachable history of the intended push ref*, since `git rev-list --objects --all` may include unrelated local branches. A renamed GitHub repository can keep the old URL redirecting; update the local `origin` to the canonical new URL and verify the new remote HEAD. If a project has separate private research memory, publish only a bounded status summary and retain raw evidence and approval registers in their governed location.

When integrating a standalone demo, compare duplicated contract implementations byte-for-byte, switch verified identical copies to shared modules, and rerun both demo and production suites. Preserve explicit mock entry points separately from real device paths. Use per-test timeouts longer than intentional delayed-response fixtures. Verify KB archive and entry hashes without expanding approval scope. Build each HAP separately and distinguish compilation, signing and installation.
