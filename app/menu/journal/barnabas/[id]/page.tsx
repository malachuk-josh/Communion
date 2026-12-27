import DevotionalReader from "@/components/DevotionalReader";

export default async function DevotionalPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <DevotionalReader id={(await params).id} />;
}
