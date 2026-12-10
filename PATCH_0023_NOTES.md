# Patch 0023: Gigs inside the app, services with packages, reviews and ratings, provider profiles  (cumulative: contains patches 0014 to 0022 files too)

Inside the app: new "Gigs" tab in the bottom bar (/gigs-home) with what needs your answer, plus a Gigs card on the dashboard.
Services: /services, /service/ID, /post-service, /edit-service/ID, /my-services. A customer orders a package -> escrow screen (same as a gig).
Reviews: after a COMPLETED order the customer rates 1-5 and comments; the provider can reply once. Ratings show on service cards, offers and /provider/USERNAME.
Search: /gig/ID, /service/ID and /provider/USERNAME get proper titles; services carry rating markup; the sitemap lists them.
Admin > Gigs tab: disputes, reported gigs, reported services. New migration 0019.

ONE manual step (wrangler.toml is not in the patch so your IDs stay safe). Run it ONCE:
  cd ~/viral-boost
  sed -i 's#^run_worker_first = .*#run_worker_first = ["/api/*", "/song/*", "/item/*", "/sitemap.xml", "/artist/*", "/casting/*", "/gig/*", "/service/*", "/provider/*"]#' apps/api/wrangler.toml
  grep -n run_worker_first apps/api/wrangler.toml
