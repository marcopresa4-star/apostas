// Placeholder shapes of what is about to arrive, with a line saying why it
// takes a while.
export default function CardsLoading({ text, cards = 6 }: { text: string; cards?: number }) {
  return (
    <div role="status">
      <p className="mb-3 text-sm text-neutral-500">{text}</p>
      <div className="match-grid" aria-hidden>
        {Array.from({ length: cards }, (_, i) => (
          <div key={i} className="glass p-4">
            <div className="skeleton h-3 w-20" />
            {[0, 1].map((t) => (
              <div key={t} className="flex items-center gap-2">
                <div className="skeleton h-8 w-8 !rounded-full" />
                <div className="skeleton h-4 flex-1" />
              </div>
            ))}
            <div className="skeleton h-2" />
            <div className="skeleton h-12" />
          </div>
        ))}
      </div>
    </div>
  );
}
