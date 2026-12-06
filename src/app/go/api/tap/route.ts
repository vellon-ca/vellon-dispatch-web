import { COMPANY_LINK_ENDPOINT } from "@/lib/companies";

/* go.vellon.ca/api/tap (proxy.ts rewrites it here; "api" is a reserved
   company slug, so no link can collide). The link page's store badges report
   a tap HERE, to the site the person is on, rather than to supabase.co:
   Safari's default "Hide IP Address: From Trackers" sends a request to
   another site through Apple's relay but not one to this site, and the
   install match (mgcj-app company-link) needs the phone's real address.
   Measured on Victor's iPhone, 2026-12-04.

   Relays { slug } to company-link with the phone's address and the internal
   key, which is the only way company-link accepts an address it did not see
   itself. Always 204, quickly: a beacon's answer is never read, and nothing
   here may stand between the person and the store. Full iCloud Private Relay
   still hides the address; nothing can match those installs. */

export const dynamic = "force-dynamic";

const INTERNAL_API_KEY = process.env.INTERNAL_API_KEY;
const SLUG_SHAPE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

function clientIp(req: Request): string | null {
  // Vercel sets both from the connection itself; a client cannot forge them.
  const ip =
    req.headers.get("x-real-ip") ??
    (req.headers.get("x-forwarded-for") ?? "").split(",")[0];
  return ip?.trim() || null;
}

export async function POST(req: Request): Promise<Response> {
  const done = new Response(null, { status: 204 });
  if (!COMPANY_LINK_ENDPOINT || !INTERNAL_API_KEY) return done;

  let slug: unknown;
  try {
    // sendBeacon posts text/plain.
    slug = (JSON.parse(await req.text()) as { slug?: unknown }).slug;
  } catch {
    return done;
  }
  if (typeof slug !== "string" || slug.length > 63 || !SLUG_SHAPE.test(slug)) return done;

  const ip = clientIp(req);
  if (!ip) return done;

  try {
    await fetch(COMPANY_LINK_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-internal-key": INTERNAL_API_KEY },
      body: JSON.stringify({ action: "tap", slug, ip }),
      signal: AbortSignal.timeout(4000),
    });
  } catch (e) {
    console.warn("[api/tap] relay failed:", e);
  }
  return done;
}
