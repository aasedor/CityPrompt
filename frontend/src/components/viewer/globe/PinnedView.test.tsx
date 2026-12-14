import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import { PinnedView, currentBearing, nearbyStreetView, pinnedCamera, turnView } from './PinnedView';

afterEach(cleanup);
describe('360° pin', () => {
  it('keeps the aerial viewpoint and elevation through a turn and reset', () => {
    const camera = new PerspectiveCamera(27, 16 / 9);
    camera.position.set(-22, 19, 830);
    camera.up.set(0, 0, 1);
    const eye = camera.position.clone();
    camera.lookAt(eye.clone().add(new Vector3(-1, 1, -1)));
    const initial = camera.getWorldDirection(new Vector3());
    const bearing = currentBearing(camera, new Vector3(1,0,0), new Vector3(0,1,0), camera.up);
    expect(bearing.yaw).toBeCloseTo(315);
    expect(bearing.pitch).toBeCloseTo(-35.2644, 3);
    const turn = pinnedCamera(camera, bearing.yaw);
    turn(turnView(bearing, 180, 10));
    turn(bearing);
    expect(camera.position.equals(eye)).toBe(true);
    expect(camera.fov).toBe(27);
    expect(camera.getWorldDirection(new Vector3()).distanceTo(initial)).toBeLessThan(1e-6);
    render(<PinnedView heading={bearing.yaw} pitch={bearing.pitch} onTurn={turn} onMovePin={vi.fn()} onClose={vi.fn()} />);
    expect(screen.queryByRole('link')).toBeNull();
    const pane = screen.getByLabelText(/Look around with/);
    fireEvent.keyDown(pane, {key:'ArrowUp'});
    fireEvent.keyDown(pane, {key:'Home'});
    expect(camera.getWorldDirection(new Vector3()).distanceTo(initial)).toBeLessThan(1e-6);
  });
  it('offers nearby imagery only for a valid ground pin, following its heading without project information', () => {
    expect(nearbyStreetView({lat: 100, lng: 1}, {yaw: 1,pitch: 0})).toBeUndefined();
    render(<PinnedView heading={358} location={{lat:51.04108559, lng:-114.05106554}}
      onTurn={vi.fn()} onMovePin={vi.fn()} onClose={vi.fn()} />);
    const pane = screen.getByLabelText(/Look around with/);
    fireEvent.keyDown(pane, {key:'ArrowRight'});
    fireEvent.keyDown(pane, {key:'ArrowUp'});
    const link = screen.getByRole('link', {name:/Nearby Street View/});
    const url = new URL(link.getAttribute('href')!);
    expect(url.origin).toBe('https://www.google.com');
    expect(Object.fromEntries(url.searchParams)).toEqual({api:'1', map_action:'pano', viewpoint:'51.041086,-114.051066', heading:'2', pitch:'4'});
    expect(link.getAttribute('rel')).toContain('noreferrer');
  });
  it('holds the same eye through a complete turn and vertical looks on a tilted globe', () => {
    const eye = new Vector3(10, 5403000, -3484000);
    const camera = new PerspectiveCamera();
    camera.position.copy(eye);
    const up = eye.clone().normalize();
    const forward = new Vector3(1, 0, 0).projectOnPlane(up).normalize();
    camera.up.copy(up);
    camera.lookAt(eye.clone().add(forward));
    const turn = pinnedCamera(camera, 340);
    for (let yaw = 340; yaw <= 700; yaw += 5) {
      turn({yaw, pitch: 40});
      expect(camera.position.distanceTo(eye)).toBe(0);
      expect(camera.getWorldDirection(new Vector3()).dot(up)).toBeCloseTo(Math.sin(40 * Math.PI / 180), 5);
    }
    turn({yaw:340,pitch:0});
    expect(camera.getWorldDirection(new Vector3()).distanceTo(forward)).toBeLessThan(0.00001);
  });
  it('wraps north and never flips over either pole', () => {
    expect(turnView({yaw:354,pitch:88}, 10, 32)).toEqual({yaw:4,pitch:89});
    expect(turnView({yaw:4,pitch:5}, -726, -210)).toEqual({yaw:358,pitch:-89});
  });
  it('only turns from keyboard and supports returning to the pin and map', () => {
    const onTurn = vi.fn(), onMovePin = vi.fn(), onClose = vi.fn();
    render(<PinnedView heading={358} onTurn={onTurn} onMovePin={onMovePin} onClose={onClose} />);
    const pane = screen.getByLabelText(/Look around with/);
    fireEvent.keyDown(pane, {key:'w'});
    expect(onTurn).not.toHaveBeenCalled();
    fireEvent.keyDown(pane, {key:'ArrowRight'});
    fireEvent.keyDown(pane, {key:'ArrowUp'});
    expect(onTurn).toHaveBeenLastCalledWith({yaw:2,pitch:4});
    fireEvent.keyDown(pane, {key:'Home'});
    expect(onTurn).toHaveBeenLastCalledWith({yaw:358,pitch:0});
    fireEvent.click(screen.getByText('Move pin'));
    fireEvent.keyDown(pane, {key:'Escape'});
    expect(onMovePin).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });
});
