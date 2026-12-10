import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { describe, expect, it } from 'vitest';
import { PlanComplianceCheck } from './PlanComplianceCheck';

describe('PlanComplianceCheck', () => {
  it('shows a result for each rule once a district is entered', () => {
    render(<PlanComplianceCheck metrics={[
      { key: 'tallest_building_m', label: 'Tallest measured building', value: 16.2, unit: 'm', derivation: '', confidence: 0.8 },
    ]} />);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('District'), { target: { value: 'M-C1' } });
    const table = screen.getByRole('table');
    expect(table).toHaveTextContent('Building height');
    expect(table).toHaveTextContent('Over the limit');
    expect(screen.getByRole('link', { name: 's.594' })).toHaveAttribute('href', expect.stringContaining('#section594'));
    expect(screen.getByText(/not a zoning approval/)).toBeInTheDocument();
  });

  it('explains why a Direct Control district cannot be checked', () => {
    render(<PlanComplianceCheck metrics={[]} />);
    fireEvent.change(screen.getByLabelText('District'), { target: { value: 'DC50Z2001' } });
    expect(screen.getByRole('status')).toHaveTextContent('Direct Control');
  });
});
