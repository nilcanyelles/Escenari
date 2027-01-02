import { LOGO_ASPECT, safeLogo } from "@/lib/logo";
import { randomBytes } from "node:crypto";
import { db } from "./db";
import { bandInviteUrl } from "./agency";
import { sendEmail, emailConfigured } from "./email";
import { linkPersonProfile } from "./person-profile";
import { sameName } from "./join-band";
import { appBaseUrl } from "./social-oauth";
import { paths } from "./paths";
import type { Person } from "./types";

// Alta d'un grup amb el seu equip, compartida entre l'agència (Configuració)
// i el músic que crea el seu propi grup: el grup, els músics i l'equip
// tècnic ja a dins, una invitació amb enllaç per a cada persona i, si
// escau, qui el crea també com a músic del grup.

export type CreateGroupPerson = {
  name: string;
  kind: "musician" | "crew"; // si hi toca i també és de la crew, «musician» amb «role»
  instruments: string[];
  role: string;
  email: string;
};

export type CreateGroupInput = {
  name: string;
  logo: string; // data URL o buit
  logoAspect?: string; // la forma, detectada en triar-lo (lib/logo-fit.ts)
  color1: string;
  color2: string;
  tags: string[];
  city: string;
  people: CreateGroupPerson[];
};

export type CreateGroupResult = {
  bandId: string;
  url: string; // l'enllaç per a tothom
  invites: { name: string; email: string; url: string; asCrew: boolean }[];
};

export type SelfMember = { clerkUserId: string; name: string; email: string; phone?: string; instruments: string[]; roles?: string[]; linked?: boolean };

