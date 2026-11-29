/**
 * A dictionary of common skills with their aliases. It lets the app find the skills a job
 * asks for and compare them with a resume, even when no AI provider is configured.
 * Format: "Canonical name|alias|alias".
 */
const RAW = [
  // Languages
  "Python", "JavaScript|js|ecmascript", "TypeScript|ts", "Java", "Kotlin", "Swift", "Go|golang", "Rust", "C", "C++|cpp",
  "C#|c sharp|csharp", "PHP", "Ruby", "Scala", "R|r programming|r language", "MATLAB", "Julia", "Perl", "Dart", "Elixir",
  "SQL", "Bash|shell scripting|shell", "PowerShell", "HTML|html5", "CSS|css3", "Solidity",
  // Frontend
  "React|react.js|reactjs", "Next.js|nextjs|next js", "Vue|vue.js|vuejs", "Nuxt|nuxt.js", "Angular", "Svelte", "Redux",
  "Tailwind CSS|tailwind|tailwindcss", "Sass|scss", "jQuery", "Webpack", "Vite", "React Native", "Flutter",
  // Backend
  "Node.js|node|nodejs", "Express|express.js|expressjs", "NestJS|nest.js", "Django", "Flask", "FastAPI", "Spring|spring boot",
  "Ruby on Rails|rails", "Laravel", ".NET|dotnet|asp.net", "GraphQL", "REST APIs|rest api|restful|rest", "gRPC",
  "Microservices|microservice", "WebSockets|websocket",
  // Data
  "PostgreSQL|postgres", "MySQL", "SQLite", "MongoDB|mongo", "Redis", "Elasticsearch|elastic search", "Cassandra",
  "DynamoDB", "Snowflake", "BigQuery|big query", "Redshift", "Databricks", "Apache Spark|spark|pyspark", "Hadoop",
  "Apache Kafka|kafka", "Apache Airflow|airflow", "dbt|data build tool", "ETL|elt", "Data pipelines|data pipeline",
  "Data warehousing|data warehouse", "Data modeling|data modelling", "Pandas", "NumPy", "SciPy", "Polars",
  "Power BI|powerbi", "Tableau", "Looker", "Excel|microsoft excel|ms excel", "Google Sheets", "Data analysis|data analytics",
  "Data visualization|data visualisation", "Statistics|statistical analysis", "A/B testing|ab testing|experimentation",
  "Supabase", "Firebase", "Prisma",
  // ML / AI
  "Machine learning|ml", "Deep learning", "TensorFlow", "PyTorch", "Keras", "scikit-learn|sklearn|scikit learn",
  "XGBoost", "NLP|natural language processing", "Computer vision", "LLMs|llm|large language models",
  "Generative AI|genai|gen ai", "Prompt engineering", "RAG|retrieval augmented generation", "LangChain", "Hugging Face|huggingface",
  "MLOps", "Time series|time series forecasting", "Feature engineering",
  // Cloud / DevOps
  "AWS|amazon web services", "Azure|microsoft azure", "GCP|google cloud|google cloud platform", "Docker", "Kubernetes|k8s",
  "Terraform", "Ansible", "CI/CD|ci cd|continuous integration", "GitHub Actions", "Jenkins", "GitLab CI", "Linux",
  "Nginx", "Serverless", "Vercel", "Git", "Prometheus", "Grafana", "Datadog",
  // Testing / practice
  "Unit testing|unit tests", "Jest", "Cypress", "Playwright", "Selenium", "Pytest", "TDD|test driven development",
  "Agile", "Scrum", "Kanban", "Jira", "Confluence", "System design", "Object-oriented programming|oop",
  "Data structures|algorithms",
  // Design / product
  "Figma", "UI design|ui", "UX design|ux|user experience", "Product management", "Wireframing", "User research",
  // Business / marketing / ops
  "SEO|search engine optimization", "Content writing|copywriting", "Social media", "Google Analytics|ga4",
  "Email marketing", "CRM|customer relationship management", "Salesforce", "HubSpot", "Customer support|customer service",
  "Project management", "Technical writing|documentation", "Communication|communication skills",
  "Stakeholder management", "Leadership|team leadership", "Mentoring", "Problem solving|problem-solving",
  "Research", "Presentation|presentations", "Accounting", "Financial analysis|financial modeling|financial modelling",
  "Recruiting|recruitment", "Sales", "Business development", "Operations",
  // Security
  "Cybersecurity|cyber security|information security", "OAuth", "Penetration testing|pen testing", "SIEM",
];

