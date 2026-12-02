# Homepage integration verification

Verified 14 November 2026 in the workspace. These are **local/preview results**,
not production experiment observations, a measured uplift, or a Lighthouse claim.

## Automated checks

- Workspace `pnpm run typecheck`: passed, including shared libraries, API,
  portfolio, scripts and component sandbox.
- Writing tests: 6 passed. Direct publish-time feeds retained.
- Meditation tests: 6 passed, including existing November 16–19, 2026,
  18:45–20:45 IST data, exact expiry and registration intent analytics.
- SEO asset tests: 3 passed.
- Imported/updated content checks: 14 passed. These compare numerical paraphrases
  to the supplied content; they are not independent credential verification.
- Rendered homepage parity checks: 8 passed. A retains editorial text and
  original hrefs; B uses the reviewed gallery. Shared details are identical
  across assignments, both homes share canonical metadata, and unverified
  recruiting/visa/store-link claims are absent.
- Production server checks: 3 passed, covering legacy/apex redirects, campaign
  parameters, original PDF bytes/MIME, current-time workshop expiry, aliases,
  unknown routes and unsafe requests.
- First-party collector/client tests: 7 passed. Includes 10,000 deterministic
  allocation draws; signing, version/expiry checks; real PostgreSQL uniqueness;
  combined-not-summed outcomes; exact seven-day boundary; consent/cookies/origin/
  crawler/DNT/GPC/QA exclusions; rate limits; report uncertainty; active gallery
  filter/education exclusions; missing Umami and offline retry order.
- Production build and non-JavaScript crawler HTML checks passed for all 11
  current public routes, their JSON-LD, canonical links, sitemap, social tags
  and linked resources. Static fallback remains A; Node chooses per request.

The build still reports the existing tooltip source-map warning and a large
editorial-app bundle warning. Neither is a failing check. Gallery HTML loads
its own small client rather than hydrating the editorial app.

## Browser pass

One browser pass used the built Node renderer, normal Chrome/Safari user agents
and the isolated `test:portfolio-home-preview` database namespace.

- Desktop and 390px mobile QA A/B rendered distinct designs without page overflow.
- Gallery filters and recruiter shortcut worked; no experiment events in QA.
- Gallery CSS project filtering worked with script requests blocked; all five
  Places images loaded. A full JavaScript-disabled browser context hung, so the
  script-blocked result is the actual evidence, not a stronger unsupported claim.
- Original résumé PDF returned 200, `application/pdf` and `%PDF-1.7`.
- Meditation returned 200; unknown routes 404; legacy Audible URL redirected
  with its query intact.
- Fresh normal contexts sampled both assignments. Consent enrolled one row per
  browser; reload retained the same variant and exposure timestamp without
  hydration warnings.
- Real résumé, contact and project clicks filled all three timestamps in that
  same row for both A and B. Retries and reload did not overwrite them.
  Mail handlers opened but no email was sent.
- Direct detail entry had no ticket, cookie, consent prompt or exposure. QA
  exclusion persisted into subsequent navigation.
- Cookie-blocked enrollment did not record an exposure and showed a useful
  message. Mobile consent buttons were keyboard reachable with visible focus.
- Withdrawal removed the visitor record and cleared consent/cookie state.
- All test visitor rows were erased; no production-ID rows were created.

The browser did not test active gallery filtering in a consented B context:
the fresh context for that particular check sampled A. The focused client unit
test now checks active radio/education exclusions and intentional outcomes.
No second browser run was launched for that gap or minor fixes.

## Small findings and fixes

- The fixed privacy control could overlap article text. It now appears in the
  page footer in normal flow; the consent banner remains accessible.
- An intermittent favicon 404 was observed; no favicon existed previously.
  This is cosmetic and is not being presented as a broken page or experiment.
- The preview proxy may rewrite cookie attributes for iframe compatibility.
  Source production cookies specify Secure, HttpOnly and SameSite=Lax; verify
  actual canonical-domain headers after an owner-approved Autoscale publish.

## Not performed

No upstream merge, GitHub push, live publish, DNS change or real experiment
launch occurred. Publishing metadata still reports Static. Approval, Autoscale,
production schema application and canonical-domain post-publish checks remain
launch gates. There is no result or winner to announce.
