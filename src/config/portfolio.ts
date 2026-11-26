export type SkillGroup = {
  label: string;
  items: string[];
};

export type ProjectDetail = {
  title: string;
  body: string;
  bullets?: string[];
};

export type Project = {
  slug: string;
  name: string;
  category: string;
  summary: string;
  problem: string;
  stack: string[];
  repositoryUrl?: string;
  liveUrl?: string;
  featured?: boolean;
  details: ProjectDetail[];
  flow?: string[];
  scopeNote?: string;
  screenshots?: { src: string; alt: string }[];
};

export type ExperienceEntry = {
  id: string;
  type: "work" | "education" | "activity";
  title: string;
  organization: string;
  location?: string;
  startDate: string;
  endDate?: string;
  dateLabel?: string;
  summary: string;
  highlights: string[];
  url?: string;
};

export type Certification = {
  title: string;
  issued?: string;
  credentialId?: string;
  url?: string;
};

export type CertificationGroup = {
  issuer: string;
  credentials: Certification[];
};

export type Publication = {
  topic: string;
  title: string;
  authors: string[];
  venue: string;
  year: string;
  url: string;
  verified: boolean;
};

export type CurrentBuilding = {
  project: string;
  focus: string;
  learning: string;
  objective: string;
};

export type Portfolio = {
  name: string;
  monogram: string;
  title: string;
  shortTitle: string;
  positioning: string;
  introduction: string;
  interests: string[];
  learningInterests: string[];
  principles: string[];
  location: string;
  email: string;
  githubUsername: string;
  githubUrl: string;
  linkedinUrl: string;
  resumeUrl: string;
  availability: { label: string; open: boolean } | null;
  about: string[];
  leetcode: { value: string; label: string };
  skills: SkillGroup[];
  projects: Project[];
  experience: ExperienceEntry[];
  certifications: CertificationGroup[];
  publication: Publication;
  currentlyBuilding: CurrentBuilding;
};

