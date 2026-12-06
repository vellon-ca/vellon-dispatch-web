import type { MetadataRoute } from "next";
import { PRODUCT_PAGES, SITE_URL, TOP_PAGES } from "@/lib/nav";

/* The product site's pages, including the privacy policy and terms (here
   since 2026-12-04, in English and French). */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${SITE_URL}/`, changeFrequency: "monthly", priority: 1 },
    ...PRODUCT_PAGES.map((p) => ({
      url: `${SITE_URL}${p.href}`,
      changeFrequency: "monthly" as const,
      priority: 0.8,
    })),
    ...TOP_PAGES.map((p) => ({
      url: `${SITE_URL}${p.href}`,
      changeFrequency: "monthly" as const,
      priority: 0.7,
    })),
    { url: `${SITE_URL}/demo`, changeFrequency: "yearly", priority: 0.8 },
    { url: `${SITE_URL}/contact`, changeFrequency: "yearly", priority: 0.6 },
    { url: `${SITE_URL}/privacy`, changeFrequency: "monthly", priority: 0.3 },
    { url: `${SITE_URL}/terms`, changeFrequency: "monthly", priority: 0.3 },
    { url: `${SITE_URL}/fr/privacy`, changeFrequency: "monthly", priority: 0.2 },
    { url: `${SITE_URL}/fr/terms`, changeFrequency: "monthly", priority: 0.2 },
    { url: `${SITE_URL}/delete-account`, changeFrequency: "yearly", priority: 0.2 },
  ];
}
