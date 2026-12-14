export function WaselnaLogo({ className = 'w-10 h-10' }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id="waselna-logo-bg"
          x1="4"
          y1="4"
          x2="60"
          y2="60"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#0f172a" />
          <stop offset="55%" stopColor="#0f293a" />
          <stop offset="100%" stopColor="#065f46" />
        </linearGradient>
        <linearGradient
          id="waselna-logo-swoosh"
          x1="12"
          y1="44"
          x2="52"
          y2="16"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#10b981" />
          <stop offset="100%" stopColor="#34d399" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="url(#waselna-logo-bg)" />
      <rect
        x="1.5"
        y="1.5"
        width="61"
        height="61"
        rx="14.5"
        stroke="#34d399"
        strokeOpacity="0.22"
        strokeWidth="1.5"
      />
      <path
        d="M14 21L21.5 43L29.5 26L37.5 43L46 21"
        stroke="#ffffff"
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M16 48.5C26 51.5 39 48.5 50 35"
        stroke="url(#waselna-logo-swoosh)"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        d="M44.5 34.5L51 33.8L49.8 40.2"
        stroke="#34d399"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="50" cy="17" r="4" fill="#34d399" />
      <circle cx="50" cy="17" r="7" fill="#10b981" fillOpacity="0.22" />
    </svg>
  )
}
