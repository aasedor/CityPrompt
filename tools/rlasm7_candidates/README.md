# RLASM 7.0 candidates, December 2026

33 models built with Claude on 22 and 23 December 2026: 30 buildings and 3 wildlife crossings.

**These are candidates, not catalogue entries.** Nothing here is referenced by the app, seeded, or shown to students. None has an independent review, an in-app trial or owner approval. Publication follows `docs/BUILDING_CATALOGUE_WORKFLOW.md`.

| Folder | Models | Contents |
|---|---|---|
| `first-five` | 5 | Fourplex, triplex, two mid-rises, recreation centre |
| `duplexes` | 6 | Edwardian, Hydrostone, bi-level, farmhouse, corner-lot, double-porch |
| `missing-middle` | 6 | Townhomes, stacked suites, terrace, courtyard, walk-up, corner cafe |
| `everyday-calgary` | 6 | Garage, garage suite, high school, arena, supermarket with and without parking |
| `house-and-walkup-review` | 2 | Suburban front-garage house and 1970s walk-up, with draft catalogue files. These replace the first versions listed in the everyday set |
| `showpieces` | 5 | Hoodoo Tower and Aurora Hall are the owner's picks. **Ribbon Rink, The Living Bridge and Wild Rose Lookout are on hold at the owner's request** |
| `wildlife-crossings` | 3 | Mountain, city and shared crossings, plus parts for the `source-span-bridge-v1` drawn-bridge adapter |

Each model has a full file and three lighter tiers (`_LOD1` to `_LOD3`). Each folder's README lists dimensions, what was checked and what was not.

- **Move the models to Git LFS before merging any of them into `deployment-version`.** They are ordinary Git files on this branch only because the build session could not reach LFS storage. Do not merge this branch as it is: start a fresh branch and add the approved files there through LFS, so the full files stay out of the release history.
- Hashes are in each `SHA256SUMS.txt` or `SHA256.txt`. Bridge part hashes are in each `profile-draft.json`.
- Source scripts are the exact files used for the builds. `wild.py` and `wkit.py` contain absolute paths to the build machine's checkout; change those before rebuilding.
- Rendered boards are kept out of Git, as `CONTRIBUTING.md` asks. The READMEs may mention boards or views that are not here.
