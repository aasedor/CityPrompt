import { STYLES, STYLE_GROUPS } from './imageStyles';
import { resolveDirect3DPresentationMode } from './useDirect3DRender';
import { renderStyleDirection } from '../renderStyleGuideData';
import { RenderEntourageControls, RenderStyleChoices } from '../RenderPanelControls';

/** All established styles remain primary creative choices. */
export function ImagePresentationControls({ style, onStyle, addPeople, addVehicles, onPeople, onVehicles, isStyleDisabled, styleHint }: {
  style: string; onStyle: (style: string) => void;
  addPeople: boolean; addVehicles: boolean;
  onPeople: (value: boolean) => void; onVehicles: (value: boolean) => void;
  isStyleDisabled?: (style: string) => boolean;
  styleHint?: (style: string) => string | undefined;
}) {
  const reprojection = resolveDirect3DPresentationMode(style) === 'reproject';
  return <section aria-label="Image presentation" className="space-y-1.5 px-3 pb-2">
    <RenderStyleChoices exampleView="aerial" groups={STYLE_GROUPS} styles={STYLES} selectedStyle={style} onStyle={onStyle}
      isStyleDisabled={isStyleDisabled} styleHint={styleHint} />
    <p className="text-xs leading-snug opacity-75">{renderStyleDirection(style)?.summary}</p>
    {reprojection && <p className="text-xs font-semibold">This style creates a different projection of your design. Compare its layout with the original.</p>}
    <RenderEntourageControls people={addPeople} vehicles={addVehicles} onPeople={onPeople} onVehicles={onVehicles} />
  </section>;
}
