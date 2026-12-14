export function CityPromptLogo({ href, className }: { href: string; className: string }) {
  return (
    <a className={className} href={href} aria-label="City Prompt home">
      <svg
        viewBox="0 0 48 54"
        width="37"
        height="42"
        fill="none"
        stroke="currentColor"
        strokeWidth="3.5"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="m24 3 20 11.5v24L24 51 4 38.5v-24L24 3ZM4 14.5l20 12 20-12M24 26.5V51M11 10.5l13 8 13-8M18 30l-8-5v10l8 5m12 1V30l8-5v8l-8 5" />
      </svg>
      <span>City Prompt</span>
    </a>
  );
}
