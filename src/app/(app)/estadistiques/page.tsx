import MemberStats from "./MemberStats";
import StatsView from "@/components/StatsView";
import { SoonPage } from "@/components/Soon";
import { SOON } from "@/lib/soon";
import { getBands, getConcerts, getInvoices } from "@/lib/data";
import { getTransactions } from "@/lib/finance";
import { today } from "@/lib/format";
import { requireAccount, requireManager } from "@/lib/current-user";
import { scopeHere } from "@/lib/my-groups-data";
import { paths } from "@/lib/paths";
import { titleOf } from "@/lib/titles";
import { getSelectedBandId, resolveBandScope, scopeConcerts, scopeInvoices } from "@/lib/band-scope";

export const dynamic = "force-dynamic";
export const metadata = { title: titleOf(paths.stats) };

export default async function StatsPage() {
  const { area } = await scopeHere(await requireAccount());
  if (SOON.stats) return <SoonPage icon="clock" title="Estem acabant les estadístiques" />;
  return area === "manager" ? <ManagerStats /> : <MemberStats />;
}

async function ManagerStats() {
  const { workspaceId } = await requireManager();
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
