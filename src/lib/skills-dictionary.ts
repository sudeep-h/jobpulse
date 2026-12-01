export interface SkillDefinition {
  name: string;
  normalized: string;
  category: string;
  aliases: string[];
  /** Optional aliases matched with case sensitivity to avoid common English false positives. */
  caseSensitiveAliases?: string[];
}

export interface CompiledSkill extends SkillDefinition {
  patterns: RegExp[];
  caseSensitivePatterns: RegExp[];
}

export const SKILL_DICTIONARY: SkillDefinition[] = [
  // Languages
  {
    name: "TypeScript",
    normalized: "typescript",
    category: "Language",
    aliases: ["typescript"],
    caseSensitiveAliases: ["TS"],
  },
  {
    name: "JavaScript",
    normalized: "javascript",
    category: "Language",
    aliases: ["javascript", "ecmascript"],
    caseSensitiveAliases: ["JS"],
  },
  { name: "Python", normalized: "python", category: "Language", aliases: ["python"] },
  { name: "Java", normalized: "java", category: "Language", aliases: ["java"] },
  {
    name: "Go",
    normalized: "go",
    category: "Language",
    aliases: ["golang"],
    caseSensitiveAliases: ["Go"],
  },
  { name: "Rust", normalized: "rust", category: "Language", aliases: ["rust"] },
  { name: "C++", normalized: "cpp", category: "Language", aliases: ["c++"] },
  { name: "C#", normalized: "csharp", category: "Language", aliases: ["c#"] },
  { name: "Kotlin", normalized: "kotlin", category: "Language", aliases: ["kotlin"] },
  { name: "Swift", normalized: "swift", category: "Language", aliases: ["swift"] },
  { name: "Scala", normalized: "scala", category: "Language", aliases: ["scala"] },
  { name: "Ruby", normalized: "ruby", category: "Language", aliases: ["ruby"] },
  { name: "PHP", normalized: "php", category: "Language", aliases: ["php"] },
  { name: "SQL", normalized: "sql", category: "Language", aliases: ["sql"] },

  // Frontend
  {
    name: "React",
    normalized: "react",
    category: "Frontend",
    aliases: ["react", "reactjs", "react.js"],
  },
  {
    name: "Next.js",
    normalized: "nextjs",
    category: "Frontend",
    aliases: ["next.js", "nextjs"],
  },
  { name: "Angular", normalized: "angular", category: "Frontend", aliases: ["angular", "angularjs"] },
  {
    name: "Vue.js",
    normalized: "vuejs",
    category: "Frontend",
    aliases: ["vue.js", "vuejs"],
    caseSensitiveAliases: ["Vue"],
  },
  {
    name: "Tailwind CSS",
    normalized: "tailwind-css",
    category: "Frontend",
    aliases: ["tailwind css", "tailwindcss", "tailwind"],
  },
  { name: "HTML", normalized: "html", category: "Frontend", aliases: ["html", "html5"] },
  { name: "CSS", normalized: "css", category: "Frontend", aliases: ["css", "css3"] },
  { name: "Redux", normalized: "redux", category: "Frontend", aliases: ["redux"] },

  // Backend & APIs
  {
    name: "Node.js",
    normalized: "nodejs",
    category: "Backend",
    aliases: ["node.js", "nodejs"],
    caseSensitiveAliases: ["Node"],
  },
  {
    name: "Express",
    normalized: "express",
    category: "Backend",
    aliases: ["express.js", "expressjs"],
    caseSensitiveAliases: ["Express"],
  },
  { name: "Fastify", normalized: "fastify", category: "Backend", aliases: ["fastify"] },
  { name: "NestJS", normalized: "nestjs", category: "Backend", aliases: ["nestjs", "nest.js"] },
  {
    name: "Spring Boot",
    normalized: "spring-boot",
    category: "Backend",
    aliases: ["spring boot", "springboot"],
  },
  { name: "Django", normalized: "django", category: "Backend", aliases: ["django"] },
  { name: "FastAPI", normalized: "fastapi", category: "Backend", aliases: ["fastapi"] },
  { name: "Flask", normalized: "flask", category: "Backend", aliases: ["flask"] },
  {
    name: "Ruby on Rails",
    normalized: "ruby-on-rails",
    category: "Backend",
    aliases: ["ruby on rails", "rails"],
  },
  { name: "GraphQL", normalized: "graphql", category: "Backend", aliases: ["graphql"] },
  {
    name: "REST API",
    normalized: "rest-api",
    category: "Backend",
    aliases: ["rest api", "restful", "rest apis"],
  },
  { name: "gRPC", normalized: "grpc", category: "Backend", aliases: ["grpc"] },
  {
    name: "Microservices",
    normalized: "microservices",
    category: "Backend",
    aliases: ["microservices", "microservice"],
  },

  // Databases & Messaging
  {
    name: "PostgreSQL",
    normalized: "postgresql",
    category: "Database",
    aliases: ["postgresql", "postgres"],
  },
  { name: "MySQL", normalized: "mysql", category: "Database", aliases: ["mysql"] },
  {
    name: "MongoDB",
    normalized: "mongodb",
    category: "Database",
    aliases: ["mongodb", "mongo"],
  },
  { name: "Redis", normalized: "redis", category: "Database", aliases: ["redis"] },
  { name: "Memcached", normalized: "memcached", category: "Database", aliases: ["memcached"] },
  {
    name: "Elasticsearch",
    normalized: "elasticsearch",
    category: "Database",
    aliases: ["elasticsearch", "opensearch"],
  },
  {
    name: "Apache Kafka",
    normalized: "kafka",
    category: "Database",
    aliases: ["kafka", "apache kafka"],
  },
  { name: "Cassandra", normalized: "cassandra", category: "Database", aliases: ["cassandra"] },
  { name: "DynamoDB", normalized: "dynamodb", category: "Database", aliases: ["dynamodb"] },
  { name: "ClickHouse", normalized: "clickhouse", category: "Database", aliases: ["clickhouse"] },
  { name: "Prisma", normalized: "prisma", category: "Database", aliases: ["prisma"] },

  // Cloud & DevOps
  {
    name: "AWS",
    normalized: "aws",
    category: "Cloud & DevOps",
    aliases: ["aws", "amazon web services"],
  },
  {
    name: "GCP",
    normalized: "gcp",
    category: "Cloud & DevOps",
    aliases: ["gcp", "google cloud", "google cloud platform"],
  },
  {
    name: "Azure",
    normalized: "azure",
    category: "Cloud & DevOps",
    aliases: ["azure", "microsoft azure"],
  },
  { name: "Docker", normalized: "docker", category: "Cloud & DevOps", aliases: ["docker"] },
  {
    name: "Kubernetes",
    normalized: "kubernetes",
    category: "Cloud & DevOps",
    aliases: ["kubernetes", "k8s"],
  },
  { name: "Terraform", normalized: "terraform", category: "Cloud & DevOps", aliases: ["terraform"] },
  { name: "Ansible", normalized: "ansible", category: "Cloud & DevOps", aliases: ["ansible"] },
  { name: "Jenkins", normalized: "jenkins", category: "Cloud & DevOps", aliases: ["jenkins"] },
  {
    name: "GitHub Actions",
    normalized: "github-actions",
    category: "Cloud & DevOps",
    aliases: ["github actions"],
  },
  {
    name: "CI/CD",
    normalized: "ci-cd",
    category: "Cloud & DevOps",
    aliases: ["ci/cd", "cicd"],
  },
  { name: "Linux", normalized: "linux", category: "Cloud & DevOps", aliases: ["linux"] },
  { name: "Nginx", normalized: "nginx", category: "Cloud & DevOps", aliases: ["nginx"] },
  {
    name: "Prometheus",
    normalized: "prometheus",
    category: "Cloud & DevOps",
    aliases: ["prometheus"],
  },
  { name: "Grafana", normalized: "grafana", category: "Cloud & DevOps", aliases: ["grafana"] },

  // Data & AI/ML
  {
    name: "Apache Spark",
    normalized: "spark",
    category: "Data & AI",
    aliases: ["apache spark", "pyspark", "spark"],
  },
  { name: "Databricks", normalized: "databricks", category: "Data & AI", aliases: ["databricks"] },
  { name: "Snowflake", normalized: "snowflake", category: "Data & AI", aliases: ["snowflake"] },
  {
    name: "Airflow",
    normalized: "airflow",
    category: "Data & AI",
    aliases: ["airflow", "apache airflow"],
  },
  { name: "dbt", normalized: "dbt", category: "Data & AI", aliases: ["dbt"] },
  { name: "PyTorch", normalized: "pytorch", category: "Data & AI", aliases: ["pytorch"] },
  { name: "TensorFlow", normalized: "tensorflow", category: "Data & AI", aliases: ["tensorflow"] },
  {
    name: "Machine Learning",
    normalized: "machine-learning",
    category: "Data & AI",
    aliases: ["machine learning"],
  },
  {
    name: "LLM",
    normalized: "llm",
    category: "Data & AI",
    aliases: ["llm", "llms", "large language model", "large language models"],
  },
  {
    name: "RAG",
    normalized: "rag",
    category: "Data & AI",
    aliases: ["retrieval augmented generation", "retrieval-augmented generation"],
    caseSensitiveAliases: ["RAG"],
  },

  // Testing & Mobile
  { name: "Playwright", normalized: "playwright", category: "Testing", aliases: ["playwright"] },
  { name: "Cypress", normalized: "cypress", category: "Testing", aliases: ["cypress"] },
  { name: "Selenium", normalized: "selenium", category: "Testing", aliases: ["selenium"] },
  { name: "Jest", normalized: "jest", category: "Testing", aliases: ["jest"] },
  { name: "Vitest", normalized: "vitest", category: "Testing", aliases: ["vitest"] },
  {
    name: "React Native",
    normalized: "react-native",
    category: "Mobile",
    aliases: ["react native"],
  },
  { name: "Android", normalized: "android", category: "Mobile", aliases: ["android"] },
  { name: "iOS", normalized: "ios", category: "Mobile", aliases: ["ios"] },
];

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildAliasPattern(alias: string, caseSensitive = false): RegExp {
  const escaped = escapeRegExp(alias);
  // Boundary guards preserve symbols like c++, c#, ci/cd where \b fails at + or #
  const prefix = /^[a-z0-9]/i.test(alias) ? "(?<![a-z0-9_.-])" : "(?<![a-z0-9_])";
  const suffix = /[a-z0-9]$/i.test(alias) ? "(?![a-z0-9_#+])" : "(?![a-z0-9_])";
  return new RegExp(`${prefix}${escaped}${suffix}`, caseSensitive ? "" : "i");
}

