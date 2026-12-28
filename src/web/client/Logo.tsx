// A piece of the ruler that shows the scores.
export function Logo() {
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
      <rect width="22" height="22" rx="6" fill="url(#logo-colours)" />
      <path d="M5 17V12M9 17V14M13 17V14M17 17V5" stroke="#fff" strokeWidth="2" />
      <defs>
        <linearGradient id="logo-colours" x1="0" y1="1" x2="1" y2="0">
          <stop stopColor="#4e32fd" />
          <stop offset="1" stopColor="#f82de8" />
        </linearGradient>
      </defs>
    </svg>
  );
}