// Sense caràcters ambigus (0/O, 1/I/L).
const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
function generateJoinCode(): string {
  let code = "";
  for (let i = 0; i < 6; i++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return code;
}

export async function createBandWithPeople(opts: {
  workspaceId: string;
  creatorName: string;
  input: CreateGroupInput;
  self?: SelfMember | null;
  before?: (q: (sql: string, params: unknown[]) => Promise<unknown>) => Promise<unknown>; // el que s'ha de crear abans, tot alhora
}): Promise<CreateGroupResult & { members: Person[]; crew: Person[] }> {
  const { workspaceId, creatorName, input, self } = opts;
  const pool = db();
  const name = (input.name || "").trim();
  if (!name) throw new Error("Cal el nom del grup");
  const logo = safeLogo(input.logo);

  // Cadascú, un sol cop: el nom és el que diu qui és dins del grup.
  const people = (input.people || []).map((x) => ({
    name: (x.name || "").trim(),
    kind: x.kind === "crew" ? "crew" : "musician",
    instruments: (x.instruments || []).map((i) => i.trim()).filter(Boolean),
    role: (x.role || "").trim(),
    email: (x.email || "").trim().toLowerCase(),
  })).filter((x, i, all) => x.name && !(self && sameName(x.name, self.name)) && !all.slice(0, i).some((y) => y.kind === x.kind && sameName(y.name, x.name)));

  const members: Person[] = [], crew: Person[] = [], linked = !!self && self.linked !== false;
  if (self) {
    // Qui crea el grup hi mana: admin del grup des del primer moment, hi toqui o no. Qui només el porta des de
    // l'agència («linked: false») hi surt amb la seva funció, i prou: ja hi mana per l'agència.
    const me = { name: self.name.trim(), email: self.email || undefined, phone: self.phone || undefined, ...(linked && { perms: { admin: true } }) }, roles = self.roles || [];
    if (self.instruments.length || !roles.length) members.push({ ...me, role: self.instruments.join(", "), instruments: self.instruments });
    if (roles.length) crew.push({ ...me, role: roles.join(", ") });
  }
  for (const x of people) {
    const email = x.email || undefined;
    if (x.kind !== "crew") members.push({ name: x.name, role: x.instruments.join(", "), instruments: x.instruments, email });
    if (x.kind === "crew" || x.role) crew.push({ name: x.name, role: x.role || "Crew", email });
  }

  const bandId = "b" + Date.now();
  let joinCode = "";
  for (let attempt = 0; attempt < 5; attempt++) {
    joinCode = generateJoinCode();
    const clash = (await pool.query("select 1 from bands where join_code=$1", [joinCode])).rows[0];
    if (!clash) break;
  }
  // Tot alhora: si alguna cosa falla, no queda cap grup a mitges.
  const links = people.map((person) => ({ person, token: "i_" + randomBytes(9).toString("base64url") }));
  const client = await pool.connect(), q = (sql: string, params: unknown[]) => client.query(sql, params);
  try {
    await client.query("begin");
    await opts.before?.(q);
    await q(
      `insert into bands (id, name, city, rate, contact, phone, tags, members, crew, workspace_id, join_code, join_code_active, logo, logo_aspect, color1, color2)
       values ($1, $2, $3, 0, $4, '', $5, $6, $7, $8, $9, true, $10, $11, $12, $13)`,
      [bandId, name, (input.city || "").trim(), creatorName, JSON.stringify((input.tags || []).map((t) => t.trim()).filter(Boolean)),
        JSON.stringify(members), JSON.stringify(crew), workspaceId, joinCode, logo, logo && LOGO_ASPECT.test(input.logoAspect || "") ? input.logoAspect : "1:1", input.color1 || "", input.color2 || ""]
    );
    // Qui crea el grup i en forma part: vinculat al seu membre des del primer moment.
    if (self && linked) await q(
      `insert into band_members (band_id, clerk_user_id, member_name) values ($1, $2, $3)
       on conflict (band_id, clerk_user_id) do update set member_name = excluded.member_name`,
      [bandId, self.clerkUserId, self.name.trim()]
    );
    for (const { person, token } of links) await q(
      `insert into invitations (id, band_id, email, name, token, as_crew, role_label)
       values ($1,$2,$3,$4,$5,$6,$7)
       on conflict (band_id, lower(email)) where email <> '' do update set name=excluded.name, token=excluded.token, as_crew=excluded.as_crew, role_label=excluded.role_label, status='pendent'`,
      ["inv" + randomBytes(9).toString("base64url"), bandId, person.email, person.name, token, person.kind === "crew", person.role]
    );
    await client.query("commit");
  } catch (err) {
    await client.query("rollback").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
  if (self && linked) await linkPersonProfile(workspaceId, self.name.trim(), self.clerkUserId);

  const invites: CreateGroupResult["invites"] = [];
  for (const { person, token } of links) {
    const url = bandInviteUrl(token);
    if (person.email.includes("@") && emailConfigured()) {
      await sendEmail({
        to: person.email,
        subject: `${name}: reclama el teu perfil a Escenari`,
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; background: #12101f; color: #f5f4fa; padding: 32px; border-radius: 16px;">
            <div style="letter-spacing: 4px; font-size: 13px; color: #a99df5; margin-bottom: 24px;">ESCENARI</div>
            <h2 style="margin: 0 0 8px; font-size: 20px;">${name}</h2>
            <p style="color: #d9d6e8; line-height: 1.5;">Hola ${person.name},<br/><br/>${creatorName || "El gestor"} t'ha afegit a ${name}. Entra amb aquest enllaç per reclamar el teu perfil i veure els bolos, confirmar assistència i tenir el repertori a mà.</p>
            <a href="${url}" style="display: inline-block; background: #8b7bff; color: #fff; text-decoration: none; padding: 12px 28px; border-radius: 10px; font-weight: bold; margin: 16px 0;">Reclama el meu perfil</a>
          </div>`,
      }).catch(() => { /* l'enllaç es pot passar a mà */ });
    }
    invites.push({ name: person.name, email: person.email, url, asCrew: person.kind === "crew" });
  }

  return { bandId, url: appBaseUrl() + paths.links.groupCode(joinCode), invites, members, crew };
}
