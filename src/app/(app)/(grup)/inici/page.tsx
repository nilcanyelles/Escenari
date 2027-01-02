import { GroupPlace, type Search } from "../place";
import AgencyHome from "@/app/(app)/agencia/Home";
import { paths } from "@/lib/paths";
import { titleOf } from "@/lib/titles";

export const metadata = { title: titleOf(paths.home("inici")) };

export default function IniciPage({ searchParams }: { searchParams: Search }) {
  return <GroupPlace search={searchParams} agency={<AgencyHome />} />;
}
