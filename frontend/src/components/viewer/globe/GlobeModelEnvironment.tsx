import { Environment, useEnvironment } from '@react-three/drei';
import { Component, Suspense } from 'react';

/** The globe's scene lights also illuminate placed models when the HDR is offline. */
export class GlobeModelEnvironment extends Component<{ intensity: number }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() { return { failed: true }; }

  componentDidCatch() {
    // Drei retains rejected downloads. A later mount should be able to load the preset again.
    useEnvironment.clear({ preset: 'city' });
  }

  render() {
    if (this.state.failed) return null;
    return <Suspense fallback={null}>
      <Environment preset="city" background={false} environmentIntensity={this.props.intensity} />
    </Suspense>;
  }
}
