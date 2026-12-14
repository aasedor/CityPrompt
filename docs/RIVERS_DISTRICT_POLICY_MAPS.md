# Rivers District Master Plan overlays

Open **Site → Policy → Local area plan** or **Layers → Policy → Local area
plan**. Choose **Rivers District Master Plan**, then select a figure and turn
on **Show Rivers District map**. The map has opacity, site clipping and
feature descriptions. Each figure links to the relevant PDF page.

[Calgary Municipal Land Corporation](https://www.calgarymlc.ca/resources/rivers-district-master-plan)
records City Council approval in 2018. The master plan describes CMLC's
long-range vision. The City describes it as non-statutory and identifies
Beltline Part 2 as the statutory area redevelopment plan in the policy
framework. Rivers District must be selected manually. Automatic coverage and
student report policy evidence continue to use the statutory plans.
[City policy framework](https://www.calgary.ca/planning/downtown-strategy/policy-regulation.html)
· [Beltline Part 2, section 1.1.2](https://publicaccess.calgary.ca/lldm01/exccpa?func=ccpa.general&msgID=UTTqycyrcKO&msgAction=Download).

| Figure | PDF page | Geometry | Maximum offset at eight withheld junctions |
| --- | ---: | --- | ---: |
| Character Areas | 114 | Six groups from the vector fills | 15.43 m |
| Public Realm Plan | 147 | Selected parks, plazas, pedestrian streets and paths | 8.04 m |
| Bicycle Framework | 97 | Selected routes and crossings | 11.04 m |

The supplied PDF matches the bytes currently linked by CMLC, recorded by
SHA-256 in the calibration. The extractor uses the reviewed character-area
fills and masks. The other two maps include hand-digitized geometry from their
flattened base images. The overlays include no source basemap, photography,
annotations or page artwork. The Public Realm and Bicycle overlays share a
generalized study extent traced from the Public Realm figure. The character
areas retain their own figure's mapped footprint. Route widths are display
symbols. The source shows additional connections beyond the study area,
numbered places and access conditions.

Each figure has a separate affine fit in NAD83 / UTM zone 11N based on six
street junctions, plus eight independent checks using the
[City Street Centreline](https://data.calgary.ca/Transportation-Transit/Street-Centreline/4dx8-rtm5).
The values describe those checks only. Use Top View for district-scale
comparison and the original figures and applicable City records for detailed
design. The Bicycle Framework's existing and proposed symbols describe the
source edition.

The editor loads each map only when shown. In oblique views it depth-tests the
overlay and samples the existing Calgary bare-earth grid where available.
Building occlusion and picking use the visible globe scene. The layer uses the
existing Direct 3D capture exclusion, so reference ink stays out of source and
AI imagery.

Regenerate the checked assets from the pinned PDF.

```powershell
python tools/policy_maps/extract_rivers_district.py path/to/RDMP.pdf --output frontend/src/features/policyPlans/data
python -m pytest tools/policy_maps/test_rivers_district.py -q
```
