import Link from "next/link";
import Icon from "@/components/Icon";
import { paths } from "@/lib/paths";
import Face from "./Face";
import { PersonRow } from "./PeopleStep";
import StepScreen, { StepAsk, StepLogo } from "./StepScreen";

// Un enllaç d'invitació obert sense haver entrat a l'app: de qui és i dos botons. En acabat torna a l'enllaç, que
// continua sol. «open»: encara no s'ha fet servir; si ja ho està, qui hi va entrar només ha d'obrir el seu compte.
export default function JoinGuest({ at, back }: { at: { place: { name: string; logo: string; colors?: [string, string] }; name: string; does: string[]; crew?: boolean; job?: boolean; open: boolean } | null; back: string }) {
  if (!at) return (
    <StepScreen foot={<Link className="stp-go soft" href={paths.landing}>Obre Escenari</Link>}>
      <div className="stp-made mid"><span className="stp-off"><Icon name="link" size={34} /></span><StepAsk small>Aquest enllaç ja no val</StepAsk><p>Demana&apos;n un de nou a qui te l&apos;ha passat.</p></div>
    </StepScreen>
  );
  return (
    <StepScreen foot={at.open
      ? <><Link className="stp-go" href={paths.signUp(back)}>Crea un compte</Link><Link className="stp-go soft" href={paths.signIn(back)}>Ja tinc compte</Link></>
      : <Link className="stp-go" href={paths.signIn(back)}>Entra</Link>}>
      <div className="stp-made mid">
        <StepLogo {...at.place} size={120} />
        <StepAsk>{at.open ? `${at.place.name} et convida` : "Aquesta invitació ja s'ha fet servir"}</StepAsk>
        {!at.open && <p>Si vas ser tu, entra amb el teu compte.</p>}
      </div>
      {at.open && at.name && <div className="stp-list"><PersonRow name={at.name} does={at.does.join(", ")} face={<Face what={at.does[0]} crew={at.crew} job={at.job} />} /></div>}
    </StepScreen>
  );
}
