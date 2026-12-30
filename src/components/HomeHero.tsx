"use client";

import { useEffect, useState } from "react";
import { CountUp } from "@/components/ui";

function greeting(h: number): string {
  if (h < 6) return "Boa madrugada";
  if (h < 13) return "Bom dia";
  if (h < 20) return "Boa tarde";
  return "Boa noite";
}

export default function HomeHero({
  stats,
}: {
  stats: { label: string; value: number; suffix?: string; hint?: string }[];
}) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const first = setTimeout(() => setNow(new Date()), 0);
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, []);

  const time = now?.toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" }) ?? "--:--";
  const date = now?.toLocaleDateString("pt-PT", { weekday: "long", day: "numeric", month: "long" }) ?? "";

  return (
    <section className="mb-4">
      <div className="today-hero ink-dark">
        <div>
          <p className="today-date">
            {date || "\u00a0"} · {time}
          </p>
          <h1>{now ? greeting(now.getHours()) : "Olá"}</h1>
        </div>
        <div className="today-stats">
          {stats.map((s) => (
            <div key={s.label}>
              <b>
                <CountUp value={s.value} suffix={s.suffix} />
              </b>
              <span>{s.label}</span>
              {s.hint && <small>{s.hint}</small>}
            </div>
          ))}
        </div>
      </div>

    </section>
  );
}
