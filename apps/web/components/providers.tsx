"use client";

import { useEffect } from "react";
import { SessionProvider } from "next-auth/react";
import { installTrustedTypesPolicy } from "@/lib/trusted-types";

export function Providers({
  children,
}: {
  children: React.ReactNode;
}) {
  useEffect(() => {
    installTrustedTypesPolicy();
  }, []);

  return <SessionProvider>{children}</SessionProvider>;
}
