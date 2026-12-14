# Calgary map candidates for the January planning class

Source check on December 9, 2026. The strongest classroom additions are the on-street bikeway inventory, posted speed limits and the Capital Projects pilot. All three returned usable geometry around both test sites. This is a source review for Andrew's selection.

## What was available near the two sites

Each query used the saved site boundary's bounding box plus 250 m on every side. The Beltline box was `[-114.0775406, 51.0395605, -114.0681742, 51.0448123]`. The Anderson box was `[-114.0776413, 50.9500217, -114.0685286, 50.9560354]`. Counts are matching source features. Sizes are decoded GeoJSON in KiB, including the response wrapper. The services return whole intersecting features, so a long road or multipart area can extend past these boxes.

| Candidate | Beltline features / KiB | Anderson features / KiB | What a student can investigate |
|---|---:|---:|---|
| Capital Projects pilot | 0 pins, 3 outlines / 7.6 | 0 pins, 1 outline / 29.4 | Which nearby capital investment could influence a proposal, and how are its scope, schedule and budget progressing? |
| Capital Works | 2 point, 3 line, 3 area records / 2.0 | 2 point, 0 line, 1 area record / 0.8 | Which agencies are coordinating street work during the current calendar year? All returned geometries were null. |
| Posted speed limits | 10 / 15.4 | 7 / 31.9 | How do posted speeds along the site frontage affect a proposed entrance or crossing? |
| Traffic volumes, 2024 edition | 20 / 7.7 | 3 / 5.3 | How does daily vehicle demand differ between the candidate access street and a parallel route? |
| Regulatory flood zones | 1 / 71.0 | 0 / 0.1 | Is there a mapped floodway, fringe or overland flow zone to investigate during site analysis? |
| Calgary bikeways | 29 / 73.8 | 10 / 12.8 | Where can a student connect the site to an existing protected route, and where does that protection end? |
| Main Streets designations | 0 / 0.1 | 0 / 0.1 | Does the citywide strategy identify this corridor as a neighbourhood or urban main street? |

### Query and licence checks

All 20 site requests returned HTTP 200 and GeoJSON FeatureCollections. The five Open Calgary queries used `/resource/{dataset}.geojson`, a 1,000-row limit and a WGS84 polygon intersection on the dataset's geometry field. The Esri queries used `/query`, `f=geojson`, a WGS84 envelope, `esriSpatialRelIntersects`, `outSR=4326` and `returnGeometry=true`. They requested project identity, phase or status, dates and budget or steward fields. Capital Works returned null geometry even when requesting every field. Its response is usable as a list of nearby projects. None of the queries reached the record limit.

The HTTP checks sent an Origin of `http://localhost:5174`. Open Calgary and the Capital Projects host allowed `*`. Capital Works echoed the origin. A direct browser fetch from the release preview is pending.

The five Open Calgary datasets link to the City's open data terms and credit the City of Calgary. Both Capital Projects feature layers explicitly cite the same terms. The Capital Works service credits the City and gives no reuse terms on its service record. Confirm the licence covering those features before redistributing them. [Open Calgary terms of use](https://data.calgary.ca/d/Open-Data-Terms/u45n-7awa)

## Source notes

