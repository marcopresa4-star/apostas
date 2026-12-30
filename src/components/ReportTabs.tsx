"use client";

import { useState, type ReactNode } from "react";

const TABS = [
  { id: "painel", label: "Painel" },
  { id: "ficha", label: "Ficha de jogo" },
  { id: "previsao", label: "Previsão" },
] as const;

// Tabs inside the match report. The sections arrive pre-rendered from the
// server; this only switches which one is mounted.
export default function ReportTabs({ painel, ficha, previsao }: { painel: ReactNode; ficha: ReactNode; previsao: ReactNode }) {
  const [aba, setAba] = useState<(typeof TABS)[number]["id"]>("painel");
  const at = TABS.findIndex((t) => t.id === aba);
  return (
    <div>
      <div className="seg">
        <span aria-hidden className="seg-pill" style={{ transform: `translateX(${at * 100}%)` }} />
        {TABS.map((t) => (
          <button key={t.id} type="button" aria-pressed={aba === t.id} onClick={() => setAba(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      <div key={aba} className="seg-panel">
        {aba === "painel" ? painel : <div className="space-y-4">{aba === "ficha" ? ficha : previsao}</div>}
      </div>
    </div>
  );
}