export const COMPILED_SKILLS: CompiledSkill[] = SKILL_DICTIONARY.map((skill) => ({
  ...skill,
  patterns: skill.aliases.map((alias) => buildAliasPattern(alias, false)),
  caseSensitivePatterns: (skill.caseSensitiveAliases ?? []).map((alias) =>
    buildAliasPattern(alias, true),
  ),
}));

const ALIAS_LOOKUP = new Map<string, SkillDefinition>();
for (const skill of SKILL_DICTIONARY) {
  ALIAS_LOOKUP.set(skill.name.toLowerCase(), skill);
  ALIAS_LOOKUP.set(skill.normalized.toLowerCase(), skill);
  for (const alias of skill.aliases) {
    ALIAS_LOOKUP.set(alias.toLowerCase(), skill);
  }
  for (const alias of skill.caseSensitiveAliases ?? []) {
    ALIAS_LOOKUP.set(alias.toLowerCase(), skill);
  }
}

/** Check whether a compiled skill matches anywhere inside the given text. */
export function skillMatchesText(skill: CompiledSkill, text: string): boolean {
  if (!text) return false;
  return (
    skill.patterns.some((pattern) => pattern.test(text)) ||
    skill.caseSensitivePatterns.some((pattern) => pattern.test(text))
  );
}

