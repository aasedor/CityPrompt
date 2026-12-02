# Adding streets to the junction catalogue

An ordinary linear street in streetPathArchetypes.json enters the at-grade junction trials automatically. Give each variant a stable ID and its parent a nominal width in metres. Set the catalogue shape and category to describe what students actually place. A bridge, an intersection treatment or a fixed model needs its own connection behaviour. Review catalogueTreatment when adding a new specialist category.

The placement tool and scene renderer need the selected variant and its authored centreline. Preserve both when saving a street. Custom cross sections use the existing custom-section reader. Crossings use the local direction of each approach and require enough length for the actual street widths. Parallel and collinear roads do not define an X crossing.

After changing the catalogue, run these commands from frontend and include the updated backend/app/data/junction_street_sections.json in the change.

```sh
UPDATE_JUNCTION_CATALOGUE=1 npx vitest run src/trials/junctions/fourWayMatrix.test.mjs -t 'keeps backend admission'
npx vitest run src/trials/junctions/catalogueCoverage.test.ts src/trials/junctions/fourWayMatrix.test.mjs
```

The variant test builds T and four-way intersections against a collector. The pairing test checks representative streets against one another and validates mesh coordinates. Before releasing a new profile, inspect its corner returns and crossings in four-way-trials.html, especially where an arterial, cycle track or median meets a narrow street.

## Test in a local City Prompt project

Use the proposed-Lux-additions branch with the frontend and backend from the same checkout. Keep your usual local environment, database and hydrated catalogue assets. From frontend, run npm ci if its lockfile changed, then npm run dev. Restart the local backend to load the trial's street checks. Follow the address Vite prints (normally http://localhost:5174).

Open a test project and choose Streets in the placement tools. Browse the regular street categories or search by name or variant ID. Click the street card (**Choose & draw route**) to start drawing directly on the map. Draw route points and press Enter. Save, reload, and inspect both streets. A protected cycle avenue meeting a Calgary divided arterial makes a useful first pairing.

For the optional standalone study, open /four-way-trials.html on the same development server. Use the project map for specialist routes such as elevated rail and bridges. Use **Custom cross-section** to design a new section. Fixed review models and diagrams retain their catalogue placement rules. The study and the project have separate saves.

The added picker runs on the development server. No merge to a release branch or deployment is needed.
