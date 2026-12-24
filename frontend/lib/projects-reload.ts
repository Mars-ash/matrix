"use client";

import { createContext, useContext } from "react";

export interface ProjectsReload {
  /** Ask the store to fetch projects from the backend again. */
  reload: () => void;
  /** True while a reload requested through `reload` is in flight. */
  isReloading: boolean;
}

// Lives outside `store.tsx` so components can use it without every test that
// mocks "@/lib/store" having to stub it too: unmocked, the default is a no-op.
export const ProjectsReloadContext = createContext<ProjectsReload>({
  reload: () => {},
  isReloading: false,
});

/** Empty-state copy for when there is nothing to show because loading failed. */
export const LOAD_FAILED_TITLE = "Data belum bisa dimuat";
export const LOAD_FAILED_DESCRIPTION =
  "Server belum bisa dihubungi. Tekan “Coba lagi” di atas setelah koneksi kembali.";

export function useProjectsReload(): ProjectsReload {
  return useContext(ProjectsReloadContext);
}
