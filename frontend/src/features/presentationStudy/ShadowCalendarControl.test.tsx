import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import ShadowCalendarControl from './ShadowCalendarControl';

const yearRange = () => screen.getByRole('slider', { name: 'Time of year' });
const studyDate = () => screen.getByLabelText('Study date');

it('moves by one day in the selected year and displays the selected date', () => {
  const onChange = vi.fn();
  const { rerender } = render(<ShadowCalendarControl date="2027-03-01" onChange={onChange} />);

  expect(yearRange()).toHaveAttribute('min', '1');
  expect(yearRange()).toHaveAttribute('max', '365');
  expect(yearRange()).toHaveAttribute('step', '1');
  expect(yearRange()).toHaveValue('60');
  expect(yearRange()).toHaveAttribute('aria-valuetext', '1 Mar 2027');
  expect(screen.getByText('1 Mar 2027')).toBeVisible();
  for (const month of ['Jan', 'Mar', 'Jun', 'Sep', 'Dec']) {
    expect(screen.getByText(month)).toBeVisible();
  }

  fireEvent.change(yearRange(), { target: { value: '61' } });
  expect(onChange).toHaveBeenLastCalledWith('2027-03-02');
  rerender(<ShadowCalendarControl date="2027-03-02" onChange={onChange} />);
  expect(yearRange()).toHaveValue('61');
  expect(studyDate()).toHaveValue('2027-03-02');
});

it('includes leap day and December 31 in a leap year', () => {
  const onChange = vi.fn();
  const { rerender } = render(<ShadowCalendarControl date="2028-02-28" onChange={onChange} />);

  expect(yearRange()).toHaveAttribute('max', '366');
  expect(yearRange()).toHaveValue('59');
  fireEvent.change(yearRange(), { target: { value: '60' } });
  expect(onChange).toHaveBeenLastCalledWith('2028-02-29');

  rerender(<ShadowCalendarControl date="2028-02-29" onChange={onChange} />);
  expect(yearRange()).toHaveAttribute('aria-valuetext', '29 Feb 2028');
  fireEvent.change(yearRange(), { target: { value: '61' } });
  expect(onChange).toHaveBeenLastCalledWith('2028-03-01');
  fireEvent.change(yearRange(), { target: { value: '366' } });
  expect(onChange).toHaveBeenLastCalledWith('2028-12-31');
  fireEvent.change(yearRange(), { target: { value: '1' } });
  expect(onChange).toHaveBeenLastCalledWith('2028-01-01');
});

it('keeps the date picker and preset names and uses the year from the controlled date', () => {
  const onChange = vi.fn();
  const { rerender } = render(<ShadowCalendarControl date="2027-06-28" onChange={onChange} />);

  fireEvent.change(studyDate(), { target: { value: '' } });
  expect(onChange).not.toHaveBeenCalled();
  fireEvent.change(studyDate(), { target: { value: '2028-02-29' } });
  expect(onChange).toHaveBeenLastCalledWith('2028-02-29');

  rerender(<ShadowCalendarControl date="2028-02-29" onChange={onChange} />);
  expect(yearRange()).toHaveValue('60');
  for (const [label, date] of [
    ['21 Mar', '2028-03-21'],
    ['21 Jun', '2028-06-21'],
    ['21 Sep', '2028-09-21'],
    ['21 Dec', '2028-12-21'],
  ]) {
    fireEvent.click(screen.getByRole('button', { name: label }));
    expect(onChange).toHaveBeenLastCalledWith(date);
  }
});

it('disables the date picker, year slider, and presets during capture', () => {
  render(<ShadowCalendarControl date="2027-06-21" onChange={vi.fn()} disabled />);

  expect(studyDate()).toBeDisabled();
  expect(yearRange()).toBeDisabled();
  for (const month of ['Mar', 'Jun', 'Sep', 'Dec']) {
    expect(screen.getByRole('button', { name: '21 ' + month })).toBeDisabled();
  }
});