/** Look up canonical skill metadata from any known alias or normalized slug. */
export function resolveCanonicalSkill(rawSkill: string): SkillDefinition | null {
  const key = rawSkill.trim().toLowerCase();
  if (!key) return null;
  return ALIAS_LOOKUP.get(key) ?? null;
}

/** Return all canonical skills matched in the provided plain text. */
export function matchSkillsInText(text: string): SkillDefinition[] {
  if (!text) return [];
  return COMPILED_SKILLS.filter((skill) => skillMatchesText(skill, text));
}

/**
 * Curated canonical skill-family adjacency map used for partial match credit.
 * Keys and values are canonical skill names from `SKILL_DICTIONARY`.
 */
export const RELATED_SKILLS: Record<string, readonly string[]> = {
  PostgreSQL: ["MySQL", "MongoDB"],
  MySQL: ["PostgreSQL", "MongoDB"],
  MongoDB: ["PostgreSQL", "MySQL"],
  Express: ["Fastify", "NestJS"],
  Fastify: ["Express", "NestJS"],
  NestJS: ["Express", "Fastify", "Node.js"],
  AWS: ["GCP", "Azure"],
  GCP: ["AWS", "Azure"],
  Azure: ["AWS", "GCP"],
  React: ["Next.js", "Vue.js"],
  "Next.js": ["React", "Vue.js"],
  "Vue.js": ["React", "Next.js", "Angular"],
  Angular: ["React", "Vue.js"],
  Jest: ["Vitest"],
  Vitest: ["Jest"],
  Redis: ["Memcached"],
  Memcached: ["Redis"],
  Docker: ["Kubernetes"],
  Kubernetes: ["Docker"],
  TypeScript: ["JavaScript"],
  JavaScript: ["TypeScript"],
  Django: ["FastAPI", "Flask"],
  FastAPI: ["Django", "Flask"],
  Flask: ["Django", "FastAPI"],
  PyTorch: ["TensorFlow"],
  TensorFlow: ["PyTorch"],
  Playwright: ["Cypress", "Selenium"],
  Cypress: ["Playwright", "Selenium"],
  Selenium: ["Playwright", "Cypress"],
  "GitHub Actions": ["CI/CD", "Jenkins"],
  Jenkins: ["CI/CD", "GitHub Actions"],
  "CI/CD": ["GitHub Actions", "Jenkins"],
  "Tailwind CSS": ["CSS"],
};

