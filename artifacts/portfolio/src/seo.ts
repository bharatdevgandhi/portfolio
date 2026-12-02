import writing from "@/data/writing.json";
import { getWorkshopStatus, meditationFaqs, upcomingMeditationWorkshops } from "@/data/meditation";
import { entries, orgs } from "@/v2/content";

export const siteOrigin = "https://www.bharatdevgandhi.com";
export const personId = `${siteOrigin}/#person`;
export const siteId = `${siteOrigin}/#website`;
export const socialImage = `${siteOrigin}/opengraph.jpg`;

export type SeoPage = {
  path: string;
  title: string;
  description: string;
  canonical: string;
  ogType: "website" | "article";
  /** Served, but kept out of the index and the sitemap. */
  noindex?: boolean;
  structuredData: Record<string, unknown>[];
};

const person = {
  "@type": "Person",
  "@id": personId,
  name: "Bharat Gandhi",
  url: siteOrigin,
  jobTitle: "Platform Product Manager",
  description:
    "Bharat Gandhi is a product manager at District by Zomato. His work spans search, discovery, personalization, notifications and AI-native products. Previously, he worked at CanvasX AI, Audible/Amazon and RateGain.",
  sameAs: [
    "https://linkedin.com/in/bdgandhi",
    "https://x.com/bharaatobama",
    "https://bharatgandhi.substack.com",
    "https://bg445.medium.com/",
    "https://github.com/bharatgandhi",
    "https://www.instagram.com/betterbharaat",
  ],
  worksFor: {
    "@type": "Organization",
    name: "District by Zomato",
    parentOrganization: {
      "@type": "Organization",
      name: "Eternal Ltd.",
    },
  },
  alumniOf: [
    { "@type": "CollegeOrUniversity", name: "Cornell University" },
    { "@type": "CollegeOrUniversity", name: "Manipal University Jaipur" },
  ],
  hasOccupation: [
    {
      "@type": "Occupation",
      name: "Platform Product Manager",
      description:
        "District by Zomato (Eternal Ltd.), April 2026–present. Leads search, discovery, personalization, notifications and AI-native products.",
    },
    {
      "@type": "Occupation",
      name: "Head of Product & Growth (Advisory)",
      description:
        "CanvasX AI, January 2025–April 2026. Led product strategy, go-to-market, partnerships and forward deployment for agentic workflow products.",
    },
    {
      "@type": "Occupation",
      name: "Product Manager – Tech, Audible Originals & Content Systems",
      description:
        "Amazon / Audible, August 2021–December 2024. Owned content intelligence, monetization and production platforms.",
    },
    {
      "@type": "Occupation",
      name: "Product Manager",
      description:
        "RateGain, January 2018–June 2019. Owned travel-pricing data products and scraping infrastructure.",
    },
  ],
  knowsAbout: [
    "Product management",
    "Artificial intelligence",
    "Agentic workflows",
    "Search and discovery",
    "Machine learning",
    "Personalization",
    "Go-to-market strategy",
    "Content systems",
    "Breathwork and meditation",
  ],
};

const website = {
  "@type": "WebSite",
  "@id": siteId,
  name: "Bharat Gandhi",
  url: siteOrigin,
  inLanguage: "en",
  publisher: { "@id": personId },
};

function pageSchema(page: Omit<SeoPage, "structuredData">, mainEntity?: Record<string, unknown>) {
  return {
    "@type": "WebPage",
    "@id": `${page.canonical}#webpage`,
    url: page.canonical,
    name: page.title,
    description: page.description,
    isPartOf: { "@id": siteId },
    about: { "@id": personId },
    ...(mainEntity ? { mainEntity } : {}),
    inLanguage: "en",
  };
}

const writingList = {
  "@type": "ItemList",
  name: "Selected writing by Bharat Gandhi",
  itemListElement: writing.articles.map((article, index) => ({
    "@type": "ListItem",
    position: index + 1,
    item: {
      "@type": "Article",
      headline: article.title,
      url: article.url,
      author: { "@id": personId },
      publisher: {
        "@type": "Organization",
        name: article.source === "medium" ? "Medium" : "Substack",
      },
      ...(article.date ? { datePublished: article.date.slice(0, 10) } : {}),
    },
  })),
};

const pageDefinitions: Omit<SeoPage, "structuredData">[] = [
  {
    path: "/",
    title: "Bharat Gandhi — Product Manager, AI & Platform",
    description:
      "Bharat Gandhi is a Platform Product Manager at District by Zomato, building search, discovery, personalization and AI products. Explore his work, writing and meditation teaching.",
    canonical: `${siteOrigin}/`,
    ogType: "website",
  },
  {
    path: "/meditation",
    title: "Meditation & Breathwork with Bharat Gandhi",
    description:
      "Bharat Gandhi teaches breathwork and meditation for young adults. Learn about his teaching, the programs he teaches and workshop updates.",
    canonical: `${siteOrigin}/meditation`,
    ogType: "website",
  },
];

/** Cuts at a word boundary so titles and descriptions fit a search result. */
function clip(text: string, max: number) {
  if (text.length <= max) return text;
  return text.slice(0, text.lastIndexOf(" ", max)).replace(/[,.;:]$/, "");
}

