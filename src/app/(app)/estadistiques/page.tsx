import StatsView from "@/components/StatsView";
import { SoonPage } from "@/components/Soon";
import { SOON } from "@/lib/soon";
import { getBands, getConcerts, getInvoices } from "@/lib/data";
import { getTransactions } from "@/lib/finance";
import { today } from "@/lib/format";
import { requireManager } from "@/lib/current-user";
import { getSelectedBandId, resolveBandScope, scopeConcerts, scopeInvoices } from "@/lib/band-scope";

export const dynamic = "force-dynamic";

export default async function EstadistiquesPage() {
  const { workspaceId } = await requireManager();
  if (SOON.stats) return <SoonPage icon="clock" title="Estem acabant les estadístiques" />;
  const [bands, concerts, invoices, transactions, selectedRaw] = await Promise.all([
    getBands(workspaceId), getConcerts(workspaceId), getInvoices(workspaceId), getTransactions(workspaceId), getSelectedBandId(),
  ]);
  const bandId = resolveBandScope(bands, selectedRaw);
  const scoped = scopeConcerts(concerts, bandId);
  return (
    <StatsView
      bands={bands}
      concerts={scoped}
      invoices={scopeInvoices(invoices, concerts, bandId)}
      transactions={transactions}
      today={today()}
    />
  );
}
