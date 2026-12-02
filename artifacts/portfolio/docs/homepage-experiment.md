# Homepage comparison: review, measurement and launch

## Scope and provenance

- **Control A / v1:** the editorial homepage from GitHub main
  `2cc834a200f34226eafab6b0da31928f9c598042`. Its section copy, ordering and destinations remain the baseline.
- **Candidate B / v2:** the gallery redesign from PR 1, reviewed at
  `bd9f3c30cc9474179d851bfd3b7e14e31700ba64`. The PR head was rechecked before import.
- This is a **homepage** comparison, not two independent sites. Both use shared
  `/work/*` details and the existing `/meditation` page. Old `/audible`, `/rategain`,
  `/cornell`, `/fubo` URLs redirect to their corresponding shared details, retaining
  queries. This common downstream change is part of the experiment environment:
  the comparison does not measure gallery detail pages against the former long-form pages.
- FuboTV remains a project, not employment or Selected Work. Unverified availability,
  visa/work-authorization claims, testimonials and the Plaza store URL are omitted.
- The current updated workshop data and publish-time writing refresh remain in place.
  Gallery artwork is illustrative, not evidence of actual workshop attendance or product screenshots;
  imported credit/license information is retained.

## Review without changing live traffic

- A: `/?home=v1`
- B: `/?home=v2`
- Earlier editorial home: `/earlier`
- These links are explicit QA overrides and carry `noindex`. They neither enroll
  visitors nor record conversions. They set a short-lived `bg_home_qa` exclusion
  marker, so later navigation in that browser remains excluded for 30 minutes.
  Use a fresh browser context to test real enrollment. Do not share QA links as campaign links.
- Normal Vite development supports visual reviews, **not server allocation**.
  `pnpm --filter @workspace/portfolio run preview:experiment` starts the built
  production renderer on `PORT` with an isolated `test:portfolio-home-preview`
  database namespace. Use the artifact's managed workflow for a proxied preview;
  never run a duplicate listener on the same port.
- The production-like preview requires a prior build. It is not hot-reloading.
  Its browser assignment and collection requests exercise real PostgreSQL, but the
  production report selects only `portfolio-home-auto-2026-11`, never `test:*`.

## Eligibility, automatic assignment and opt-out

The measured population is **eligible cookie-enabled browser profiles**, not all
visitors, distinct IPs or identified people. An eligible homepage request receives a
cryptographically random 50/50 assignment automatically, without an entry prompt.
New visitors are randomized independently, not in a predictable A/B/A/B sequence.
The first home response sets a signed, HttpOnly,
SameSite=Lax, first-party `bg_home` cookie for 30 days (Secure on the production
canonical domain). A second request confirms that the cookie works before saving
the first exposure. The assignment, experiment ID and original timestamp do not
change on reload, cross-page navigation or return. The HTML's `assignment` is
separate from its `visual` value (`v1`, `v2`, or `shared`); downstream details never
silently relabel an A visitor as B.

Recognized crawlers receive a deterministic editorial homepage and no enrollment.
DNT/GPC, previews, QA overrides and direct detail visits without a homepage exposure
are excluded. Only the verified canonical hostname is allowed to collect in
production. Cookie-disabled visitors can use the site but cannot be measured.
Removing cookies/changing devices can count someone again; there is no fingerprinting.
No IP address is used for assignment, stored or fingerprinted. Shared networks,
VPNs and changing mobile addresses make IP-based visitor assignment unreliable.

The collapsed footer **Privacy settings** disclosure contains the browser's
comparison preference; no measurement status or prominent button appears outside
it. **Opt out of homepage measurement** stops outcomes and erases the visitor
record, then saves a one-year first-party opt-out preference. **Enable homepage
measurement** explicitly clears that preference and reloads to obtain a fresh
assignment. This preference request is same-origin and respects DNT/GPC; it does
not itself record an exposure. Existing opt-outs from the old prompt remain
honoured. There is no permission popup.
This technical configuration is not a claim that consent is unnecessary in every
jurisdiction; review applicable cookie/privacy requirements before launch.
The automatic cohort has a new experiment ID and must never be pooled with the
old opt-in population. Collection failures never prevent site navigation.
Outcomes retry while the page remains open; delivery is best-effort, not guaranteed.
No visitor-level reporting API is exposed.

## Metric and seven-day window

Denominator: unique first homepage exposures per original assignment. One database
row per experiment/browser and one timestamp per component make retries idempotent.
The combined numerator is the union, **not the sum**, of visitors with any of:

1. Intentional contact-link click (not a delivered enquiry).
2. Résumé link click (not a completed file save).
3. Intentional qualifying work/project card or detail-link navigation (not filters,
   scrolls, an automatic redirect, or a page-load event).

Each is equally eligible to satisfy the combined outcome. An outcome qualifies from
the first exposure up to, but not including, exactly seven days later. A visitor
can contribute only once to combined engagement and once to each component.
Direct detail traffic without exposure cannot create an outcome row.

The shared observer covers real keyboard/primary/middle-button link activation in
both clients, including external project cards. It never derives conversions from
`home_viewed` or optional Umami pageviews. The PR's `home_viewed` remains an optional,
eligibility-gated diagnostic with visual `site_version` and original `home_variant`
kept separate; it is not the denominator and may count return views.
Delayed/missing Umami does not affect the first-party collector.

## Owner report/export

In the workspace Shell:

