// Content schema: every editable part of the site.
// The admin builds its forms from this file, so adding a field here
// (and using it in a view) is all it takes to make something editable.
//
// Field types: text, textarea, markdown, image, file, url, email, number,
// boolean, color, select, list (repeatable items), group (nested object).

const EMPH = "Wrap words in *asterisks* to show them in italic.";
const STRONG = "Wrap words in **double asterisks** to highlight them in gold.";
const LINES = "One item per line.";

const seo = (page) => ({
  key: "seo", label: "Search & sharing", type: "group", collapsed: true,
  fields: [
    { key: "title", label: "Browser tab / Google title", type: "text", help: `Shown in the browser tab and search results for the ${page} page.` },
    { key: "description", label: "Description", type: "textarea", rows: 2, help: "One or two sentences for search results and link previews." },
  ],
});

const icons = ["layers", "play", "game", "bulb", "book", "users", "chart", "star", "pen", "target"];

export const sections = [
  /* ================= SITE ================= */
  {
    key: "settings", group: "Site", label: "Site settings", icon: "settings",
    description: "Logo, contact details, social links, navigation and footer: things shared by every page.",
    fields: [
      { key: "general", label: "General", type: "group", fields: [
        { key: "siteName", label: "Site name", type: "text" },
        { key: "logo", label: "Logo", type: "image", help: "Transparent PNG works best on the dark background." },
        { key: "shareImage", label: "Link preview image", type: "image", help: "Shown when the site is shared on social media." },
      ]},
      { key: "contact", label: "Contact details", type: "group", fields: [
        { key: "email", label: "Email", type: "email" },
        { key: "phone", label: "Phone", type: "text" },
        { key: "location", label: "Location", type: "text" },
      ]},
      { key: "socials", label: "Social links", type: "group", help: "Leave a link empty to hide that icon.", fields: [
        { key: "linkedin", label: "LinkedIn", type: "url" },
        { key: "x", label: "X (Twitter)", type: "url" },
        { key: "instagram", label: "Instagram", type: "url" },
        { key: "facebook", label: "Facebook", type: "url" },
      ]},
      { key: "nav", label: "Main menu", type: "list", itemLabel: "label", fields: [
        { key: "label", label: "Label", type: "text" },
        { key: "url", label: "Link", type: "text", help: "e.g. /about or https://…" },
      ]},
      { key: "navCta", label: "Menu button", type: "group", fields: [
        { key: "label", label: "Label", type: "text" },
        { key: "url", label: "Link", type: "text" },
      ]},
      { key: "ctaBand", label: "“Let's work together” banner", type: "group", help: "Appears near the bottom of the Work, About, Methodology, Blog and case-study pages.", fields: [
        { key: "eyebrow", label: "Small label", type: "text" },
        { key: "title", label: "Heading", type: "text", help: EMPH },
        { key: "text", label: "Text", type: "textarea", rows: 2 },
        { key: "primaryLabel", label: "Main button label", type: "text" },
        { key: "primaryUrl", label: "Main button link", type: "text" },
        { key: "secondaryLabel", label: "Second button label", type: "text" },
        { key: "secondaryUrl", label: "Second button link", type: "text" },
      ]},
      { key: "contactBlock", label: "Contact section & form", type: "group", help: "Used on the Home, Contact and Work with me pages.", fields: [
        { key: "eyebrow", label: "Small label", type: "text" },
        { key: "titleLine1", label: "Heading, line 1", type: "text" },
        { key: "titleLine2", label: "Heading, line 2 (italic)", type: "text" },
        { key: "text", label: "Intro text", type: "textarea", rows: 2 },
        { key: "formTitle", label: "Form title", type: "text" },
        { key: "buttonLabel", label: "Send button label", type: "text" },
        { key: "successMessage", label: "Message shown after sending", type: "text" },
      ]},
      { key: "footer", label: "Footer", type: "group", fields: [
        { key: "lead", label: "Footer headline", type: "textarea", rows: 2, help: `${EMPH} Line breaks are kept.` },
        { key: "wordmark", label: "Big name at the bottom", type: "text" },
        { key: "copyright", label: "Copyright line", type: "text", help: "{year} is replaced with the current year." },
        { key: "tagline", label: "Bottom-right text", type: "text" },
      ]},
    ],
  },

  /* ================= PAGES ================= */
  {
    key: "home", group: "Pages", label: "Home", icon: "home", url: "/",
    description: "Hero, logos, services, featured work, tools, stats and quote.",
    fields: [
      seo("Home"),
      { key: "ticker", label: "Scrolling ticker", type: "list", itemLabel: "text", fields: [
        { key: "text", label: "Text", type: "text" },
      ]},
      { key: "hero", label: "Hero", type: "group", fields: [
        { key: "hello", label: "Greeting", type: "text" },
        { key: "firstName", label: "First name", type: "text" },
        { key: "lastName", label: "Last name (italic)", type: "text" },
        { key: "role", label: "Role statement", type: "textarea", rows: 2, help: STRONG },
        { key: "tagline", label: "Tagline", type: "text" },
        { key: "welcome", label: "Welcome line", type: "text" },
        { key: "buttonLabel", label: "Button label", type: "text" },
        { key: "buttonUrl", label: "Button link", type: "text" },
        { key: "portrait", label: "Portrait", type: "image", help: "A cut-out photo with a transparent background looks best." },
        { key: "badgeNumber", label: "Badge number", type: "text" },
        { key: "badgeText", label: "Badge text", type: "text" },
      ]},
      { key: "orgs", label: "Organisations", type: "group", fields: [
        { key: "title", label: "Heading", type: "text", help: EMPH },
        { key: "logos", label: "Logos", type: "list", itemLabel: "name", fields: [
          { key: "name", label: "Organisation name", type: "text" },
          { key: "image", label: "Logo", type: "image" },
          { key: "darken", label: "Darken logo", type: "boolean", help: "Turn on for very light logos that are hard to see on the white tile." },
        ]},
      ]},
      { key: "services", label: "What I do best", type: "group", fields: [
        { key: "eyebrow", label: "Small label", type: "text" },
        { key: "title", label: "Heading", type: "text", help: EMPH },
        { key: "items", label: "Services", type: "list", itemLabel: "title", fields: [
          { key: "icon", label: "Icon", type: "select", options: icons },
          { key: "title", label: "Title", type: "text" },
          { key: "text", label: "Description", type: "textarea", rows: 3 },
        ]},
      ]},
      { key: "work", label: "Featured work", type: "group", help: "Projects marked “Show on home page” (under Projects) appear here.", fields: [
        { key: "eyebrow", label: "Small label", type: "text" },
        { key: "title", label: "Heading", type: "text", help: EMPH },
        { key: "linkLabel", label: "Top link label", type: "text" },
        { key: "moreLabel", label: "Bottom button label", type: "text" },
      ]},
      { key: "tools", label: "Tools", type: "group", fields: [
        { key: "eyebrow", label: "Small label", type: "text" },
        { key: "title", label: "Heading", type: "text", help: EMPH },
        { key: "items", label: "Tools", type: "list", itemLabel: "name", fields: [
          { key: "name", label: "Name", type: "text" },
          { key: "abbr", label: "Short mark", type: "text", help: "1–2 letters shown in the coloured square (ignored if you add an icon)." },
          { key: "color", label: "Square colour", type: "color" },
          { key: "textColor", label: "Letter colour", type: "color" },
          { key: "image", label: "Icon (optional)", type: "image" },
        ]},
      ]},
      { key: "stats", label: "Stats", type: "group", fields: [
        { key: "eyebrow", label: "Small label", type: "text" },
        { key: "title", label: "Heading", type: "text", help: EMPH },
        { key: "items", label: "Numbers", type: "list", itemLabel: "label", fields: [
          { key: "value", label: "Number", type: "number" },
          { key: "suffix", label: "Suffix", type: "text", help: "e.g. +" },
          { key: "label", label: "Label", type: "text" },
        ]},
      ]},
      { key: "quote", label: "Quote", type: "group", fields: [
        { key: "text", label: "Quote", type: "textarea", rows: 3, help: `${EMPH} Italic words show in gold.` },
        { key: "author", label: "Attribution", type: "text" },
      ]},
    ],
  },
  {
    key: "workPage", group: "Pages", label: "Work page", icon: "grid", url: "/work",
    description: "The page that lists all projects.",
    fields: [
      seo("Work"),
      { key: "title", label: "Heading", type: "text", help: EMPH },
      { key: "lead", label: "Intro", type: "textarea", rows: 3 },
      { key: "emptyTitle", label: "“More coming soon” card title", type: "text", help: "Leave empty to hide the card." },
      { key: "emptyText", label: "“More coming soon” card text", type: "text" },
    ],
  },
  {
    key: "about", group: "Pages", label: "About", icon: "user", url: "/about",
    description: "Profile card, bio, experience, education, training, skills and certificates.",
    fields: [
      seo("About"),
      { key: "title", label: "Page heading", type: "text", help: EMPH },
      { key: "profile", label: "Profile card", type: "group", fields: [
        { key: "photo", label: "Photo", type: "image" },
        { key: "name", label: "Name", type: "text" },
        { key: "handle", label: "Handle", type: "text" },
        { key: "contactLabel", label: "Contact button label", type: "text" },
        { key: "cv", label: "CV file", type: "file", help: "Upload a PDF. The button is hidden until a file is added." },
        { key: "cvLabel", label: "CV button label", type: "text" },
        { key: "certsLabel", label: "Certificates button label", type: "text" },
      ]},
      { key: "bio", label: "About me", type: "group", fields: [
        { key: "title", label: "Section title", type: "text" },
        { key: "body", label: "Text", type: "markdown", rows: 6 },
      ]},
      { key: "experience", label: "Experience", type: "group", fields: [
        { key: "title", label: "Section title", type: "text" },
        { key: "items", label: "Roles", type: "list", itemLabel: "role", fields: [
          { key: "dates", label: "Dates", type: "text" },
          { key: "role", label: "Role", type: "text" },
          { key: "org", label: "Organisation & location", type: "text" },
          { key: "bullets", label: "Achievements", type: "textarea", rows: 4, help: LINES },
        ]},
      ]},
      { key: "education", label: "Education", type: "group", fields: [
        { key: "title", label: "Section title", type: "text" },
        { key: "items", label: "Qualifications", type: "list", itemLabel: "title", fields: [
          { key: "dates", label: "Dates", type: "text" },
          { key: "title", label: "Qualification", type: "text" },
          { key: "org", label: "Institution", type: "text" },
          { key: "details", label: "Relevant coursework", type: "textarea", rows: 3 },
        ]},
      ]},
      { key: "training", label: "Professional training", type: "group", fields: [
        { key: "title", label: "Section title", type: "text" },
        { key: "items", label: "Courses", type: "list", itemLabel: "title", fields: [
          { key: "dates", label: "Year", type: "text" },
          { key: "title", label: "Course", type: "text" },
          { key: "org", label: "Provider", type: "text" },
          { key: "details", label: "Modules", type: "textarea", rows: 3 },
        ]},
      ]},
      { key: "expertise", label: "Expertise", type: "group", fields: [
        { key: "title", label: "Section title", type: "text" },
        { key: "items", label: "Items", type: "textarea", rows: 5, help: LINES },
      ]},
      { key: "skills", label: "Skills & tools", type: "group", fields: [
        { key: "title", label: "Section title", type: "text" },
        { key: "items", label: "Items", type: "textarea", rows: 5, help: LINES },
      ]},
      { key: "certificates", label: "Certificates & awards", type: "group", fields: [
        { key: "title", label: "Section title", type: "text" },
        { key: "emptyText", label: "Text when there are none", type: "text" },
        { key: "items", label: "Certificates", type: "list", itemLabel: "title", fields: [
          { key: "title", label: "Title", type: "text" },
          { key: "issuer", label: "Issued by", type: "text" },
          { key: "year", label: "Year", type: "text" },
          { key: "image", label: "Image", type: "image" },
          { key: "url", label: "Verification link", type: "url" },
        ]},
      ]},
    ],
  },
  {
    key: "methodology", group: "Pages", label: "Design methodology", icon: "compass", url: "/methodology",
    description: "The 4 Laws of Learner-Centred UX.",
    fields: [
      seo("Design Methodology"),
      { key: "eyebrow", label: "Small label", type: "text" },
      { key: "title", label: "Heading", type: "text", help: EMPH },
      { key: "subtitle", label: "Heading, second line", type: "text" },
      { key: "lead", label: "Intro", type: "textarea", rows: 3 },
      { key: "laws", label: "Principles", type: "list", itemLabel: "title", fields: [
        { key: "law", label: "Law / rule name", type: "text" },
        { key: "title", label: "Title", type: "text", help: EMPH },
        { key: "text", label: "Description", type: "textarea", rows: 3 },
        { key: "image", label: "Illustration", type: "image" },
        { key: "alt", label: "Image description (for screen readers)", type: "text" },
      ]},
    ],
  },
  {
    key: "blogPage", group: "Pages", label: "Blog page", icon: "pen", url: "/blog",
    description: "Blog intro, upcoming topics and the cards shown at the end of every article.",
    fields: [
      seo("Blog"),
      { key: "eyebrow", label: "Small label", type: "text" },
      { key: "title", label: "Heading", type: "text", help: EMPH },
      { key: "lead", label: "Intro", type: "textarea", rows: 3 },
      { key: "upcoming", label: "Upcoming topics", type: "list", itemLabel: "title", help: "Shown as “coming soon” cards after your published articles.", fields: [
        { key: "word", label: "Cover word", type: "text" },
        { key: "category", label: "Category", type: "text" },
        { key: "title", label: "Title", type: "text" },
        { key: "text", label: "Teaser", type: "text" },
      ]},
      { key: "endCta", label: "End-of-article card: work with me", type: "group", fields: [
        { key: "title", label: "Title", type: "text", help: EMPH },
        { key: "text", label: "Text", type: "textarea", rows: 4 },
        { key: "primaryLabel", label: "Main button label", type: "text" },
        { key: "secondaryLabel", label: "Second button label", type: "text" },
      ]},
      { key: "endShare", label: "End-of-article card: share", type: "group", fields: [
        { key: "title", label: "Title", type: "text", help: EMPH },
        { key: "text", label: "Text", type: "textarea", rows: 3 },
        { key: "shareLabel", label: "Share button label", type: "text" },
        { key: "pdfLabel", label: "PDF button label", type: "text" },
      ]},
    ],
  },
  {
    key: "contactPage", group: "Pages", label: "Contact & Work with me", icon: "mail", url: "/contact",
    description: "Labels for the two contact pages. The form text itself is under Site settings.",
    fields: [
      { key: "contact", label: "Contact page", type: "group", fields: [
        { key: "crumb", label: "Breadcrumb label", type: "text" },
        { key: "eyebrow", label: "Small label above the heading", type: "text" },
        seo("Contact"),
      ]},
      { key: "workWithMe", label: "Work with me page", type: "group", fields: [
        { key: "crumb", label: "Breadcrumb label", type: "text" },
        { key: "eyebrow", label: "Small label above the heading", type: "text" },
        seo("Work with me"),
      ]},
    ],
  },

  /* ================= COLLECTIONS ================= */
  {
    key: "projects", group: "Content", label: "Projects", icon: "briefcase", url: "/work",
    description: "Portfolio projects and their case studies.",
    fields: [
      { key: "items", label: "Projects", type: "list", itemLabel: "title", fields: [
        { key: "title", label: "Title", type: "text" },
        { key: "slug", label: "Web address", type: "text", help: "Used in the link, e.g. protecting-patient-privacy → /work/protecting-patient-privacy. Filled in automatically if empty." },
        { key: "published", label: "Published", type: "boolean" },
        { key: "featured", label: "Show on home page", type: "boolean" },
        { key: "tag", label: "Category tag", type: "text" },
        { key: "image", label: "Cover image", type: "image" },
        { key: "summary", label: "Summary", type: "textarea", rows: 3 },
        { key: "meta", label: "Details", type: "list", itemLabel: "label", fields: [
          { key: "label", label: "Label", type: "text", help: "e.g. Audience" },
          { key: "value", label: "Value", type: "textarea", rows: 2 },
        ]},
        { key: "tryUrl", label: "“Try it out” link", type: "url", help: "Link to the live course. The button is hidden while empty." },
        { key: "tryLabel", label: "“Try it out” label", type: "text" },
        { key: "caseStudy", label: "Case study (design process page)", type: "group", collapsed: true, fields: [
          { key: "enabled", label: "Has a design process page", type: "boolean" },
          { key: "problemTitle", label: "Problem heading", type: "text" },
          { key: "problem", label: "Problem", type: "markdown", rows: 4 },
          { key: "solutionTitle", label: "Solution heading", type: "text" },
          { key: "solution", label: "Solution", type: "markdown", rows: 4 },
          { key: "overviewTitle", label: "Process overview heading", type: "text", help: EMPH },
          { key: "steps", label: "Process steps", type: "list", itemLabel: "title", fields: [
            { key: "title", label: "Title", type: "text", help: EMPH },
            { key: "navLabel", label: "Short name (overview chip)", type: "text" },
            { key: "body", label: "Text", type: "markdown", rows: 8 },
            { key: "buttonLabel", label: "Button label (optional)", type: "text" },
            { key: "buttonUrl", label: "Button link", type: "text" },
            { key: "figures", label: "Figures", type: "list", itemLabel: "caption", help: "With 2 or more figures they're shown in a grid.", fields: [
              { key: "image", label: "Image", type: "image" },
              { key: "caption", label: "Caption", type: "text" },
              { key: "alt", label: "Image description (for screen readers)", type: "text" },
            ]},
            { key: "asides", label: "Side cards (used instead of figures)", type: "list", itemLabel: "eyebrow", fields: [
              { key: "eyebrow", label: "Small label", type: "text" },
              { key: "text", label: "Text", type: "textarea", rows: 4 },
            ]},
          ]},
          { key: "finalLabel", label: "Final button label", type: "text", help: "Links to the “Try it out” link. Hidden while that's empty." },
        ]},
        seo("project"),
      ]},
    ],
  },
  {
    key: "posts", group: "Content", label: "Blog posts", icon: "file", url: "/blog",
    description: "Articles for the blog.",
    fields: [
      { key: "items", label: "Articles", type: "list", itemLabel: "title", fields: [
        { key: "title", label: "Title", type: "text", help: EMPH },
        { key: "slug", label: "Web address", type: "text", help: "e.g. why-lessons-fail → /blog/why-lessons-fail. Filled in automatically if empty." },
        { key: "published", label: "Published", type: "boolean" },
        { key: "date", label: "Date", type: "text", help: "e.g. 12 January 2027" },
        { key: "category", label: "Category", type: "text" },
        { key: "readTime", label: "Reading time", type: "text", help: "e.g. 6 min read" },
        { key: "cover", label: "Cover image (optional)", type: "image" },
        { key: "coverWord", label: "Cover word (used when there's no image)", type: "text" },
        { key: "excerpt", label: "Excerpt", type: "textarea", rows: 2 },
        { key: "body", label: "Article", type: "markdown", rows: 18 },
        seo("article"),
      ]},
    ],
  },
];

export const sectionKeys = sections.map((s) => s.key);
export const getSection = (key) => sections.find((s) => s.key === key);
