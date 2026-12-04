import Image from "next/image";
import { APP_STORE_URL, PLAY_LISTED, playUrl } from "@/lib/app";

/* The official store badges, used as supplied (Apple's App Store marketing
   guidelines, Google Play's badge guidelines): never recoloured, cropped or
   redrawn, and no smaller than Apple's 40 px minimum height. Google's PNG
   carries its own clear space around the badge, so it is drawn taller (58 px)
   for the two to look the same size side by side.

   Files: public/media/badges/app-store.svg (developer.apple.com, "Download on the
   App Store", black, US-UK) and public/media/badges/google-play.png
   (play.google.com/intl/en_us/badges). A store without a listing yet is left
   out; `slug` passes a company to Play's install referrer. They live under
   /media/ because go.vellon.ca serves that folder as is (proxy.ts skips it,
   and "media" is a reserved company slug); any other path there is rewritten
   to a /go route and 404s. `stacked` puts
   them in a column and lines Google's artwork up with Apple's left edge
   (its built-in clear space would otherwise indent it). */
export function StoreBadges({
  slug,
  stacked = false,
  className = "",
}: {
  slug?: string;
  stacked?: boolean;
  className?: string;
}) {
  return (
    <div
      className={`flex ${stacked ? "flex-col items-start gap-2" : "flex-wrap items-center gap-x-3 gap-y-2"} ${className}`}
    >
      {APP_STORE_URL ? (
        <a href={APP_STORE_URL} className="inline-flex rounded-[9px] transition-opacity hover:opacity-80">
          <Image
            src="/media/badges/app-store.svg"
            alt="Download on the App Store"
            width={120}
            height={40}
            unoptimized
            className="h-10 w-auto"
          />
        </a>
      ) : null}
      {PLAY_LISTED ? (
        <a
          href={playUrl(slug)}
          className={`-my-[9px] inline-flex transition-opacity hover:opacity-80 ${stacked ? "-ml-[9px]" : ""}`}
        >
          <Image
            src="/media/badges/google-play.png"
            alt="Get it on Google Play"
            width={150}
            height={58}
            unoptimized
            className="h-[58px] w-auto"
          />
        </a>
      ) : null}
    </div>
  );
}