export interface SkillEntry {
  name: string;
  aliases: string[];
}

export const SKILLS: SkillEntry[] = RAW.map((line) => {
  const [name, ...aliases] = line.split("|");
  return { name, aliases: [name.toLowerCase(), ...aliases.map((a) => a.toLowerCase())] };
});

/** Lowercases and pads text so aliases can be matched as whole words, keeping c++, c# and .net intact. */
export function prepareText(text: string): string {
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9+#./\s-]/g, " ")
    .replace(/-/g, " ")
    .split(/\s+/)
    .map((t) => t.replace(/[./]+$/, "").replace(/^\/+/, ""))
    .filter(Boolean);
  return ` ${tokens.join(" ")} `;
}

function prepareAlias(alias: string): string {
  return prepareText(alias).trim();
}

const PREPARED = SKILLS.map((s) => ({ name: s.name, aliases: [...new Set(s.aliases.map(prepareAlias))] }));

// One-letter aliases ("R", "C") cause false matches in prose, so only accept them in skills lists.
const AMBIGUOUS = new Set(["r", "c", "go", "rest", "ui", "ux", "ml", "shell", "node", "spark", "ts", "js", "research", "sales", "operations", "presentation", "communication"]);

export function findSkills(text: string, opts: { strict?: boolean } = {}): string[] {
  const hay = prepareText(text);
  const found: string[] = [];
  for (const s of PREPARED) {
    const hit = s.aliases.some((a) => {
      if (opts.strict && AMBIGUOUS.has(a)) return false;
      return hay.includes(` ${a} `);
    });
    if (hit) found.push(s.name);
  }
  return found;
}

/** Maps a free-text skill ("ReactJS") to its canonical name ("React"), or returns it unchanged. */
export function canonicalSkill(name: string): string {
  const p = prepareAlias(name);
  const hit = PREPARED.find((s) => s.aliases.includes(p));
  return hit ? hit.name : name.trim();
}

export function sameSkill(a: string, b: string): boolean {
  return canonicalSkill(a).toLowerCase() === canonicalSkill(b).toLowerCase();
}

/**
 * Splits a job description into required and preferred parts using its own headings
 * ("Nice to have", "Bonus points", "Preferred qualifications").
 */
export function splitRequirements(description: string): { required: string; preferred: string } {
  const lines = description.split("\n");
  const preferredHeading = /^(-\s*)?(nice to have|nice-to-have|bonus|bonus points|preferred|preferred qualifications|pluses|it'?s a plus|good to have|desirable)\b/i;
  const otherHeading = /^(benefits|perks|what we offer|about us|about the company|compensation|why join|how to apply|our values)\b/i;
  const req: string[] = [];
  const pref: string[] = [];
  let mode: "req" | "pref" | "skip" = "req";
  for (const line of lines) {
    const t = line.trim();
    if (preferredHeading.test(t) && t.length < 60) mode = "pref";
    else if (otherHeading.test(t) && t.length < 60) mode = "skip";
    else if (/^(requirements|qualifications|what you('| wi)ll need|you have|must have|responsibilities|what you('| wi)ll do|about the role)\b/i.test(t) && t.length < 60) mode = "req";
    if (mode === "req") req.push(line);
    else if (mode === "pref") pref.push(line);
  }
  return { required: req.join("\n"), preferred: pref.join("\n") };
}

export interface JobSkills {
  required: string[];
  preferred: string[];
}

export function jobSkills(job: { title: string; description: string; tags: string[] }): JobSkills {
  const { required, preferred } = splitRequirements(job.description);
  const req = new Set([...findSkills(`${job.title}\n${required}`, { strict: true }), ...job.tags.flatMap((t) => findSkills(t))]);
  const pref = new Set(findSkills(preferred, { strict: true }).filter((s) => !req.has(s)));
  return { required: [...req], preferred: [...pref] };
}

/** Pulls the largest "N+ years" experience requirement out of a description. */
export function yearsRequired(description: string): number | null {
  const re = /(\d{1,2})\s*(?:\+|plus)?\s*(?:-|–|to)?\s*(\d{1,2})?\s*\+?\s*(?:years?|yrs?)(?:'|’)?\s*(?:of\s+)?(?:[a-z/,-]+\s+){0,5}?(?:experience|exp\b)/gi;
  let best: number | null = null;
  for (const m of description.matchAll(re)) {
    const n = Number(m[1]);
    if (n > 0 && n <= 20 && (best === null || n > best)) best = n;
  }
  return best;
}
