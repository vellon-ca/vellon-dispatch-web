import { APP_STORE_URL, PLAY_LISTED } from "@/lib/app";
import { StoreBadges } from "@/components/StoreBadges";

/* The two ways to get the app, as the official store badges. A store without
   a listing is left out; with neither listed, say so instead of linking to a
   listing that does not exist. */
export function StoreButtons({ slug }: { slug?: string }) {
  if (!APP_STORE_URL && !PLAY_LISTED) {
    return (
      <div className="flex items-center justify-between border border-rule px-5 py-4 text-sm text-fg-3">
        <span>The app</span>
        <span className="label text-[0.625rem]">Coming soon</span>
      </div>
    );
  }
  return <StoreBadges slug={slug} />;
}
