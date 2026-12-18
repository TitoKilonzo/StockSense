import { Suspense } from "react";
import { PortalShell } from "@/components/portal/shell";
import { Loading } from "@/components/ui/states";

/** A signed-in person's own area: overview, orders and profile, in the same console as the shop team's dashboard. */
export default function PortalLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<Loading tone="sand" label="Loading your account" />}>
      <PortalShell>{children}</PortalShell>
    </Suspense>
  );
}
