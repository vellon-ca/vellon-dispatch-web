/* Where this site sends people that it does not serve itself. The company
   contact page stays on vellon.ca. The privacy policy and terms live on the
   product site (moved from vellon.ca after the app review, 2026-12-04); the
   app links there too. */
export const VELLON_URL = "https://vellon.ca";
export const CONTACT_URL = `${VELLON_URL}/contact`;
export const PRIVACY_URL = "https://dispatch.vellon.ca/privacy";
export const TERMS_URL = "https://dispatch.vellon.ca/terms";

/* Vellon's LinkedIn page: the footer link and the structured data's sameAs. */
export const LINKEDIN_URL = "https://www.linkedin.com/company/vellon-inc";

/* The dispatch board. Staff only: nothing a passenger opens may point here. */
export const DASHBOARD_URL = "https://dashboard.vellon.ca";

/* The two hosts this one project serves. `proxy.ts` sends GO_HOST requests to
   the /go routes; every other host gets the product site. */
export const SITE_HOST = "dispatch.vellon.ca";
export const GO_HOST = "go.vellon.ca";
