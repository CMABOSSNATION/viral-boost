# Patch 0024: four keyword landing pages (additive)  [cumulative: includes patches 0014 to 0023]

New pages (nothing existing changed): /bulk-sms-uganda, /promote-music-uganda, /ugandan-music, /hire-services-uganda.
They only explain and link to the working tools; they read live data (SMS price, weekly chart, gift fee, gig fee) so numbers never go stale.
Changes to existing files are additions only: 4 routes (App.tsx), 4 footer links (PublicLayout.tsx), 4 entries appended to site.config.json.
No ads on these pages. No payment, wallet, SMS or database code touched.
To undo: delete the 5 new files and the added lines, or revert the commit.
