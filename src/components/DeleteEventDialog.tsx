"use client";

import ConfirmDialog from "@/components/ConfirmDialog";
import Icon from "@/components/Icon";
import { theEvent } from "@/lib/event-kind";

// La pregunta abans d'eliminar un esdeveniment: quin és, què s'esborra, el botó i, a sota, «Cancel·la».
export default function DeleteEventDialog({ kind, name, busy, onConfirm, onCancel }: {
  kind?: string | null; name?: string; busy?: boolean; onConfirm: () => void; onCancel: () => void;
}) {
  return (
    <ConfirmDialog stacked title={`Eliminar ${theEvent(kind)}?`} confirmLabel={<><Icon name="trash" size={16} />Eliminar {theEvent(kind)}</>} busy={busy} onConfirm={onConfirm} onCancel={onCancel}
      message={<div className="de">{name && <strong>{name}</strong>}S&apos;esborrarà tot. No es pot desfer.</div>} />
  );
}
