import { requireArtist } from "@/lib/current-user";
import { getPracticeData } from "@/lib/practice";
import { today } from "@/lib/format";
import PracticeView from "./PracticeView";
import { paths } from "@/lib/paths";
import { titleOf } from "@/lib/titles";

export const dynamic = "force-dynamic";
export const metadata = { title: titleOf(paths.practice) };

export default async function PracticaPage() {
  const profile = await requireArtist();
  const { goals, entries } = await getPracticeData(profile.clerkUserId);
  return <PracticeView goals={goals} entries={entries} today={today()} />;
}
