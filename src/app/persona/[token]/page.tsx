import Icon from "@/components/Icon";
import { personCard } from "@/lib/person-card";
import { getProfile } from "@/lib/current-user";
import PersonPage from "./PersonPage";
import { paths } from "@/lib/paths";

export const dynamic = "force-dynamic";
export const metadata = { title: "Perfil" };

// La fitxa d'algú per enllaç: qualsevol la pot obrir, i cadascú hi rep el que li toca.
export default async function PersonProfilePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const me = await getProfile();
  const card = await personCard(token, me);

  if (!card) {
    return (
      <div className="pf-screen">
        <div className="pf-dead">
          <div className="pf-brand">ESCENARI</div>
          <div className="pf-dead-icon"><Icon name="music" /></div>
          <h1>Aquest perfil no existeix</h1>
        </div>
      </div>
    );
  }

  return <PersonPage card={card} home={me ? paths.home() : undefined} />;
}
