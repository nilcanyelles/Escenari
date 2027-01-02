"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

/** Una pantalla de crear una cosa que només és per a qui encara no la té («at»: on va qui ja la té). Es mira un sol cop,
 *  en obrir-la: en crear-la, la pàgina es torna a demanar i llavors ja hi és, però encara queda convidar la gent. */
export default function Once({ at, children }: { at: string; children: ReactNode }) {
  const router = useRouter(), [away] = useState(at);
  useEffect(() => { if (away) router.replace(away); }, [away, router]);
  return away ? null : children;
}
