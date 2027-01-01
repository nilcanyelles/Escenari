import BaseDeDadesView from "@/components/BaseDeDadesView";
import { getBands, getConcerts, getInvoices, getClientDetails } from "@/lib/data";
import { requireManager } from "@/lib/current-user";
import { paths } from "@/lib/paths";
import { titleOf } from "@/lib/titles";

export const dynamic = "force-dynamic";
export const metadata = { title: titleOf(paths.people) };

export default async function BaseDeDadesPage() {
  const { workspaceId } = await requireManager();
  const [bands, concerts, invoices, clientDetails] = await Promise.all([
    getBands(workspaceId), getConcerts(workspaceId), getInvoices(workspaceId), getClientDetails(workspaceId),
  ]);
  return <BaseDeDadesView bands={bands} concerts={concerts} invoices={invoices} clientDetails={clientDetails} />;
}
