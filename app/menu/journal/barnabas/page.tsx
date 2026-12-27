import { BarnabasSlot } from "@/components/BarnabasHost";

// Barnabas himself is drawn above the pages (components/BarnabasHost), so
// that his conversation carries on when the app moves. This is his place.
export default function BarnabasPage() {
  return <BarnabasSlot />;
}
