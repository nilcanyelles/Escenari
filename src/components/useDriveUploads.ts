"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { cancelUploadAction, finishUploadAction, startUploadAction } from "@/app/(app)/grup/drive-actions";
import { sendDirect } from "@/lib/direct-upload";
import { prepare } from "@/lib/drive-prepare";
import { uploadQueue, type Job } from "@/lib/drive-upload";

const NONE: Job[] = [];
export const uploads = uploadQueue({
  prepare, start: startUploadAction, finish: finishUploadAction, cancel: cancelUploadAction,
  send: sendDirect,
  preview: (b) => URL.createObjectURL(b), forget: (u) => URL.revokeObjectURL(u),
});
if (typeof window !== "undefined") window.addEventListener("beforeunload", (e) => { if (uploads.busy()) e.preventDefault(); });

/** Les pujades d'aquest grup. "onDone" s'avisa quan n'acaba alguna que encara no surt a la pantalla. */
export default function useDriveUploads(bandId: string, shownIds: string[], onDone: () => void): Job[] {
  const all = useSyncExternalStore(uploads.listen, uploads.jobs, () => NONE);
  const jobs = useMemo(() => all.filter((j) => j.bandId === bandId), [all, bandId]);
  const done = jobs.filter((j) => j.state === "fet").map((j) => j.id).join(), ids = shownIds.join();
  useEffect(() => { uploads.seen(ids.split(",")); }, [ids, done]);
  useEffect(() => {
    if (!done) return;
    const t = window.setTimeout(onDone, 400); // si n'acaben unes quantes alhora, es refresca un sol cop
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done]);
  return jobs;
}
