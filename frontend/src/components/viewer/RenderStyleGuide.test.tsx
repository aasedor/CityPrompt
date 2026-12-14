import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { RenderStyleGuide } from './RenderStyleGuide';
import { RenderStyleGuideButton } from './RenderStyleGuideButton';
import { RENDER_STYLE_DIRECTIONS, guideExample, renderStyleDirection } from './renderStyleGuideData';
import { STYLES } from './globe/imageStyles';

vi.mock('./aerialRenderStyleExamples.json', () => ({
  default: {
    sources: { 'station-commons': { file: 'station-commons.webp', label: 'Station Commons aerial' } },
    styles: [{ id: 'photorealistic', file: 'photorealistic.webp', cameraSource: 'station-commons' }],
  },
}));

const props = {styles:STYLES,selectedStyle:'photorealistic',exampleView:'street' as const,onStyle:vi.fn(),onClose:vi.fn()};
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it('describes all established styles and preserves street aliases without implying survey certification', () => {
  for (const style of STYLES) expect(renderStyleDirection(style.id)?.summary.length).toBeGreaterThan(20);
  expect(renderStyleDirection('clay-model')).toBe(RENDER_STYLE_DIRECTIONS['clay-maquette']);
  expect(renderStyleDirection('human-scale')?.summary).toContain('people control');
  expect(renderStyleDirection('survey')?.goodFor).toContain('not a measured survey');
  expect(renderStyleDirection('missing-style')).toBeUndefined();
});

it('opens existing samples on demand without changing the current style', async () => {
  const {container}=render(<RenderStyleGuideButton {...props} />);
  expect(container.querySelectorAll('img')).toHaveLength(0);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Compare styles & examples'}));
  await screen.findByRole('dialog',{name:'Render style guide'});
  expect(screen.getByText('Current render style: Photo Realistic')).toBeInTheDocument();
  expect(screen.getByRole('combobox',{name:'Explore a style'})).toHaveValue('photorealistic');
  expect(screen.getByAltText('Photo Realistic saved image example')).toHaveAttribute('loading','lazy');
  expect(screen.getAllByRole('img')).toHaveLength(1);
  expect(props.onStyle).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:'Close render style guide'}));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('applies an exact style only after explicit selection and closes the guide', () => {
  render(<RenderStyleGuide {...props} />);
  fireEvent.change(screen.getByRole('combobox', {name: 'Explore a style'}), {target: {value: 'watercolour'}});
  expect(props.onStyle).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:'Use this style · Watercolour'}));
  expect(props.onStyle).toHaveBeenCalledExactlyOnceWith('watercolour');
  expect(props.onClose).toHaveBeenCalledOnce();
});

it('opens the guide immediately with the editor and lets the student return if an example is unavailable', () => {
  render(<main aria-label="Saved project"><RenderStyleGuideButton {...props} /></main>);
  fireEvent.click(screen.getByRole('button', {name: 'Compare styles & examples'}));
  expect(screen.getByRole('dialog', {name: 'Render style guide'})).toBeVisible();
  fireEvent.error(screen.getByAltText('Photo Realistic saved image example'));
  expect(screen.getByText(/This saved example could not load/)).toBeVisible();
  fireEvent.click(screen.getByRole('button', {name: 'Close render style guide'}));
  expect(screen.getByRole('main', {name: 'Saved project'})).toBeVisible();
  expect(screen.getByRole('button', {name: 'Compare styles & examples'})).toHaveAttribute('aria-expanded', 'false');
});

it('retains caller availability gates and explains them while allowing preview', () => {
  render(<RenderStyleGuide {...props} isStyleDisabled={id=>id==='development'} styleHint={id=>id==='development'?'Place 3D buildings first.':undefined} />);
  fireEvent.change(screen.getByRole('combobox',{name:'Explore a style'}),{target:{value:'development'}});
  expect(screen.getByRole('button',{name:'Use this style · Development'})).toBeDisabled();
  fireEvent.click(screen.getByRole('button',{name:'Use this style · Development'}));
  expect(props.onStyle).not.toHaveBeenCalled();
  expect(screen.getByRole('status')).toHaveTextContent('Place 3D buildings first.');
});

it('loads the correct original source only on request and resets comparison on style change', () => {
  render(<RenderStyleGuide {...props} selectedStyle="watercolour" />);
  expect(screen.getAllByRole('img')).toHaveLength(1);
  fireEvent.click(screen.getByRole('button',{name:'Show original 3D view'}));
  expect(screen.getByAltText('Watercolour example: original 3D source')).toHaveAttribute('src','/render-style-examples/guide/quay-street.webp');
  fireEvent.change(screen.getByRole('combobox', {name: 'Explore a style'}), {target: {value: 'charcoal'}});
  expect(screen.queryByAltText('Watercolour example: original 3D source')).not.toBeInTheDocument();
  expect(screen.getAllByRole('img')).toHaveLength(1);
  expect(screen.getByText(/Quay Garden Walk, eye level/)).toBeInTheDocument();
});

