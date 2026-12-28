// The landscape behind the landing page's hero: hills at dusk under a sky that style.css draws.
export function Scenery() {
  return (
    <svg className="scenery" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMin slice" aria-hidden="true">
      <defs>
        <linearGradient id="coral" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ee8379" />
          <stop offset="0.5" stopColor="#dd685f" />
          <stop offset="1" stopColor="#a33f49" />
        </linearGradient>
        <linearGradient id="night" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#17305c" />
          <stop offset="0.45" stopColor="#081020" />
          <stop offset="1" stopColor="#122a70" />
        </linearGradient>
        <linearGradient id="cobalt" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#1a2fa8" />
          <stop offset="0.5" stopColor="#3a62d8" />
          <stop offset="1" stopColor="#7fa6e6" />
        </linearGradient>
        <linearGradient id="meadow" x1="0" y1="0" x2="1" y2="0.4">
          <stop offset="0" stopColor="#86a9e6" />
          <stop offset="0.45" stopColor="#4a6fdc" />
          <stop offset="1" stopColor="#8fc3ea" />
        </linearGradient>
        <filter id="grain">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="4" />
          <feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1.6 -0.75" />
        </filter>
        <clipPath id="hills">
          <path d="M0 95C160 130 300 260 470 285C640 90 960 40 1130 110C1230 30 1340 20 1440 0V900H0Z" />
        </clipPath>
      </defs>
      <path fill="url(#coral)" d="M380 330C560 80 960 -10 1240 150V520H380Z" />
      <path fill="url(#night)" d="M0 95C190 125 330 300 560 380V640H0Z" />
      <path fill="url(#night)" d="M1440 0C1300 20 1180 60 1080 150C980 240 900 330 780 400V680H1440Z" />
      <path fill="url(#cobalt)" d="M0 420C240 330 520 400 760 470C1000 540 1220 400 1440 380V900H0Z" />
      <path fill="url(#meadow)" d="M0 640C260 560 460 720 780 700C1060 680 1240 580 1440 620V900H0Z" />
      <rect width="1440" height="900" filter="url(#grain)" clipPath="url(#hills)" opacity="0.35" />
    </svg>
  );
}
