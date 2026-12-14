import { useState } from 'react';
import { StudioDialog } from '@/features/projects/StudioControls';
import { resolveDirect3DPresentationMode } from './globe/useDirect3DRender';
import { RENDER_STYLE_EXAMPLES, guideExample, renderStyleDirection, type RenderStyleExample, type RenderStyleExampleView, type RenderStyleGuideProps, type RenderStyleOption, type StyleGroup } from './renderStyleGuideData';

function ExampleImage({src, label}: {src: string; label: string}) {
  const [failed, setFailed] = useState(false);
  return failed ? <p role="status" className="flex aspect-[1.6] items-center justify-center bg-slate-100 p-4 text-sm text-slate-700">This saved example could not load. You can still choose the style.</p>
    : <img src={src} alt={label} width={1616} height={1008} loading="lazy" decoding="async" onError={() => setFailed(true)} className="aspect-[1.6] w-full rounded-lg bg-slate-100 object-contain" />;
}

function SavedExample({id}: {id: string}) {
  const [showSource, setShowSource] = useState(false);
  const example = RENDER_STYLE_EXAMPLES.find(item => item.id === id);
  if (!example) return null;
  return <div className="space-y-3">
    <p className="text-xs font-semibold text-slate-600">Saved City Prompt example · {example.view}</p>
    <div className={`grid gap-3 ${showSource ? 'sm:grid-cols-2' : ''}`}>
      {showSource && <figure><ExampleImage key={example.source} src={example.source} label={`${example.label} example: original 3D source`} /><figcaption className="mt-2 text-xs font-semibold">Original 3D view</figcaption></figure>}
      <figure><ExampleImage key={example.image} src={example.image} label={`${example.label} saved image example`} /><figcaption className="mt-2 text-xs font-semibold">{example.label} image</figcaption></figure>
    </div>
    <button type="button" aria-pressed={showSource} onClick={() => setShowSource(value => !value)} className="min-h-11 text-sm font-semibold underline underline-offset-4">{showSource ? 'Hide' : 'Show'} original 3D view</button>
  </div>;
}

function StylePicker({ label, styles, groups, value, onChange }: {
  label: string; styles: readonly RenderStyleOption[]; groups?: readonly StyleGroup[]; value: string; onChange: (id: string) => void;
}) {
  const option = (style: RenderStyleOption) => <option key={style.id} value={style.id}>{style.label}</option>;
  return <label className="block text-sm font-semibold">{label}
    <select value={value} onChange={event => onChange(event.target.value)}
      className="mt-1 min-h-11 w-full rounded-lg border border-slate-400 bg-white px-3 text-sm text-slate-900">
      {groups ? groups.map(group => {
        const entries = styles.filter(style => group.ids.includes(style.id));
        return entries.length > 0 && <optgroup key={group.label} label={group.label}>{entries.map(option)}</optgroup>;
      }) : styles.map(option)}
    </select>
  </label>;
}

function GuideSample({ style, example, showSource, exampleView }: {
  style: RenderStyleOption;
  example: RenderStyleExample | null;
  showSource: boolean;
  exampleView: RenderStyleExampleView;
}) {
  if (!example) return <p role="status" className="flex min-h-32 items-center justify-center rounded-lg bg-slate-100 p-4 text-center text-sm text-slate-700">
    {exampleView === 'aerial' ? 'An aerial example is not available for this style.' : 'A street-level example is not available for this style.'}
  </p>;
  return <figure className="min-w-0 space-y-2">
    <ExampleImage key={example.image} src={example.image} label={`${style.label} saved image example`} />
    <figcaption className="text-xs text-slate-600"><strong className="text-slate-900">{style.label}</strong> · {example.view}</figcaption>
    {showSource && <div className="grid gap-2 border-l-2 border-slate-300 pl-3">
      <p className="text-xs font-semibold">Original 3D view</p>
      <ExampleImage key={example.source} src={example.source} label={`${style.label} example: original 3D source`} />
      {example.aerial && <><p className="text-xs font-semibold">Additional aerial reference</p>
        <ExampleImage key={example.aerial} src={example.aerial} label={`${style.label} example: additional aerial reference`} /></>}
    </div>}
  </figure>;
}

