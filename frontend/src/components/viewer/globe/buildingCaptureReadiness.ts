import type { Object3D } from 'three';
import type { LegoGroundingIssue } from './buildingGroundContact';
import { buildingGroundProblemMessage } from './buildingGroundProblemMessage';

// Known optional access checks stay visible in Connections without vetoing a
// faithful capture. Unknown reasons remain hard failures.
const ACCESS_ADVISORIES=new Set([
  'entrance_anchor_not_at_edge','entrance_connection_required','entrance_approach_obstructed',
  'entrance_approach_too_short','entrance_landing_run_too_short','entrance_terrain_intersection',
  'entrance_height_invalid','entrance_clear_width_too_small','entrance_ground_unavailable',
]);

export function isBuildingAccessAdvisory(reason: string) { return ACCESS_ADVISORIES.has(reason); }

export function buildingCaptureIssues(issues: readonly LegoGroundingIssue[]) {
  return issues.filter(issue=>!isBuildingAccessAdvisory(issue.reason));
}

export function buildingCaptureProblem(pending: readonly string[], issues: readonly LegoGroundingIssue[]): string | null {
  const blockers=buildingCaptureIssues(issues);
  if (!pending.length && !blockers.length) return null;
  if (blockers.some(issue=>issue.reason==='foundation_exceeds_3m'))
    return 'The site is too uneven beneath a building for automatic grounding. Choose a flatter placement before rendering.';
  const repair=blockers.find(issue=>issue.reason.startsWith('entrance_') || issue.reason==='review_model_revision_unavailable');
  return repair ? buildingGroundProblemMessage(repair.reason)
    : `These buildings are not ready at ground level: ${pending.join(', ') || 'check the marked building'}. Check their placement before rendering.`;
}

// The editor and its detached capture scene mount the same buildings at different
// times. Temporary massing and foundation meshes never set this marker.
export function authoredBuildingCaptureProblem(
  scene: Object3D,
  buildings: readonly { id: string; name: string }[],
  issues: readonly LegoGroundingIssue[],
): string | null {
  const ready = new Set<string>();
  if (buildings.length) {
    scene.traverseVisible(object => {
      const id = object.userData.captureReadyBuildingId;
      if (typeof id === 'string') ready.add(id);
    });
  }
  const pending = buildings.filter(building => !ready.has(building.id)).map(building => building.name);
  const isLoading = (issue: LegoGroundingIssue) => issue.reason === 'review_model_loading' || issue.reason === 'ground_not_ready';
  const blockers = buildingCaptureIssues(issues);
  const groundProblems = blockers.filter(issue => !isLoading(issue));
  if (groundProblems.length) return buildingCaptureProblem(pending, groundProblems);
  if (pending.length) return `Waiting for the 3D models for ${pending.join(', ')}. Let them finish loading, then try again.`;
  return buildingCaptureProblem([], blockers.filter(issue => !ready.has(issue.buildingId)));
}
