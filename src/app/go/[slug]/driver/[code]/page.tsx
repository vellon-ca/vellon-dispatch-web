import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RESERVED_SLUGS } from "@/lib/app";
import { getCompany, isSlugShaped } from "@/lib/companies";
import { StoreButtons } from "@/components/go/StoreButtons";
import { GetTheApp } from "@/components/go/GetTheApp";
import { TapBeacon } from "@/components/go/TapBeacon";

/* go.vellon.ca/<slug>/driver/<code>: a driver invite, texted by the taxi
   company's dispatch (mgcj-app send-driver-invite). With the app installed
   the phone opens the app on the invite (mgcj-app useIncomingLinks); this
   page is what someone WITHOUT the app sees.

   The code is in the URL on purpose: it only works for the phone number the
   company invited (proven by the sign-in text), once, for 7 days. Still, a
   URL with a code in it is kept out of other sites' logs: no referrer leaves
   this page (metadata below), the go layout is noindex, and no analytics run
   here. The code is checked for shape only; nothing here asks the database
   about it, and the page never names the invited driver.

   The store badges record a tap (TapBeacon) so a fresh install opens on the
   company; the code itself does not survive the install, so the page shows
   it to type once. */

type Props = { params: Promise<{ slug: string; code: string }> };

/* create_driver_invite(): 6 characters, no 0/O/1/I. Either case. */
const CODE_SHAPE = /^[A-HJ-NP-Za-hj-np-z2-9]{6}$/;

function normalise(raw: string): string | null {
  /* Next has already decoded the segment; decoding again would throw on a
     literal "%" and turn a typo into a 500. */
  const slug = raw.trim().toLowerCase();
  if (!isSlugShaped(slug) || RESERVED_SLUGS.has(slug)) return null;
  return slug;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const slug = normalise((await params).slug);
  const company = slug ? await getCompany(slug) : null;
  return {
    title: company ? `Drive with ${company.name}` : "Get the app",
    referrer: "no-referrer",
  };
}

export default async function DriverInviteLink({ params }: Props) {
  const { slug: rawSlug, code: rawCode } = await params;
  const slug = normalise(rawSlug);
  const code = rawCode.trim();
  if (!slug || !CODE_SHAPE.test(code)) notFound();

  const company = await getCompany(slug);
  if (!company) return <GetTheApp />;

  return (
    <>
      <p className="label">{company.name}</p>
      <h1 className="display mt-3 text-[1.9rem] leading-tight">You&rsquo;re invited to drive</h1>
      <p className="mt-4 text-[0.9375rem] leading-relaxed text-fg-2">
        {company.name} invited you to drive with them. Get the app, then sign
        up with the phone number this invite was sent to.
      </p>

      <div className="mt-8 border border-rule px-5 py-4 text-center">
        <p className="label">Your invite code</p>
        <p className="display mt-2 text-[2rem] tracking-[0.2em] tabular-nums">
          {code.toUpperCase()}
        </p>
      </div>

      <ol className="mt-8 flex flex-col gap-4 text-[0.9375rem] leading-relaxed">
        <li className="flex gap-3">
          <span className="label mt-[0.2rem] w-4 shrink-0">1</span>
          <span>Get the app.</span>
        </li>
        <li className="flex gap-3">
          <span className="label mt-[0.2rem] w-4 shrink-0">2</span>
          <span>
            Open the link in your text message again. Or, in the app, choose
            &ldquo;I&rsquo;ve been invited&rdquo; and enter the code above.
          </span>
        </li>
      </ol>

      <div className="mt-10">
        <TapBeacon endpoint="/api/tap" slug={company.slug}>
          <StoreButtons slug={company.slug} />
        </TapBeacon>
      </div>
    </>
  );
}
