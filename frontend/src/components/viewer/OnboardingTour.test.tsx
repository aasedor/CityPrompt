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
  it('guides students from Site through Versions without taking any action', () => {
    const action = vi.fn();
    const finish = vi.fn();
    render(<><button data-tour="workflow-site" onClick={action}>Site</button>
      <button data-tour="workflow-design" onClick={action}>Design</button>
      <button data-tour="workflow-present" onClick={action}>Present</button>
      <button aria-label="Planning report" onClick={action}>Report</button>
      <button aria-label="Share" onClick={action}>Share</button>
      <button aria-label="Versions" onClick={action}>Versions</button>
      <OnboardingTour placementMode forceShow onComplete={finish} /></>);
    for (const title of [
      'Draw the site boundary', 'Read the city context', 'Place buildings and parks',
      'Connect and finish the site', 'Import and export', 'Frame and preview',
      'Review the planning report', 'Share the project',
    ]) {
      expect(screen.getByRole('dialog')).toHaveAccessibleName(title);
      if (title === 'Frame and preview') expect(screen.getByText(/Export current 3D view · free/)).toBeVisible();
      fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    }
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Save a version');
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(finish).toHaveBeenCalledOnce();
    expect(action).not.toHaveBeenCalled();
  });

  it('points from Plan map back to the main 3D workflow', () => {
    const open3D = vi.fn();
    render(<><button data-tour="back-to-3d" onClick={open3D}>Back to 3D</button><OnboardingTour forceShow /></>);
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Return to the 3D studio');
    fireEvent.click(screen.getByText('Workflow', { exact: true }));
    expect(screen.getByRole('link', {name:'Land Use Bylaw'})).toHaveAttribute('href', expect.stringContaining('online-land-use-bylaw'));
    expect(screen.getByRole('link', {name:'Local area plans'})).toHaveAttribute('href', expect.stringContaining('/local-area/'));
    expect(screen.getByRole('link', {name:'City land use data'})).toHaveAttribute('href', expect.stringContaining('data.calgary.ca'));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(open3D).not.toHaveBeenCalled();
  });

  it('contains keyboard focus, makes Enter operate only the focused button, and restores focus', async () => {
    const user = userEvent.setup();
    const backgroundKey = vi.fn();
    window.addEventListener('keydown', backgroundKey);
    const opener = document.createElement('button');
    document.body.append(opener);
    opener.focus();
    const { unmount } = render(<OnboardingTour placementMode forceShow />);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveFocus();
    await user.tab({ shift: true });
    expect(screen.getByRole('button', { name: 'Next' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Read the city context');
    screen.getByRole('button', { name: 'Back' }).focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Draw the site boundary');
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
