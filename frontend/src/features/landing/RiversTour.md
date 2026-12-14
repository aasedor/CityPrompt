# Rivers District on the City Prompt homepage

The exhibit is optional. The course page uses Kensington unless the public build has `VITE_RIVERS_TOUR=1` and a complete Rivers release marker. Sign-in and project redirects remain independent. A visitor can preview four places or open the map of 15 stops. A separate tab loads the selected panorama. The tour needs no account, project token, live tile request or paid render.

## Stage the reviewed exhibit

1. Extract the R15 showcase archive outside the repository. Use the folder ending in `showcase/rivers-v1`. The HTML contains executable code. Use only the package that passes the pinned file check.
2. From `frontend`, run `npm run check:rivers-tour -- /path/to/showcase/rivers-v1`. The check requires 106 exact files, including every sphere, the map, four previews, a study note and a marker. It rejects missing files, extras, symlinks and changed bytes. Do not copy receipts, field studies, authoring files or API inputs into a public directory.
3. For an approved staging build, set `VITE_RIVERS_TOUR=1` and run the usual frontend build. Install the verified folder under `dist/showcase/rivers-v1` alongside the built app. Verify the installed folder again using the same command. A dev server can instead point `CITYPROMPT_PUBLIC_DIR` at a hydrated asset tree with this folder added. Keep binary assets outside source control.
4. Serve JPEGs and HTML as static files ahead of the SPA rewrite. Install the marker last, or switch the complete directory atomically. Do not cache the marker across releases. Verify in a signed-out window with the same headers and content security policy as the intended host. Test the login redirect, opening all four featured stops, the map and back links, Original 3D, and every comparison season on desktop and mobile.
5. To withdraw the exhibit, remove the marker and restore the normal build without the flag. Remove the static directory if it must be inaccessible by direct link. The flag controls discovery, not access to public files.

## Review scope

The hill, pool and lounge show a hypothetical cleared Saddledome parcel in the future view. The baseline is undated. Original 3D preserves the earlier source model. The [City’s timeline](https://www.calgary.ca/major-projects/scotia-place/frequently-asked-questions.html) supports the removal assumption. The surface, rail service, architecture and public spaces are interpretations.

The exhibit is separate from the Present pin and the saved classroom project. It does not create on-demand AI panoramas. The static AI views are illustrative and may change objects or details. Before public hosting, review the project descriptions, imagery permissions and attribution, actual transfer size and performance on target devices. No hosting or production change is included here.
