# Sprint Review — expandable quarterly delivery matrix

**Integration note:** The connected repository's `main` branch currently does not contain the newer **Sprint Review** tab shown in the provided December 2026 screenshot. Therefore this PR intentionally adds an isolated reusable component rather than guessing where to splice it into an older app. Do **not** deploy the current main branch over the user's newer local version.

## Integration into the current Sprint Review tab

1. Copy `SprintQuarterMatrix.jsx` and `SprintQuarterMatrix.css` into the current app's React source folder.
2. Import `SprintQuarterMatrix` into the existing Sprint Review view and render it *below* existing **Current sprint commitments** (do not replace the existing table).
3. Pass **existing state**, not hardcoded/uploaded data. The component currently accepts `allocations`, `features`, `quarter`, and `onNotice`. The local planning JSON's `featureCatalog` is useful to map feature IDs to labels; adapt the code to the actual app's normalized features list.
4. Before displaying results, reuse existing Sprint Review **goal classifications, manual overrides, grouping, and commitment logic** so only expected goals (and approved stretch work) appear. Do not treat all development allocations as goals. Reuse the app's existing 95% calculation and goal denominator; do not recompute it from cell counts.
5. Distinguish `achievementStatus: not_achieved`, `pending`, `achieved`, and `isUnplannedStretch`. A collapsed cell with *any* missed commitment must signal that fact visually, regardless of achieved stretch work. In the example S5, 'Regional Training Services Monitoring' UAT is explicitly `not_achieved`; 'Program Stream Participant Frequency' Build has a stretch classification override. Never allow the stretch stage to mask missed UAT.
6. Configure the table to default to collapsed groups and show S1-S6 of the selected quarter; allow expand feature -> underlying committed goals. Ensure Active/Closed grouping matches existing app behavior.
7. Test copying expanded HTML cells into PowerPoint/Word; downloading CSV is fallback. The existing copy failure in Current sprint commitments should also be investigated separately.
8. Do not commit or upload the provided local planning exports to GitHub. They include internal work allocations.

## Manual acceptance test
- Default 26Q2 matrix is compact and displays six sprints.
- 26Q2S5 does **not** appear completely achieved when a not-achieved commitment exists.
- Expanding Edulake Migration Warranty Support reveals the missed UAT goal clearly in red alongside achieved/stretch outcomes.
- Collapsing doesn't change the official 95% sprint performance figure.
- Copy table includes expanded rows without raw JSON/hidden goals.
- No changes to editable planning, local storage, capacity, or previously published sprint snapshots.
