---
name: update-timeline
description: Prepare public update records together with Catalog/Browse before the first commit.
---
# Update timeline
Read docs/update-timeline.md and this repository's AGENTS.md from the repository root. Edit catalog/updates/index.json and regenerate derived output through the existing commands.
Prepare baseline/update classification, stable batch/release IDs, unique resourceId items and a timezone-bearing publishedAt together with Catalog/Browse BEFORE the first commit. publishedAt is content update time; Pages success time is verification only, never source input.
For a contribution, attach verifiable sources and follow CONTRIBUTING.md. For authorized maintainer uploads, verify only this batch's new ROS objects. Ambiguous identity, removals or requested human review still need a focused decision.
Run npm run update:fast once after the batch; changed implementation gets its relevant targeted test. Never escalate for final acceptance, safety or publication consistency.
Formal publishing requires explicit authorization. Use docs/maintainers/publishing.md for the current release workflow.
