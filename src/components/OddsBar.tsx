// Home, draw and away chances as one bar.
export default function OddsBar({ h, d, a }: { h: number; d: number; a: number }) {
  const label = `Casa ${Math.round(h * 100)}% · Empate ${Math.round(d * 100)}% · Fora ${Math.round(a * 100)}%`;
  return (
    <span className="odds-bar" role="img" aria-label={label} title={label}>
      <i style={{ flexGrow: h }} />
      <i style={{ flexGrow: d }} />
      <i style={{ flexGrow: a }} />
    </span>
  );
}
