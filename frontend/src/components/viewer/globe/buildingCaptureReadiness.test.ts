import { describe,expect,it } from 'vitest';
import { BoxGeometry, Group, Mesh } from 'three';
import { authoredBuildingCaptureProblem, buildingCaptureProblem, buildingCaptureIssues, buildingGroundAlerts } from './buildingCaptureReadiness';

describe('building capture integrity versus optional access review',()=>{
  it.each(['entrance_anchor_not_at_edge','entrance_connection_required','entrance_approach_obstructed',
    'entrance_approach_too_short','entrance_landing_run_too_short','entrance_terrain_intersection',
    'entrance_height_invalid','entrance_clear_width_too_small','entrance_ground_unavailable'])('permits rendering while keeping %s in the review inventory',reason=>{
    const issues=[{buildingId:'house',reason}],before=JSON.stringify(issues);
    expect(buildingCaptureIssues(issues)).toEqual([]);
    expect(buildingGroundAlerts(issues)).toEqual([]);
    expect(buildingCaptureProblem([],issues)).toBeNull();
    expect(JSON.stringify(issues)).toBe(before);
  });
  it('shows only actionable placement problems on the map while retaining the full review list',()=>{
    const issue={buildingId:'library',reason:'foundation_exceeds_3m'};
    const checks=[{buildingId:'house',reason:'entrance_connection_required'},issue,
      {buildingId:'school',reason:'ground_not_ready'},{buildingId:'hotel',reason:'review_model_loading'}];
    expect(buildingGroundAlerts(checks)).toEqual([issue]);
    expect(buildingCaptureIssues(checks)).toHaveLength(3);
  });
  it.each(['review_model_revision_unavailable','incomplete_footprint_ground','foundation_exceeds_3m',
    'ground_not_ready','entrance_unknown_integrity_failure','unknown_failure'])('preserves the hard capture failure %s',reason=>{
    const issues=[{buildingId:'house',reason},{buildingId:'house',reason:'entrance_anchor_not_at_edge'}];
    expect(buildingCaptureIssues(issues)).toEqual([{buildingId:'house',reason}]);
    expect(buildingCaptureProblem([],issues)).toBeTruthy();
  });
  it('keeps missing or still-loading models blocking even when entrance review is only advisory',()=>{
    expect(buildingCaptureProblem(['Hill house'],[{buildingId:'house',reason:'entrance_anchor_not_at_edge'}])).toContain('Hill house');
  });
});

describe('geometry in the authored capture scene', () => {
  const buildings = [{id:'cottage', name:'Maple Porch'}, {id:'studios', name:'Switchback'}];
  function ready(id: string) {
    const group = new Group();
    group.userData.captureReadyBuildingId = id;
    return group;
  }

  it('captures visible models with disconnected approaches while preserving missing mesh checks',()=>{
    const scene = new Group();
    const issues = [{buildingId:'cottage',reason:'entrance_connection_required'},
      {buildingId:'studios',reason:'entrance_approach_obstructed'}];
    scene.add(ready('cottage'));
    expect(authoredBuildingCaptureProblem(scene, buildings, issues)).toContain('Switchback');
    scene.add(ready('studios'));
    expect(authoredBuildingCaptureProblem(scene, buildings, issues)).toBeNull();
  });

  it('waits for both detailed buildings when their temporary full-height footprints are visible', () => {
    const scene = new Group();
    scene.add(new Mesh(new BoxGeometry()), new Mesh(new BoxGeometry()));
    expect(authoredBuildingCaptureProblem(scene, buildings, [])).toContain('Maple Porch, Switchback');
    scene.add(ready('cottage'));
    expect(authoredBuildingCaptureProblem(scene, buildings, [])).toContain('Switchback');
    scene.add(ready('studios'));
    expect(authoredBuildingCaptureProblem(scene, buildings, [])).toBeNull();
  });

  it('reads only visible geometry in the current scene', () => {
    const editor = new Group(), capture = new Group();
    editor.add(ready('studios'));
    const hidden = ready('studios');
    hidden.visible = false;
    capture.add(ready('cottage'), hidden);
    expect(authoredBuildingCaptureProblem(capture, buildings, [])).toContain('Switchback');
  });

  it('accepts a mounted review model while its previous loading notification clears', () => {
    const scene = new Group();
    scene.add(...buildings.map(b => ready(b.id)));
    expect(authoredBuildingCaptureProblem(scene, buildings, [
      {buildingId:'cottage', reason:'review_model_loading'},
      {buildingId:'studios', reason:'ground_not_ready'},
    ])).toBeNull();
    expect(authoredBuildingCaptureProblem(scene, buildings, [
      {buildingId:'cottage', reason:'foundation_exceeds_3m'},
    ])).toMatch(/uneven/i);
  });

  it('keeps an unavailable saved revision actionable while temporary geometry exists', () => {
    const scene = new Group();
    scene.add(new Mesh(new BoxGeometry()));
    expect(authoredBuildingCaptureProblem(scene, buildings, [
      {buildingId:'cottage', reason:'review_model_revision_unavailable'},
    ])).toMatch(/restore/i);
  });
});
