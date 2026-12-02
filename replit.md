# Workspace

## Overview

pnpm workspace monorepo using TypeScript. Personal portfolio website for Bharat Gandhi — a PM, strategist, and angel investor. Each package manages its own dependencies.

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM (homepage experiment, consented pseudonymous measurements only)
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (CJS bundle)
- **Frontend**: React + Vite + Tailwind CSS + Framer Motion
- **Fonts**: EB Garamond (serif body), Space Mono / Departure Mono (monospace display)
- **Colors**: #FBFBFB background, #103DFF blue primary, #F2A33B amber accent

## Structure

```text
artifacts-monorepo/
├── artifacts/
│   ├── api-server/         # Express API server (Substack RSS cron + health)
│   └── portfolio/          # React + Vite portfolio frontend (single-page + /cornell)
├── lib/
│   ├── api-spec/           # OpenAPI spec + Orval codegen config
│   ├── api-client-react/   # Generated React Query hooks
│   ├── api-zod/            # Generated Zod schemas from OpenAPI
│   └── db/                 # Drizzle ORM schema + DB connection
├── scripts/
├── pnpm-workspace.yaml
├── tsconfig.base.json
├── tsconfig.json
└── package.json
```

## Portfolio Features

### Frontend (`artifacts/portfolio`)
- Single-page scroll with sections: Hero, About, Work, Writing, Projects, Education, Contact
- Hero with animated SVG circuit-trace and staggered text reveal
- Scroll-triggered Framer Motion animations on all sections
- Writing section serves a bundled snapshot of Substack and Medium articles; no browser RSS proxy is used.
- The portfolio build refreshes both feeds directly, preserving each source's last successful articles if a refresh fails. Refresh preview data manually with `pnpm --filter @workspace/portfolio run refresh:writing`; published content updates on republish.
- A/v1 editorial homepage and B/v2 reviewed gallery homepage; shared `/work/*` details.
- Legacy `/cornell`, `/audible`, `/rategain`, `/fubo` redirect to shared details with campaign parameters preserved.
- Homepage experiment defaults off for production; owner approval and Autoscale publishing are required to activate it.
- Mobile responsive, editorial typography
- Uses wouter for routing, @tanstack/react-query for data fetching

### Backend (`artifacts/api-server`)
- `GET /api/writing` — returns cached Substack RSS articles as JSON
- Cron job (node-cron) refreshes Substack feed every 4 hours
- Initial fetch on server startup
- In-memory cache (no database needed)

## TypeScript & Composite Projects

Every package extends `tsconfig.base.json` which sets `composite: true`. The root `tsconfig.json` lists all packages as project references. This means:

- **Always typecheck from the root** — run `pnpm run typecheck`
- **`emitDeclarationOnly`** — we only emit `.d.ts` files during typecheck
- **Project references** — when package A depends on package B, A's `tsconfig.json` must list B in its `references` array

## Root Scripts

- `pnpm run build` — runs `typecheck` first, then recursively runs `build` in all packages
- `pnpm run typecheck` — runs `tsc --build --emitDeclarationOnly` using project references

## Packages

### `artifacts/api-server` (`@workspace/api-server`)

Express 5 API server with routes:
- `GET /api/healthz` — health check
- `GET /api/writing` — Substack RSS feed (cached, auto-refreshed via cron)
- Entry: `src/index.ts` — reads PORT, starts Express, initializes cron job
- Routes: `src/routes/writing.ts` — Substack RSS fetching and caching

### `artifacts/portfolio` (`@workspace/portfolio`)

React + Vite portfolio frontend. Key files:
- `src/pages/home/` — Hero, About, Work, Writing, Projects, Education, Contact sections
- `src/v2/` — Reviewed gallery home, shared details, content, lightweight client and licensed font
- `src/components/layout/` — Navbar, Footer
- `src/components/ui/` — AnimatedText, Tag, SectionHeading
- `src/hooks/use-writing.ts` — exposes the local writing snapshot for pagination
- `src/index.css` — Design tokens and Tailwind theme

### `lib/api-spec` (`@workspace/api-spec`)

OpenAPI 3.1 spec with endpoints for health, writing and the first-party homepage collector. The collector is served by the portfolio Node process at `/__experiment/events`, not the Express `/api` service. Run codegen: `pnpm --filter @workspace/api-spec run codegen`

### `lib/db` (`@workspace/db`)

Database layer and additive homepage experiment schema. No runtime/build production DDL; Publishing applies development schema changes.

### `scripts` (`@workspace/scripts`)

Utility scripts package.

## Deployment

### Server-Hosted Deployment Configuration

The portfolio publishing configuration runs a **Node production server**, with current-time HTML and structured data for workshop expiry. The per-artifact configuration is authoritative; do not restore static hosting or point publishing at build snapshots.

- **Build command**: `pnpm --filter @workspace/portfolio run build`
- **Production run**: `node artifacts/portfolio/server/index.mjs`
- **Startup probe**: `/healthz`

The root `.replit` retains `deployment.publicDir = "artifacts/portfolio/dist/public"` for compatibility with the existing Static publishing form. Do not remove it while that form is active: publishing rejects an empty public directory before starting a build. This field does not force Static hosting; select Autoscale in Publishing to activate the server-hosted configuration.

The build creates browser assets, prerendered validation snapshots, an empty-root client template and an SSR bundle. The production server renders public routes for each request, returns uncached HTML, and serves files from `dist/public`. It binds to `0.0.0.0` on `PORT`. Writing feeds refresh only during builds, with last-successful data preserved on publisher failures.

### Homepage experiment review

Full baseline, consent, measurement, fixed analysis plan, reporting and rollback instructions: `artifacts/portfolio/docs/homepage-experiment.md`.

- Review A at `/?home=v1`, B at `/?home=v2`; `/earlier` is a noindex editorial preview.
- The current development setting `HOME_PREVIEW_SSR=1` runs built production-like HTML and real collection in the **test-only** namespace `test:portfolio-home-preview`. Build after frontend edits and restart the managed portfolio workflow. Set this development variable to `0` for the normal Vite/HMR editor.
- Production entrypoint never enables preview/test mode. Production collection is off unless explicitly enabled with a launch timestamp; 50/50 is only a prepared target, not a live result.
- `pnpm --filter @workspace/portfolio run report:experiment` reports the production experiment ID from the current database only. Normal workspace DB is development. Test/QA identifiers are excluded.

### Publishing to bharatdevgandhi.com

Follow these steps to deploy and set up the custom domain:

1. **Configure publishing**: Use the process-based production build/run configuration in the portfolio's artifact metadata, not a static public-directory deployment. The old live static deployment is unchanged until the user publishes.

2. **Publish the site**: Click the **Publish** button in the Replit UI (top right of the editor). This will build the portfolio and make it live on a `.replit.app` domain.

3. **Add custom domain**: After publishing, go to the deployment dashboard and navigate to the **Custom Domains** section. Add `bharatdevgandhi.com` as a custom domain.

4. **Set DNS records at your domain registrar**: Replit will show you the exact DNS records to configure. Typically you need:
   - **For the apex domain (`bharatdevgandhi.com`)**: Add an A record or ALIAS record pointing to the IP address or hostname Replit provides.
   - **For `www.bharatdevgandhi.com`**: Add a CNAME record pointing to the value Replit provides (usually your `.replit.app` domain).

5. **Wait for DNS propagation**: DNS changes can take up to 48 hours to propagate, though they usually complete within a few minutes to a few hours. Replit will automatically provision an SSL certificate once DNS is verified.
