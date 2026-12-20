# Patch 0022: Gigs and services (version 1: "Wanted")  [also contains the task-reminder files from 0021]

Pages: /gigs (public list), /gig/ID (public gig + offers), /post-gig, /my-gigs, /gig-offer/ID (negotiation + escrow). Admin tab: Gigs (reported gigs, disputes).
Flow: customer posts a need -> providers send offers -> both sides can counter (max 6 counters) -> the side whose move it is accepts ->
customer pays into escrow (wallet or MTN/Airtel) -> phone numbers unlock -> provider marks done -> customer confirms (or auto-release after 7 days) -> provider paid minus commission.
Disputes: money stays held; admin pays the provider or refunds the customer.

Admin > Settings: gig_commission_percent (default 10), gig_auto_release_days (default 7). Minimum gig UGX 10,000, maximum 5,000,000.
Not allowed: adult, weapons/drugs, medical, legal, loan/visa/investment, pay-outside-the-site, phone numbers/links before payment.
New migrations: 0017 (task reminders) and 0018 (gigs; rebuilds direct_payments to allow gig payments).
