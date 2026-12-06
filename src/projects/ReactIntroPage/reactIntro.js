import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import "./reactIntro.scss";

const PROJECTS = [
  // Featured Daily Builds
  {
    path: "/salonBooking",
    label: "Salon Booking App",
    category: "featured",
    badge: "Daily Build · Vitest",
    desc: "Service & stylist scheduler with free-slot derivation, conflict prevention, live summary totals, and demo booking seed.",
    stack: ["React", "localStorage", "Pure Rules", "Vitest"],
    folder: "src/projects/00-SmallProject/SalonBooking/",
  },
  {
    path: "/shopCatalogue",
    label: "Ponds & Pine Shop Catalogue",
    category: "featured",
    badge: "Daily Build · E-Commerce",
    desc: "Homewares storefront with search/category filters, shopping cart, pickup date checkout validation, and order collection tracker.",
    stack: ["React", "Cart State", "Filters", "Vitest"],
    folder: "src/projects/00-SmallProject/ShopCatalogue/",
  },
  {
    path: "/cafeOrderBoard",
    label: "Cafe Order Board",
    category: "featured",
    badge: "Daily Build · POS Queue",
    desc: "Live kitchen queue board transitioning orders through new → preparing → ready → collected with daily takings calculations.",
    stack: ["React", "State Machine", "localStorage", "Vitest"],
    folder: "src/projects/00-SmallProject/CafeOrderBoard/",
  },
  {
    path: "/debouncedSearch",
    label: "Debounced Search Hook",
    category: "featured",
    badge: "Daily Build · Hooks",
    desc: "Custom useDebounce hook + AbortController request cancellation demonstrating clean async search without race conditions.",
    stack: ["Custom Hook", "AbortSignal", "Debouncing"],
    folder: "src/projects/00-SmallProject/DebouncedSearch/",
  },
  // Large & Middle Apps
  {
    path: "/myToyRobot",
    label: "My Toy Robot Simulator",
    category: "middle",
    badge: "Large Simulation",
    desc: "Interactive 5×5 tabletop robot movement & boundary-protection simulator with command history and directional grid rendering.",
    stack: ["React", "Grid Logic", "Commands"],
    folder: "src/projects/02-LargeProject/01-MyToyRobot/",
  },
  {
    path: "/weatherApp",
    label: "Weather Dashboard",
    category: "middle",
    badge: "Middle App",
    desc: "Multi-city forecast display with temperature formatting, icons, and responsive card layout.",
    stack: ["React", "API Fetch", "Responsive UI"],
    folder: "src/projects/01-MiddleProject/00-WeatherApp/",
  },
  {
    path: "/tailWindProjectManagement",
    label: "Project Management Workspace",
    category: "middle",
    badge: "Middle App",
    desc: "Task & milestone manager built with Tailwind CSS, refs, and custom modals.",
    stack: ["React", "Tailwind CSS", "Refs"],
    folder: "src/projects/01-MiddleProject/TailWindProjectManagement/",
  },
  {
    path: "/reduxBookLibrary",
    label: "Redux Book Library",
    category: "middle",
    badge: "State · Redux",
    desc: "Book inventory and shelf tracker powered by Redux Toolkit slices and selectors.",
    stack: ["React", "Redux Toolkit", "MUI"],
    folder: "src/projects/01-MiddleProject/06-ReduxBookLibrary/",
  },
  {
    path: "/reduxLoginApp",
    label: "Redux Auth Flow",
    category: "middle",
    badge: "State · Redux",
    desc: "Authentication state pattern using Redux actions, login guards, and session views.",
    stack: ["React", "Redux", "Auth State"],
    folder: "src/projects/01-MiddleProject/07-ReduxLoginApp/",
  },
  {
    path: "/contextShoppingCart",
    label: "Context Shopping Cart",
    category: "middle",
    badge: "State · Context",
    desc: "E-commerce cart using React Context + useReducer without prop drilling.",
    stack: ["Context API", "useReducer", "Modal"],
    folder: "src/projects/01-MiddleProject/ContextShoppingCart/",
  },
  {
    path: "/quizApp",
    label: "Timed Quiz Application",
    category: "middle",
    badge: "Middle App",
    desc: "Interactive timed quiz with answer locking, progress bar, and score breakdown.",
    stack: ["useEffect", "Timers", "useCallback"],
    folder: "src/projects/01-MiddleProject/QuizApp/",
  },
  {
    path: "/refPortalPlayers",
    label: "Ref & Portal Timer Game",
    category: "middle",
    badge: "Refs & Portals",
    desc: "Precision countdown challenge built with forwardRef, useImperativeHandle, and React Portals.",
    stack: ["Refs", "createPortal", "Timers"],
    folder: "src/projects/01-MiddleProject/RefPortalPlayers/",
  },
  {
    path: "/sideEffectChooseDestination",
    label: "Destination Picker",
    category: "middle",
    badge: "Geolocation",
    desc: "Sorts travel destinations by distance from user coordinates using useEffect side-effect cleanup.",
    stack: ["useEffect", "Geolocation", "localStorage"],
    folder: "src/projects/01-MiddleProject/SideEffectChooseDestination/",
  },
  // Small Apps
  {
    path: "/ticTacToe",
    label: "Tic-Tac-Toe Game",
    category: "small",
    badge: "Small App",
    desc: "Two-player board with derived turn state, winning line detection, and immutable move log.",
    stack: ["Derived State", "Immutability"],
    folder: "src/projects/00-SmallProject/TicTacToe/",
  },
  {
    path: "/investmentCalculator",
    label: "Investment Calculator",
    category: "small",
    badge: "Small App",
    desc: "Compound annual projection table updating live from user investment parameters.",
    stack: ["React", "Financial Math", "Forms"],
    folder: "src/projects/00-SmallProject/InvestmentCalculator/",
  },
  {
    path: "/currencyExchange",
    label: "Currency Exchange",
    category: "small",
    badge: "Small App",
    desc: "Currency conversion calculator with flag icons and quick pair swapping.",
    stack: ["React", "flag-icons", "API"],
    folder: "src/projects/00-SmallProject/CurrencyExchange/",
  },
  {
    path: "/salaryCalculator",
    label: "Salary & Tax Calculator",
    category: "small",
    badge: "Small App",
    desc: "Interactive take-home pay breakdown utility.",
    stack: ["React", "Forms", "Calculations"],
    folder: "src/projects/00-SmallProject/SalaryCalculateApp/",
  },
  {
    path: "/compareCode",
    label: "Code Comparator",
    category: "small",
    badge: "Small App",
    desc: "Side-by-side snippet comparison utility with line-level visual diffing.",
    stack: ["React", "Diff Logic", "UI"],
    folder: "src/projects/00-SmallProject/CodeCompare/",
  },
  {
    path: "/reactEssentials",
    label: "React Essentials Showcase",
    category: "small",
    badge: "Core Concepts",
    desc: "Interactive tabs demonstrating JSX, props, components, and state fundamentals.",
    stack: ["JSX", "Props", "State"],
    folder: "src/projects/00-SmallProject/ReactEssentials/",
  },
  {
    path: "/styleAuthInput",
    label: "Styled Auth Inputs",
    category: "small",
    badge: "Styling",
    desc: "Validation-aware form styling with styled-components and CSS isolation.",
    stack: ["styled-components", "Validation"],
    folder: "src/projects/00-SmallProject/StyleAuthInput/",
  },
  // Full-Stack / Backend Ready (with Browser Sandbox fallback!)
  {
    path: "/productManagement",
    label: "Product Management CRUD",
    category: "fullstack",
    badge: "Sandbox + Cloud Run Ready",
    desc: "Full product CRUD store backed by Zustand — runs smoothly in Browser Sandbox on Pages or connects live to NodeJS Cloud Run.",
    stack: ["Zustand", "Axios", "Sandbox CRUD"],
    folder: "src/projects/03-BackendRequiredProject/03-ProductManagementApp/",
  },
  {
    path: "/cms",
    label: "CMS Portal Frontend",
    category: "fullstack",
    badge: "Full-Stack Client",
    desc: "Article management & JWT auth client designed for NodeJS-Apps-Collection/02-CMSWithMongo (supports ?api=).",
    stack: ["Axios Interceptors", "JWT Context", "Routes"],
    folder: "src/projects/03-BackendRequiredProject/01-CMS-FE/",
  },
  {
    path: "/imageUpload",
    label: "Image Upload App",
    category: "fullstack",
    badge: "Sandbox + Upload API",
    desc: "Image validator & progress uploader with instant local Sandbox preview or NodeJS API integration.",
    stack: ["Multipart FormData", "Validation", "Sandbox"],
    folder: "src/projects/03-BackendRequiredProject/02-ImageUploadApp/",
  },
  // Practice Suites
  {
    path: "/jiangRenPractice",
    label: "Frontend Practice Collection (15 Labs)",
    category: "practice",
    badge: "Practice Suite",
    desc: "15 progressive UI & hook labs: Grid/Flexbox cards, pagination hook, note keeper, lecturer fetch, and useReducer ledger.",
    stack: ["HTML/CSS", "Hooks", "useReducer"],
    folder: "src/projects/JiangRenPractice/",
  },
  {
    path: "/reactLiveCoding",
    label: "React Live Coding Challenges",
    category: "practice",
    badge: "Practice Suite",
    desc: "Timed live-coding drills including Counter, Task Tracker, and Tax Depreciation Calculator.",
    stack: ["Live Coding", "TypeScript/JSX"],
    folder: "src/projects/ReactLiveCoding/",
  },
];

