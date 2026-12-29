import AgenciaView from "@/components/AgenciaView";
import { requireManager } from "@/lib/current-user";
import { db } from "@/lib/db";
import { getAgencyMembers, getAgencyInvitations } from "@/lib/agency";
import { getWorkspaceBilling, groupCap } from "@/lib/billing";
import { syncCheckoutSession } from "@/lib/stripe";
import { getContacts, getBands, getConcerts, getInvoices } from "@/lib/data";
import { getContactInteractions } from "@/lib/contacts-data";
import { getHiddenBandsByName } from "@/lib/person-profile";
import { MONTH_FULL, today } from "@/lib/format";
import { monthBilling } from "@/lib/month-billing";
import { bandRoster } from "@/lib/roster";
import { syncAllBandPeopleToContacts } from "@/app/(app)/contactes/actions";

export const dynamic = "force-dynamic";

// Agència: pla i subscripció, qui en forma part i què pot fer cadascú,
// invitacions pendents, dades de l'agència i tots els seus grups.
export default async function AgenciaPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const profile = await requireManager();
  const sp = await searchParams;
  const str = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] || "" : v || "");
  const billingNotice = str(sp.billing);
  const sessionId = str(sp.session_id);
  // En tornar del Checkout de Stripe, s'aplica el que s'ha comprat sense
  // esperar el webhook.
  if (billingNotice === "ok" && sessionId) {
    try { await syncCheckoutSession(profile.workspaceId, sessionId); } catch { /* el webhook ho acabarà d'aplicar */ }
  }

  // Pestanya Contactes: els músics/crew de tots els grups entren al
  // magatzem de contactes (com a /contactes).
  await syncAllBandPeopleToContacts(profile.workspaceId);
  const [members, invitations, wsRow, bandRows, billing, groups, contacts, allBands, concerts, interactions, hiddenBandsByName, invoices] = await Promise.all([
    getAgencyMembers(profile.workspaceId),
    getAgencyInvitations(profile.workspaceId),
    db().query("select name, logo from workspaces where id=$1", [profile.workspaceId]).then((r) => r.rows[0] || null),
    // Tots els grups de l'agència (per assignar-los i per a la graella de
    // "Grups"), sense el filtre de visibilitat.
    db().query(
      "select id, name, city, logo, logo_aspect, color1, color2, members, crew from bands where workspace_id=$1 order by name",
      [profile.workspaceId]
    ).then((r) => r.rows),
    getWorkspaceBilling(profile.workspaceId),
    groupCap(profile.workspaceId),
    getContacts(profile.workspaceId),
    getBands(profile.workspaceId),
    // Només fa falta per comptar assistències recents — no tot l'historial
    // (vegeu el mateix canvi a /concerts i /grup).
    getConcerts(profile.workspaceId, { monthsBack: 12 }),
    getContactInteractions(profile.workspaceId),
    getHiddenBandsByName(profile.workspaceId),
    getInvoices(profile.workspaceId),
  ]);
  const concertCountByPerson: Record<string, number> = {};
  concerts.forEach((c) => {
    if (c.status === "cancel·lat") return;
    Object.entries(c.attendance || {}).forEach(([name, val]) => {
      if (val === "yes") concertCountByPerson[name] = (concertCountByPerson[name] || 0) + 1;
    });
  });
  return (
    <AgenciaView
      agency={{ name: wsRow?.name || "", logo: wsRow?.logo || "" }}
      me={{ clerkUserId: profile.clerkUserId, agencyOwner: profile.agencyOwner, canCreateGroups: profile.canCreateGroups }}
      members={members}
      invitations={invitations}
      bands={bandRows.map((b) => ({ id: b.id, name: b.name, city: b.city || "", logo: b.logo || "", logoAspect: b.logo_aspect || "1:1", color1: b.color1 || "", color2: b.color2 || "", memberCount: bandRoster({ members: b.members || [], crew: b.crew || [] }).length }))}
      billing={billing}
      month={{ name: MONTH_FULL[Number(today().slice(5, 7)) - 1], amount: monthBilling(concerts, invoices, today().slice(0, 7)) }}
      groups={groups}
      billingNotice={billingNotice}
      contacts={contacts}
      allBands={allBands}
      concertCountByPerson={concertCountByPerson}
      interactions={interactions}
      hiddenBandsByName={hiddenBandsByName}
    />
  );
}
