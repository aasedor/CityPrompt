import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { StudentPlanningReport } from './StudentPlanningReport';
import type { ParkAccessSnapshot } from '@/components/viewer/globe/parkAccessConnections';
import { studentReportsApi, type StudentReport } from './studentReportsApi';

vi.mock('./studentReportsApi', async (original) => ({
  ...await original<typeof import('./studentReportsApi')>(),
  studentReportsApi: { latest: vi.fn(), history: vi.fn(), get: vi.fn(), create: vi.fn(), respond: vi.fn(), export: vi.fn() },
}));

const report: StudentReport = {
  id: 'report-1', project_id: 'project-1', project_name: 'Community', plan_version: 'abcdef123456',
  is_stale: false, created_at: '2026-09-04T12:00:00Z', requested_by_name: 'Student', response_revision: 0,
  scope_zone_ids: null, decisions: {}, analysis: {
    method_version: 'student-review-v1', scope_zone_count: 3, boundary_name: 'Boundary', limitations: ['Advisory.'],
    metrics: [{ key: 'units', label: 'Recorded units', value: null, unit: 'units', derivation: 'No recorded count.', confidence: 0.8 }],
    findings: [{ id: 'access', title: 'Check park access', kind: 'design_suggestion', observation: 'There is a gap.',
      recommendation: 'Show a walking connection.', basis: 'Saved geometry', uncertainty: 'Existing paths not assessed.',
      location: { label: 'Park', zone_ids: ['park-1'] }, sources: [] }],
  },
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

const otherReport: StudentReport = {
  ...report, id: 'report-2', project_id: 'project-2', project_name: 'Other community',
  analysis: { ...report.analysis, findings: [{ ...report.analysis.findings[0], title: 'Review the second community' }] },
};


beforeEach(() => {
  sessionStorage.clear();
  vi.clearAllMocks();
  vi.mocked(studentReportsApi.latest).mockResolvedValue(null);
  vi.mocked(studentReportsApi.history).mockResolvedValue([]);
  vi.mocked(studentReportsApi.create).mockResolvedValue(report);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('StudentPlanningReport', () => {
  it('shows planning scenarios once in the main table and keeps original measurements and derivations in the details', async () => {
    const metric = (key: string, label: string, value: number | null, unit: string, upper_value?: number | null) =>
      ({ key, label, value, unit, upper_value, derivation: 'Source for ' + label, confidence: 1 });
    const quantities = [
      metric('building_count', 'Buildings', 10, 'buildings'),
      metric('gfa_m2', 'Known floor area', 1000, 'm²'),
      metric('planning_gfa_m2', 'Planning floor area', 4500, 'm²'),
      metric('gfa_ft2', 'Known floor area in square feet', 10763.9, 'ft²'),
      metric('planning_gfa_ft2', 'Planning floor area in square feet', 48437.6, 'ft²'),
      metric('floor_area_ratio', 'Measured floor area ratio', null, ''),
      metric('planning_floor_area_ratio', 'Planning floor area ratio', 0, '', 0),
      metric('residential_units', 'Known residential units', 32, 'units'),
      metric('planning_residential_units', 'Estimated residential units', 159, 'units', 231),
      metric('units_per_hectare', 'Measured unit density', null, 'units/ha'),
      metric('planning_units_per_hectare', 'Planning unit density', 39.75, 'units/ha', 57.75),
      metric('retail_units', 'Retail units', null, 'units'),
      metric('recorded_units', 'Recorded units', 32, 'units'),
    ];
    vi.mocked(studentReportsApi.latest).mockResolvedValue({ ...report, analysis: { ...report.analysis,
      method_version: 'student-review-v3-catalogue-estimates', metrics: quantities } });
    render(<StudentPlanningReport projectId="project-1" />);
    const table = within(await screen.findByRole('table'));
    expect(table.getAllByRole('row')).toHaveLength(8);
    expect(table.getByRole('cell', { name: '159–231 units' })).toHaveAccessibleDescription('Source for Estimated residential units');
    expect(table.getByRole('row', { name: /Estimated residential units/ })).toHaveTextContent(/range/i);
    expect(table.getByRole('cell', { name: '39.75–57.75 units/ha' })).toBeInTheDocument();
    const floorAreaRatio = within(table.getByRole('row', { name: /Planning floor area ratio/ }));
    expect(floorAreaRatio.getByRole('cell', { name: '0' })).toBeInTheDocument();
    expect(floorAreaRatio.getByRole('cell', { name: 'Planning estimate' })).toBeInTheDocument();
    expect(table.getByRole('cell', { name: 'Not recorded' })).toBeInTheDocument();
    expect(table.queryByRole('rowheader', { name: 'Known residential units' })).not.toBeInTheDocument();
    expect(table.queryByRole('rowheader', { name: 'Known floor area' })).not.toBeInTheDocument();
    const summary = screen.getByText('How totals are calculated');
    fireEvent.click(summary);
    const details = within(summary.parentElement!);
    expect(details.getByText('Known residential units · 32 units')).toBeVisible();
    expect(details.getByText('Recorded units · 32 units')).toBeVisible();
    expect(details.getByText('Source for Known floor area in square feet')).toBeVisible();
  });

  it('keeps older saved quantities, distinguishes missing density from recorded zero, and explains how to obtain estimates', async () => {
    const metrics = [
      { key: 'building_count', label: 'Buildings', value: 1, unit: 'buildings', confidence: 1, derivation: 'Counted buildings.' },
      { key: 'residential_units', label: 'Known units', value: 12, unit: 'units', confidence: .7, derivation: 'Known counts.' },
      { key: 'retail_units', label: 'Retail units', value: 0, unit: 'units', confidence: 1, derivation: 'Recorded zero.' },
      { key: 'units_per_hectare', label: 'Density', value: null, unit: 'units/ha', confidence: 0, derivation: 'Missing a complete unit count.' },
    ];
    vi.mocked(studentReportsApi.latest).mockResolvedValue({ ...report, analysis: { ...report.analysis,
      method_version: 'student-review-v2-placement-plots', metrics } });
    render(<StudentPlanningReport projectId="project-1" />);
    const table = within(await screen.findByRole('table'));
    expect(table.getByRole('cell', { name: '12 units' })).toBeInTheDocument();
    const retail = within(table.getByRole('row', { name: /Retail units/ }));
    expect(retail.getByRole('cell', { name: '0 units' })).toBeInTheDocument();
    expect(retail.getByRole('cell', { name: 'Recorded' })).toBeInTheDocument();
    expect(table.getByRole('cell', { name: 'Unavailable' })).toHaveAccessibleDescription('Missing a complete unit count.');
    expect(screen.getByText(/new report to include catalogue floor-area and housing estimates/i)).toBeVisible();
    expect(screen.queryByText(/may include yards or paving/)).not.toBeInTheDocument();
  });

  it('preserves a zero lower bound and falls back per measure when another scenario has no usable value', async () => {
    const quantities = [
      { key: 'building_count', label: 'Buildings', value: 1, unit: 'buildings' },
      { key: 'planning_residential_units', label: 'Housing scenario', value: 0, upper_value: 4, unit: 'units' },
      { key: 'gfa_m2', label: 'Measured floor area', value: 110, unit: 'm²' },
      { key: 'planning_gfa_m2', label: 'Floor area scenario', value: null, unit: 'm²' },
    ].map(metric => ({ ...metric, derivation: 'Saved measurements.', confidence: .7 }));
    vi.mocked(studentReportsApi.latest).mockResolvedValue({ ...report, analysis: { ...report.analysis,
      method_version: 'student-review-v3-catalogue-estimates', metrics: quantities } });
    render(<StudentPlanningReport projectId="project-1" />);
    const table = within(await screen.findByRole('table'));
    expect(table.getByRole('cell', { name: '0–4 units' })).toBeInTheDocument();
    expect(table.getByRole('cell', { name: '110 m²' })).toBeInTheDocument();
    expect(table.queryByRole('rowheader', { name: 'Floor area scenario' })).not.toBeInTheDocument();
  });

  it('attaches site map evidence before requesting the report', async () => {
    const evidence = { boundary_coordinates: [[0, 0], [1, 0], [0, 1]], sources: [] };
    render(<StudentPlanningReport projectId="project-1" getPolicyMapEvidence={async () => evidence} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Request report' }));
    await waitFor(() => expect(studentReportsApi.create).toHaveBeenCalledWith('project-1', undefined, undefined, evidence));
  });

  it('does not submit old map evidence after switching projects', async () => {
    const pending = deferred<{ boundary_coordinates: number[][]; sources: [] }>();
    const view = render(<StudentPlanningReport projectId="project-1" getPolicyMapEvidence={() => pending.promise} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Request report' }));
    view.rerender(<StudentPlanningReport projectId="project-2" />);
    await act(async () => pending.resolve({ boundary_coordinates: [], sources: [] }));
    expect(studentReportsApi.create).not.toHaveBeenCalled();
  });

  it('reads current route evidence only when the student requests the report', async () => {
    const access: ParkAccessSnapshot = { version: 1, sourceSignature: 'current', settings: { maxGapM: 8, pathWidthM: 2.2,
      obstacleClearanceM: 0.25, maxConnections: 2, gridStepM: 2 }, eligibleStreetZoneIds: [], sources: [], parks: [] };
    const getParkAccessSnapshot = vi.fn(() => structuredClone(access));
    render(<StudentPlanningReport projectId="project-1" getParkAccessSnapshot={getParkAccessSnapshot} />);
    await screen.findByText(/Your first report will capture/);
    expect(getParkAccessSnapshot).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Request report' }));
    await screen.findByText('Proposal quantities');
    expect(studentReportsApi.create).toHaveBeenCalledWith('project-1', undefined, access);
  });
  it.each(['resolve', 'reject'] as const)('keeps B report creation pending when old A creation %s completes', async (outcome) => {
    const first = deferred<StudentReport>();
    const second = deferred<StudentReport>();
    vi.mocked(studentReportsApi.create).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const view = render(<StudentPlanningReport projectId="project-1" />);
    await screen.findByText(/Your first report will capture/);
    fireEvent.click(screen.getByRole('button', { name: 'Request report' }));
    view.rerender(<StudentPlanningReport projectId="project-2" />);
    await screen.findByText(/Your first report will capture/);
    expect(screen.getByRole('button', { name: 'Request report' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Request report' }));
    await act(async () => {
      if (outcome === 'resolve') first.resolve(report);
      else first.reject({ response: { data: { detail: 'Old project creation failed' } } });
    });
    expect(screen.getByRole('button', { name: 'Preparing…' })).toBeDisabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByText('Proposal quantities')).not.toBeInTheDocument();
    await act(async () => second.resolve(otherReport));
    expect(screen.getByText('Proposal quantities')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Request a new report' })).toBeEnabled();
  });

  it.each(['resolve', 'reject'] as const)('does not download A or clear B export state when old A export %s completes', async (outcome) => {
    const first = deferred<Blob>();
    const second = deferred<Blob>();
    const createUrl = vi.fn(() => 'blob:local-report');
    const revokeUrl = vi.fn();
    vi.stubGlobal('URL', { createObjectURL: createUrl, revokeObjectURL: revokeUrl });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    vi.mocked(studentReportsApi.latest).mockImplementation(async (id) => id === 'project-1' ? report : otherReport);
    vi.mocked(studentReportsApi.export).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const view = render(<StudentPlanningReport projectId="project-1" />);
    await screen.findByText('Proposal quantities');
    fireEvent.click(screen.getByRole('button', { name: 'Download printable report' }));
    view.rerender(<StudentPlanningReport projectId="project-2" />);
    await screen.findByText('Proposal quantities');
    expect(screen.getByRole('button', { name: 'Download printable report' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Download printable report' }));
    await act(async () => {
      if (outcome === 'resolve') first.resolve(new Blob(['private A']));
      else first.reject({ response: { data: { detail: 'Old project export failed' } } });
    });
    expect(createUrl).not.toHaveBeenCalled();
    expect(click).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Download printable report' })).toBeDisabled();
    const secondBlob = new Blob(['current B']);
    vi.useFakeTimers();
    await act(async () => second.resolve(secondBlob));
    expect(createUrl).toHaveBeenCalledExactlyOnceWith(secondBlob);
    expect(click).toHaveBeenCalledOnce();
    const downloadedAnchor = click.mock.instances[0];
    expect(downloadedAnchor).toBeInstanceOf(HTMLAnchorElement);
    expect((downloadedAnchor as HTMLAnchorElement).download).toBe('planning-report-report-2.html');
    expect(screen.getByRole('button', { name: 'Download printable report' })).toBeEnabled();
    act(() => vi.runAllTimers());
    expect(revokeUrl).toHaveBeenCalledWith('blob:local-report');
  });

  it('opens the saved report in the print dialog and releases the preview after printing', async () => {
    const html = new Blob(['<h1>Planning report</h1>'], { type: 'text/html' });
    const createUrl = vi.fn(() => 'about:blank');
    const revokeUrl = vi.fn();
    vi.stubGlobal('URL', { createObjectURL: createUrl, revokeObjectURL: revokeUrl });
    vi.mocked(studentReportsApi.latest).mockResolvedValue(report);
    vi.mocked(studentReportsApi.export).mockResolvedValue(html);

    const print = vi.fn();
    const printWindow = Object.assign(new EventTarget(), { print });
    const contentWindow = vi.spyOn(HTMLIFrameElement.prototype, 'contentWindow', 'get')
      .mockReturnValue(printWindow as unknown as Window);

    render(<StudentPlanningReport projectId="project-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Print / save PDF' }));

    await waitFor(() => expect(print).toHaveBeenCalledOnce());
    contentWindow.mockRestore();
    expect(screen.getByTitle('Planning report print preview')).toBeInTheDocument();

    expect(studentReportsApi.export).toHaveBeenCalledWith('report-1');
    expect(createUrl).toHaveBeenCalledWith(html);

    printWindow.dispatchEvent(new Event('afterprint'));
    expect(screen.queryByTitle('Planning report print preview')).not.toBeInTheDocument();
    expect(revokeUrl).toHaveBeenCalledWith('about:blank');
  });

  it('does not start a download after the report panel unmounts', async () => {
    const pending = deferred<Blob>();
    const createUrl = vi.fn();
    vi.stubGlobal('URL', { createObjectURL: createUrl });
    vi.mocked(studentReportsApi.latest).mockResolvedValue(report);
    vi.mocked(studentReportsApi.export).mockReturnValue(pending.promise);
    const view = render(<StudentPlanningReport projectId="project-1" />);
    await screen.findByText('Proposal quantities');
    fireEvent.click(screen.getByRole('button', { name: 'Download printable report' }));
    view.unmount();
    await act(async () => pending.resolve(new Blob(['private A'])));
    expect(createUrl).not.toHaveBeenCalled();
  });

  it('does not clear a newer automatic refresh loading state when report creation finishes', async () => {
    const creation = deferred<StudentReport>();
    const refresh = deferred<StudentReport>();
    vi.mocked(studentReportsApi.latest).mockResolvedValue(report);
    vi.mocked(studentReportsApi.create).mockReturnValue(creation.promise);
    vi.mocked(studentReportsApi.get).mockReturnValue(refresh.promise);
    const view = render(<StudentPlanningReport projectId="project-1" planChangeToken={1} />);
    await screen.findByText('Proposal quantities');
    fireEvent.click(screen.getByRole('button', { name: 'Request a new report' }));
    view.rerender(<StudentPlanningReport projectId="project-1" planChangeToken={2} />);
    await act(async () => creation.resolve({ ...report, id: 'new-report' }));
    expect(screen.getByText('Checking saved report…')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Request a new report' })).toBeDisabled();
    await act(async () => refresh.resolve({ ...report, is_stale: true }));
    expect(screen.getByText('The proposal has changed.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Request a new report' })).toBeEnabled();
  });

  it('waits for the student to request a report and sends the intended zone scope', async () => {
    render(<StudentPlanningReport projectId="project-1" zoneIds={['building-1', 'park-1']} />);
    await screen.findByText(/Your first report will capture/);
    expect(studentReportsApi.create).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Request report' }));
    expect(await screen.findByText('Proposal quantities')).toBeInTheDocument();
    expect(studentReportsApi.create).toHaveBeenCalledWith('project-1', ['building-1', 'park-1'], undefined);
  });


});
