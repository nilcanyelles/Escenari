import { cache } from "react";
import { auth, clerkClient, currentUser } from "@clerk/nextjs/server";
import { notFound, redirect } from "next/navigation";
import { db } from "./db";
import { actingUserId } from "./acting-user";
import { paths } from "./paths";

export type Profile = {
  clerkUserId: string;
  email: string;
  role: "manager" | "artist";
  name: string;
  username: string;
  instruments: string[];
  workspaceId: string | null;
  // Membre d'agència (gestors): càrrec, si mana a l'agència i permisos.
  agencyRole: string;
  agencyOwner: boolean;
  canCreateGroups: boolean;
  viewAllGroups: boolean;
  assignedBandIds: string[];
  // Perfil propi de l'artista, independent de qualsevol grup (foto, bio,
  // IG, contacte) — es mostra al "El teu perfil" abans d'unir-se a cap grup.
  photoFileId: string | null;
  bio: string;
  igHandle: string;
  phone: string;
  whatsapp: string;
  // App amb què s'obren els enllaços d'ubicació del full de ruta.
  navApp: "google" | "waze" | "apple";
};

// cache(): una sola consulta per petició encara que la cridin layout i pàgina.
// Dins d'una crida del connector de ChatGPT / Claude (lib/acting-user) no hi
// ha sessió: l'usuari és el del token OAuth verificat, i va primer.
export const getProfile = cache(async (): Promise<Profile | null> => {
  const userId = actingUserId() ?? (await auth()).userId;
  if (!userId) return null;
  const { rows } = await db().query(
    `select clerk_user_id, email, role, name, username, instruments, workspace_id,
            agency_role, agency_owner, can_create_groups, view_all_groups, assigned_band_ids,
            photo_file_id, bio, ig_handle, phone, whatsapp, nav_app
     from profiles where clerk_user_id = $1`,
    [userId]
  );
  const r = rows[0];
  if (!r) return null;
  return {
    clerkUserId: r.clerk_user_id,
    email: r.email,
    role: r.role,
    name: r.name,
    username: r.username || "",
    instruments: r.instruments || [],
    workspaceId: r.workspace_id,
    agencyRole: r.agency_role || "",
    agencyOwner: !!r.agency_owner,
    canCreateGroups: r.agency_owner || r.can_create_groups !== false,
    viewAllGroups: r.agency_owner || r.view_all_groups !== false,
    assignedBandIds: r.assigned_band_ids || [],
    photoFileId: r.photo_file_id || null,
    bio: r.bio || "",
    igHandle: r.ig_handle || "",
    phone: r.phone || "",
    whatsapp: r.whatsapp || "",
    navApp: r.nav_app === "waze" || r.nav_app === "apple" ? r.nav_app : "google",
  };
});

// Grups que el gestor de la petició pot veure: null = tots (mana a
// l'agència, veu tots els grups, o no és gestor); si no, només els que té
// assignats. Ho apliquen getBands/getConcerts/getInvoices.
export const visibleBandIds = cache(async (): Promise<Set<string> | null> => {
  const p = await getProfile();
  if (!p || p.role !== "manager" || p.viewAllGroups) return null;
  return new Set(p.assignedBandIds);
});

/** Si algú porta un grup: és de la seva agència i, a qui només en porta alguns, és un dels seus. */
export const runsBand = (p: Pick<Profile, "role" | "workspaceId" | "viewAllGroups" | "assignedBandIds"> | null, bandId: string, workspaceId: string | null): boolean =>
  !!p && p.role === "manager" && !!workspaceId && p.workspaceId === workspaceId && (p.viewAllGroups || p.assignedBandIds.includes(bandId));

// Email principal del compte de Clerk (per casar invitacions).
export const getClerkEmail = cache(async (): Promise<string> => {
  const acting = actingUserId();
  const user = acting ? await (await clerkClient()).users.getUser(acting) : await currentUser();
  return user?.primaryEmailAddress?.emailAddress || user?.emailAddresses?.[0]?.emailAddress || "";
});

// Un gestor que també toca (ha creat el seu grup com a músic, o s'hi ha
// afegit com a músic) entra a l'àrea de músic igual que un artista.
export const hasBandMembership = cache(async (clerkUserId: string): Promise<boolean> => {
  const { rows } = await db().query("select 1 from band_members where clerk_user_id=$1 limit 1", [clerkUserId]);
  return rows.length > 0;
});

// Per a les pàgines que obre tothom que té compte: sense perfil, a fer l'alta.
export async function requireAccount(): Promise<Profile> {
  const profile = await getProfile();
  if (!profile) redirect(paths.onboarding());
  if (!profile.username) redirect(paths.username);
  return profile;
}

// Per a les pàgines de gestor: a qui no porta cap agència li diu que allà no hi ha
// res. Gestor i músic són un sol perfil: qui gestiona uns grups i toca en uns altres
// veu les pantalles d'un o de l'altre segons el grup que obre (lib/my-groups.ts).
export async function requireManager(): Promise<Profile & { workspaceId: string }> {
  const profile = await requireAccount();
  if (profile.role !== "manager" || !profile.workspaceId) notFound();
  return profile as Profile & { workspaceId: string };
}

// Per a les pàgines de qui toca: hi entra tothom, també un gestor. Només ensenyen el
// que és del seu compte (els grups on és, la seva biblioteca, les suplències…).
export async function requireArtist(): Promise<Profile> {
  const profile = await requireAccount();
  if (profile.role === "manager" && profile.workspaceId) return profile;
  if (profile.role !== "artist" && !(await hasBandMembership(profile.clerkUserId))) redirect(paths.entry);
  return profile;
}

// Per a server actions: mai redirigeix, llança error (una action amb sessió
// invàlida no ha d'escriure res).
export async function requireManagerAction(): Promise<Profile & { workspaceId: string }> {
  const profile = await getProfile();
  if (!profile || profile.role !== "manager" || !profile.workspaceId) {
    throw new Error("Sessió de gestor no vàlida");
  }
  return profile as Profile & { workspaceId: string };
}

export async function requireArtistAction(): Promise<Profile> {
  const profile = await getProfile();
  if (!profile) throw new Error("Sessió d'artista no vàlida");
  // Qualsevol compte (músic o gestor que també hi vulgui tocar) pot cridar
  // les accions pròpies de músic — són totes auto-referides (la teva
  // assistència, abandonar un grup, unir-t'hi...), no calen permisos extra.
  return profile;
}