it('compares two chosen examples and identifies differing source cameras', () => {
  render(<RenderStyleGuide {...props} selectedStyle="charcoal" />);
  fireEvent.click(screen.getByRole('checkbox', {name:'Compare two styles'}));
  expect(screen.getByAltText('Charcoal saved image example')).toBeVisible();
  expect(screen.getByAltText('Watercolour saved image example')).toBeVisible();
  expect(screen.queryByText(/different camera views/)).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole('combobox',{name:'Compare with'}),{target:{value:'blueprint'}});
  expect(screen.getByText(/different camera views/)).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'Show original 3D view'}));
  expect(screen.getByAltText('Blueprint example: original 3D source')).toHaveAttribute('src','/render-style-examples/guide/quay-plan.webp');
  expect(props.onStyle).not.toHaveBeenCalled();
});
it('has a saved example for every style and the street aliases, with both source views for the model studies', () => {
  for (const style of STYLES) expect(guideExample(style.id, 'street')?.image).toBe('/render-style-examples/guide/' + style.id + '.webp');
  expect(guideExample('human-scale', 'street')).toEqual(guideExample('photorealistic', 'street'));
  expect(guideExample('clay-model', 'street')).toEqual(guideExample('clay-maquette', 'street'));
  expect(guideExample('missing', 'street')).toBeNull();
  render(<RenderStyleGuide {...props} selectedStyle="isometric" />);
  fireEvent.click(screen.getByRole('button',{name:'Show original 3D view'}));
  expect(screen.getByAltText('Isometric example: additional aerial reference')).toHaveAttribute('src','/render-style-examples/guide/quay-aerial.webp');
});

it('distinguishes projection changes, including the existing street clay alias', () => {
  render(<RenderStyleGuide {...props} styles={[...STYLES,{id:'clay-model',label:'Street clay'}]} />);
  fireEvent.change(screen.getByRole('combobox',{name:'Explore a style'}),{target:{value:'clay-model'}});
  expect(screen.getByText(/Changes the camera projection/)).toBeInTheDocument();
  fireEvent.change(screen.getByRole('combobox', {name: 'Explore a style'}), {target: {value: 'watercolour'}});
  expect(screen.queryByText(/Changes the camera projection/)).not.toBeInTheDocument();
});

it('keeps selection available after a missing image and permits Escape dismissal', () => {
  render(<RenderStyleGuide {...props} selectedStyle="charcoal" />);
  fireEvent.error(screen.getByAltText('Charcoal saved image example'));
  expect(screen.getByRole('status')).toHaveTextContent('could not load');
  expect(screen.getByRole('button',{name:'Use this style · Charcoal'})).toBeEnabled();
  fireEvent.keyDown(document,{key:'Escape'});
  expect(props.onClose).toHaveBeenCalledOnce();
  expect(props.onStyle).not.toHaveBeenCalled();
});

it('keeps incomplete aerial comparison slots independent of the street image bank', () => {
  render(<RenderStyleGuide {...props} exampleView="aerial" selectedStyle="documentary" />);
  fireEvent.click(screen.getByRole('checkbox', {name:'Compare two styles'}));
  fireEvent.click(screen.getByRole('button', {name:'Show original 3D view'}));
  expect(screen.queryAllByText(/Quay Garden Walk, eye level/)).toHaveLength(0);
  expect(screen.queryByText('Earlier Currie Commons examples')).not.toBeInTheDocument();
  expect(screen.queryByAltText('Documentary saved image example')).not.toBeInTheDocument();
  expect(screen.getAllByText('An aerial example is not available for this style.')).toHaveLength(1);
  expect(screen.getByLabelText('Compare with')).toHaveValue('photorealistic');
  expect(screen.getByRole('group', {name:'Available aerial examples'})).toHaveTextContent('Photo Realistic');
  expect(screen.getByRole('button',{name:'Use this style · Documentary'})).toBeEnabled();

  fireEvent.click(screen.getByRole('button', {name:'Photo Realistic'}));
  expect(screen.getByLabelText('Explore a style')).toHaveValue('photorealistic');
  expect(screen.getByLabelText('Compare with')).not.toHaveValue('photorealistic');
  fireEvent.click(screen.getByRole('button', {name:'Show original 3D view'}));
  expect(screen.getByAltText('Photo Realistic saved image example')).toHaveAttribute(
    'src', '/render-style-examples/guide/aerial/photorealistic.webp',
  );
  expect(screen.getByAltText('Photo Realistic example: original 3D source')).toHaveAttribute(
    'src', '/render-style-examples/guide/aerial/station-commons.webp',
  );
  expect(screen.getAllByText('An aerial example is not available for this style.')).toHaveLength(1);
});
