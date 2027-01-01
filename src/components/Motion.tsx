"use client";

import { useEffect } from "react";
import { startMotion } from "@/lib/motion";
import { startTouch } from "@/lib/motion-touch";

// El moviment de tota l'app: finestres, diàlegs i menús (lib/motion.ts) i el que es toca, es
// desplega, es tria, s'afegeix o es treu (lib/motion-touch.ts).
export default function Motion() {
  useEffect(() => { const ends = [startMotion(), startTouch()]; return () => ends.forEach((end) => end()); }, []);
  return null;
}
