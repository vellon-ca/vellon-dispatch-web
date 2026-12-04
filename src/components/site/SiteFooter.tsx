import Link from "next/link";
import { PRODUCT_PAGES, TOP_PAGES } from "@/lib/nav";
import { DASHBOARD_URL, LINKEDIN_URL, VELLON_URL } from "@/lib/site";
import { APP_STORE_URL, PLAY_LISTED, PLAY_STORE_BASE } from "@/lib/app";
import { LinkedInIcon } from "./LinkedInIcon";

export function SiteFooter() {
  return (
    <footer className="mx-auto w-full max-w-[77.5rem] px-4 pb-12 pt-24 sm:px-6">
      <div className="grid grid-cols-2 gap-8 text-sm md:grid-cols-5">
        <div className="col-span-2 md:col-span-1">
          <p className="font-display text-[1.0625rem] font-bold">Vellon Dispatch</p>
          <p className="mt-2 leading-relaxed text-fg-3">
            Dispatch software for taxi companies.{" "}
            <a href={VELLON_URL} className="underline underline-offset-2 hover:text-[var(--accent)]">
              A Vellon product.
            </a>
          </p>
        </div>
        <div className="flex flex-col gap-2.5">
          <p className="text-fg-3">Product</p>
          {PRODUCT_PAGES.map((p) => (
            <Link key={p.href} href={p.href} className="hover:text-[var(--accent)]">
              {p.label}
            </Link>
          ))}
        </div>
        <div className="flex flex-col gap-2.5">
          <p className="text-fg-3">Company</p>
          {TOP_PAGES.map((p) => (
            <Link key={p.href} href={p.href} className="hover:text-[var(--accent)]">
              {p.label}
            </Link>
          ))}
          <a href={`${VELLON_URL}/about`} className="hover:text-[var(--accent)]">
            About Vellon
          </a>
        </div>
        <div className="flex flex-col gap-2.5">
          <p className="text-fg-3">Get the app</p>
          {APP_STORE_URL ? (
            <a href={APP_STORE_URL} className="hover:text-[var(--accent)]">App Store</a>
          ) : null}
          {PLAY_LISTED ? (
            <a href={PLAY_STORE_BASE} className="hover:text-[var(--accent)]">Google Play</a>
          ) : null}
        </div>
        <div className="flex flex-col gap-2.5">
          <p className="text-fg-3">Help</p>
          <Link href="/contact" className="hover:text-[var(--accent)]">Contact</Link>
          <a href={DASHBOARD_URL} className="hover:text-[var(--accent)]">Sign in</a>
          <Link href="/privacy" className="hover:text-[var(--accent)]">Privacy</Link>
          <Link href="/terms" className="hover:text-[var(--accent)]">Terms</Link>
        </div>
      </div>
      <div className="mt-16 flex items-center justify-between border-t border-rule pt-6 text-[0.8125rem] text-fg-3">
        <p>© {new Date().getFullYear()} Vellon Inc.</p>
        <a
          href={LINKEDIN_URL}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Vellon on LinkedIn"
          className="hover:text-[var(--accent)]"
        >
          <LinkedInIcon className="h-4 w-4" />
        </a>
      </div>
    </footer>
  );
}
