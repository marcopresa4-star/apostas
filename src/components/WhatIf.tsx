"use client";

import { useState } from "react";
import { Ring } from "@/components/ui";
import { NO_ADJUST, strengthRatio } from "@/lib/adjustments";
import { predictLive } from "@/lib/liveModel";

const pct = (p: number): string => `${Math.round(p * 100)}%`;

interface Side {
  goals: number;
  reds: number;
  missing: number;
}
const CLEAN: Side = { goals: 0, reds: 0, missing: 0 };

function Stepper({ label, value, max, onChange }: { label: string; value: number; max: number; onChange: (v: number) => void }) {
  return (
    <div className="wi-step">
      <span>{label}</span>
      <button type="button" aria-label={`Menos: ${label}`} disabled={value === 0} onClick={() => onChange(value - 1)}>
        −
      </button>
      <b>{value}</b>
      <button type="button" aria-label={`Mais: ${label}`} disabled={value === max} onClick={() => onChange(value + 1)}>
        +
      </button>
    </div>
  );
}

// "What if": move the game around and watch the site's own live model answer.
export default function WhatIf({
  home,
  away,
  lambdaHome,
  lambdaAway,
  firstHalfShare,
}: {
  home: string;
  away: string;
  lambdaHome: number;
  lambdaAway: number;
  firstHalfShare: number;
}) {
  const [minute, setMinute] = useState(0);
  const [h, setHome] = useState<Side>(CLEAN);
  const [a, setAway] = useState<Side>(CLEAN);

  const run = (hs: Side, as: Side, at: number) => {
    // Missing players weigh what they weigh in the site's manual adjustments.
    const ratio = strengthRatio({ ...NO_ADJUST, injuries: hs.missing }, { ...NO_ADJUST, injuries: as.missing });
    return predictLive({
      lambdaHome: lambdaHome * ratio,
      lambdaAway: lambdaAway / ratio,
      firstHalfShare,
      minute: at,
      homeGoals: hs.goals,
      awayGoals: as.goals,
      redsHome: hs.reds,
      redsAway: as.reds,
    });
  };
  const base = run(CLEAN, CLEAN, 0);
  const now = run(h, a, minute);
  const rows = [
    { label: home, p: now.fullTime.home, was: base.fullTime.home, color: "#2f9e6c" },
    { label: "Empate", p: now.fullTime.draw, was: base.fullTime.draw, color: "#c99a1a" },
    { label: away, p: now.fullTime.away, was: base.fullTime.away, color: "#4f6ee0" },
    { label: "+2,5 golos", p: now.over["2.5"] ?? 0, was: base.over["2.5"] ?? 0, color: "#c23b4e" },
    { label: "Ambas marcam", p: now.bothScore, was: base.bothScore, color: "#8a57d6" },
  ];
  const touched = minute > 0 || [h, a].some((s) => s.goals + s.reds + s.missing > 0);

  return (
    <section className="dash-card whatif mb-3">
      <h3 className="dash-title">E se...?</h3>
      <div className="wi-sides">
        {(
          [
            [home, h, setHome],
            [away, a, setAway],
          ] as const
        ).map(([name, side, set]) => (
          <div key={name}>
            <p>{name}</p>
            <Stepper label="Golos" value={side.goals} max={6} onChange={(goals) => set({ ...side, goals })} />
            <Stepper label="Vermelhos" value={side.reds} max={2} onChange={(reds) => set({ ...side, reds })} />
            <Stepper label="Titulares de fora" value={side.missing} max={6} onChange={(missing) => set({ ...side, missing })} />
          </div>
        ))}
      </div>
      <label className="wi-minute">
        <span>Minuto {minute}&apos;</span>
        <input type="range" min={0} max={90} value={minute} onChange={(e) => setMinute(Number(e.target.value))} />
      </label>
      <div className="wi-out">
        {rows.map((r) => {
          const diff = Math.round(r.p * 100) - Math.round(r.was * 100);
          return (
            <div key={r.label}>
              <Ring value={r.p * 100} size={74} color={r.color} label={pct(r.p)} />
              <span>{r.label}</span>
              <small data-dir={diff > 0 ? "up" : diff < 0 ? "down" : undefined}>{diff === 0 ? "igual" : `${diff > 0 ? "▲" : "▼"} ${Math.abs(diff)}`}</small>
            </div>
          );
        })}
      </div>
      <p className="wi-note">
        Estimativas do modelo; o peso dos vermelhos e das ausências é aproximado.
        {touched && (
          <button
            type="button"
            onClick={() => {
              setMinute(0);
              setHome(CLEAN);
              setAway(CLEAN);
            }}
          >
            Repor
          </button>
        )}
      </p>
    </section>
  );
}
