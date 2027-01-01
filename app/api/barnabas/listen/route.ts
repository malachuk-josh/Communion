import { NextResponse } from "next/server";
import { getUserId } from "@/lib/auth";
import { hasBarnabasVoice } from "@/lib/barnabas";
import { resolvedBarnabas } from "@/lib/barnabasSettings";
import { KEYTERMS, listening, takeListen } from "@/lib/barnabasVoice";

export const dynamic = "force-dynamic";

const sorry = (error: string, status: number) => NextResponse.json({ error }, { status });

/**
 * A one-minute pass to the listening service, so the page can send what the
 * microphone hears straight there without ever seeing the key. A pass only
 * opens a connection; what is said over it is turned into words and sent
 * back to the page, and nothing is kept by this server.
 */
export async function GET(req: Request) {
  const userId = await getUserId(req);
  if (!(await hasBarnabasVoice(userId))) return sorry("Not found", 404);
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return sorry("Not found", 404);
  // how far listening got on a computer: a step, a rate, a loudness, a count
  const report = new URL(req.url).searchParams.get("report");
  if (report !== null) {
    if (/^[\w.-]{1,60}$/.test(report)) console.log("barnabas: listening reached", report);
    return new NextResponse(null, { status: 204 });
  }
  const set = await resolvedBarnabas();
  if (!set.talk || !listening.configured()) return sorry("not-ready", 503);
  if (!(await takeListen(userId!))) return sorry("day-limit", 429);

  let res: Response;
  try {
    res = await fetch(`${listening.base()}/v1/auth/grant`, {
      method: "POST",
      headers: { authorization: `Token ${listening.key()}`, "content-type": "application/json" },
      body: JSON.stringify({ ttl_seconds: 60 }),
      signal: AbortSignal.timeout(8000),
    });
  } catch (err) {
    console.error("barnabas: listening unreachable", (err as Error)?.message);
    return sorry("failed", 502);
  }
  if (!res.ok) {
    console.error(
      "barnabas: listening pass refused",
      res.status,
      res.status === 403 ? "(the API key needs the Member role or higher)" : ""
    );
    return sorry("failed", 502);
  }
  const { access_token } = (await res.json()) as { access_token?: string };
  if (!access_token) return sorry("failed", 502);
  return NextResponse.json(
    { token: access_token, keyterms: KEYTERMS, pauseMs: set.pauseMs },
    { headers: { "cache-control": "no-store" } }
  );
}
