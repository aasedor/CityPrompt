import { imageModelOptions, imageModelsForChoice, imageModelUnavailable, isNanoBananaModel, type ImageModelChoice, type ImageModelAvailability } from '@/config/imageModels';

export function ImageModelSelect({ value, onChange, disabled = false, availability }: {
  value: ImageModelChoice;
  onChange: (value: ImageModelChoice) => void;
  disabled?: boolean;
  availability: ImageModelAvailability | null;
}) {
  const unavailable = (id: string) => imageModelUnavailable(availability, id);
  const batchUnavailable = imageModelsForChoice('compare-all-three', availability).some(unavailable);
  const allUnavailable = Boolean(availability?.models.length && availability.models.every((model) => model.available === false));
  const unavailableLabel = allUnavailable ? 'Unavailable in this session' : 'Awaiting access';
  return (
    <div>
      <label className="grid gap-1 text-sm font-bold">
        Render model
        <select
          value={value}
          onChange={(event) => onChange(event.target.value as ImageModelChoice)}
          disabled={disabled}
          className="min-h-11 w-full min-w-0 rounded-lg border-2 border-slate-600 bg-white py-1 pl-2 pr-8 text-slate-900 disabled:opacity-60"
        >
          {imageModelOptions(availability).map((model) => (
            <option key={model.id} value={model.id} disabled={unavailable(model.id)}>{model.option}{unavailable(model.id) ? ` · ${unavailableLabel}` : ''}</option>
          ))}
          <option value="compare-all-three" disabled={batchUnavailable}>GPT Image 2 + Flare + Sunburst · 3 images{batchUnavailable ? ` · ${unavailableLabel}` : ''}</option>
        </select>
      </label>
      <p className="mt-1 text-[10px] opacity-75">
        {isNanoBananaModel(value)
          ? 'Google image generation · 2K output for Direct 3D · one image call. Uses the same captured scene and geometry controls.'
          : value === 'compare-all-three'
          ? 'Three image calls, billed separately. Same source view: GPT Image 2, Flare, then Sunburst. Each result is saved.'
          : allUnavailable ? 'Image rendering is unavailable in this session. You can still edit and explore the 3D scene.'
          : 'Generates one image from your captured view.'}
      </p>
    </div>
  );
}
