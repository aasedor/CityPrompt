import { useEffect, useRef, useState } from 'react';
import type { PerspectiveCamera } from 'three';
import { ISO_TILT } from './isometricCamera';
import { createIsometricScene, type IsometricSource } from './isometricScene';
import { pinFrame } from './panoramaCapture';
import { MIN_EYE, MAX_EYE, DEFAULT_EYE, captureHeight, initialPitch } from './viewHeight';
import type { Pin, ViewStyle } from './viewRecords';

type Props = {
  source: IsometricSource;
  pin?: Pin;
  style: ViewStyle;
  span: number;
  bearing: number;
  suggested: number;
  height: number;
  onChange: (height: number) => void;
};

function Preview({ source, pin, style, bearing, height, span }: Props & { pin: Pin }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  const doc = style === 'documentary';
  const pose = useRef({ height, span, doc, bearing });
  const schedule = useRef(() => {});
  const { longitude, latitude } = pin;
  useEffect(() => {
    let timer = 0,
      last = 0,
      disposed = false;
    const frame = pinFrame({ longitude, latitude }, source.height, 100);
    function refresh() {
      if (!timer && !disposed)
        timer = window.setTimeout(draw, Math.max(70, 280 - (performance.now() - last)));
    }
    const engine = createIsometricScene(source, frame, [canvas.current!], refresh);
    function draw() {
      if (disposed) return;
      timer = 0;
      last = performance.now();
      const { height, span, doc, bearing } = pose.current;
      function aim(cam: PerspectiveCamera) {
        const angle = (bearing * Math.PI) / 180;
        const forward = frame.east
          .clone()
          .multiplyScalar(Math.sin(angle))
          .addScaledVector(frame.north, Math.cos(angle));
        const pitch = (initialPitch(height) * Math.PI) / 180;
        cam.position.copy(frame.centre).addScaledVector(frame.up, height);
        cam.up.copy(frame.up);
        cam.lookAt(
          cam.position
            .clone()
            .addScaledVector(forward, Math.cos(pitch))
            .addScaledVector(frame.up, Math.sin(pitch)),
        );
        cam.near = 0.2;
        cam.far = 45000;
        cam.fov = 78;
        cam.updateProjectionMatrix();
        cam.updateMatrixWorld(true);
      }
      try {
        engine.render(
          { documentary: doc, width: span, x: 0, y: 0, tilt: ISO_TILT, bearing },
          { width: 480, height: 360 },
          false,
          false,
          { pose: doc ? aim : undefined, exact: true },
        );
        setFailed(false);
      } catch {
        setFailed(true);
      }
    }
    schedule.current = () => {
      clearTimeout(timer);
      timer = window.setTimeout(draw, 90);
    };
    return () => {
      disposed = true;
      clearTimeout(timer);
      engine.dispose();
    };
  }, [source, longitude, latitude]);
  useEffect(() => {
    pose.current = { height, span, doc, bearing };
    schedule.current();
  }, [height, span, doc, bearing, longitude, latitude, source]);
  return (
    <div className="v360-preview">
      <canvas ref={canvas} aria-label="Live camera preview" />
      <span>
        {failed ? 'Preview unavailable' : doc ? 'Live preview' : 'Live preview · ' + span + ' m wide'}
      </span>
    </div>
  );
}
export default function ViewElevation(props: Props) {
  const { suggested, height, onChange, pin } = props;
  const [entered, setEntered] = useState<string>();
  const set = (h: number) => {
    setEntered(undefined);
    onChange(h);
  };
  return (
    <>
      {pin && <Preview {...props} pin={pin} />}
      <div className="v360-elevation">
        <label>
          Camera height{' '}
          <span>
            <input
              aria-label="Camera height in metres"
              type="number"
              inputMode="decimal"
              min={MIN_EYE}
              max={MAX_EYE}
              step={0.1}
              value={entered ?? height}
              onChange={(e) => {
                const v = e.target.valueAsNumber;
                setEntered(e.target.value);
                if (Number.isFinite(v) && v >= MIN_EYE && v <= MAX_EYE) onChange(Math.round(v * 10) / 10);
              }}
              onBlur={(e) => {
                const v = e.target.valueAsNumber;
                if (Number.isFinite(v)) set(captureHeight(v));
                else setEntered(undefined);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
              }}
            />{' '}
            m
          </span>
        </label>
        <input
          type="range"
          min={MIN_EYE}
          max={MAX_EYE}
          step={0.1}
          aria-label="Adjust camera height"
          aria-valuetext={height + ' metres above site ground'}
          value={height}
          onChange={(e) => set(captureHeight(e.target.valueAsNumber))}
        />
        <div>
          <button aria-pressed={height === DEFAULT_EYE} onClick={() => set(DEFAULT_EYE)}>
            Default · {DEFAULT_EYE} m
          </button>
          {suggested > DEFAULT_EYE && suggested < MAX_EYE && (
            <button aria-pressed={suggested === height} onClick={() => set(suggested)}>
              Suggested · {suggested} m
            </button>
          )}
          <button aria-pressed={height === MAX_EYE} onClick={() => set(MAX_EYE)}>
            Max · {MAX_EYE} m
          </button>
        </div>
      </div>
    </>
  );
}
