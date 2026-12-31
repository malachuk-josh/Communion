// The Spanish page's own address, so a link sent from it carries a Spanish
// card and opens in Spanish whatever the other phone is set to.

import FindingLife from "@/components/FindingLife";
import { findingLifeMetadata } from "@/lib/findingLifeCard";

export const metadata = findingLifeMetadata("es");

export default function FindingLifePageEs() {
  return <FindingLife lang="es" />;
}
