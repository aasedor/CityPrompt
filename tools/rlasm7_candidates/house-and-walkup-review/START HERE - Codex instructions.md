# Suburban House and 1970s Walk-up: get them reviewed

Run this after the November eight are finished.

**First, save the reference photos.** Open each link in Canva, download the full-size PNG, and save it with the name shown.

| Save in this folder | File name | Canva link |
|---|---|---|
| suburban-house | variant_0.png | https://www.canva.com/M/MAHej3OYFnE |
| suburban-house | variant_0_angle_60.png | https://www.canva.com/M/MAHej-QZrUY |
| suburban-house | variant_0_angle_90.png | https://www.canva.com/M/MAHej0LRfjI |
| walkup | variant_0.png | https://www.canva.com/M/MAHej3zH5oA |
| walkup | variant_0_angle_60.png | https://www.canva.com/M/MAHej8sRFs0 |

Then unzip this package on your computer, open Codex in the CityPrompt repo, and paste this, with the real folder path:

```text
Prepare two new catalogue buildings for review from <FOLDER PATH>. Follow CLAUDE.md, docs/RLASM_LATEST_METHOD.md and docs/BUILDING_CATALOGUE_WORKFLOW.md, sections 1 to 3. Do not publish or merge anything.

1. Start a clean branch, codex/suburban-house-and-walkup, from origin/deployment-version.
2. The walk-up has no overhead reference. Make one with your built-in image generator, using walkup/variant_0.png and variant_0_angle_60.png as inputs: the same building from about 65 degrees above, whole roof visible, nothing redesigned. Save it as walkup/variant_0_angle_90.png and show it to me before going on.
3. Copy the images to frontend/public/archetypes/buildings/suburban-front-garage-house and /calgary-walkup-1970s. Add a generation-provenance.json to each, in the format used by narrow-lot-craftsman-cottage. The images were AI-generated in Canva on 2026-12-23. The prompts are in REFERENCE-PROMPTS.md.
4. Add each catalogue-entry.DRAFT.txt to buildingArchetypes.json by text insertion only. Never json.dump that file. Update the matching derived catalogue files and tests the way narrow_lot_craftsman_cottage is wired. Confirm the 12-home count before using it anywhere.
5. Rename each promotion.DRAFT.json to promotion.json and fill in the image sizes and SHA-256 hashes. Leave approval and trial empty.
6. Have a separate reviewer, not the builder, do a full holistic review of each exact GLB against all three full-size references. Be strict: these models were matched to small previews only. If there are P0 or P1 findings, fix them from the source folder, save as v002 and review again.
7. If a building passes, run the local trial in section 3 on localhost:5174 with free capture only.
8. Stop and show me the review findings, screenshots and trial results. I will approve or reject each one.
```

**Worth asking for later:** both buildings are set to place one at a time. For suburban streets, the house would be more useful if widening the plot added more houses. That needs a small, tested backend change.
