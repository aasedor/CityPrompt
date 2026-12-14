import { expect,it } from 'vitest';
import catalogue from '@/data/streetPathArchetypes.json';
import { catalogueTreatment } from '@/components/viewer/globe/catalogueJunctionPolicy';
import { localStreetChoices,localStreetTrials } from './LocalStreetTrials';
import { streetDrawingGeometry } from './streetDrawingGeometry';
import { isFixedSectionStreet } from './streetPlacement';

it('draws every eligible variant using its own saved identity and width',()=>{
  const choices=new Map(localStreetTrials.map(a=>[a.model.variantId,a]));
  for(const row of catalogue.archetypes.filter(r=>catalogueTreatment(r)==='at grade')){
    for(const variant of row.variants){
      const a=choices.get(variant.id)!;
      const draft=streetDrawingGeometry([[-114,51],[-113.997,51]],a.properties,[]);
      expect(draft.properties.road_selected_variant_id).toBe(variant.id);
      expect(draft.properties.width).toBe(a.sectionWidth);
      expect(isFixedSectionStreet({zone_type:'road',properties:draft.properties})).toBe(true);
    }
  }
});
it('makes each drawable variant available on a regular Streets card', () => {
  const visible = new Set(localStreetChoices.flatMap(choice =>
    choice.placements.filter(asset => asset.kind === 'street').map(asset => asset.model.variantId)
  ));
  for (const street of localStreetTrials) expect(visible.has(street.model.variantId)).toBe(true);
  expect(new Set(localStreetChoices.map(choice => choice.id)).size).toBe(localStreetChoices.length);
});
