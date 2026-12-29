// The app's mark: a crisp touchline "T" inside a flat pitch-green square.
// Static by design: no glow, gradient or animation.
export default function Logo({ className = "h-9 w-9" }: { className?: string }) {
  return (
    <span aria-hidden className={`logo-face shrink-0 ${className}`}>
      <svg viewBox="0 0 48 48" className="h-[64%] w-[64%]" fill="none">
        <path d="M11 15h26M24 15v18" stroke="currentColor" strokeWidth="3.4" strokeLinecap="square" />
      </svg>
    </span>
  );
}
