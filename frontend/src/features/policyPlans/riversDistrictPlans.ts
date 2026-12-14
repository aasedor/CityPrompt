import type { LocalPolicyMap } from './localAreaPlans';
import type { RileyDesignation } from './rileyDesignations';
import { loadPolicySnapshot } from './policySnapshotLoader';

export const RIVERS_DISTRICT_PLAN_ID = 'rivers-district';
export const RIVERS_DISTRICT_TITLE = 'Rivers District Master Plan';
export const RIVERS_DISTRICT_SOURCE_PAGE = 'https://www.calgarymlc.ca/resources/rivers-district-master-plan';

const source = 'https://cdn.sanity.io/files/2sckylh2/production/7af72c0006baf8da8ee79df9316ba260cb4931ad.pdf';
const sourceEdition = '71332cdb3ce8';

type RiversDistrictMap = LocalPolicyMap & { mapId: string; conceptual: true; asset: URL };

function designation(name: string, color: string, page: number, section: string, summary: string, consideration: string): RileyDesignation {
  return { name, color, page, pdfPage: page, section, summary, considerations: [consideration] };
}

export const RIVERS_DISTRICT_MAPS = ([
  {
    mapId: 'character-areas',
    mapLabel: 'Character Areas',
    mapPage: 114,
    asset: new URL('./data/rivers-district-character-areas.json', import.meta.url),
    alignmentChecks: 8,
    alignmentMaxMetres: 16,
    limitations: 'Six generalized character areas. See Chapter 4 for the design intent and guidance for each area.',
    designations: [
      designation('Warehouse District', '#f6cf3e', 128, 'Warehouse District',
        'The vision combines commercial space, offices and lofts in a district shaped by restored historic warehouses.',
        'Use the historic warehouse scale, massing and materials as a reference, including along 11 Avenue as it extends east.'),
      designation('Neighbourhood Centre', '#67b1e2', 124, 'Neighbourhood Centre',
        'The plan envisages a dense mix of homes, offices, hotels, shops and services around the planned Green Line station.',
        'Create welcoming street frontage and connect the station area to the surrounding residential, warehouse and event districts.'),
      designation('Riverfront Residential', '#cadb2f', 120, 'Riverfront Residential',
        'The plan proposes a mid-scale, family-oriented neighbourhood with a range of homes and access to the Elbow River.',
        'Plan active frontages along the river parks and a range of dwelling sizes suitable for families.'),
      designation('Gateway West', '#00a79e', 132, 'Gateway West',
        'The plan envisages a high-density seam of homes and other uses between the Beltline and east Victoria Park.',
        'Look for ways to mark the southern arrival between 1 Street and Macleod Trail and provide lively ground floors.'),
      designation('Culture, Entertainment and Education', '#e23e30', 136, 'Culture, Entertainment and Education',
        'Culture, sports, education and convention uses gather around connected festival streets, plazas and riverside parks.',
        'Connect venue entrances to public spaces and accommodate event crowds as well as everyday activity.'),
      designation('Agriculture, Large Events and Festivals', '#863376', 140, 'Agriculture, Large Events and Festivals',
        'The plan builds on Stampede Park’s event role and calls for flexible, accessible space for major events and exhibitions.',
        'Consider circulation and public access both during large festivals and on ordinary days.'),
    ],
  },
  {
    mapId: 'public-realm',
    mapLabel: 'Public Realm Plan',
    mapPage: 147,
    asset: new URL('./data/rivers-district-public-realm.json', import.meta.url),
    alignmentChecks: 8,
    alignmentMaxMetres: 9,
    limitations: 'Selected parks, plazas, pedestrian streets and paths within the study area. Consult the full figure for its numbered places and public access conditions.',
    designations: [
      designation('Existing park', '#c7ddb0', 147, 'Public Realm Plan',
        'The map uses existing parks, including ENMAX Park, as part of a linked public-space network.',
        'Consult the source figure for event closures and off-leash areas.'),
      designation('Proposed park', '#79a942', 150, 'Parks',
        'The plan proposes new parks along the Elbow River and a linear park on 10 Avenue.',
        'Connect the proposed parks to surrounding blocks and public pathways.'),
      designation('Proposed plaza', '#de6699', 158, 'Plazas',
        'The plan proposes gathering spaces at major venues and stations.',
        'Design plazas for everyday use, accessible connections and event crowds.'),
      designation('Festival street', '#e1b92f', 146, 'Public Realm Plan',
        'Stampede Trail is shown as a festival street linking destinations in the district.',
        'Plan for a comfortable everyday walking route and the space and servicing needed for events.'),
      designation('Multi-use pathway', '#15734f', 147, 'Public Realm Plan',
        'The Elbow River pathway and district connections tie parks and entertainment destinations into the wider network.',
        'Check the source for access conditions, including closures during some Stampede events.'),
      designation('Improved pedestrian zone', '#9bbf5b', 148, 'Public Realm Guidelines',
        'The plan identifies streets for detached sidewalks, trees, landscaping and space for pedestrian amenities.',
        'Check the street design guidelines and relevant plan figure before drawing a cross-section.'),
    ],
  },
  {
    mapId: 'bicycle-framework',
    mapLabel: 'Bicycle Framework',
    mapPage: 97,
    asset: new URL('./data/rivers-district-bicycle-framework.json', import.meta.url),
    alignmentChecks: 8,
    alignmentMaxMetres: 12,
    limitations: 'Selected routes and crossings in the study area as shown in the plan. Check current City cycling maps for routes in service.',
    designations: [
      designation('Existing multi-use path', '#177251', 97, 'Bicycle Framework',
        'The figure shows the Elbow River pathway as a main connection for walking and cycling.',
        'Check the current network for crossings, closures and access points.'),
      designation('Proposed or improved multi-use path', '#286b5b', 97, 'Bicycle Framework',
        'The plan envisages new and improved routes between the river, the district and nearby neighbourhoods.',
        'Provide accessible links from street routes and park paths to these connections.'),
      designation('Existing on-street bike route', '#f1a66a', 97, 'Bicycle Framework',
        'The figure records on-street bike routes as they appeared in the plan’s reference network.',
        'Check Calgary’s current cycling network before relying on a route in service.'),
      designation('Existing cycle track', '#efb278', 97, 'Bicycle Framework',
        'The figure records the cycle track approaching the district on 12 Avenue.',
        'Check how the current facility connects to the district at junctions.'),
      designation('Proposed cycle track', '#c94e20', 97, 'Bicycle Framework',
        'The plan shows an eastward cycle-track link on 12 Avenue towards the river.',
        'Coordinate any proposed connection with junctions and river access.'),
      designation('Proposed bike route or lane', '#e5743f', 97, 'Bicycle Framework',
        'The plan identifies bike routes through Stampede Park and towards surrounding streets.',
        'Check the source figure for public-access limitations and event closures.'),
      designation('Proposed shared street', '#d6a91d', 97, 'Bicycle Framework',
        'The figure shows Stampede Trail as a proposed shared link for people walking and cycling.',
        'Consider how vehicles, visitors and cyclists share the route during everyday use and events.'),
      designation('Existing walking and cycling bridge', '#282b31', 97, 'Bicycle Framework',
        'Existing bridge links in the source connect both sides of the Elbow River.',
        'Check the current City network and the bridge approaches before relying on a crossing.'),
      designation('Proposed pedestrian bridge', '#05a8bf', 97, 'Bicycle Framework',
        'The source identifies proposed walking links around the 10 Avenue station area.',
        'Consult the source and current project plans for crossing design and delivery status.'),
    ],
  },
]).map((map): RiversDistrictMap => ({
  ...map,
  id: RIVERS_DISTRICT_PLAN_ID,
  title: RIVERS_DISTRICT_TITLE,
  name: 'Rivers District',
  conceptual: true,
  source,
  edition: 'CMLC master plan · Council approved 2018',
  snapshot: [RIVERS_DISTRICT_PLAN_ID, map.mapId, sourceEdition, 'v1'].join('-'),
}));

export function riversDistrictMap(mapId: string | undefined) {
  return RIVERS_DISTRICT_MAPS.find(map => map.mapId === mapId) ?? RIVERS_DISTRICT_MAPS[0];
}

export async function loadRiversDistrictMap(map: RiversDistrictMap) {
  const data = await loadPolicySnapshot(map.asset);
  if (data.snapshot !== map.snapshot) throw new Error('Unexpected Rivers District map edition');
  return data;
}
