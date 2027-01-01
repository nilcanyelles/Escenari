import { GroupPlace, type Search } from "../place";
import { paths } from "@/lib/paths";
import { titleOf } from "@/lib/titles";

export const metadata = { title: titleOf(paths.home("cancons")) };

export default function CanconsPage({ searchParams }: { searchParams: Search }) {
  return <GroupPlace search={searchParams} />;
}
