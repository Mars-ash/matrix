"use client";

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";

/**
 * Wraps a route that holds internal data (trackers, account management). A customer account
 * is sent back to the dashboard and the page is not shown. The backend refuses the data
 * to customers anyway; this keeps them off pages that would only fail.
 */
export function StaffOnly({ children }: { children: ReactNode }) {
  const { isCustomer } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (isCustomer) router.replace("/");
  }, [isCustomer, router]);

  // Not waiting for the session to load: staff would get a blank page (no shell, no skeleton)
  // on every full load. The cost is that a customer typing one of these URLs on a full load
  // can fire one request before this hides the page; the backend answers it with 403.
  if (isCustomer) return null;
  return <>{children}</>;
}
