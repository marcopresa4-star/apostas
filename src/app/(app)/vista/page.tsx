import PageInfo from "@/components/PageInfo";
import { requireAdmin } from "@/lib/requireAdmin";
import VistaClient from "@/components/VistaClient";
import Icon from "@/components/Icon";

export default async function VistaPage() {
  await requireAdmin();
  return (
    <div data-wide>
      <h1 className="hero-title mb-3"><Icon name="layout" className="mr-2 inline-block h-8 w-8 -translate-y-0.5 text-emerald-300" /> <span className="title-glow">Vista Dinâmica</span><span className="hero-underline" /></h1>
      <PageInfo>
        Ecrã dividido em duas partes: escolhe o que vai em cada lado. Os painéis são as próprias páginas, em direto;
        a vigilância (bots e direto) corre só no separador de cima para não duplicar leituras.
      </PageInfo>
      <VistaClient />
    </div>
  );
}
