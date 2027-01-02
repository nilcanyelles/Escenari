import { GroupPlace, type Search } from "../place";
import Library from "@/app/(app)/biblioteca/Library";
import { paths } from "@/lib/paths";
import { titleOf } from "@/lib/titles";

export const metadata = { title: titleOf(paths.home("cancons")) };

// A l'agència, la biblioteca de qui mira: cadascú hi veu la seva.
export default function CanconsPage({ searchParams }: { searchParams: Search }) {
  return <GroupPlace search={searchParams} agency={<Library at={paths.home("cancons")} />} />;
}
