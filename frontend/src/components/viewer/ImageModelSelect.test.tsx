import '@testing-library/jest-dom/vitest';
import {render,screen,fireEvent} from '@testing-library/react';
import {expect,it,vi} from 'vitest';
import {ImageModelSelect} from './ImageModelSelect';

it('offers only supported cloud engines, keeping retired local engines out of new renders',()=>{
  render(<ImageModelSelect value="gpt-image-2" onChange={vi.fn()} availability={null}/>);
  expect(screen.queryAllByRole('option',{name:/FLUX|Qwen|Wan|Local/})).toHaveLength(0);
  expect(screen.getByRole('option',{name:/GPT Image 2.6 Sunburst/})).toBeInTheDocument();
});

it('keeps the previous version when model access is unknown', () => {
  render(<ImageModelSelect value="gpt-image-2.5-flare" onChange={vi.fn()} availability={{
    default_model: 'gpt-image-2',
    models: [
      { id: 'gpt-image-2.6-flare', available: null },
      { id: 'gpt-image-2.5-flare', available: null },
    ],
  }} />);
  expect(screen.getByRole('option', { name: /Flare 2.5/ })).toBeEnabled();
  expect(screen.queryByRole('option', { name: /Flare 2.6/ })).not.toBeInTheDocument();
});

it('offers the latest Nano Banana independently of OpenAI and emits its exact model ID',()=>{
  const change=vi.fn();
  render(<ImageModelSelect value="gpt-image-2" onChange={change}
    availability={{default_model:'gpt-image-2',models:[
      {id:'gpt-image-2',available:false},
      {id:'gemini-nano-banana-2.1',available:true},
      {id:'gemini-nano-banana-3',available:true},
    ]}}/>);
  expect(screen.getByRole('option',{name:/Nano Banana 3/})).toBeEnabled();
  expect(screen.queryByRole('option',{name:/Nano Banana 2.1/})).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole('combobox'),{target:{value:'gemini-nano-banana-3'}});
  expect(change).toHaveBeenCalledWith('gemini-nano-banana-3');
});
it('keeps Google unavailable until the backend advertises its configuration',()=>{
  render(<ImageModelSelect value="gpt-image-2" onChange={vi.fn()} availability={null}/>);
  expect(screen.getByRole('option',{name:/Nano Banana 3/})).toBeDisabled();
});
it('keeps the Google option usable on a server that only offers 2.1', () => {
  render(<ImageModelSelect value="gemini-nano-banana-2.1" onChange={vi.fn()}
    availability={{default_model:'gpt-image-2',models:[{id:'gemini-nano-banana-2.1',available:true}]}} />);
  expect(screen.getByRole('option', { name: /Nano Banana 2.1/ })).toBeEnabled();
  expect(screen.getByText(/Google image generation/)).toBeInTheDocument();
});
it('disables version 3 when discovery cannot confirm access', () => {
  render(<ImageModelSelect value="gemini-nano-banana-3" onChange={vi.fn()}
    availability={{default_model:'gpt-image-2',models:[
      {id:'gemini-nano-banana-3',available:null},
      {id:'gemini-nano-banana-2.1',available:null},
    ]}} />);
  expect(screen.getByRole('option', { name: /Nano Banana 3/ })).toBeDisabled();
  expect(screen.getByText(/Google image generation/)).toBeInTheDocument();
});
