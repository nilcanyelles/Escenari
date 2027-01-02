import Icon from "@/components/Icon";
import { db } from "@/lib/db";
import { normalizeRiderContent, isFileRider, type Song } from "@/lib/material-types";
import MaterialDoc from "@/components/MaterialDoc";
import SetlistPdfView from "@/components/SetlistPdfView";

export const dynamic = "force-dynamic";
export const metadata = { title: "Document" };

// Vista pública (i imprimible en PDF) d'un rider o una setlist, via token.
export default async function PublicMaterialPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const pool = db();

  const riderRow = (await pool.query(
    `select r.*, b.name as band_name, b.logo, b.color1, b.city, b.contact, b.phone, b.members,
            w.logo as agency_logo
     from riders r join bands b on b.id = r.band_id
     join workspaces w on w.id = b.workspace_id
     where r.public_token=$1`,
    [token]
  )).rows[0];

  if (riderRow) {
    const riderContent = normalizeRiderContent(riderRow.content);

    // Rider-document: PDF penjat tal qual. Es mostra el fitxer original
    // dins un visor a pantalla completa (via /api/rider-pdf/[token], que
    // per aquests riders serveix els bytes originals sense generar res).
    if (isFileRider(riderContent)) {
      return (
        <div className="filedoc-screen">
          <div className="filedoc-bar no-print">
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8, flex: "none" }}>
              <img className="brand-mark" src="/logo-mark.png" alt="" />
              <span className="pf-brand" style={{ margin: 0 }}>ESCENARI</span>
            </span>
            <span className="filedoc-name">{riderRow.band_name} · {riderRow.name}</span>
            <a className="filedoc-dl" href={`/api/rider-pdf/${token}?dl=1`}>Descarrega</a>
          </div>
          <iframe className="filedoc-frame" src={`/api/rider-pdf/${token}`} title={riderRow.name} />
        </div>
      );
    }

    return (
      <MaterialDoc
        name={riderRow.name}
        band={{ name: riderRow.band_name, logo: riderRow.logo || "", color1: riderRow.color1 || "", city: riderRow.city || "", contact: riderRow.contact || "", phone: riderRow.phone || "", members: riderRow.members || [] }}
        agencyLogo={riderRow.agency_logo || ""}
        rider={riderContent}
        token={token}
      />
    );
  }

  const setlistRow = (await pool.query(
    `select s.name, s.songs, b.name as band_name, b.logo, b.color1
     from setlists s join bands b on b.id = s.band_id where s.public_token=$1`,
    [token]
  )).rows[0];

  if (setlistRow) {
    // Només el que surt al PDF: l'enllaç és públic.
    const songs = ((setlistRow.songs || []) as Song[]).map((s) => ({ title: s.title || "", duration: s.duration || "", notes: s.notes || "" }));
    return <SetlistPdfView logo={setlistRow.logo || ""} data={{ name: setlistRow.name, bandName: setlistRow.band_name, color: setlistRow.color1 || "", songs }} />;
  }

  return (
    <div className="pf-screen">
      <div className="pf-dead">
        <div className="pf-brand">ESCENARI</div>
        <div className="pf-dead-icon"><Icon name="lock" /></div>
        <h1>Aquest document no existeix</h1>
        <p>L&apos;enllaç no és vàlid o el document s&apos;ha eliminat.</p>
      </div>
    </div>
  );
}
