import type { GoalTiming } from "@/lib/sofaLeague";

const LABELS = ["0–15", "16–30", "31–45", "46–60", "61–75", "76–fim"];

// A slice of a ring between two angles, clockwise from twelve.
const arc = (r: number, from: number, to: number): string => {
  const at = (deg: number) => {
    const rad = ((deg - 90) * Math.PI) / 180;
    return `${(60 + r * Math.cos(rad)).toFixed(2)} ${(60 + r * Math.sin(rad)).toFixed(2)}`;
  };
  return `M${at(from)}A${r} ${r} 0 0 1 ${at(to)}`;
};

// The 90 minutes as a dial: outer ring when the team scores, inner when it concedes.
export default function GoalClock({ team, timing }: { team: string; timing: GoalTiming }) {
  const max = Math.max(1, ...timing.scored, ...timing.conceded);
  const hot = timing.scored.indexOf(Math.max(...timing.scored));
  return (
    <figure className="goal-clock">
      <svg viewBox="0 0 120 120" role="img" aria-label={`Quando o ${team} marca e sofre`}>
        {LABELS.map((label, i) =>
          (
            [
              [50, timing.scored, "#2f9e6c", "marcou"],
              [36, timing.conceded, "#e0455a", "sofreu"],
            ] as const
          ).map(([r, list, color, verb]) => (
            <path key={`${label}-${verb}`} d={arc(r, i * 60 + 2, i * 60 + 58)} fill="none" stroke={color} strokeWidth="11" opacity={0.12 + 0.88 * ((list[i] ?? 0) / max)}>
              <title>{`${label}': ${verb} ${list[i] ?? 0}`}</title>
            </path>
          )),
        )}
        <text x="60" y="57" textAnchor="middle" className="gc-big">
          {LABELS[hot]}
        </text>
        <text x="60" y="71" textAnchor="middle" className="gc-small">
          marca mais
        </text>
      </svg>
      <figcaption>{team}</figcaption>
    </figure>
  );
}
