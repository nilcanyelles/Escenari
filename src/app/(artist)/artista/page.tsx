import { redirect } from "next/navigation";

// L'entrada és la mateixa per a tothom: l'últim grup que s'ha fet servir.
export default function ArtistHomePage() {
  redirect("/resum");
}
