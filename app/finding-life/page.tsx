// Finding Life: the gospel on a page of its own, reached from "Share the
// Gospel" in the menu and on Discover, and opened by the link it sends.
//
// The metadata is that link's card: the page's own name and picture, in the
// colours of the church's website, rather than the app's.

import FindingLife from "@/components/FindingLife";
import { findingLifeMetadata } from "@/lib/findingLifeCard";

export const metadata = findingLifeMetadata("en");

export default function FindingLifePage() {
  return <FindingLife />;
}
