import { useId } from "react";

// A piece of the ruler that shows the scores.
export function Logo() {
  // A page can have two logos. If they shared the colours, hiding one would also change the other.
  const colours = useId();
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
      <rect width="22" height="22" rx="6" fill={`url(#${colours})`} />
      <path d="M5 17V12M9 17V14M13 17V14M17 17V5" stroke="#fff" strokeWidth="2" />
      <defs>
        <linearGradient id={colours} x1="0" y1="1" x2="1" y2="0">
          <stop stopColor="#4e32fd" />
          <stop offset="1" stopColor="#f82de8" />
        </linearGradient>
      </defs>
    </svg>
  );
}