// One page per gallery card at /work/<id>. The old addresses (/audible,
// /rategain, /cornell, /fubo) are permanent redirects on the server.
const cardEntries = entries.filter((entry) => !entry.page);

const workPages: Omit<SeoPage, "structuredData">[] = cardEntries.map((entry) => ({
  path: `/work/${entry.id}`,
  title: clip(`${entry.title}: ${entry.role}`, 44) + " | Bharat Gandhi",
  description: clip(`${entry.intro} ${entry.summary}`, 158),
  canonical: `${siteOrigin}/work/${entry.id}`,
  ogType: "article" as const,
}));

const worksByPath: Record<string, Record<string, unknown>> = Object.fromEntries(
  cardEntries.map((entry) => {
    const url = `${siteOrigin}/work/${entry.id}`;
    return [`/work/${entry.id}`, {
      "@type": "CreativeWork",
      "@id": `${url}#work`,
      name: `${entry.title}: ${entry.role}`,
      description: entry.summary,
      url,
      author: { "@id": personId },
      keywords: entry.tags.join(", "),
      ...(entry.startDate ? { temporalCoverage: `${entry.startDate}/${entry.endDate ?? ".."}` } : {}),
      ...(entry.orgs.length ? {
        about: entry.orgs.map((id) => ({ "@type": "Organization", name: orgs[id].name, url: orgs[id].url })),
      } : {}),
    }];
  }),
);

function getMeditationEvents(now: number) {
  return upcomingMeditationWorkshops.filter(
  (workshop) => getWorkshopStatus(workshop, now) !== "ended",
).map((workshop) => ({
  "@type": "Event",
  "@id": `${siteOrigin}/meditation#${workshop.id}`,
  name: workshop.title,
  description: `${workshop.date}, ${workshop.time} ${workshop.timezone}. Online workshop with Bharat Gandhi, in ${workshop.languages.join(" and ")}.`,
  url: `${siteOrigin}/meditation#${workshop.id}`,
  startDate: workshop.startDate,
  endDate: workshop.endDate,
  eventAttendanceMode: "https://schema.org/OnlineEventAttendanceMode",
  eventStatus: "https://schema.org/EventScheduled",
  location: {
    "@type": "VirtualLocation",
    url: workshop.sourceUrl,
  },
  eventSchedule: {
    "@type": "Schedule",
    startDate: workshop.startDate.slice(0, 10),
    endDate: workshop.endDate.slice(0, 10),
    startTime: workshop.startDate.slice(11, 19),
    endTime: workshop.endDate.slice(11, 19),
    repeatFrequency: "P1D",
    scheduleTimezone: "Asia/Kolkata",
  },
  inLanguage: workshop.languages.map((name) => name === "Hindi" ? "hi" : "en"),
  organizer: { "@type": "Organization", name: "The Art of Living", url: workshop.sourceUrl },
  performer: { "@id": personId },
  offers: {
    "@type": "Offer",
    url: workshop.registrationUrl,
    price: workshop.contribution,
    priceCurrency: workshop.currency,
    validThrough: workshop.endDate,
  },
}));
}

export function getSeoPages(now = Date.now()): SeoPage[] {
  const meditationEvents = getMeditationEvents(now);
  return [...pageDefinitions, ...workPages].map((page) => {
  const mainEntity =
    worksByPath[page.path] ??
    (page.path === "/meditation"
      ? {
          "@type": "Service",
          name: "Breathwork and meditation teaching",
          serviceType: "Breathwork and meditation instruction",
          description:
            "Bharat Gandhi teaches SKY Campus Happiness in the US, and YES!+ and the Happiness Program of Art of Living in India.",
          provider: { "@id": personId },
          areaServed: ["United States", "India"],
        }
      : { "@id": personId });

  const pageData = {
    ...pageSchema(page, mainEntity),
    ...(page.path === "/" ? { hasPart: writingList } : {}),
    ...(worksByPath[page.path] ? {
      breadcrumb: {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: `${siteOrigin}/` },
          { "@type": "ListItem", position: 2, name: page.title.replace(/ \| Bharat Gandhi$/, ""), item: page.canonical },
        ],
      },
    } : {}),
    ...(page.path === "/meditation" ? {
      hasPart: [
        ...meditationEvents.map((event) => ({ "@id": event["@id"] })),
        { "@id": `${siteOrigin}/meditation#participant-questions` },
      ],
    } : {}),
  };

  return {
    ...page,
    structuredData: [
      person,
      ...(page.path === "/" ? [website] : []),
      pageData,
      ...(worksByPath[page.path] ? [worksByPath[page.path]] : []),
      ...(page.path === "/meditation" ? [mainEntity] : []),
      ...(page.path === "/meditation" ? [
        ...meditationEvents,
        {
          "@type": "FAQPage",
          "@id": `${siteOrigin}/meditation#participant-questions`,
          mainEntity: meditationFaqs.map(({ question, answer }) => ({
            "@type": "Question",
            name: question,
            acceptedAnswer: { "@type": "Answer", text: answer },
          })),
        },
      ] : []),
    ],
  };
});
}

export const seoPages = getSeoPages();
