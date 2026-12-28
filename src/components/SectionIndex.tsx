import Link from "next/link";
import Icon from "@/components/Icon";
import { NAV_GROUPS } from "@/lib/nav";

// Every screen of the app, grouped by area: the same order as the sidebar.
export default function SectionIndex() {
  return (
    <section className="mt-9">
      <h2 className="section-title">Todas as secções</h2>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {NAV_GROUPS.filter((g) => g.title !== "Sistema").map((g) => (
          <div key={g.title} className="index-card" style={{ "--accent": g.accent } as React.CSSProperties}>
            <p className="index-head">{g.title}</p>
            <ul>
              {g.items.filter((it) => it.href !== "/").map((it) => (
                <li key={it.href}>
                  <Link href={it.href} className="index-link">
                    <Icon name={it.icon} className="h-4 w-4 shrink-0" />
                    <span>{it.label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
