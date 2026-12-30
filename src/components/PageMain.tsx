"use client";

import { usePathname } from "next/navigation";
import { accentFor, NAV_GROUPS } from "@/lib/nav";

// The page area, tinted with the colour of the section being viewed.
export default function PageMain({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  // Each menu section has its own stadium behind its page titles.
  const section = NAV_GROUPS.findIndex((g) => g.items.some((it) => it.href === pathname));

  return (
    <main
      data-section={section}
      style={{ "--accent": accentFor(pathname) } as React.CSSProperties}
      className="mx-auto w-full max-w-5xl flex-1 px-4 py-4 pb-24 lg:px-7 lg:pb-8 has-[[data-wide]]:max-w-[96rem]"
    >
      {children}
    </main>
  );
}