const FILTERS = [
  { id: "all", label: "All Apps" },
  { id: "featured", label: "Featured Daily Builds" },
  { id: "middle", label: "State & Middle Apps" },
  { id: "small", label: "Small Utilities" },
  { id: "fullstack", label: "Full-Stack / API" },
  { id: "practice", label: "Practice Suites" },
];

function ReactIntro() {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return PROJECTS.filter((p) => {
      const okCat = filter === "all" || p.category === filter;
      const hay = `${p.label} ${p.desc} ${p.stack.join(" ")} ${p.folder}`.toLowerCase();
      return okCat && (!q || hay.includes(q));
    });
  }, [query, filter]);

  return (
    <div id="introPage">
      <div className="intro-wrap">
        <section className="intro-hero">
          <div>
            <span className="intro-eyebrow">React 18 · TypeScript · Redux · Zustand · Vitest</span>
            <h1>
              Live <em>React &amp; UI</em> applications, ready to use in your browser.
            </h1>
            <p className="intro-lead">
              Every app in <strong>React-Apps-Collection</strong> runs right inside this single
              hosted hub — from newly built salon booking, homewares checkout, and cafe order boards
              to Redux libraries, toy robot simulations, and sandbox-enabled full-stack clients.
            </p>
            <div className="intro-stats">
              <div className="intro-stat">
                <strong>{PROJECTS.length}</strong>
                <span>Interactive React apps</span>
              </div>
              <div className="intro-stat">
                <strong>4</strong>
                <span>New daily builds wired</span>
              </div>
              <div className="intro-stat">
                <strong>100%</strong>
                <span>Static Pages + Sandbox</span>
              </div>
            </div>
          </div>

          <div className="intro-terminal">
            <div className="term-bar">
              <i />
              <i />
              <i />
              <span>react-apps-collection — routes</span>
            </div>
            <pre>{`React-Apps-Collection/
├─ /salonBooking     → SalonBooking (Vitest)
├─ /shopCatalogue    → Ponds & Pine Store
├─ /cafeOrderBoard   → Kitchen Queue + POS
├─ /debouncedSearch  → Custom Hook + Abort
├─ /myToyRobot       → 5×5 Tabletop Simulator
├─ /productManagement→ Zustand + Sandbox CRUD
└─ +20 small, middle & practice builds`}</pre>
          </div>
        </section>

        <section className="intro-controls">
          <input
            type="search"
            className="intro-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search React apps (Salon, Shop, Redux, Toy Robot, Hooks...)"
            aria-label="Search React applications"
          />
          <div className="intro-pills" role="group" aria-label="Filter React projects">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                className={`intro-pill ${filter === f.id ? "active" : ""}`}
                onClick={() => setFilter(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>
        </section>

        <section className="project-grid">
          {visible.map((p) => (
            <article key={p.path} className="project-card">
              <div className="card-top">
                <span className="card-badge">{p.badge}</span>
              </div>
              <h2 className="project-title">{p.label}</h2>
              <p className="project-desc">{p.desc}</p>
              <div className="card-stack">
                {p.stack.map((s) => (
                  <span key={s} className="card-chip">
                    {s}
                  </span>
                ))}
              </div>
              <div className="card-path">{p.folder}</div>
              <div className="card-actions">
                <Link to={p.path} className="launch-btn">
                  Launch Live App →
                </Link>
              </div>
            </article>
          ))}
        </section>

        <footer className="intro-footer">
          <strong>Explore all 8 collection showcases</strong>
          <div className="switcher">
            <a href="https://allen5288.github.io/">← Main Portfolio</a>
            <a href="https://allen5288.github.io/AI-Apps-Collection/">AI &amp; RAG</a>
            <a href="https://allen5288.github.io/AWS-Apps-Collection/">AWS</a>
            <a href="https://allen5288.github.io/Azure-Apps-Collection/">Azure</a>
            <a href="https://allen5288.github.io/GCP-Apps-Collection/">GCP</a>
            <a href="https://allen5288.github.io/NodeJS-Apps-Collection/">Node.js</a>
            <a href="https://allen5288.github.io/Python-Apps-Collection/">Python</a>
            <a className="current" href="https://allen5288.github.io/React-Apps-Collection/">
              React
            </a>
            <a href="https://allen5288.github.io/Devops-Apps-Collection/">DevOps</a>
          </div>
          <div>
            Built by <strong>Allen Xie</strong> (Sydney, Australia) · Source code at{" "}
            <a
              href="https://github.com/Allen5288/React-Apps-Collection"
              target="_blank"
              rel="noopener noreferrer"
            >
              github.com/Allen5288/React-Apps-Collection
            </a>
          </div>
        </footer>
      </div>
    </div>
  );
}

export default ReactIntro;
