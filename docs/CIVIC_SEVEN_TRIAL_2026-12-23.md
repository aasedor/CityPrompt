# Seven civic destinations · release rehearsal

This is a development-only trial based on deployment-version b576b8bdfe. Keep it out of the joint production deployment until the remaining checks below pass. The existing VITE_CIVIC_DESTINATIONS flag is restricted to development. No library seeding, live activation or provider calls are required to review this branch.

| Catalogue group | Building | Revision prefix | Check before activation |
| --- | --- | --- | --- |
| Civic | Cloudline Aquatic Centre | d09a43737d | Compare entrance canopy and glazing to approved source. Check mast contacts, spectator steps and performance with one full-detail mesh. |
| Shops | Bow Lantern Market | 3668b80f21 | Check portal depth, mezzanine access and plaza transition. |
| Shops | Junction Court Market | 1b91795d89 | Check the housing wing connections, courtyard and market entrances. |
| Shops | Rail Yards Exchange | cfebbdef84 | Verify clock face, roof valleys and threshold. |
| Civic | Lantern Lagoon | 07f7ae8c51 | Check the lobby connection to the dome, palm clearance and slides. |
| Civic | Station Springs Hotel & Waterpark | 8d230f2a33 | Verify hotel and pool entry, overhead bands and slides on this exact later revision. |
| Civic | Winterlight Cove | b88e32fb53 | Inspect the sign and roof detail, then test slides and ramp. |

Use prepared level ground and native dimensions for all seven. The full file hashes, card paths and model URLs are in frontend/src/data/civicTrial.json and the files.json receipt in the [asset package](https://drive.google.com/open?id=1Q-EI36F1tUfWxjfdGwclVXR2aFrPyHmP). The markets use Retail, Office & Hotel. Aquatics use Civic, Education & Recreation. Cloudline uses mesh-derived contact and walking. The six other models include measured floor profiles, four detail levels, a structure and two site modules each. Only the three exact waterpark revisions have slide profiles in this trial.

## Evidence from this branch

- [Editor checks](https://drive.google.com/open?id=11sGLYPHzghDYkjKNE2yw1yFCtYaQ64ox) include all seven card screenshots, app placement properties, local API save/readback and an aerial screenshot after reopening project 910091c8-2d72-4e9e-889f-d325f3b472da. Each revision loaded at a camera-appropriate level. All 50 delivered assets matched local HTTP responses and staged LFS identities.
- Nine focused suites passed 191 tests including exact variant routing, production exclusion, ground profiles, approach stairs, route sampling and landing elevations. TypeScript passed. The gated production code build, excluding public-file copying, used 8454.6 KiB of 8544 KiB. This does not measure an activated or combined build.
- The [earlier review](https://drive.google.com/drive/folders/1-o0H5pFeYA_UOqgxmKty9CnmnHDQmOxX) found matching local walk results for seven revisions and 21 successful rides in a different build. The updated Station Springs entry file supersedes the a56dc05f7bfa test model.

## Remaining gates

1. Obtain approved design evidence for these original concepts. Complete independent architectural review for each exact revision, including every elevation, contact details and phone boards. The existing visual screening is partial.
2. Complete the student workflow with direct placement, turning, plot size checks, layer visibility, ground contact, close and partial capture, and editing after reload. Verify the three entrances to the pool decks and all ride controls in the new viewer. Check all public approaches separately from the rides.
3. Keep activation separate. Carry the reviewed roster into the release path only after approval, confirm historical project compatibility and recheck performance with production flags. Rebuild the combined runtime asset manifest with generator changes. The seven add 50 files totalling 85,057,596 bytes. Coordinate a single deployment with the release owner.

## Final package validation

The additional walking regression suites passed 24 tests for a total of 215. The hydrated manifest check verified 6,149 runtime file records, including all 50 new files. The local rehearsal verified all 4,636 LFS objects against their SHA-256 hashes. Use a complete public directory when reproducing this result. The sparse worktree by itself only contains the trial files and a subset of the existing dependencies.
