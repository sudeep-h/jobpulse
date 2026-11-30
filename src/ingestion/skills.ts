import type { ExtractedSkill } from "@/ingestion/types";

interface SkillDefinition {
  name: string;
  normalized: string;
  category: string;
  aliases: string[];
}

const SKILL_DICTIONARY: SkillDefinition[] = [
  // Languages
  { name: "TypeScript", normalized: "typescript", category: "Language", aliases: ["typescript"] },
  { name: "JavaScript", normalized: "javascript", category: "Language", aliases: ["javascript", "ecmascript"] },
  { name: "Python", normalized: "python", category: "Language", aliases: ["python"] },
  { name: "Java", normalized: "java", category: "Language", aliases: ["java"] },
  { name: "Go", normalized: "go", category: "Language", aliases: ["golang", "go"] },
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
  { name: "React", normalized: "react", category: "Frontend", aliases: ["react", "reactjs", "react.js"] },
  { name: "Next.js", normalized: "nextjs", category: "Frontend", aliases: ["next.js", "nextjs"] },
  { name: "Angular", normalized: "angular", category: "Frontend", aliases: ["angular"] },
  { name: "Vue.js", normalized: "vuejs", category: "Frontend", aliases: ["vue.js", "vuejs"] },
  { name: "Tailwind CSS", normalized: "tailwind-css", category: "Frontend", aliases: ["tailwind css", "tailwindcss"] },
  { name: "HTML", normalized: "html", category: "Frontend", aliases: ["html", "html5"] },
  { name: "CSS", normalized: "css", category: "Frontend", aliases: ["css", "css3"] },
  { name: "Redux", normalized: "redux", category: "Frontend", aliases: ["redux"] },

  // Backend & APIs
  { name: "Node.js", normalized: "nodejs", category: "Backend", aliases: ["node.js", "nodejs"] },
  { name: "Express", normalized: "express", category: "Backend", aliases: ["express.js", "expressjs"] },
  { name: "NestJS", normalized: "nestjs", category: "Backend", aliases: ["nestjs"] },
  { name: "Spring Boot", normalized: "spring-boot", category: "Backend", aliases: ["spring boot", "springboot"] },
  { name: "Django", normalized: "django", category: "Backend", aliases: ["django"] },
  { name: "FastAPI", normalized: "fastapi", category: "Backend", aliases: ["fastapi"] },
  { name: "Flask", normalized: "flask", category: "Backend", aliases: ["flask"] },
  { name: "Ruby on Rails", normalized: "ruby-on-rails", category: "Backend", aliases: ["ruby on rails", "rails"] },
  { name: "GraphQL", normalized: "graphql", category: "Backend", aliases: ["graphql"] },
  { name: "REST API", normalized: "rest-api", category: "Backend", aliases: ["rest api", "restful", "rest apis"] },
  { name: "gRPC", normalized: "grpc", category: "Backend", aliases: ["grpc"] },
  { name: "Microservices", normalized: "microservices", category: "Backend", aliases: ["microservices", "microservice"] },

  // Databases & Messaging
  { name: "PostgreSQL", normalized: "postgresql", category: "Database", aliases: ["postgresql", "postgres"] },
  { name: "MySQL", normalized: "mysql", category: "Database", aliases: ["mysql"] },
  { name: "MongoDB", normalized: "mongodb", category: "Database", aliases: ["mongodb", "mongo"] },
  { name: "Redis", normalized: "redis", category: "Database", aliases: ["redis"] },
  { name: "Elasticsearch", normalized: "elasticsearch", category: "Database", aliases: ["elasticsearch", "opensearch"] },
  { name: "Apache Kafka", normalized: "kafka", category: "Database", aliases: ["kafka", "apache kafka"] },
  { name: "Cassandra", normalized: "cassandra", category: "Database", aliases: ["cassandra"] },
  { name: "DynamoDB", normalized: "dynamodb", category: "Database", aliases: ["dynamodb"] },
  { name: "ClickHouse", normalized: "clickhouse", category: "Database", aliases: ["clickhouse"] },
  { name: "Prisma", normalized: "prisma", category: "Database", aliases: ["prisma"] },

  // Cloud & DevOps
  { name: "AWS", normalized: "aws", category: "Cloud & DevOps", aliases: ["aws", "amazon web services"] },
  { name: "GCP", normalized: "gcp", category: "Cloud & DevOps", aliases: ["gcp", "google cloud", "google cloud platform"] },
  { name: "Azure", normalized: "azure", category: "Cloud & DevOps", aliases: ["azure", "microsoft azure"] },
  { name: "Docker", normalized: "docker", category: "Cloud & DevOps", aliases: ["docker"] },
  { name: "Kubernetes", normalized: "kubernetes", category: "Cloud & DevOps", aliases: ["kubernetes", "k8s"] },
  { name: "Terraform", normalized: "terraform", category: "Cloud & DevOps", aliases: ["terraform"] },
  { name: "Ansible", normalized: "ansible", category: "Cloud & DevOps", aliases: ["ansible"] },
  { name: "Jenkins", normalized: "jenkins", category: "Cloud & DevOps", aliases: ["jenkins"] },
  { name: "GitHub Actions", normalized: "github-actions", category: "Cloud & DevOps", aliases: ["github actions"] },
  { name: "CI/CD", normalized: "ci-cd", category: "Cloud & DevOps", aliases: ["ci/cd", "cicd"] },
  { name: "Linux", normalized: "linux", category: "Cloud & DevOps", aliases: ["linux"] },
  { name: "Nginx", normalized: "nginx", category: "Cloud & DevOps", aliases: ["nginx"] },
  { name: "Prometheus", normalized: "prometheus", category: "Cloud & DevOps", aliases: ["prometheus"] },
  { name: "Grafana", normalized: "grafana", category: "Cloud & DevOps", aliases: ["grafana"] },

  // Data & AI/ML
  { name: "Apache Spark", normalized: "spark", category: "Data & AI", aliases: ["apache spark", "pyspark", "spark"] },
  { name: "Databricks", normalized: "databricks", category: "Data & AI", aliases: ["databricks"] },
  { name: "Snowflake", normalized: "snowflake", category: "Data & AI", aliases: ["snowflake"] },
  { name: "Airflow", normalized: "airflow", category: "Data & AI", aliases: ["airflow", "apache airflow"] },
  { name: "dbt", normalized: "dbt", category: "Data & AI", aliases: ["dbt"] },
  { name: "PyTorch", normalized: "pytorch", category: "Data & AI", aliases: ["pytorch"] },
  { name: "TensorFlow", normalized: "tensorflow", category: "Data & AI", aliases: ["tensorflow"] },
  { name: "Machine Learning", normalized: "machine-learning", category: "Data & AI", aliases: ["machine learning"] },
  { name: "LLM", normalized: "llm", category: "Data & AI", aliases: ["llm", "llms", "large language model", "large language models"] },
  { name: "RAG", normalized: "rag", category: "Data & AI", aliases: ["retrieval augmented generation", "retrieval-augmented generation"] },

  // Testing & Mobile
  { name: "Playwright", normalized: "playwright", category: "Testing", aliases: ["playwright"] },
  { name: "Cypress", normalized: "cypress", category: "Testing", aliases: ["cypress"] },
  { name: "Selenium", normalized: "selenium", category: "Testing", aliases: ["selenium"] },
  { name: "Jest", normalized: "jest", category: "Testing", aliases: ["jest"] },
  { name: "Vitest", normalized: "vitest", category: "Testing", aliases: ["vitest"] },
  { name: "React Native", normalized: "react-native", category: "Mobile", aliases: ["react native"] },
  { name: "Android", normalized: "android", category: "Mobile", aliases: ["android"] },
  { name: "iOS", normalized: "ios", category: "Mobile", aliases: ["ios"] },
];

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildAliasPattern(alias: string): RegExp {
  const escaped = escapeRegExp(alias);
  // Special handling for symbols like c++, c#, ci/cd where \b fails at + or #
  const prefix = /^[a-z0-9]/i.test(alias) ? "(?<![a-z0-9_.-])" : "(?<![a-z0-9_])";
  const suffix = /[a-z0-9]$/i.test(alias) ? "(?![a-z0-9_#+])" : "(?![a-z0-9_])";
  return new RegExp(`${prefix}${escaped}${suffix}`, "i");
}

