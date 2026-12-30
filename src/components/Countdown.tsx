"use client";

import { useEffect, useState } from "react";

// Kickoff times are Lisbon wall time, so "now" is read in Lisbon too.
function minutesNow(): number {
  const [h, m] = new Date()
    .toLocaleTimeString("pt-PT", { timeZone: "Europe/Lisbon", hour: "2-digit", minute: "2-digit" })
    .split(":")
    .map(Number);
  return h * 60 + m;
}

export default function Countdown({ time }: { time: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const first = setTimeout(() => setNow(minutesNow()), 0);
    const t = setInterval(() => setNow(minutesNow()), 30_000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, []);
  if (now === null) return null;
  const [h, m] = time.split(":").map(Number);
  const left = h * 60 + m - now;
  if (!Number.isFinite(left)) return null;
  const text = left > 0 ? `Começa em ${left >= 60 ? `${Math.floor(left / 60)}h ` : ""}${left % 60}m` : "Já começou";
  return <span className="countdown">{text}</span>;
}