/** Return canonical adjacent skills for partial credit matching. */
export function getRelatedSkills(canonicalSkill: string): readonly string[] {
  const resolved = resolveCanonicalSkill(canonicalSkill);
  const key = resolved?.name ?? canonicalSkill;
  return RELATED_SKILLS[key] ?? [];
}

export interface ClassifiedJobSkills {
  requiredSkills: string[];
  preferredSkills: string[];
}

function classifyJobSectionLine(line: string): "required" | "preferred" | null {
  const cleaned = line
    .replace(/^[\-*•·#]+\s*/, "")
    .replace(/[:\-–—\s]+$/, "")
    .trim();

  if (!cleaned || cleaned.length > 70) {
    return null;
  }

  if (
    /^(?:nice\s*to\s*have|preferred(?:\s+qualifications|\s+skills|\s+experience)?|bonus(?:\s+points|\s+skills)?|good\s*to\s*have|desired(?:\s+skills)?|optional|plus|what\s+sets\s+you\s+apart)$/i.test(
      cleaned,
    )
  ) {
    return "preferred";
  }

  if (
    /^(?:requirements?|required(?:\s+skills|\s+qualifications)?|must\s*have|qualifications?|minimum\s+qualifications?|basic\s+qualifications?|what\s+you\s+bring|what\s+we(?:'re|\s+are)\s+looking\s+for|core\s+skills|skills\s+required)$/i.test(
      cleaned,
    )
  ) {
    return "required";
  }

  return null;
}

/**
 * Partition job skills into `requiredSkills` vs `preferredSkills` using
 * persisted `isRequired` flags and section cues in the job description text.
 */
export function classifyJobSkills(
  descriptionText: string,
  jobSkills: Array<{ skillName: string; isRequired?: boolean }>,
): ClassifiedJobSkills {
  const canonicalNames: string[] = [];
  const seenInput = new Set<string>();
  const explicitlyOptional = new Set<string>();

  for (const item of jobSkills) {
    const resolved = resolveCanonicalSkill(item.skillName);
    const canonical = resolved?.name ?? item.skillName.trim();
    if (!canonical) continue;
    if (!seenInput.has(canonical)) {
      seenInput.add(canonical);
      canonicalNames.push(canonical);
    }
    if (item.isRequired === false) {
      explicitlyOptional.add(canonical);
    }
  }

  if (canonicalNames.length === 0) {
    return { requiredSkills: [], preferredSkills: [] };
  }

  const lines = (descriptionText ?? "").replace(/\r\n?/g, "\n").split("\n");
  const requiredLines: string[] = [];
  const preferredLines: string[] = [];

  let activeSection: "required" | "preferred" | "neutral" = "neutral";
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const heading = classifyJobSectionLine(line);
    if (heading) {
      activeSection = heading;
      continue;
    }

    // Detect inline cues like "Nice to have: Kubernetes" or "GraphQL is a plus"
    if (
      activeSection === "preferred" ||
      /^(?:nice\s*to\s*have|preferred|bonus|good\s*to\s*have)\s*[:\-]/i.test(line) ||
      /\b(?:is\s+a\s+plus|bonus\s+if|nice\s+to\s+have|preferred\s+but\s+not\s+required)\b/i.test(
        line,
      )
    ) {
      preferredLines.push(line);
    } else if (activeSection === "required") {
      requiredLines.push(line);
    }
  }

  const requiredBucket = requiredLines.join("\n");
  const preferredBucket = preferredLines.join("\n");

  const requiredMatched = new Set(matchSkillsInText(requiredBucket).map((s) => s.name));
  const preferredMatched = new Set(matchSkillsInText(preferredBucket).map((s) => s.name));

  const requiredSkills: string[] = [];
  const preferredSkills: string[] = [];

  for (const skill of canonicalNames) {
    if (explicitlyOptional.has(skill)) {
      preferredSkills.push(skill);
      continue;
    }

    if (preferredMatched.has(skill) && !requiredMatched.has(skill)) {
      preferredSkills.push(skill);
    } else {
      requiredSkills.push(skill);
    }
  }

  return { requiredSkills, preferredSkills };
}
