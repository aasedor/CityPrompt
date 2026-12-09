import { useLayoutEffect, type ReactNode } from 'react';
import { createPortal } from '@react-three/fiber';
import { TilesRendererContext } from '3d-tiles-renderer/r3f';
import type { OrthographicCamera, PerspectiveCamera, Scene } from 'three';

function MediaMounted({ scene }: { scene: Scene }) {
  useLayoutEffect(() => {
    scene.userData.authoredMediaMounted = true;
    return () => { scene.userData.authoredMediaMounted = false; };
  }, [scene]);
  return null;
}

/** Remount the native model layers without a tiles renderer or earlier drape
 * state. The interactive city stays mounted in its original Three.js scene. */
export function AuthoredMediaBranch({ stage, children }: {
  stage: { scene: Scene; camera: PerspectiveCamera | OrthographicCamera } | null; children: ReactNode;
}) {
  return stage ? createPortal(
    <TilesRendererContext.Provider value={null}>
      {children}
      <MediaMounted scene={stage.scene} />
    </TilesRendererContext.Provider>,
    stage.scene,
    { camera: stage.camera },
  ) : children;
}
