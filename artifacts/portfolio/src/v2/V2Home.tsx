import type React from "react";
import writing from "@/data/writing.json";
import resumeUrl from "@assets/Bharat_Gandhi_Resume_sep26_1792770271972.pdf?url";
import { person, links, socials, orgs, orgRow, entries, places, education } from "./content";
import type { Entry, Picture, Article, Cover } from "./content";
import "./v2.css";

// The gallery pages are server-rendered and are not hydrated: everything works
// from the HTML and CSS alone. The few things that need script (analytics,
// selecting "For recruiters" from a link) live in client.ts and find their
// targets through data attributes, so nothing here uses hooks or handlers.

const articles = (writing.articles as Article[]).slice(0, 5);
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthYear = (iso: string) => `${months[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
export const external = { target: "_blank", rel: "noreferrer" } as const;
export const entryHref = (entry: Entry) => entry.page ?? `/work/${entry.id}`;

/**
 * Marks an intentional move to a work card for the first-party comparison.
 * The collector injected by the server reads these; nothing here records.
 */
export const exploreAttrs = (entry: Entry) =>
  entry.group === "work" || entry.group === "project"
    ? {
        "data-experiment-action": "explore",
        "data-experiment-destination": entryHref(entry).replace(/^\//, ""),
        "data-analytics-group": entry.group,
      }
    : { "data-experiment-action": "none", "data-analytics-group": entry.group };
/** Links inside the gallery that are not a work card (essays, profiles). */
export const notExplore = { "data-experiment-action": "none" } as const;

export const kindLabel: Record<Entry["group"], string> = {
  work: "Work",
  project: "Project",
  education: "Education",
  teaching: "Teaching",
};

/** Which gallery entry an organisation's logo leads to. */
const orgEntry: Record<string, string> = {
  district: "district",
  sketch: "canvasx",
  audible: "audible",
  amazon: "audible",
  rategain: "rategain",
  cornelltech: "cornell-tech",
  manipal: "manipal",
  fubo: "fubo",
};

export function ResumeLink({ location, className }: { location: string; className?: string }) {
  return (
    <a
      className={className}
      href={resumeUrl}
      download="Bharat_Gandhi_Resume.pdf"
      data-resume={location}
      data-experiment-action="resume"
      data-experiment-destination="resume-pdf"
    >
      Download résumé
    </a>
  );
}

/** The rising line from the original hero. A motif, not a chart: no labels. */
export function Undercurrent() {
  return (
    <div className="v2-current" aria-hidden="true">
      <svg viewBox="0 0 1200 600" preserveAspectRatio="none">
        <path
          pathLength={1}
          d="M 0 500 C 150 500, 350 498, 550 495 C 700 492, 800 485, 870 460 C 920 440, 960 390, 1000 300 C 1030 220, 1060 120, 1080 30"
        />
      </svg>
      <span className="v2-current__end" />
    </div>
  );
}

export function Header() {
  return (
    <header className="v2-head">
      <div className="v2-wrap v2-head__row">
        <a className="v2-head__home" href="/">
          Home
        </a>
        <nav className="v2-head__nav" aria-label="Sections">
          <a href="#work">Work</a>
          <a href="#places">Places</a>
          <a href="#writing">Writing</a>
        </nav>
        <a className="v2-btn" href="#recruiters" data-show-recruiters>
          Recruiters
        </a>
      </div>
    </header>
  );
}

export function Frame({
  picture,
  sizes,
  eager,
  motionFrom,
}: {
  picture: Picture;
  sizes: string;
  eager?: boolean;
  /** Only load the moving version at this width and up, to keep phones fast. */
  motionFrom?: string;
}) {
  const small = picture.src.replace(/\.jpg$/, "-sm.jpg");
  return (
    <span className="v2-frame">
      <img
        src={picture.src}
        srcSet={picture.single ? undefined : `${small} ${Math.round(picture.width / 2)}w, ${picture.src} ${picture.width}w`}
        sizes={picture.single ? undefined : sizes}
        alt={picture.alt}
        width={picture.width}
        height={picture.height}
        loading={eager ? "eager" : "lazy"}
        fetchPriority={eager && !picture.single ? "high" : "auto"}
        decoding="async"
      />
      {picture.video && (
        <video autoPlay muted loop playsInline preload="none" aria-hidden="true" tabIndex={-1}>
          <source src={picture.video.webm} type="video/webm" media={motionFrom} />
          <source src={picture.video.mp4} type="video/mp4" media={motionFrom} />
        </video>
      )}
    </span>
  );
}

export function CoverArt({
  cover,
  sizes,
  eager,
  motionFrom,
}: {
  cover: Cover;
  sizes: string;
  eager?: boolean;
  motionFrom?: string;
}) {
  if (cover.kind === "picture") {
    return (
      <span className="v2-cover" style={{ aspectRatio: cover.ratio }}>
        <Frame picture={cover.picture} sizes={sizes} eager={eager} motionFrom={motionFrom} />
      </span>
    );
  }
  if (cover.kind === "logo") {
    const org = orgs[cover.org];
    return (
      <span className={`v2-cover v2-cover--plate v2-cover--${cover.tone}`}>
        <img src={`/media/logos/${org.logo}`} alt={`${org.name} logo`} loading="lazy" decoding="async" />
      </span>
    );
  }
  return (
    <span className={`v2-cover v2-cover--plate v2-cover--${cover.tone}`}>
      <span className="v2-cover__word">{cover.line}</span>
    </span>
  );
}

export function Tags({ entry, limit }: { entry: Entry; limit?: number }) {
  const tags = [kindLabel[entry.group], ...entry.tags.filter((tag) => tag !== kindLabel[entry.group])];
  return (
    <ul className="v2-tags" aria-label="Tags">
      {(limit ? tags.slice(0, limit) : tags).map((tag, index) => (
        <li key={tag} className={index === 0 ? "v2-tags__kind" : undefined}>
          {tag}
        </li>
      ))}
    </ul>
  );
}

function Badge({ org }: { org: string }) {
  return (
    <span className="v2-badge">
      <img src={`/media/logos/${orgs[org].logo}`} alt={`${orgs[org].name} logo`} loading="lazy" decoding="async" />
    </span>
  );
}

function Tile({ entry, eager }: { entry: Entry; eager?: boolean }) {
  return (
    <a className="v2-tile" data-group={entry.group} href={entryHref(entry)} {...exploreAttrs(entry)}>
      <span className="v2-tile__art">
        <CoverArt cover={entry.cover} sizes="(min-width: 900px) 380px, 50vw" eager={eager} />
        {entry.badge && <Badge org={entry.badge} />}
      </span>
      <span className="v2-tile__text">
        <strong>{entry.title}</strong>
        <span>{entry.intro}</span>
        <Tags entry={entry} limit={3} />
      </span>
    </a>
  );
}

const filters = [
  { id: "all", label: "Everything" },
  { id: "work", label: "Work" },
  { id: "project", label: "Projects" },
  { id: "education", label: "Education" },
  { id: "writing", label: "Writing" },
  { id: "teaching", label: "Beyond work" },
  { id: "recruiters", label: "For recruiters" },
];

/** Shown only when "For recruiters" is selected. */
function RecruiterCards() {
  const workOrgs = ["district", "sketch", "audible", "amazon", "rategain"];
  const logo = (id: string, width: number) => (
    <img
      src={`/media/logos/${orgs[id].logo}`}
      alt={`${orgs[id].name} logo`}
      style={{ "--w": `${width}px` } as React.CSSProperties}
      loading="lazy"
    />
  );
  return (
    <>
      <div className="v2-tile v2-note v2-note--lead" data-group="recruiters">
        <h3>For recruiters</h3>
        <p>
          Platform Product Manager at District by Zomato, working on search, discovery, personalization and AI-native
          products. The résumé has the full record.
        </p>
        <a
          className="v2-note__mail"
          href={`mailto:${person.email}`}
          data-experiment-action="contact"
          data-experiment-destination="email"
        >
          {person.email}
        </a>
        <div className="v2-note__actions">
          <a
            className="v2-btn v2-btn--solid"
            href={`mailto:${person.email}`}
            data-experiment-action="contact"
            data-experiment-destination="email"
          >
            Email me
          </a>
          <a className="v2-btn" href={links.linkedin} {...external} {...notExplore}>
            LinkedIn
          </a>
          <ResumeLink location="recruiters" className="v2-btn" />
        </div>
      </div>
      <div className="v2-tile v2-note" data-group="recruiters">
        <h3>Where I have worked</h3>
        <ul className="v2-note__logos">
          {workOrgs.map((id) => (
            <li key={id}>
              {logo(id, orgs[id].width)}
              {orgs[id].label && <span>{orgs[id].label}</span>}
            </li>
          ))}
        </ul>
        <p>Product manager since {person.since}, across consumer apps, B2B SaaS and applied-AI startups.</p>
      </div>
      <div className="v2-tile v2-note" data-group="recruiters">
        <h3>Where I studied</h3>
        <ul className="v2-note__schools">
          <li>
            {logo("cornelltech", 150)}
            <span>
              {education[0].degree}, {education[0].year}
            </span>
          </li>
          <li>
            {logo("manipal", 180)}
            <span>
              {education[1].degree}, {education[1].year}
            </span>
          </li>
        </ul>
      </div>
      <div className="v2-tile v2-note" data-group="recruiters">
        <h3>Beyond the day job</h3>
        <p>Speaking engagements on AI and product building, and helping startups with growth, go-to-market and product craft.</p>
      </div>
    </>
  );
}

function Gallery() {
  return (
    <section className="v2-section v2-gallery" id="work" aria-labelledby="work-title">
      <div className="v2-wrap">
        <div className="v2-section__head">
          <h2 id="work-title">Work</h2>
          <form className="v2-filter" id="recruiters" aria-label="Show">
            {filters.map((filter, index) => (
              <label key={filter.id}>
                <input type="radio" name="group" value={filter.id} id={`group-${filter.id}`} defaultChecked={index === 0} />
                <span>{filter.label}</span>
              </label>
            ))}
          </form>
          <p className="v2-sr" id="gallery-status" role="status" aria-live="polite" />
        </div>
        {/* Work leads, in a row of its own, so the portfolio always opens on it. */}
        <div className="v2-lead">
          {entries
            .filter((entry) => entry.group === "work")
            .map((entry) => (
              <Tile key={entry.id} entry={entry} eager />
            ))}
        </div>
        <div className="v2-tiles">
          <RecruiterCards />
          {entries
            .filter((entry) => entry.group !== "work")
            .map((entry) => (
              <Tile key={entry.id} entry={entry} />
            ))}
          {articles.slice(0, 4).map((article) => (
            <a
              key={article.url}
              className="v2-tile v2-essay"
              data-group="writing"
              href={article.url}
              data-article
              {...external}
              {...notExplore}
            >
              <span className="v2-essay__date">{monthYear(article.date)}</span>
              <strong>{article.title}</strong>
              {article.excerpt && <span className="v2-essay__excerpt">{article.excerpt}</span>}
              <ul className="v2-tags" aria-label="Tags">
                <li className="v2-tags__kind">Essay</li>
                <li>{article.source === "medium" ? "Medium" : "Substack"}</li>
              </ul>
            </a>
          ))}
          <figure className="v2-tile v2-tile--still" data-group="me">
            <span className="v2-cover" style={{ aspectRatio: "3 / 4" }}>
              <Frame
                picture={{ src: person.portrait.src, alt: person.portrait.alt, caption: "", width: 800, height: 1067 }}
                sizes="(min-width: 900px) 380px, 50vw"
              />
            </span>
            <figcaption className="v2-tile__text">
              <strong>{person.name}</strong>
            </figcaption>
          </figure>
        </div>
      </div>
    </section>
  );
}

/** One line of logos that drifts sideways. The list is repeated so it loops. */
function Marquee() {
  const row = (hidden: boolean) => (
    <ul aria-hidden={hidden || undefined}>
      {orgRow.map((id) => (
        <li key={id}>
          <a
            href={`/work/${orgEntry[id]}`}
            aria-label={orgs[id].name}
            tabIndex={hidden ? -1 : undefined}
            {...exploreAttrs(entries.find((entry) => entry.id === orgEntry[id])!)}
          >
            <img
              src={`/media/logos/${orgs[id].logo}`}
              alt={hidden ? "" : `${orgs[id].name} logo`}
              style={{ "--w": `${orgs[id].width}px` } as React.CSSProperties}
              decoding="async"
            />
            {orgs[id].label && <span>{orgs[id].label}</span>}
          </a>
        </li>
      ))}
    </ul>
  );
  return (
    <section className="v2-orgs" aria-label="Organisations">
      <div className="v2-orgs__track">
        {row(false)}
        {row(true)}
      </div>
    </section>
  );
}

function Places() {
  return (
    <section className="v2-section v2-section--slim" id="places" aria-labelledby="places-title">
      <div className="v2-wrap v2-places">
        <h2 id="places-title">Places</h2>
        <ul>
          {places.map((place) => (
            <li key={place.id}>
              <span className="v2-cover">
                <Frame picture={place.picture} sizes="96px" eager />
              </span>
              <span>{place.name}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Writing() {
  return (
    <section className="v2-section" id="writing" aria-labelledby="writing-title">
      <div className="v2-wrap">
        <div className="v2-section__head">
          <h2 id="writing-title">Writing</h2>
          <p>
            More on <a href={links.substack} {...external}>Substack</a> and{" "}
            <a href={links.medium} {...external}>Medium</a>.
          </p>
        </div>
        <ol className="v2-reading">
          {articles.map((article) => (
            <li key={article.url}>
              <a href={article.url} data-article {...external}>
                <span className="v2-reading__title">{article.title}</span>
                <span className="v2-reading__date">{monthYear(article.date)}</span>
              </a>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function Footer() {
  return (
    <footer className="v2-foot">
      <div className="v2-wrap v2-foot__row">
        <span>© 2026 Bharat Gandhi</span>
        <ul>
          {socials.map((social) => (
            <li key={social.label}>
              <a href={social.href} {...external}>
                {social.label}
              </a>
            </li>
          ))}
          <li>
            <a href="/credits.txt">Credits</a>
          </li>
        </ul>
      </div>
    </footer>
  );
}

export default function V2Home() {
  return (
    <div className="v2">
      <Header />
      <main>
        <section className="v2-hero" id="top">
          <Undercurrent />
          <div className="v2-wrap">
            <h1 className="v2-hero__intro">{person.intro}</h1>
            <ul className="v2-hero__links">
              {socials.map((social) => (
                <li key={social.label}>
                  <a href={social.href} {...external}>
                    {social.label}
                  </a>
                </li>
              ))}
              <li>
                <ResumeLink location="hero" />
              </li>
            </ul>
          </div>
        </section>
        <Marquee />
        <Gallery />
        <Places />
        <Writing />
      </main>
      <Footer />
    </div>
  );
}
