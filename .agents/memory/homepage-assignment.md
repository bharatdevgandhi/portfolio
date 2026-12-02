---
name: Homepage assignment preference
description: Owner's requirement that the homepage comparison run automatically without an entry prompt.
---

The owner said: “No user or visitor permission should be required for this test.”
They want a standard automatic A/B comparison, without the popup asking visitors
to test versions.

**Why:** The owner rejected the opt-in test prompt and asked for normal automatic
assignment instead.

**How to apply:** Do not reintroduce an experiment permission popup as a design
choice. Prefer random, sticky per-browser allocation rather than IP-based identity;
shared/changing IPs do not reliably identify people. Retain privacy-signal exclusions
and an unobtrusive opt-out. Do not interpret this product preference as a legal
determination that cookie consent is unnecessary in every jurisdiction.

Do not display a prominent “Homepage measurement is off” status to visitors.
Keep browser-specific measurement controls collapsed under footer privacy
settings, and make an opt-out reversible by that visitor.

**Why:** The owner found the visible disabled status confusing and reiterated
that measurement should be on by default.
