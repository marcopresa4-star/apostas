// Instant shell for every page while its data loads. It mirrors the real
// layout (photo banner, a row of cards, then a panel) so nothing jumps when
// the content arrives.
export default function Loading() {
  return (
    <div data-wide>
      <div className="skeleton mb-3 h-36 !rounded-2xl" />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="skeleton h-24 !rounded-2xl" />
        ))}
      </div>
      <div className="skeleton mt-3 h-64 !rounded-2xl" />
    </div>
  );
}
