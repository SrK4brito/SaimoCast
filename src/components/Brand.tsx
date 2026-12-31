import { Link } from 'react-router-dom';

export function BrandMark({ size = 34 }: { size?: number }) {
  return (
    <svg
      className="brand-mark"
      width={size}
      height={size}
      viewBox="0 0 48 48"
      role="img"
      aria-label="SaimoCast"
    >
      <defs>
        <linearGradient id="sc-brand-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#5af0d2" />
          <stop offset="100%" stopColor="#7b6cff" />
        </linearGradient>
      </defs>
      <rect width="48" height="48" rx="13" fill="url(#sc-brand-bg)" />
      <rect x="10" y="14" width="28" height="20" rx="5" fill="#07101f" opacity=".9" />
      <path d="M21 19.2v9.6l8.4-4.8Z" fill="#6ff2dc" />
      <path
        d="M14 27.5a5.5 5.5 0 0 1 0-7"
        fill="none"
        stroke="#8f82ff"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Brand({ to = '/', subtitle }: { to?: string; subtitle?: string }) {
  return (
    <Link to={to} className="brand" aria-label="SaimoCast — página inicial">
      <BrandMark />
      <span className="brand__text">
        <span className="brand__name">
          Saimo<span className="brand__name-accent">Cast</span>
        </span>
        {subtitle && <span className="brand__sub">{subtitle}</span>}
      </span>
    </Link>
  );
}
