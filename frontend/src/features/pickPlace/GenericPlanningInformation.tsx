import type { SiteZone } from '@/types';
import type { ZoneInspection } from '@/features/zoningCatalogue/types';
import type { ParkAccessPlan } from '@/components/viewer/globe/parkAccessConnections';
import { PlanningInformation } from './PlanningInformation';
import { buildingPlanningFacts } from './buildingPlanningFacts';
import { parkPlanningFacts } from './parkPlanningFacts';
import { streetPlanningFacts } from './streetPlanningFacts';

interface Props {
  zone: SiteZone;
  zones?: SiteZone[];
  district?: ZoneInspection;
  access?: ParkAccessPlan;
}

/** Older drawings have no exact catalogue placement. Use only saved facts. */
export function GenericPlanningInformation({ zone, zones, district, access }: Props) {
  if (zone.zone_type === 'road') return <PlanningInformation summary={streetPlanningFacts(zone).summary} />;
  if (zone.zone_type === 'green_space') return <PlanningInformation summary={parkPlanningFacts({ zone, zones, district, access })} />;
  if (zone.zone_type === 'building' || zone.zone_type === 'residential' || zone.zone_type === 'development_area') {
    return <PlanningInformation summary={buildingPlanningFacts(zone, undefined, district)} />;
  }
  return null;
}