const COMPILED_SKILLS = SKILL_DICTIONARY.map((skill) => ({
  ...skill,
  patterns: skill.aliases.map(buildAliasPattern),
}));

/**
 * Deterministically extract IT skills from a job title and description
 * using the curated JobPulse skill dictionary.
 */
export function extractSkillsFromText(title: string, descriptionText: string): ExtractedSkill[] {
  const titleText = title ?? "";
  const bodyText = descriptionText ?? "";
  const combined = `${titleText}\n${bodyText}`;

  const matched: ExtractedSkill[] = [];
  for (const skill of COMPILED_SKILLS) {
    // Avoid matching English verb "go" unless uppercase "Go" or paired with "Golang"
    if (skill.normalized === "go") {
      const hasGolang = /\bgolang\b/i.test(combined);
      const hasCapitalGo = /(?<![a-z0-9_.-])Go(?![a-z0-9_#+.-])/.test(combined);
      if (!hasGolang && !hasCapitalGo) {
        continue;
      }
    } else if (!skill.patterns.some((pattern) => pattern.test(combined))) {
      continue;
    }

    const inTitle =
      skill.normalized === "go"
        ? /\bgolang\b/i.test(titleText) || /(?<![a-z0-9_.-])Go(?![a-z0-9_#+.-])/.test(titleText)
        : skill.patterns.some((pattern) => pattern.test(titleText));

    matched.push({
      skillName: skill.name,
      normalizedSkill: skill.normalized,
      category: skill.category,
      isRequired: true,
      weight: inTitle ? 1.5 : 1.0,
    });
  }

  return matched;
}
