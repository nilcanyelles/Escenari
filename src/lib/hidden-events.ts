// Un esdeveniment ocult (RouteSheet.hidden) només el veu qui el pot editar: el gestor i, del
// grup, els admins i qui té «Editar esdeveniments». Per a la resta és com si no hi fos: ni a
// les llistes, ni a la cerca, ni als viatges, ni als calendaris, els enllaços o els recordatoris.

/** A una consulta: que no sigui ocult. «c», com s'hi diu la taula concerts. */
export const shownSql = (c = "c") => `coalesce((${c}.route_sheet->>'hidden')::boolean, false) = false`;
