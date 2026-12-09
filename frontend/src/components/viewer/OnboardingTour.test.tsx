import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OnboardingTour } from './OnboardingTour';

describe('Quick-start guide', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
  });
  it('guides placement through site, editing, recovery and free download without operating the project', () => {
    const action = vi.fn();
    const finish = vi.fn();
    render(<><button data-tour="workflow-site" onClick={action}>Site</button>
      <button data-tour="workflow-present" onClick={action}>Present</button>
      <OnboardingTour placementMode forceShow onComplete={finish} /></>);
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Choose your site');
    for (let i = 0; i < 4; i++) fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Try an edit and Undo');
    expect(screen.getByText(/drag its Move handle/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText(/Presets use no image-generation tokens/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText(/Wait for Drawings saved and 3D saved/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText(/Export current 3D view · free, then Download render/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Start designing' }));
    expect(finish).toHaveBeenCalledOnce();
    expect(action).not.toHaveBeenCalled();
  });
  it('follows drawing to 3D to render without triggering a generation', () => {
    const renderAction = vi.fn();
    const finish = vi.fn();
    render(<><button data-tour="ai-render-btn" onClick={renderAction}>AI Render</button><OnboardingTour forceShow onComplete={finish} /></>);
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Start with one building');
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Add a park');
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Connect places with a road');
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Create a presentation image');
    fireEvent.click(screen.getByRole('button', { name: 'Start drawing' }));
    expect(finish).toHaveBeenCalledOnce();
    expect(renderAction).not.toHaveBeenCalled();
  });
  it('contains keyboard focus, makes Enter operate only the focused button, and restores focus', async () => {
    const user = userEvent.setup();
    const backgroundKey = vi.fn();
    window.addEventListener('keydown', backgroundKey);
    const opener = document.createElement('button');
    document.body.append(opener);
    opener.focus();
    const { unmount } = render(<OnboardingTour forceShow />);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveFocus();
    await user.tab({ shift: true });
    expect(screen.getByRole('button', { name: 'Next' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Add a park');
    screen.getByRole('button', { name: 'Back' }).focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Start with one building');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(backgroundKey).not.toHaveBeenCalled();
    expect(opener).toHaveFocus();
    unmount(); opener.remove(); window.removeEventListener('keydown', backgroundKey);
  });
  it('stays closed when not requested and remains usable without a visible tour target', () => {
    const { rerender } = render(<OnboardingTour forceShow={false} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    rerender(<OnboardingTour forceShow />);
    expect(screen.getByRole('dialog')).toBeVisible();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close guide' }));
    expect(localStorage.getItem('onboarding-tour-completed')).toBe('true');
  });
  it('offers the graphics steps when the student opens Help', () => {
    render(<OnboardingTour placementMode forceShow />);
    const section = screen.getByText('Improve 3D performance', { exact: true }).closest('details');
    expect(section).not.toHaveAttribute('open');
    fireEvent.click(screen.getByText('Improve 3D performance', { exact: true }));
    expect(section).toHaveAttribute('open');
    expect(screen.getByText(/Settings → System → Display → Graphics/)).toBeVisible();
    expect(screen.getByText(/choose Economy/)).toBeVisible();
  });
});
