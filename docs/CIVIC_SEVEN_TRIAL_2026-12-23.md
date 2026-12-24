# Seven civic destinations · release rehearsal

This development trial uses deployment-version b576b8bdfe. Run Vite locally with VITE_CIVIC_DESTINATIONS=1. Production excludes the seven even with that flag set. Keep the trial separate from the joint release pending acceptance.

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
- 216 tests in 13 suites passed. TypeScript and the production build with public copying disabled passed. The gated build used 8454.6 KiB of 8544 KiB. The hydrated manifest verified 6,159 runtime records. Reproduce with a complete public directory.

## Before activation

Obtain human acceptance of these visual revisions and existing picker illustrations. Check editing after reopening, layer toggles and partial captures in the release configuration. Confirm supported ground placement and historical compatibility. Review Cloudline performance at full detail. Keep unrelated candidates excluded.

Regenerate the combined runtime manifest with the generator source inputs. Measure the activated full-feature build and run joint release checks before the release owner deploys. The gated build does not measure the cost of activation.
