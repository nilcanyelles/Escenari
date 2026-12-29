"use server";

import { db } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { requireBandAccess } from "@/lib/band-access";

// Sense caràcters ambigus (0/O, 1/I/L).
const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
function generateJoinCode(): string {
  let code = "";
  for (let i = 0; i < 6; i++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return code;
}

export async function generateJoinCodeAction(bandId: string): Promise<string | null> {
  // Gestor, o membre amb el permís "Admin" en aquest grup.
  const { workspaceId } = await requireBandAccess(bandId, "admin");
  const pool = db();
  let joinCode = "";
  for (let attempt = 0; attempt < 5; attempt++) {
    joinCode = generateJoinCode();
    const clash = (await pool.query("select 1 from bands where join_code=$1", [joinCode])).rows[0];
    if (!clash) break;
  }
  const { rowCount } = await pool.query("update bands set join_code=$1, join_code_active=true where id=$2 and workspace_id=$3", [joinCode, bandId, workspaceId]);
  if (!rowCount) return null;
  revalidatePath("/grups");
  revalidatePath("/grup");
  revalidatePath("/artista/grup");
  return joinCode;
}
