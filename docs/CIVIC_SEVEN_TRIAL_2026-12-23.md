# Seven civic destinations

The seven reviewed revisions were approved for the joint release with the generator changes in PRs #74 and #75. The production picker uses the approved catalogue directly. Only historical placements can resolve earlier Junction Court and Lantern Lagoon revisions. Unhosted waterpark experiments remain development-only.

[Review files and current models](https://drive.google.com/drive/folders/1NpyaqfJycf5U9qzvX0FY2VqYGdEC1_Lt) include the picker images, metadata, SHA-256 list, source captures, independent reviews and browser results. Models.zip contains current assets only. Use the Git history and registry for older placements.

| Group | Building | Revision prefix | Local evidence |
| --- | --- | --- | --- |
| Civic | Cloudline Aquatic Centre | d09a43737d | Exterior approach and spectator deck return |
| Shops | Bow Lantern Market | 3668b80f21 | Revised plaza, entry and mezzanine stairs |
| Shops | Junction Court Market | 92ef648ba9 | Corrected lettering, revised plaza, entry and stairs |
| Shops | Rail Yards Exchange | cfebbdef84 | Revised plaza, entry and stairs |
| Civic | Lantern Lagoon | 0425be91cd | Revised enclosure, entry and seven slides |
| Civic | Station Springs Hotel & Waterpark | 8d230f2a33 | Entry and seven slides |
| Civic | Winterlight Cove | b88e32fb53 | Central door and seven slides |

Use prepared level ground and native dimensions. Markets appear in Retail, Office & Hotel and aquatics in Civic, Education & Recreation. Cloudline uses mesh contact. The other six use measured profiles. The three market plaza modules share the structural revisions above with their earlier trials. Earlier trial placements using those revisions will see the corrected paving. The original Junction and Lagoon structural revisions remain addressable.

## Checks on the local branch

- Seven picker placements retained their revisions and dimensions. Six rotations persisted. All three final market approach and return tests passed, including the Rail Yards rerun after a lost position. Independent review confirmed front and rear ramp profiles within 0.01 mm at sampled sections. Junction's side court has a separate 4 mm rounding difference.
- The central doorway retest at Winterlight supersedes an off-axis approach. All 21 slide paths passed, including seven reruns after correcting the Lantern Lagoon enclosure. Screenshots are local browser evidence.
- 239 frontend tests passed across 14 suites, including production discovery, saved layer edits, full and partial capture selection, and historical resolution. TypeScript passed. All 22 hosted asset tests passed.
- The combined runtime manifest has 6,159 required records. The hosted packet includes 50 current files and 10 additional historical dependencies. Two superseded plaza files were excluded.
- The combined build reserves an additional 224 KiB of total JavaScript for the seven catalogue entries, measured walking surfaces and ride paths. The initial shell, individual chunks, route isolation and CSS limits remain unchanged.

## Deployment verification

Verify that the deployed frontend, API and worker use the approved merge. Check the seven picker entries, image and GLB responses against the catalogue, including the saved historical models. Local walkthroughs do not establish production availability.
