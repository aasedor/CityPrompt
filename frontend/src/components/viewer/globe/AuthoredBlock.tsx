import { useEffect, useMemo, useState } from 'react';
import { useThree } from '@react-three/fiber';
import { buildBlock } from '@/features/pickPlace/sectionBlockMesh';
import type { CustomSection } from '@/features/pickPlace/customStreetSection';
import type { LocalPt, StreetStationElevationInput } from './streetMesh3D';

export function AuthoredBlock({
  section,
  points,
  terrain,
  options,
}: {
  section: CustomSection;
  points: LocalPt[];
  terrain?: StreetStationElevationInput;
  options: NonNullable<Parameters<typeof buildBlock>[3]>;
}) {
  const invalidate = useThree((s) => s.invalidate);
  const block = useMemo(
    () => buildBlock(section, points, terrain, options),
    [section, points, terrain, options],
  );
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let current = true;
    setFailed(false);
    block
      .load()
      .then(() => {
        if (current) invalidate();
      })
      .catch(() => {
        if (current) setFailed(true);
      });
    return () => {
      current = false;
      block.dispose();
    };
  }, [block, invalidate]);
  if (failed) throw new Error('A street furniture model could not be loaded.');
  return <primitive object={block.group} />;
}
