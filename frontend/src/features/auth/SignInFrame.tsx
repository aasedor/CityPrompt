import { CityPromptLogo } from '@/components/CityPromptLogo';
import type { ReactNode } from 'react';
import './SignInFrame.css';

// Decorative linework keeps this page independent of the map and tour assets.
function CitySketch() {
  return (
    <svg
      className="signin-sketch"
      viewBox="0 0 1440 360"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.1"
      strokeLinejoin="round"
    >
      <defs>
        <pattern id="city-blocks" width="180" height="90" patternUnits="userSpaceOnUse">
          <path d="M0 0 180 90M0 90 180 0" />
        </pattern>
        <g id="city-tower">
          <path fill="#e6effe" d="M0 0v-175l55-27.5L108-176V-1L54 26Z" />
          <path fill="#f7faff" d="m0-175 55-27.5 53 26.5-54 27Z" />
          <path fill="#c6dbfa" d="m54-149 54-27V-1L54 26Z" />
          <path d="M9 4.5v-175M18 9v-175M27 13.5v-175M36 18v-175M45 22.5v-175M72 17v-175M90 8v-175" />
          {Array.from({ length: 11 }, (_, n) => (
            <path key={n} d="m0 0 54 26 54-27" transform={`translate(0 ${-15 * (n + 1)})`} />
          ))}
        </g>
        <g id="city-terrace">
          <path fill="#f6faff" d="M0 0v-65l114-57 66 33v65L66 33Z" />
          <path fill="#d6e5ff" d="m66 33 114-57v-65L66-32Z" />
          <path d="m0-65 66 33 114-57M0-50l66 33 114-57M0-34l66 33 114-57M0-18l66 33 114-57M22 11v-65M44 22v-65M85 23v-65M104 14v-65M123 4.5v-65M142-5v-65M161-14.5v-65" />
        </g>
      </defs>
      <path fill="url(#city-blocks)" d="M0 136 430 272 720 355 1100 256 1440 121V360H0Z" />
      <use href="#city-tower" x="-64" y="197" />
      <use href="#city-tower" transform="translate(157 225) scale(.8 1.04)" />
      <use href="#city-terrace" x="43" y="254" />
      <use href="#city-terrace" x="255" y="293" />
      <use href="#city-tower" transform="translate(28 333) scale(1.12 1.26)" />
      <use href="#city-terrace" x="105" y="390" />
      <use href="#city-tower" transform="translate(1123 233) scale(.8 .79)" />
      <use href="#city-terrace" x="1170" y="254" />
      <use href="#city-tower" transform="translate(1329 194) scale(.91 .9)" />
      <use href="#city-terrace" x="988" y="319" />
      <use href="#city-tower" transform="translate(1232 307) scale(1.02 1.35)" />
      <use href="#city-terrace" x="1340" y="288" />
      <use href="#city-terrace" x="1190" y="375" />
    </svg>
  );
}

export function SignInFrame({ children, home = '/' }: { children: ReactNode; home?: string }) {
  return (
    <main className="signin-page">
      <CitySketch />
      <div className="signin-content">
        <CityPromptLogo className="signin-logo" href={home} />
        <section className="signin-panel" aria-labelledby="signin-title">
          <h1 id="signin-title">Sign in</h1>
          {children}
        </section>
      </div>
    </main>
  );
}
