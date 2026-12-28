"use client";

import { usePathname } from "next/navigation";
import { accentFor } from "@/lib/nav";

// The page area, tinted with the colour of the section being viewed.
export default function PageMain({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <main
      style={{ "--accent": accentFor(pathname) } as React.CSSProperties}
      className="mx-auto w-full max-w-5xl flex-1 px-4 py-7 pb-24 lg:pl-8 lg:pr-20 lg:py-9 lg:pb-9 has-[[data-wide]]:max-w-[96rem]"
    >
      {children}
    </main>
  );
}
