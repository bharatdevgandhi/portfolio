# Custom analytics events

Uses Replit's injected Umami tracker through the shared safe wrapper. No tracker
script, website ID, API key or environment-variable configuration is added by
the application. Enable analytics in Publishing settings and republish to collect.

## Additional events

| Event | Meaning | Properties |
| --- | --- | --- |
| `meditation_page_clicked` | Internal link opens the meditation page | `location` |
| `meditation_resource_clicked` | Official programme or research link clicked | `resource`, `destination`, `location` |
| `case_study_cta_clicked` | Case-study story/project button clicked | `action`, `destination`, `location` |
| `education_clicked` | Gallery education entry clicked | `destination`, `location` |

Gallery cards use their explicit group to distinguish `project_clicked` from
`work_clicked`. Gallery writing links emit `writing_article_clicked`, not a work
click. Each classified anchor emits one custom link event, not a second generic
external-link event. Case-study actions are `read_story` or `view_project`;
meditation resources are `programme` or `research`.

Existing contact, résumé, workshop registration/enquiry, section navigation,
social, external-link, gallery-filter and writing-load-more tracking is retained.
These measure interaction intent, not successful registration, delivered email
or completed download.

Destination properties contain hostname and path only, never query parameters,
fragments, mailto addresses or free-form user input. Tracking failures, rejected
promises and absent trackers must not interrupt navigation. Tests:
`pnpm --filter @workspace/portfolio run test:analytics`.

Custom Umami events remain independent of the automatically assigned first-party homepage
experiment. Do not use them as its exposure denominator, sum them to estimate
unique conversion, or interpret QA clicks as live experiment results.

## Engagement depth and click placement

| Event | Meaning | Key properties |
| --- | --- | --- |
| `resume_download_clicked` | Résumé link activated, including middle-click | `location` |
| `contact_clicked` | Contact email link activated | `method`, `location` |
| `social_link_clicked` | LinkedIn or another recognised social link activated | `platform`, `location`, `destination` |
| `active_time_milestone` | Reached 15, 30, 60, 120 or 300 active seconds | `threshold_seconds` |
| `scroll_depth` | Reached 25%, 50%, 75%, 90% or 100% viewed document depth after scrolling | `depth_percent` |
| `section_engaged` | Named section visible for five cumulative active seconds | `section`, `threshold_seconds` |
| `engagement_summary` | Best-effort final visit totals | `active_seconds`, `scroll_percent`, `sections_engaged` |
| `web_vital` | Supported document-level field performance sample | `metric`, `value`, `unit`, `rating`, `scope` |

Link and engagement events carry `page`, `page_design` (`editorial` or `gallery`),
`active_seconds` and `scroll_percent`. For LinkedIn, filter
`social_link_clicked` by **`platform=linkedin`**; both `linkedin.com` and
`www.linkedin.com` are recognised. Use `location` (hero, navigation, footer or
the named section) to compare click hotspots. These are aggregate **page-area
click counts**, not a pixel heatmap, cursor recorder or session replay.
Repeated intentional clicks remain separate clicks; do not present their sum
as unique people or completed conversions.

Active time is an approximation: count only visible, focused intervals, stop
after 30 seconds without a key, touch, wheel, scroll or pointer-down action,
and resume on further activity. Throttled clock gaps count at most one second.
No pressed keys, touch coordinates, mouse paths or form contents are recorded.
This cannot establish whether a person actually read or understood the page.
Named sections are observed inside the central 80% of the viewport.

Each time, depth and section milestone fires once per page visit. Scroll depth
uses the furthest viewed viewport bottom relative to the document's current
height; it is a viewing proxy, not proof of reading every card. Filtering the
gallery changes layout/height. Loading a short, non-scrollable page does not fire
a 100% scroll event. SPA navigation and back/forward-cache restoration start a
new visit; event listeners/timers are cleaned up rather than duplicated.

Summaries fire on page exit or SPA route change after at least one active second.
Exit events are best-effort and can be lost when a browser is killed; hidden tabs
do not finalize the visit. Milestones help measure engagement before exit.
Do not derive a precise all-visitor average or bounce rate only from summaries:
sub-second visits and lost exit requests are not represented.

`web_vital` uses the official `web-vitals` library: LCP, INP and TTFB are
milliseconds; CLS is a unitless score. At most the first supported sample for
each metric per document is sent, with the initial document's page/design
(not a later SPA route). Some metrics finalize when a tab is hidden.
No interaction means INP may be unavailable; unsupported metrics are omitted,
not recorded as zero. These are field samples, not a Lighthouse score.
Real search impressions, positions, indexing and search-result click-through
rates require Search Console/Bing Webmaster data; click/time tracking cannot
measure them or establish SEO causation.

Custom tracking respects DNT/GPC, excludes `?home=...`, `/earlier` and the temporary
QA exclusion cookie. Without a tracker, collection is a safe no-op; early events
are not replayed when the tracker loads later. All tracking is best-effort and
adds no identifiers, storage, external recording service or database tables.
