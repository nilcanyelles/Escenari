import type { CSSProperties, ReactNode } from "react";

// El botó d'eliminar de tota l'app, quan porta text: vermell suau, amb la
// paperera a la dreta. El text sempre diu què s'elimina («Eliminar vehicle»),
// mai només «Eliminar». Els que només són una icona no el fan servir.
export default function DeleteButton({ children, onClick, disabled, className, style, help }: {
  children: ReactNode; onClick: () => void; disabled?: boolean; className?: string; style?: CSSProperties; help?: string;
}) {
  return (
    <button type="button" className={"delete-btn" + (className ? " " + className : "")} style={style} disabled={disabled} onClick={onClick} data-help={help}>
      <span>{children}</span>
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /><line x1="10" y1="11" x2="10" y2="17" /><line x1="14" y1="11" x2="14" y2="17" /></svg>
    </button>
  );
}
