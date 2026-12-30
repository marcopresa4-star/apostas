// The page's explanation, tucked behind a small "i" so the content comes first.
export default function PageInfo({ children }: { children: React.ReactNode }) {
  return (
    <details className="page-info">
      <summary aria-label="Sobre esta página">
        <i aria-hidden>i</i> Sobre esta página
      </summary>
      <div>{children}</div>
    </details>
  );
}
