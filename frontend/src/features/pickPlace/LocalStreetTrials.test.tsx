import { render,screen,fireEvent } from '@testing-library/react';
import { expect,it,vi } from 'vitest';
import catalogue from '@/data/streetPathArchetypes.json';
import { catalogueTreatment } from '@/components/viewer/globe/catalogueJunctionPolicy';
import { LocalStreetTrials,localStreetTrials } from './LocalStreetTrials';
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
it('passes the selected street to project drawing and links to its study',()=>{
  const draw=vi.fn();render(<LocalStreetTrials draw={draw}/>);
  fireEvent.click(screen.getByText('Test street typologies'));
  fireEvent.change(screen.getByRole('combobox'),{target:{value:'student_school_street_v1'}});
  fireEvent.click(screen.getByText('Draw in this project'));
  expect(draw.mock.calls[0][0].properties.road_selected_variant_id).toBe('student_school_street_v1');
  expect(screen.getByText('Open intersection study').getAttribute('href')).toContain('street=student_school_street_v1');
});