```sh
pnpm --filter @workspace/portfolio run report:experiment
pnpm --filter @workspace/portfolio run report:experiment --out ../../generated-artifacts/homepage-report.json
pnpm --filter @workspace/portfolio run report:experiment --sql
```

The command uses the current `DATABASE_URL`; the normal workspace is **development**.
Do not interpret preview data as production results. The `--sql` form prints an
aggregate-only query that the owner can run in the **production** database pane.
To calculate the full report from production aggregates without copying visitor
rows, save an owner-only JSON file shaped `{ "experiment": "portfolio-home-2026-11",
"start": "<approved launch timestamp>", "rows": [...variant aggregates...],
"health": [...health aggregates...] }` and run
`node artifacts/portfolio/scripts/experiment-report.mjs --input <aggregate-file.json>`.
Alternatively use the exported `summarize(rows, health, {start, now})` function. Never copy production credentials
to source or paste them into chat. The assistant can also run this same read-only
aggregate query on request with the production database tools.

The report includes exposure totals, observed allocation, mature/pending visitors,
each unique component conversion rate, the combined rate, absolute and relative
differences, Wilson 95% intervals and conservative difference bounds. The allocation
test flags sample-ratio imbalance at p < .001. It also reports aggregate collector
health, duplicates/ineligible events, rate-limit events and collector requests
slower than 1.5 seconds. Missing telemetry,
collector/server errors, unusual allocation or performance regressions must be
investigated before interpreting a result.

### Decision plan fixed before launch

No verified baseline conversion rate is available. The planning assumption is
**20% combined engagement**, with a meaningful improvement to **25%** (5 percentage
points absolute, 25% relative), 5% two-sided alpha and 80% power. The conventional
two-proportion approximation is about 1,094 mature browsers per arm; round the
target to **1,100 per arm**. The actual conservative interval may need more evidence.
This is an assumption, not an observed result or a promised detectable lift.

Use a fixed **28-day enrollment period**, satisfying the minimum two-week run and
covering four weekly cycles, followed by seven days of follow-up. The report will
not suggest an improvement before day 35, before both mature samples meet target,
or with a sample-ratio/collection warning. At that scheduled analysis, an interval
overlapping zero means **inconclusive**. Secondary components are descriptive;
do not select a winner by whichever metric happens to be favorable.
Do not repeatedly stop early, extend only after seeing a near-significant result,
or automatically promote a version. If traffic is too low, record inconclusive
and design a new experiment before collecting more. There are currently no real
experiment results and no winner.

## Storage, privacy and operational limits

PostgreSQL contains an experiment ID, random browser ID, assignment, first exposure
time and up to three outcome timestamps, plus aggregate daily operational counters.
It does not contain IPs, emails, user agents, full URLs, queries, link text, form
content or health information. The signed cookie expires at 30 days; records and
health aggregates expire at 90 days via startup and six-hour retention maintenance.
If the service is shut down, pruning resumes on the next startup. Platform access
logs are outside this custom collector's storage.

JSON requests are size-limited, origin-checked, signed and validated against a
closed event allowlist. Per-instance protection limits a visitor ticket to 30
requests/minute and total traffic to 1,200/minute. This is not a bot-proof identity
system: recognized crawlers are excluded, but sophisticated automation can mimic
human browsing. Rate limits reset on process restart and are not a substitute for
platform abuse protection.

No production-time schema mutation runs in build or startup. Development schema is
in the existing Drizzle package. Publishing applies its additive database changes.
Collector startup explicitly fails if enabled without its signing secret, launch
date or tables rather than silently claiming measurement works.

## Launch and rollback — explicit owner approval required

The actual publishing type was verified as **Static** during integration.
Static hosting cannot run allocation, persistence, automatic workshop expiry or
server redirects. Local source settings alone do not change this.

Before launch:

1. Review A and B, content changes and the browser/test evidence.
2. Select **Autoscale** in Publishing and confirm the existing portfolio Node
   build/run configuration. Keep `deployment.publicDir` compatibility in `.replit`
   until the old publishing form is switched; do not force Static or delete it.
3. Use the Publish database diff to apply the two additive experiment tables.
   Do not overwrite production data with preview/test records.
4. Confirm `SESSION_SECRET` and the managed production database are available.
5. Approve the experiment launch, choose an ISO UTC launch timestamp, and set:

```text
HOME_EXPERIMENT_ENABLED=1
HOME_V1_SHARE=50
HOME_EXPERIMENT_START=<approved ISO UTC launch timestamp>
```

6. Publish by the owner's action. Verify the actual deployment reports Autoscale,
   canonical raw HTML renders both assignments for fresh eligible browsers,
   automatically assigned cookies stay sticky, a human QA record can be erased,
   aggregate collection is healthy, résumé PDFs work, and legacy/meditation
   redirects preserve campaign parameters. Leave apex DNS work to its own task.

Until approval, collection defaults **off** and normal visitors get A. The Static
fallback snapshot also retains A; it is not capable of running an experiment. To stop
collection and serve A: set `HOME_EXPERIMENT_ENABLED=0` and republish. To serve
everyone a chosen home without measurement: `HOME_FORCE_VARIANT=v1` or `v2`.
`HOME_V1_SHARE=100` or `0` also forces A/B and disables enrollment in this comparison.
No version is deleted. To reset after material content or measurement changes,
use a new versioned experiment ID and reapprove a new decision plan; never reuse
the old cohort and mix revisions. Secret rotation invalidates all old cookies.
