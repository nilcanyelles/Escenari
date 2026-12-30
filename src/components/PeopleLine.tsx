"use client";

import { useRef, useState } from "react";
import PersonFace from "@/components/PersonFace";
import { useIsomorphicLayoutEffect } from "@/lib/layout-effect";
import { howManyFit } from "@/lib/fit-line";

export type LinePerson = { name: string; photo?: string; plays?: string; does: string };

/** La gent del grup en una sola línia: tanta com n'hi càpiga i, si en falta, «+X» al final. */
export default function PeopleLine({ people, c1, c2 }: { people: LinePerson[]; c1: string; c2: string }) {
  const box = useRef<HTMLDivElement>(null), [n, setN] = useState(Math.min(people.length, 8)), total = people.length;
  useIsomorphicLayoutEffect(() => {
    const el = box.current!;
    const count = () => {
      const css = getComputedStyle(el), px = (k: string) => parseFloat(css.getPropertyValue(k));
      setN(howManyFit(total, el.clientWidth, px("--face"), px("--step")));
    };
    count();
    const ro = new ResizeObserver(count);
    ro.observe(el);
    return () => ro.disconnect();
  }, [total]);
  return (
    <div className="gr-line" ref={box}>
      {people.slice(0, n).map((p) => (
        <span key={p.name} className="gr-person">
          <PersonFace name={p.name} photo={p.photo} instrument={p.plays} c1={c1} c2={c2} />
          <b>{p.name}</b><small>{p.does}</small>
        </span>
      ))}
      {total > n && <span className="gr-person"><i aria-label={`i ${total - n} més`}>+{total - n}</i></span>}
    </div>
  );
}
