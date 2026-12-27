import DevotionalReader from "@/components/DevotionalReader";
import SermonReader from "@/components/SermonReader";

export default async function BarnabasEntryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return id.startsWith("ser-") ? <SermonReader id={id} /> : <DevotionalReader id={id} />;
}
