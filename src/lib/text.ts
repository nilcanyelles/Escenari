// Normalitza text per a cerques que no distingeixin accents (p. ex. "angles"
// ha de trobar "anglès").
export function normalize(s: string): string {
  return (s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

/** «d'Aina» o «de Pau». */
export const of = (name: string) => (/^h?[aeiouàèéíòóú]/i.test(name) && !/^[iu][aeiou]/i.test(name) ? "d'" : "de ") + name;
