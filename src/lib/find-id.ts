import { cache } from "react";
import { db } from "./db";
import { readCode } from "./paths";

const PREFIX = { concerts: "c", songs: "sg", riders: "rd" };

/** L'identificador sencer del que hi ha en una adreça. Només diu quin és: si es pot veure, ho mira cada pantalla.
 *  Si no n'hi ha cap torna el codi mateix, que no trobarà res; si en sortissin dos, també: val més no obrir-ne cap que l'altre. */
export const findId = cache(async (table: keyof typeof PREFIX, code: string): Promise<string> => {
  const is = readCode(PREFIX[table], code);
  if ("id" in is) return is.id;
  const { rows } = await db().query(`select id from ${table} where id=$1 or (length(id)=17 and right(id, 8)=$1) limit 2`, [is.tail]);
  return rows.length === 1 ? rows[0].id : code;
});
