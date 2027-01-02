import Library from "./Library";
import { paths } from "@/lib/paths";
import { titleOf } from "@/lib/titles";

export const dynamic = "force-dynamic";
export const metadata = { title: titleOf(paths.library) };

export default function BibliotecaPage() {
  return <Library at={paths.library} />;
}
