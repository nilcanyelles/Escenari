import { revalidatePath } from "next/cache";

/** S'ha desat alguna cosa: totes les pantalles de l'app ho tornen a demanar. No cal dir quina: una
 * adreça que es deixés, o que canviés de nom, no donaria cap error i la pantalla es quedaria com estava. */
export function appChanged() {
  revalidatePath("/(app)", "layout");
}
