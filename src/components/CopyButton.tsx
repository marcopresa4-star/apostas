"use client";

import { useState } from "react";

export default function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="cover-copy"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
        } catch {
          // No clipboard access: the button just does nothing.
        }
      }}
    >
      {done ? "Copiado" : "Copiar para partilhar"}
    </button>
  );
}
