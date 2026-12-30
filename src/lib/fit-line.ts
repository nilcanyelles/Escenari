/** Quantes cares caben en una línia: la primera fa «face» px i cada una de més en suma «step». Si no hi caben
 *  totes, es deixa un lloc per al «+X». */
export function howManyFit(total: number, width: number, face: number, step: number): number {
  const slots = Math.max(1, Math.floor((width - face) / step + 1.001));
  return total <= slots ? total : Math.max(0, slots - 1);
}