export function RenderStyleGuide({styles, groups, selectedStyle, exampleView, onStyle, isStyleDisabled, styleHint, onClose}: RenderStyleGuideProps & {onClose: () => void}) {
  const [previewStyle, setPreviewStyle] = useState(selectedStyle);
  const [comparison, setComparison] = useState<string | null>(null);
  const [showSource, setShowSource] = useState(false);
  const [archiveId, setArchiveId] = useState<string | null>(null);
  const option = styles.find(item => item.id === previewStyle) ?? styles[0];
  if (!option) return null;
  const others = styles.filter(item => item.id !== option.id);
  const aerialOptions = exampleView === 'aerial' ? styles.filter(style => guideExample(style.id, 'aerial')) : [];
  const suggested = aerialOptions.find(style => style.id !== option.id)
    ?? others.find(style => style.id === 'watercolour') ?? others[0];
  const other = comparison && (others.find(item => item.id === comparison) ?? suggested);
  const primaryExample = guideExample(option.id, exampleView);
  const comparisonExample = other ? guideExample(other.id, exampleView) : null;
  const direction = renderStyleDirection(option.id);
  const projectionChanges = resolveDirect3DPresentationMode(option.id === 'clay-model' ? 'clay-maquette' : option.id) === 'reproject';
  const disabled = isStyleDisabled?.(option.id);
  const changeStyle = (id: string) => { setPreviewStyle(id); setShowSource(false); };
  return <StudioDialog title="Render style guide" onClose={onClose}>
    <div className="space-y-4 text-slate-900">
      <p className="text-sm text-slate-600">Browse saved {exampleView === 'aerial' ? 'aerial' : 'street-level'} GPT Image 2.6 Sunburst renders for free. Choose a second style to see the images side by side.</p>
      {aerialOptions.length > 0 && aerialOptions.length < styles.length && (
        <div role="group" aria-label="Available aerial examples" className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-semibold">With aerial examples</span>
          {aerialOptions.map(style => (
            <button key={style.id} type="button" aria-pressed={option.id === style.id}
              onClick={() => changeStyle(style.id)}
              className="min-h-11 rounded-lg border border-slate-300 px-2.5 text-xs font-semibold aria-pressed:border-slate-900 aria-pressed:bg-lime-200">
              {style.label}
            </button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
        <label className="flex min-h-9 items-center gap-2"><input type="checkbox" checked={Boolean(other)} disabled={!others.length}
          onChange={event => setComparison(event.target.checked ? suggested.id : null)} />Compare two styles</label>
        <button type="button" aria-pressed={showSource} onClick={() => setShowSource(value => !value)} className="min-h-9 font-semibold underline underline-offset-4">
          {showSource ? 'Hide' : 'Show'} original 3D view</button>
      </div>
      <div className={other ? 'grid gap-4 sm:grid-cols-2' : 'grid gap-4'}>
        <section className="min-w-0 space-y-2">
          <StylePicker label="Explore a style" styles={styles} groups={groups} value={option.id} onChange={changeStyle} />
          <GuideSample style={option} example={primaryExample} showSource={showSource} exampleView={exampleView} />
        </section>
        {other && <section className="min-w-0 space-y-2">
          <StylePicker label="Compare with" styles={others} groups={groups} value={other.id} onChange={setComparison} />
          <GuideSample style={other} example={comparisonExample} showSource={showSource} exampleView={exampleView} />
        </section>}
      </div>
      {primaryExample && comparisonExample && primaryExample.source !== comparisonExample.source &&
        <p className="text-xs text-slate-600">These examples use different camera views.</p>}
      {direction && <p className="text-sm leading-6">{direction.summary} {direction.goodFor}</p>}
      {projectionChanges && <p className="text-xs font-semibold text-amber-900">Changes the camera projection. Check the layout against your original design.</p>}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3">
        <p className="text-xs text-slate-600">Current render style: {styles.find(item => item.id === selectedStyle)?.label ?? selectedStyle}</p>
        <button type="button" disabled={disabled} title={styleHint?.(option.id)} onClick={() => { onStyle(option.id); onClose(); }}
          className="min-h-11 rounded-lg border-2 border-slate-900 bg-lime-300 px-4 text-sm font-bold disabled:opacity-40">Use this style · {option.label}</button>
      </div>
      {disabled && <p role="status" className="text-sm text-amber-900">{styleHint?.(option.id) ?? 'This style is unavailable for the current scene.'}</p>}
      {exampleView === 'street' && <details className="rounded-lg border border-slate-200 p-3" onToggle={event => setArchiveId(event.currentTarget.open ? 'photomontage' : null)}>
        <summary className="cursor-pointer text-sm font-semibold">Earlier Currie Commons examples</summary>
        {archiveId && <div className="mt-3 space-y-3">
          <StylePicker label="Currie Commons style" styles={RENDER_STYLE_EXAMPLES} value={archiveId} onChange={setArchiveId} />
          <SavedExample key={archiveId} id={archiveId} />
        </div>}
      </details>}
    </div>
  </StudioDialog>;
}