export const portfolio: Portfolio = {
  name: "Oussama Hmoute",
  monogram: "OH",
  title: "Computer Science Engineering Student",
  shortTitle: "CS Engineering Student",
  positioning: "Software Engineering · Backend · Systems · Infrastructure",
  introduction:
    "I am a Computer Science engineering student at ENSAH Al Hoceima, building practical software across backend development, systems programming, infrastructure, and security. I care about reliable APIs, Linux-based systems, monitoring, automation, and the fundamentals behind AI.",
  interests: ["Backend engineering", "Systems & infrastructure", "Cybersecurity & AI"],
  learningInterests: [
    "Application security",
    "DevSecOps",
    "Cloud computing",
    "AI engineering & RAG",
    "Intelligent automation",
  ],
  principles: [
    "Understand the system before changing it.",
    "Prefer simple designs with visible tradeoffs.",
    "Build for the person who maintains it next.",
  ],
  location: "",
  email: "oussama.hmoute.eng@gmail.com",
  githubUsername: "Hmoute-Oussama",
  githubUrl: "https://github.com/Hmoute-Oussama",
  linkedinUrl: "https://linkedin.com/in/oussama-hmoute",
  resumeUrl: "",
  availability: null,
  about: [
    "I am in the Engineering Cycle in Computer Science at the National School of Applied Sciences of Al Hoceima. My project work spans REST APIs, desktop applications, computer vision, object-oriented design, file-system concepts, and infrastructure monitoring.",
    "I approach engineering work by understanding the problem, choosing a clear design, and testing the boundaries of the implementation. My goal is to build reliable, efficient, maintainable, and secure software while continuing to explore infrastructure, cybersecurity, and AI-driven systems.",
  ],
  leetcode: {
    value: "150+",
    label: "LeetCode problems solved",
  },
  skills: [
    {
      label: "Programming languages",
      items: ["Java", "C", "C++", "Python", "PHP", "JavaScript", "TypeScript", "SQL"],
    },
    {
      label: "Backend & software development",
      items: [
        "Spring Boot",
        "FastAPI",
        "Express",
        "JPA",
        "REST API development",
        "API integration",
        "CRUD systems",
        "Data validation",
        "Object-oriented programming",
        "Algorithms & data structures",
        "STL",
      ],
    },
    {
      label: "Interfaces & computer vision",
      items: ["React", "Swing", "GTK 3", "Vite", "OpenCV", "MediaPipe"],
    },
    {
      label: "Databases",
      items: ["MySQL", "PostgreSQL", "SQLite", "H2"],
    },
    {
      label: "AI & data",
      items: ["scikit-learn", "pandas", "NumPy", "Streamlit", "RAG", "MCP"],
    },
    {
      label: "Systems & infrastructure",
      items: [
        "Linux",
        "Bash",
        "Docker",
        "Docker Compose",
        "Nginx",
        "GitHub Actions",
        "GHCR",
        "Grafana",
        "Zabbix",
      ],
    },
    {
      label: "Development tools",
      items: ["Git", "GitHub", "Maven", "CMake", "npm"],
    },
    {
      label: "Methodologies & concepts",
      items: [
        "Agile",
        "Scrum",
        "REST architecture",
        "Software architecture",
        "Manual memory management",
        "RAII",
        "System monitoring",
        "CI/CD",
        "Event-driven architecture",
      ],
    },
  ],
  projects: [
    {
      slug: "tawkit-desktop",
      name: "Tawkit Desktop",
      category: "Desktop engineering",
      summary:
        "A team-built Java 21/Swing prayer-time kiosk for mosques and homes, combining offline astronomical calculations, adhan and iqama scheduling, multilingual content, local settings, and optional weather and location services.",
      problem:
        "Coordinate prayer calculations, scheduling, audio, content, and persistent settings in a configurable desktop display that remains useful without a network connection.",
      stack: ["Java", "Swing", "Maven", "JLayer", "JUnit 5"],
      repositoryUrl: "https://github.com/Hmoute-Oussama/projet-java",
      featured: true,
      details: [
        {
          title: "Product scope",
          body:
            "The application calculates prayer times locally using an astronomical algorithm, with seven calculation methods, Standard and Hanafi Asr options, per-prayer adjustments, Jumu’a mode, and next-prayer and iqama countdowns.",
          bullets: [
            "Monthly prayer tables with Hijri dates and printing support.",
            "Bundled and custom audio with a synthesized fallback.",
            "Rotating religious content, announcements, slides, and reminders.",
          ],
        },
        {
          title: "Application architecture",
          body:
            "A controller-mediated MVC structure separates Swing views, domain models, and services. A composition root wires the application together, while file locking prevents multiple kiosk instances from competing for the same display.",
        },
        {
          title: "Scheduling & presentation",
          body:
            "Prayer and reminder services coordinate adhan, iqama, Friday mode, and upcoming events. The dashboard composes reusable visual elements and supports themes, full-screen display, content rotation, and English, French, and Arabic localization.",
        },
        {
          title: "Local state & external services",
          body:
            "Settings, slides, and logs are stored locally under the user’s Tawkit directory. Prayer calculation is offline-capable, while weather and IP-based location use external services when network access is available.",
        },
        {
          title: "Testing & packaging",
          body:
            "JUnit 5 tests cover astronomy, calendar, timezone, and settings behavior. Maven builds the application, and Windows and Linux packaging scripts use jpackage to create installers with a bundled Java runtime.",
        },
      ],
      flow: [
        "Configuration & location",
        "Astronomical calculation",
        "Prayer scheduling",
        "Dashboard, audio & reminders",
        "Local persistence",
      ],
      scopeNote:
        "Co-developed as a four-person Java Swing course project. Prayer calculation works offline; weather and geolocation require network access. It is not presented as a deployed or production-validated product.",
    },
    {
      slug: "verity",
      name: "VERITY",
      category: "Developer tooling",
      summary:
        "A Python CLI and MCP server that checks whether claims made by coding agents are supported by current project evidence, with dependency-aware invalidation and guarded command execution.",
      problem:
        "Separate stated completion from verifiable project state so unsupported claims and stale evidence are visible before an agent’s work is accepted.",
      stack: ["Python", "Typer", "SQLite", "MCP", "PyYAML", "Git"],
      repositoryUrl: "https://github.com/Hmoute-Oussama/VERITY",
      featured: true,
      details: [
        {
          title: "Claim capture",
          body:
            "VERITY extracts candidate claims from prose, transcripts, commands, and Git changes. Extraction is deterministic and explainable, providing a concrete input for independent verification rather than treating an agent’s statement as proof.",
        },
        {
          title: "Verification & evidence",
          body:
            "A verifier registry checks project files, syntax, dependencies, tests, environment state, HTTP endpoints, and security-relevant configuration. Evidence is stored in SQLite with dependency digests and expiry rules so changed inputs can invalidate earlier results.",
        },
        {
          title: "Contracts & guarded execution",
          body:
            "Evidence contracts define the checks required for completion. A command guard parses proposed shell actions without invoking a shell, applies allow and deny rules, checks prerequisites, and keeps command execution disabled by default.",
        },
        {
          title: "MCP & integrations",
          body:
            "An MCP server exposes verification tools and project-state resources to compatible agents. A local dashboard, integration configuration generators, and runnable example repositories demonstrate how the evidence model fits different project types.",
        },
        {
          title: "Packaging & release engineering",
          body:
            "The repository includes Python packaging, CLI entry points, continuous integration, release workflows, schemas, and canonical evidence bundles with SHA-256 hashes and optional Ed25519 signing.",
        },
      ],
      flow: [
        "Capture claims",
        "Run independent checks",
        "Record evidence & dependencies",
        "Invalidate stale evidence",
        "Report verdicts",
      ],
      scopeNote:
        "VERITY performs deterministic evidence matching rather than guaranteeing semantic truth. Its integration examples demonstrate mechanics, not external adoption or production validation.",
    },
    {
      slug: "gpt-oss-cybersecurity-agent",
      name: "GPT-OSS Cybersecurity Agent",
      category: "AI engineering & security",
      summary:
        "A local-first cybersecurity assistant combining an OpenAI-compatible model gateway, hybrid retrieval, bounded tool orchestration, approval gates, and Docker laboratory execution behind a React console.",
      problem:
        "Explore how an AI assistant can support authorized security work while keeping retrieval, tool use, policy decisions, and execution boundaries explicit.",
      stack: ["Python", "FastAPI", "React", "TypeScript", "SQLite", "Docker", "RAG"],
      repositoryUrl: "https://github.com/Hmoute-Oussama/GPT-OSS-Cybersecurity-Agent",
      featured: true,
      details: [
        {
          title: "Model gateway & agent loop",
          body:
            "An OpenAI-compatible client supports streamed responses, ordered provider fallback, and tool-call assembly. The orchestrator runs a bounded policy, planning, retrieval, model, and tool loop with a configurable step ceiling.",
        },
        {
          title: "Hybrid knowledge retrieval",
          body:
            "SQLite FTS5 and sqlite-vec combine keyword and vector search. Document chunks are embedded locally, results are fused, and retrieved passages are returned with numbered citations.",
        },
        {
          title: "Policy & approval boundaries",
          body:
            "A request-policy evaluator runs before the model call, and side-effecting tools require explicit approval. Policy behavior is composed from Markdown modules, making the decision boundary visible alongside the implementation.",
        },
        {
          title: "Docker laboratory",
          body:
            "The laboratory executes one-shot commands in disposable Docker containers with capability, filesystem, resource, and time restrictions. Capability checks report whether execution is actually available rather than assuming it.",
        },
        {
          title: "Console & delivery",
          body:
            "A React and Vite console streams agent events and exposes knowledge, tool, and approval state. FastAPI, Pydantic, and httpx provide the backend, while Docker Compose, pytest, and frontend type-checking support development and delivery.",
        },
      ],
      flow: [
        "Policy gate",
        "Plan & retrieve",
        "Model and tool loop",
        "Approval & sandbox execution",
        "Cited response",
      ],
      scopeNote:
        "This is a development prototype for authorized lab use. Its request policy is heuristic, authentication is optional, and Docker access is not a complete security boundary; live provider behavior was not independently validated for this portfolio.",
    },
    {
      slug: "redforge",
      name: "REDFORGE",
      category: "Security automation",
      summary:
        "An experimental security-assessment control plane for authorized synthetic labs, combining scope-gated planning, human approvals, read-only HTTP tools, evidence-linked findings, audit events, and a React dashboard.",
      problem:
        "Explore human-in-the-loop AI automation without allowing model output to bypass assessment scope or operator approval.",
      stack: ["Python", "FastAPI", "LangGraph", "SQLite", "React", "TypeScript", "Docker"],
      repositoryUrl: "https://github.com/Hmoute-Oussama/redforge",
      featured: true,
      details: [
        {
          title: "Scope & authorization",
          body:
            "Each session freezes its allowed hosts, ports, tools, methods, paths, and budgets. Scope is checked independently before requests, and read actions wait for an operator decision under the default policy.",
        },
        {
          title: "Planning & workflow",
          body:
            "A deterministic planner is the default. Optional Ollama proposals are checked against the frozen scope and fall back to deterministic planning when invalid or unavailable. LangGraph coordinates the workflow with SQLite checkpoints.",
        },
        {
          title: "Controlled execution",
          body:
            "HTTP tools are limited to GET and HEAD requests, with redirect blocking, timeouts, response-size caps, and environment-proxy restrictions. The system does not provide shell execution or autonomous exploitation.",
        },
        {
          title: "Evidence & reporting",
          body:
            "Findings remain linked to collected evidence. NetworkX produces attack-path views, hash-chained events provide tamper evidence, and session snapshots and Markdown reports make assessments reviewable after execution.",
        },
        {
          title: "Synthetic lab & interface",
          body:
            "The repository includes vulnerable and hardened synthetic labs, a deterministic three-scenario regression benchmark, and a React dashboard. Docker Compose keeps the lab internal and binds the frontend to loopback by default.",
        },
      ],
      flow: [
        "Freeze assessment scope",
        "Plan read-only actions",
        "Request operator approval",
        "Execute controlled probes",
        "Record evidence & report",
      ],
      scopeNote:
        "Experimental MVP for fictional or explicitly authorized labs. It has no authentication, does not verify legal authorization, and lacks DNS-rebinding and private-address SSRF defenses; it is not a general-purpose scanner.",
    },
    {
      slug: "ci-cd-visualizer",
      name: "CI/CD Visualizer",
      category: "Developer experience",
      summary:
        "A TypeScript pipeline-observability prototype that turns normalized CI events into a live DAG, drill-down job details, recorded replay, timeline inspection, and heuristic regression reporting.",
      problem:
        "Make pipeline execution easier to inspect by modeling lifecycle events as a replayable stream rather than relying only on workflow YAML and raw logs.",
      stack: ["TypeScript", "Node.js", "Express", "React", "WebSockets", "JSONL"],
      repositoryUrl: "https://github.com/Hmoute-Oussama/CI-CD-VISUALIZER",
      featured: true,
      details: [
        {
          title: "Event-driven execution model",
          body:
            "A shared TypeScript package defines normalized events and the execution model used by both server and client. A simulator and GitHub webhook collector feed the same event stream, keeping the interface independent of a specific event source.",
        },
        {
          title: "Live visualization",
          body:
            "Express and WebSockets broadcast lifecycle updates. React, Zustand, and a custom SVG graph render the pipeline DAG, job status, durations, and drill-down details as events arrive.",
        },
        {
          title: "Flight recorder & replay",
          body:
            "Runs are persisted as ordered JSONL event logs. Replay reapplies recorded events without re-executing the pipeline, while the timeline control reconstructs the visible state at a selected point in the run.",
        },
        {
          title: "Regression analysis",
          body:
            "The server compares run durations and flags unusual changes. Likely-cause labels and confidence values are formula and keyword heuristics intended for exploration, not causal proof.",
        },
        {
          title: "Workspace & tests",
          body:
            "An npm-workspaces monorepo separates shared contracts, server collectors and metrics, and the web client. Automated tests cover shared state behavior and server-side analysis.",
        },
      ],
      flow: [
        "Collect lifecycle events",
        "Normalize event stream",
        "Apply execution model",
        "Broadcast & visualize",
        "Record for replay",
      ],
      scopeNote:
        "This is a prototype using synthetic demo metrics and local single-process JSONL storage. GitHub integration currently normalizes workflow and job lifecycle events; step-level logs, polling, and additional providers remain roadmap items.",
    },
    {
      slug: "student-performance-predictor",
      name: "Student Performance Predictor",
      category: "Applied machine learning",
      summary:
        "A Streamlit learning application that predicts final mathematics grades from the UCI Student Performance dataset using a scikit-learn random-forest pipeline and held-out evaluation.",
      problem:
        "Practice an end-to-end supervised regression workflow while making the dataset, preprocessing, baseline comparison, and prediction limits visible.",
      stack: ["Python", "pandas", "scikit-learn", "Streamlit"],
      repositoryUrl: "https://github.com/Hmoute-Oussama/Student-Performance-Predictor-v2",
      details: [
        {
          title: "Data & prediction target",
          body:
            "The application downloads and caches the UCI Student Performance dataset, validates its required fields, and predicts the final mathematics grade G3. Inputs include prior-term grades, study time, absences, and support indicators.",
        },
        {
          title: "Preprocessing & model",
          body:
            "Categorical variables are one-hot encoded inside a scikit-learn pipeline before a RandomForestRegressor is trained. Dataset loading and model fitting are cached to avoid repeating work on every interaction.",
        },
        {
          title: "Evaluation",
          body:
            "The model is evaluated on a held-out split using MAE, RMSE, and R², then compared with a baseline that predicts the training-set mean. The final model is refit on all available records for the interactive form.",
        },
        {
          title: "Interactive application",
          body:
            "Streamlit provides validated input controls and a prediction interface. Model logic remains separate from the UI so the data pipeline can be tested independently.",
        },
        {
          title: "Tests & limitations",
          body:
            "Unit tests use synthetic records to exercise preprocessing, training, and prediction. The project has no deployment pipeline or dependency lock, and its first run requires internet access to obtain the dataset.",
        },
      ],
      flow: [
        "Load & validate dataset",
        "Encode categorical inputs",
        "Train random forest",
        "Evaluate against baseline",
        "Predict from form inputs",
      ],
      scopeNote:
        "Educational model using prior-term grades G1 and G2. The dataset covers mathematics students at two Portuguese schools, and predictions are not intended for high-stakes decisions.",
    },
    {
      slug: "advanced-infrastructure-monitoring",
      name: "Advanced Infrastructure Monitoring System",
      category: "Infrastructure & operations",
      summary:
        "A containerized monitoring architecture for hybrid Linux and Windows environments, combining secure Zabbix communication, Grafana visualization, multi-channel alerting, log analysis, synthetic checks, and service self-healing.",
      problem:
        "Make infrastructure health and failures visible while reducing the manual work involved in monitoring and responding to common service issues.",
      stack: [
        "Zabbix",
        "Docker",
        "Docker Compose",
        "Grafana",
        "Linux",
        "Nginx",
        "Bash",
        "Python",
        "TLS/PSK",
        "Discord Webhooks",
        "Telegram Webhooks",
      ],
      featured: true,
      details: [
        {
          title: "Project overview",
          body:
            "The system brings monitoring, visualization, alerting, and automation into one containerized stack. It monitors hybrid Linux and Windows environments and is designed around operational visibility rather than a single dashboard.",
        },
        {
          title: "Infrastructure architecture",
          body:
            "Docker Compose deploys the monitoring services. Linux and Windows hosts are monitored within the same architecture, while Nginx provides HTTPS access through a reverse-proxy configuration.",
        },
        {
          title: "Monitoring architecture",
          body:
            "Grafana dashboards visualize monitoring data. Synthetic web monitoring checks web services, and custom Bash and Python scripts support log analysis.",
        },
        {
          title: "Security implementation",
          body:
            "Zabbix agent-server communication is protected with TLS/PSK encryption. Nginx is configured as a reverse proxy for HTTPS, keeping the monitoring entry point behind an encrypted connection.",
        },
        {
          title: "Alerting & automation",
          body:
            "Discord and Telegram webhooks provide multi-channel alerts. Automated service self-healing mechanisms extend the project beyond passive monitoring by responding to service failures.",
        },
      ],
    },
    {
      slug: "notarial-office-rest-api",
      name: "REST API for a Notarial Office",
      category: "Backend engineering",
      summary:
        "A Java 17/Spring Boot REST API with validated client CRUD, deed creation and lookup, JPA/H2 persistence, layered architecture, and AOP execution-time logging.",
      problem:
        "Structure notarial-office data and operations behind a validated REST interface with a clear persistence layer.",
      stack: ["Java", "Spring Boot", "Spring Web", "JPA", "H2", "Lombok"],
      repositoryUrl: "https://github.com/Hmoute-Oussama/REST-API-for-a-notary-office",
      details: [
        {
          title: "REST API architecture",
          body:
            "Controllers, services, and repositories separate HTTP handling from business logic and persistence. Spring Boot provides the application framework, constructor injection wires the layers, and Spring Web exposes the REST interface.",
        },
        {
          title: "Client management",
          body:
            "The client API supports creation, listing, lookup, update, and deletion. Names and email addresses are validated at the request boundary, with validation errors returned through a centralized handler.",
        },
        {
          title: "Deed management",
          body:
            "Deeds can be created, listed, and retrieved with a link to their client. The implemented repository does not include deed update or deletion operations.",
        },
        {
          title: "Persistence",
          body:
            "JPA and Hibernate map the client and deed entities to an H2 database, keeping the academic application self-contained.",
        },
        {
          title: "Execution logging",
          body:
            "An AspectJ-based logging aspect records service execution time, providing a small observability layer around backend operations.",
        },
      ],
      scopeNote:
        "This is an academic API without authentication or authorization. Persistence entities are exposed directly, and the repository does not include an automated test suite.",
    },
    {
      slug: "restaurant-management-system",
      name: "Restaurant Management System",
      category: "Systems programming",
      summary:
        "A C/GTK 3 restaurant administration application covering menu items, orders, tables, clients, ingredient stock, staff, and sales reporting through linked lists and text-file persistence.",
      problem:
        "Build a desktop administration tool while working directly with C data structures, explicit memory management, and a graphical user interface.",
      stack: ["C", "GTK 3", "OpenSSL", "Make"],
      repositoryUrl: "https://github.com/Hmoute-Oussama/Systeme-de-Gestion-de-Restaurant",
      details: [
        {
          title: "Administration modules",
          body:
            "The GTK interface includes a dashboard and dedicated views for dishes, orders, tables, clients, ingredients, personnel, and sales statistics.",
        },
        {
          title: "Data structures",
          body:
            "Domain modules use singly and doubly linked lists to organize records and support traversal, searching, and updates.",
        },
        {
          title: "Memory & persistence",
          body:
            "The C implementation manages allocation explicitly and persists records in pipe-delimited text files rather than relying on a database or garbage collector.",
        },
        {
          title: "Authentication",
          body:
            "Login uses OpenSSL SHA-256 with a predictable username salt. This is documented as an academic implementation, not a production-grade password-storage design.",
        },
        {
          title: "Implementation boundaries",
          body:
            "Orders are not linked to tables, the stock-decrement routine is not connected to order processing, and displayed roles do not restrict navigation. These boundaries keep the case study focused on GUI and data-structure work.",
        },
      ],
      scopeNote:
        "This is a learning project. Its authentication, authorization, and inventory workflows should not be treated as production security or fully integrated restaurant operations.",
    },
    {
      slug: "real-time-finger-counting",
      name: "Real-Time Finger Counting System",
      category: "Computer vision",
      summary:
        "A Python computer-vision application that detects hand landmarks through a webcam, counts fingers on both hands, and draws a live overlay on the video stream.",
      problem:
        "Turn a live camera stream into understandable hand-landmark and finger-count information with real-time visual feedback.",
      stack: ["Python", "MediaPipe", "OpenCV"],
      details: [
        {
          title: "Hand landmark detection",
          body:
            "MediaPipe Hands detects hand keypoints from webcam frames, providing the landmarks used for finger analysis.",
        },
        {
          title: "Real-time processing",
          body:
            "OpenCV handles webcam-based frame processing and supports the live interaction between detection, counting, and display.",
        },
        {
          title: "Finger counting",
          body:
            "Landmark analysis is used to count fingers for both hands.",
        },
        {
          title: "Live visualization",
          body:
            "An overlay is drawn directly on the video stream so the detected information remains visible during interaction.",
        },
      ],
      flow: [
        "Webcam input",
        "Hand landmark detection",
        "Landmark analysis",
        "Finger counting",
        "Live overlay",
      ],
    },
    {
      slug: "blood-bank-system",
      name: "Blood Bank System",
      category: "Software design",
      summary:
        "A C++17 console application for donor eligibility, blood inventory and expiry tracking, transfusion requests, stock summaries, and reports using STL collections and text-file persistence.",
      problem:
        "Model connected blood-bank operations with separate domain objects, managers, menus, and validation utilities in a manageable console application.",
      stack: ["C++17", "CMake", "STL"],
      repositoryUrl: "https://github.com/Hmoute-Oussama/Blood-Bank-System-using-C-",
      details: [
        {
          title: "Donor management",
          body:
            "The application supports donor registration, removal, search, and eligibility checks, with validation utilities shared across input paths.",
        },
        {
          title: "Inventory & expiry",
          body:
            "Blood units are tracked in inventory with expiry information and stock summaries. Expired-unit cleanup is a manual operation rather than an automatic background process.",
        },
        {
          title: "Transfusion requests",
          body:
            "Requests can be created, fulfilled, or cancelled, with urgency sorting and report generation. Fulfilment requires an exact blood-type match rather than a compatibility matrix.",
        },
        {
          title: "Code organization",
          body:
            "Models, managers, menus, and utilities are separated into modules. Managers are injected by reference, while vectors, maps, and algorithms support the implementation.",
        },
        {
          title: "Persistence & build",
          body:
            "CMake builds the C++17 application, and domain records are persisted to text files for use across runs.",
        },
      ],
      scopeNote:
        "This is an academic console application. The repository does not contain UML artifacts, inheritance, polymorphism, or exception handling, so those are not claimed here.",
    },
    {
      slug: "mini-file-system-manager",
      name: "Mini File System Manager",
      category: "Systems programming",
      summary:
        "A C++17 cross-platform command-line file manager with navigation, file operations, searching, filtering, and sorting, using STL containers and RAII file handles.",
      problem:
        "Explore filesystem APIs, resource ownership, and command-line interaction through a small utility that operates on real host files.",
      stack: ["C++17", "CMake", "STL", "POSIX / Win32"],
      repositoryUrl: "https://github.com/Hmoute-Oussama/Un-mini-Syst-me-de-Gestion-de-Fichiers-SGF-en-C-",
      details: [
        {
          title: "Command-line interface",
          body:
            "The application accepts familiar commands for listing directories, changing directory, displaying file contents, copying, touching, and removing files.",
        },
        {
          title: "Search & organization",
          body:
            "Substring search, extension filtering, and name or size sorting help users inspect directories without leaving the command-line workflow.",
        },
        {
          title: "Resource ownership",
          body:
            "A move-only FileHandle uses RAII to manage file resources. File and Directory classes separate metadata, content access, and collection behavior.",
        },
        {
          title: "Cross-platform support",
          body:
            "POSIX directory APIs are paired with a Win32 compatibility layer, allowing the same CMake project to target Linux-style and Windows environments.",
        },
        {
          title: "Safety boundaries",
          body:
            "File removal requires confirmation, but paths are otherwise unrestricted and operations modify the real filesystem. Error handling remains incomplete, and the repository has no automated tests.",
        },
      ],
      scopeNote:
        "This utility operates on real host files. It is neither a Linux kernel filesystem nor a sandboxed simulation, and it does not implement directory creation.",
    },
  ],
  experience: [
    {
      id: "arx-advisory-devsecops-internship",
      type: "work",
      title: "DevSecOps Engineering Intern",
      organization: "ARX Advisory",
      location: "CFC Casablanca · On-site",
      startDate: "2026-07",
      endDate: "2026-08",
      dateLabel: "Jul 2026 — Aug 2026",
      summary:
        "Designed and developed a Security-by-Design DevSecOps platform aligned with the DevSecOps Maturity Model (DSOMM). The platform analyzes GitHub Actions CI/CD pipelines, evaluates security maturity, identifies gaps, and recommends controls spanning SAST, SCA, SBOM generation, open-source license compliance, secrets management, container image scanning, artifact signing, and DAST.",
      highlights: [
        "Modeled and integrated DevSecOps practices across the DSOMM framework.",
        "Established a structured approach for evaluating CI/CD security maturity.",
        "Identified key pipeline security gaps, including missing SAST, license compliance, and container image scanning.",
        "Implemented progressive security controls based on pipeline maturity levels.",
        "Automated security assessment within GitHub Actions, reducing reliance on manual security reviews.",
        "Improved security visibility, consistency, traceability, and automation throughout the software development lifecycle.",
        "Established a roadmap toward DSOMM Level 3 maturity across the targeted dimensions.",
      ],
    },
    {
      id: "ensah-engineering-cycle",
      type: "education",
      title: "Engineering Cycle — Computer Science",
      organization: "National School of Applied Sciences of Al Hoceima (ENSAH)",
      startDate: "2023",
      summary:
        "Current academic engineering journey in Computer Science, combining software engineering fundamentals with backend, systems, infrastructure, security, and AI exploration.",
      highlights: [],
    },
    {
      id: "baccalaureate-physical-sciences",
      type: "education",
      title: "Baccalaureate — Physical Sciences, French Option",
      organization: "Baccalaureate",
      startDate: "2023",
      endDate: "2023",
      dateLabel: "2023",
      summary: "Completed with Highest Honors.",
      highlights: [],
    },
  ],
  certifications: [
    {
      issuer: "The Linux Foundation",
      credentials: [
        { title: "Introduction to Linux (LFS 101)", issued: "Aug 2025" },
        { title: "Introduction to DevOps and Site Reliability Engineering (LFS162)" },
      ],
    },
    {
      issuer: "Oracle",
      credentials: [
        { title: "Oracle Cloud Infrastructure 2025 Certified AI Foundations Associate" },
      ],
    },
    {
      issuer: "Cisco",
      credentials: [{ title: "Junior Cybersecurity Analyst", issued: "Jun 2025" }],
    },
    {
      issuer: "freeCodeCamp",
      credentials: [{ title: "JavaScript Algorithms and Data Structures", issued: "Sep 2024" }],
    },
    {
      issuer: "Anthropic",
      credentials: [{ title: "Claude Code In Action" }],
    },
    {
      issuer: "HackerRank",
      credentials: [
        { title: "Problem Solving with JavaScript" },
        { title: "SQL (Advanced)" },
        { title: "SQL (Intermediate)" },
        { title: "Problem Solving (Intermediate)" },
      ],
    },
    {
      issuer: "Amazon Web Services (AWS)",
      credentials: [{ title: "AWS Cloud Practitioner Essentials", issued: "Aug 2025" }],
    },
    {
      issuer: "Meta",
      credentials: [
        {
          title: "Version Control",
          url: "https://coursera.org/share/04f5471457cd06095bcccb44644d6a6",
        },
        { title: "Programming with JavaScript" },
      ],
    },
    {
      issuer: "365 Data Science",
      credentials: [
        { title: "Git and GitHub" },
        { title: "Intro to Shell" },
      ],
    },
    {
      issuer: "Google",
      credentials: [
        { title: "Google AI", issued: "Mar 2026", credentialId: "5FXZ2RO2SVSP" },
      ],
    },
    {
      issuer: "IBM",
      credentials: [
        { title: "Introduction to Software Engineering", issued: "May 2026", credentialId: "N1ITSW57XTNB" },
      ],
    },
    {
      issuer: "Coursera",
      credentials: [
        { title: "Master Full-Stack Web Development with Laravel & PHP" },
        { title: "Learn Object-Oriented Programming with PHP" },
      ],
    },
  ],
  publication: {
    topic: "REST APIs in Java",
    title: "",
    authors: ["Oussama Hmoute"],
    venue: "",
    year: "",
    url: "",
    verified: false,
  },
  currentlyBuilding: {
    project: "",
    focus: "",
    learning: "",
    objective: "",
  },
};

export function getMonogram(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

export function hasCurrentlyBuilding(content: Portfolio["currentlyBuilding"] = portfolio.currentlyBuilding) {
  return Object.values(content).some(Boolean);
}

export function hasPublication() {
  const publication = portfolio.publication;
  return publication.verified && Boolean(publication.title && publication.url);
}

export function getProjectBySlug(slug: string) {
  return portfolio.projects.find((project) => project.slug === slug);
}
