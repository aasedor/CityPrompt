import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useEffect } from 'react';
import { StudioControls, StudioSaveStatus, StudioToolSheet } from './StudioControls';
afterEach(()=>vi.unstubAllGlobals());

describe('project tools', () => {
  it('keeps layers and reporting in the 3D studio even with a legacy map handler', () => {
    const props = {
      layersOpen: false, onLayers: vi.fn(), onReport: vi.fn(), onTeam: vi.fn(),
      onVersions: vi.fn(), onHelp: vi.fn(), onPlanMap: vi.fn(),
    };
    render(<StudioControls {...props} />);
    expect(screen.queryByRole('button', { name: 'Plan map' })).not.toBeInTheDocument();
    for (const [name, action] of [
      ['Layers', props.onLayers], ['Planning report', props.onReport], ['Share', props.onTeam],
      ['Versions', props.onVersions], ['Help', props.onHelp],
    ] as const) {
      fireEvent.click(screen.getByRole('button', { name }));
      expect(action).toHaveBeenCalledOnce();
    }
  });
});

describe('drawing save recovery',()=>{
  it('keeps recovery visible before the tools even when compact tools are collapsed',()=>{
    vi.stubGlobal('matchMedia',()=>({matches:true,addEventListener:vi.fn(),removeEventListener:vi.fn()}));
    render(<StudioToolSheet navigation={<p>Workflow</p>} notice={<StudioSaveStatus
      saving={false} draftCount={1} loadError={false} discardableCount={1}
      onRetry={vi.fn()} onReload={vi.fn()} onDiscardRejected={vi.fn()} />}>
      <button>Draw site boundary</button>
    </StudioToolSheet>);
    const recovery=screen.getByRole('button',{name:'Discard rejected drawing'});
    expect(recovery).toBeVisible();
    expect(recovery.compareDocumentPosition(screen.getByRole('button',{name:'Show design tools'})) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole('button',{name:'Draw site boundary',hidden:true})).not.toBeVisible();
  });
  it('gives legacy crossed-outline drafts an actionable error without raw coordinates',()=>{
    const discard=vi.fn();
    render(<StudioSaveStatus saving={false} draftCount={1} loadError={false}
      saveError="A drawing change was not saved. Polygon boundary self-intersects or overlaps; undo the last point and redraw (Self-intersection[-114 51])"
      discardableCount={1} onRetry={vi.fn()} onReload={vi.fn()} onDiscardRejected={discard} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Discard the rejected drawing, then draw it again.');
    expect(screen.queryByText(/Self-intersection/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button',{name:'Discard rejected drawing'}));
    expect(discard).toHaveBeenCalledOnce();
  });
  it('keeps narrow-screen tools collapsed until requested and can return to the map',()=>{
    vi.stubGlobal('matchMedia',()=>({matches:true,addEventListener:vi.fn(),removeEventListener:vi.fn()}));
    render(<StudioToolSheet navigation={<p>Workflow</p>}><button>Draw site boundary</button></StudioToolSheet>);
    expect(screen.getByRole('button',{name:'Draw site boundary',hidden:true})).not.toBeVisible();
    fireEvent.click(screen.getByRole('button',{name:'Show design tools'}));
    expect(screen.getByRole('button',{name:'Draw site boundary'})).toBeVisible();
    fireEvent.click(screen.getByRole('button',{name:'Hide design tools'}));
    expect(screen.getByRole('button',{name:'Draw site boundary',hidden:true})).not.toBeVisible();
  });
  it('shows the rejection reason alongside retained draft recovery',()=>{
    render(<StudioSaveStatus saving={false} draftCount={1} loadError={false}
      saveError="Polygon boundary self-intersects" discardableCount={1}
      onRetry={vi.fn()} onReload={vi.fn()} onDiscardRejected={vi.fn()} />);
    expect(screen.getByText(/Polygon boundary self-intersects/)).toBeInTheDocument();
    expect(screen.getByRole('button',{name:'Save again'})).toBeEnabled();
    expect(screen.getByRole('button',{name:'Discard rejected drawing'})).toBeEnabled();
  });
  it('keeps catalogue ownership mounted when crossing the compact breakpoint',()=>{
    let narrow=false;
    vi.stubGlobal('matchMedia',()=>({matches:narrow,addEventListener:vi.fn(),removeEventListener:vi.fn()}));
    const unmount=vi.fn();
    function CatalogueOwner(){useEffect(()=>()=>unmount(),[]);return <button>Browse buildings</button>;}
    const content=<StudioToolSheet navigation={<p>Workflow</p>}><CatalogueOwner/></StudioToolSheet>;
    const view=render(content);
    narrow=true;
    view.rerender(<StudioToolSheet navigation={<p>Workflow</p>}><CatalogueOwner/></StudioToolSheet>);
    expect(unmount).not.toHaveBeenCalled();
    expect(screen.getByRole('button',{name:'Browse buildings',hidden:true})).not.toBeVisible();
    fireEvent.click(screen.getByRole('button',{name:'Show design tools'}));
    expect(screen.getByRole('button',{name:'Browse buildings'})).toBeVisible();
  });
  it('explains a teammate conflict in plain words with a reload action',()=>{
    const reload=vi.fn();
    render(<StudioSaveStatus saving={false} draftCount={0} loadError={false} onRetry={vi.fn()} onReload={reload}
      saveError="This zone changed after you loaded it. Refresh before applying your edit." />);
    expect(screen.getByRole('alert')).toHaveTextContent('Someone in your group changed this object');
    fireEvent.click(screen.getByRole('button',{name:/Reload saved version/}));
    expect(reload).toHaveBeenCalledOnce();
  });
});
