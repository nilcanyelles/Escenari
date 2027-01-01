"use client";

import { useEffect } from "react";
import { startMotion } from "@/lib/motion";

// L'entrada i la sortida de finestres, diàlegs i menús, per a tota l'app (lib/motion.ts).
export default function Motion() {
  useEffect(() => startMotion(), []);
  return null;
}
