"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Crest, FormDots } from "@/components/ui";
import OddsBar from "@/components/OddsBar";

export interface PeekData {
  title: string;
  teams: { name: string; form?: ("V" | "E" | "D")[]; value?: string; label?: string }[];
  // Home, draw, away chances.
  bar?: { h: number; d: number; a: number };
  rows?: { label: string; value: string }[];
  note?: string;
  href: string;
  hrefLabel: string;
}

// The side panel itself: a quick look at one game without leaving the page.
export function PeekPanel({ data, onClose }: { data: PeekData; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return createPortal(
    <div className="peek-wrap">
      <button type="button" className="peek-shade" aria-label="Fechar" onClick={onClose} />
      <aside className="peek" role="dialog" aria-modal="true" aria-label={data.teams.map((t) => t.name).join(" – ")}>
        <div className="flex items-center justify-between gap-2 text-xs text-neutral-500">
          <span>{data.title}</span>
          <button type="button" autoFocus onClick={onClose}>
            Fechar ✕
          </button>
        </div>
        {data.teams.map((t) => (
          <div key={t.name} className="peek-team">
            <Crest name={t.name} size={44} />
            <p>
              <b>{t.name}</b>
              {t.form && <FormDots results={t.form} />}
            </p>
            {t.value !== undefined && (
              <strong>
                {t.value}
                <small>{t.label}</small>
              </strong>
            )}
          </div>
        ))}
        {data.bar && <OddsBar {...data.bar} />}
        {data.rows && data.rows.length > 0 && (
          <dl>
            {data.rows.map((r) => (
              <div key={r.label}>
                <dt>{r.label}</dt>
                <dd>{r.value}</dd>
              </div>
            ))}
          </dl>
        )}
        {data.note && <p className="text-xs text-neutral-500">{data.note}</p>}
        <Link href={data.href} className="btn-glow px-3 py-2 text-center text-sm">
          {data.hrefLabel}
        </Link>
      </aside>
    </div>,
    document.body
  );
}

export default function PeekButton({ data, children = "Espreitar" }: { data: PeekData; children?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="peek-open" onClick={() => setOpen(true)}>
        {children}
      </button>
      {open && <PeekPanel data={data} onClose={() => setOpen(false)} />}
    </>
  );
}
