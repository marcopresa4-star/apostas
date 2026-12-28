// The app's mark: a count's coronet over a rising chart, inside a turning aura.
export default function Logo({ className = "h-9 w-9" }: { className?: string }) {
  return (
    <span aria-hidden className={`logo-aura ${className}`}>
      <svg viewBox="0 0 48 48" className="logo-face">
      <path d="M16 24l-2-11 6 5 4-9 4 9 6-5-2 11z" fill="#fde68a" />
      <rect x="14.5" y="36" width="5" height="8" rx="1.5" fill="#fff" opacity=".75" />
      <rect x="21.5" y="31" width="5" height="13" rx="1.5" fill="#fff" opacity=".88" />
      <rect x="29" y="27" width="5" height="17" rx="1.5" fill="#fff" />
      </svg>
    </span>
  );
}