| Source and owner | Geometry and maintenance | Interpretation |
|---|---|---|
| **Capital Projects** · City of Calgary | Points on layer 0 and polygons on layer 1. The City publishes spring and fall updates. | The pilot covers selected investments. Pins missed every project in both boxes. Polygon intersections found three distinct Beltline project IDs and the Macleod Trail Median Barriers at Anderson. Join pins and areas by `PROJECT_ID` when combining both. [City pilot and FAQ](https://www.calgary.ca/planning/projects/capital-projects-map.html) · [Dashboard web map](https://www.arcgis.com/home/item.html?id=bae40b22fc3a45089f1d1a9b30193da6) · [Feature service](https://services1.arcgis.com/AVP60cs0Q9PEA8rH/arcgis/rest/services/Infrastructure_Projects_for_Capital_Projects_Viewer/FeatureServer) |
| **Capital Works** · City of Calgary with provincial and external utility contributors | Point, polyline and polygon layers 0–2. Current calendar year, updated monthly. | Beltline returned both City watermain work and a gas utility project. The service's geographic filter finds project records even though individual coordinates are absent from the response. The City also publishes a monthly map. [City map and publication schedule](https://www.calgary.ca/planning/projects/capital-works-map.html) · [Map service](https://gis.calgary.ca/arcgis/rest/services/pub_Roads/Capital_Works/MapServer) |
| **Posted speed limits** · City Mobility, Operational Services | Directional MultiLineStrings, monthly. | The dataset omits the default 40 km/h residential streets. A blank street has no value in this layer. Beltline returned four travel directions with a mapped 50 km/h limit. [Speed Limits](https://data.calgary.ca/d/2bwu-t32v) |
| **Traffic volumes** · City Mobility with provincial counts from Alberta Transportation | MultiLineStrings for an individual edition. The 2024 dataset lists no scheduled updates. | City counts are two-way, seasonally adjusted average weekday volumes. The portal title and sampled `year` fields say 2024, while its description cites 2023. The City also publishes a 2025 flow-map PDF. Show the edition and method alongside values and verify the vintage before treating a change as a trend. [2024 editable data](https://data.calgary.ca/d/cauu-7hnw) · [City editions including 2025](https://www.calgary.ca/planning/transportation/data/historical-reports-documents.html) |
| **Regulatory flood zones** · City Environmental Risk and Resilience | MultiPolygons, irregular updates. The metadata identifies the mapped 1-in-100-year extent as calculated in 1983. | The Beltline record was overland flow. These are bylaw designations. The City publishes separate inundation mapping and designated elevations. [Bylaw Flood Hazard dataset](https://data.calgary.ca/d/tp6q-x2v7) · [City flood maps](https://maps.calgary.ca/riverflooding/) |
| **Calgary Bikeways** · City Project Development, Infrastructure Services | MultiLineStrings, weekly manual inventory of on-street bikeways. | The inventory provides bicycle class and comfort level. Beltline includes existing and inactive records, including a decommissioned segment. Filter on status for an existing-routes view and compare it with the installed 5A policy network. [Calgary Bikeways](https://data.calgary.ca/d/jjqk-9b73) |
| **Main Streets areas** · City and Regional Planning | MDP Map 1 MultiPolygons, monthly publication. The underlying policy changes through amendments. | Filter `urban_structure` to `Neighbourhood Main Street` or `Urban Main Street`. These appear as just three multipart records citywide. A 50 m control near 51.0595, −114.0839 returned one complete 18.0 KiB record. The program describes 24 designated areas and tracks funded projects separately. Students already see the designations on Urban Structure. [MDP geometry](https://data.calgary.ca/d/gtyk-57ky) · [Main Streets program](https://www.calgary.ca/planning/community/main-streets.html) |

## Three additions to consider

1. **Calgary bikeways**, about **one developer day**. Use the existing nearby-data query, select current facilities and show both protection and comfort. Students can then compare the route they can ride today with a proposed 5A connection.
2. **Posted speed limits**, about **half to one developer day**. Preserve direction and units in the inspection card and explain the residential coverage gap. Together with bikeways, this gives a crossing-design exercise at either site.
3. **Capital Projects**, about **two developer days**. Query pins and footprints, clip large outlines, group by project ID, and present the City's separate scope, schedule and budget readings. This lets a student explain how their proposal interacts with a funded project. The existing nearby-data fetcher currently uses Open Calgary's Socrata queries, so this estimate includes adapting the Esri service and testing both geometry types.

Estimates include focused tests and a browser check in both sites. Flood mapping and traffic counts would benefit from an instructor's choice of source edition. Capital Works needs usable feature geometry and clear reuse terms before it can support a spatial overlay.
