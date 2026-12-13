import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";

export const metadata = { title: "Offline" };

export default function OfflinePage() {
  return (
    <EmptyState title="You are offline" action={<ButtonLink href="/">Try the shop again</ButtonLink>}>
      This page isn’t saved on your phone yet. Reconnect to keep shopping. Products you have already looked at still open.
    </EmptyState>
  );
}
