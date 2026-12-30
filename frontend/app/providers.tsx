"use client";

import { AuthProvider } from "@/lib/auth";
import { StoreProvider } from "@/lib/store";
import { SaveStatusBanner } from "@/components/save-status-banner";
import type { ReactNode } from "react";

export function Providers({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <StoreProvider>
        {children}
        <SaveStatusBanner />
      </StoreProvider>
    </AuthProvider>
  );
}
