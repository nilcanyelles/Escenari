import { GroupPlace, type Search } from "../place";
import { paths } from "@/lib/paths";
import { titleOf } from "@/lib/titles";

export const metadata = { title: titleOf(paths.home("equip")) };

export default function EquipPage({ searchParams }: { searchParams: Search }) {
  return <GroupPlace search={searchParams} />;
}
