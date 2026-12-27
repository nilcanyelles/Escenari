import { useEffect, useLayoutEffect } from "react";

// useLayoutEffect sense l'avís de React quan la pantalla es prepara al servidor.
export const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;
