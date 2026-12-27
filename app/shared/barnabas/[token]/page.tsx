import SharedBarnabas from "@/components/BarnabasShare";

export default async function SharedBarnabasPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <SharedBarnabas token={token} />;
}
