// The app's mark: the corner where the touchline ends, with the ball beside it.
// Static by design: no glow, gradient or animation.
export default function Logo({ className = "h-9 w-9" }: { className?: string }) {
  return (
    <span aria-hidden className={`logo-face shrink-0 ${className}`}>
      <svg viewBox="0 0 48 48" className="h-[76%] w-[76%]" fill="none">
        <path d="M10 8v32h30M10 24a16 16 0 0 1 16 16" stroke="#fff" strokeWidth="3.4" strokeLinecap="square" />
        <circle cx="31" cy="17" r="6" fill="#3ecf8e" />
      </svg>
    </span>
  );
}
