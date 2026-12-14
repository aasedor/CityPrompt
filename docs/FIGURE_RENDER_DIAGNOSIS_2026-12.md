# Placed people and wildlife in Direct 3D images

## Source diagnosis

Placed trees, benches, people and wildlife inherit the `project-details` instance and `landscape` role from `GlobeProjectBenches`. The capture object ID cannot distinguish a person from a bench or deer. The saved mule-deer model is one mesh with 1,032 triangles. The free Original 3D view shows the authored model as it appears in the scene.

The source-preserving finish in `direct_3d_render.py` uses provider tone and contrast for landscape pixels while retaining source spatial detail. Its per-role mask gives captured figures the same treatment as other landscape details. The provider prompt keeps captured entourage and adds new people only when the Present setting requests it. Saved people actions reach the prompt through `people_actions.py`. The pipeline has no equivalent typed inventory for the species and location of each visible wildlife figure.

These are source findings. The three browser source samples and any visual provider comparison remain separate checks.

## January decision

- **Use placed figures to direct the image.** Give figures a dedicated capture role and mask. Send visible type or species, action, count and projected position. Use a ground marker in the provider source while leaving the scene object in the editor and the free 3D view. Apply provider pixels only in the bounded figure masks. Keep the existing Add people control for people without specified positions.
- **Hide People and Wildlife in Add details.** Apply a January picker flag. Keep existing placements readable and editable in saved projects. Present continues to offer Add people.

Choose one approach in [approval #12](jan2027/APPROVALS.md). The source investigation made no product or provider change.

## Visual check

Save a low street view on an authored site. Capture the same camera with only people, only wildlife and both together. Use three actions and two animal placements with open space around the subjects. Verify original footprints and the project's capture labels before testing a finish. After implementation and written approval, compare up to six paid images, two per setup, and check recognisable figures, count and position against the free sources. With Add people off, check the background for unrequested figures. Record the outputs and actual provider spend separately.
