import { describe, expect, it } from "vitest";
import {
  analyzeResumeText,
  estimateExperienceYears,
  validateResumeFile,
} from "@/lib/resume-parser";
import {
  DOCX_MIME_TYPE,
  MAX_RESUME_FILE_SIZE_BYTES,
  PDF_MIME_TYPE,
} from "@/lib/resume-types";

describe("Resume Parser & Skill Extraction", () => {
  describe("validateResumeFile (magic bytes & size)", () => {
    it("accepts valid PDF and DOCX magic bytes within size limits", () => {
      const validPdf = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj", "utf8");
      const validDocx = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x06, 0x00]);

      expect(validateResumeFile(validPdf, PDF_MIME_TYPE, "resume.pdf")).toEqual({
        mimeType: PDF_MIME_TYPE,
        extension: "pdf",
      });

      expect(validateResumeFile(validDocx, DOCX_MIME_TYPE, "resume.docx")).toEqual({
        mimeType: DOCX_MIME_TYPE,
        extension: "docx",
      });
    });

    it("rejects spoofed .exe or plain .txt payloads disguised as PDF or DOCX", () => {
      const exeHeader = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00]); // MZ...
      const txtPayload = Buffer.from("Hello, I am plain text pretending to be a PDF.", "utf8");

      expect(() => validateResumeFile(exeHeader, PDF_MIME_TYPE, "malware.pdf")).toThrow(
        /magic bytes/i,
      );
      expect(() => validateResumeFile(exeHeader, DOCX_MIME_TYPE, "malware.docx")).toThrow(
        /magic bytes/i,
      );
      expect(() => validateResumeFile(txtPayload, PDF_MIME_TYPE, "notes.pdf")).toThrow(
        /magic bytes/i,
      );
      expect(() =>
        validateResumeFile(txtPayload, "text/plain", "notes.txt"),
      ).toThrow(/unsupported file format/i);
      expect(() =>
        validateResumeFile(exeHeader, "application/x-msdownload", "app.exe"),
      ).toThrow(/unsupported file format/i);
    });

    it("rejects empty files and files larger than 4 MB", () => {
      expect(() => validateResumeFile(Buffer.alloc(0), PDF_MIME_TYPE, "empty.pdf")).toThrow(
        /empty/i,
      );

      const oversized = Buffer.concat([
        Buffer.from("%PDF-1.4"),
        Buffer.alloc(MAX_RESUME_FILE_SIZE_BYTES),
      ]);
      expect(() => validateResumeFile(oversized, PDF_MIME_TYPE, "large.pdf")).toThrow(/4 MB/i);
    });
  });

  describe("analyzeResumeText (canonical aliases, sections, roles, experience)", () => {
    it("normalizes skill aliases and tracks section context with experience priority", () => {
      const resumeText = `
        Summary
        Full Stack Engineer passionate about ReactJS and scalable systems.

        Work Experience
        Senior Software Engineer — Acme India (Jan 2021 - Present)
        - Built distributed APIs using NodeJS, Postgres, and Redis.
        - Deployed microservices on AWS using Docker and ReactJS dashboards.

        Technical Skills
        Languages: TS, JS, Python
        Infrastructure: K8s, Docker, Terraform

        Education
        B.Tech in Computer Science (2016 - 2020)
      `;

      const result = analyzeResumeText(resumeText, new Date("2026-12-01T00:00:00Z"));
      const skillMap = new Map(result.skills.map((s) => [s.name, s.source]));

      expect(skillMap.get("Node.js")).toBe("experience");
      expect(skillMap.get("PostgreSQL")).toBe("experience");
      expect(skillMap.get("Redis")).toBe("experience");
      expect(skillMap.get("AWS")).toBe("experience");
      // ReactJS appears in both Summary (general) and Experience -> experience wins
      expect(skillMap.get("React")).toBe("experience");
      // Docker appears in both Experience and Skills -> experience wins
      expect(skillMap.get("Docker")).toBe("experience");
      // Skills-only items retain skills_section context
      expect(skillMap.get("TypeScript")).toBe("skills_section");
      expect(skillMap.get("JavaScript")).toBe("skills_section");
      expect(skillMap.get("Kubernetes")).toBe("skills_section");
      expect(skillMap.get("Terraform")).toBe("skills_section");

      expect(result.detectedRoles).toContain("Senior Software Engineer");
      expect(result.detectedRoles).toContain("Full Stack Engineer");
      expect(result.wordCount).toBeGreaterThan(20);
      // Jan 2021 - Dec 2026 = ~5.9 years; Education 2016-2020 excluded
      expect(result.estimatedYears).toBeGreaterThanOrEqual(5.5);
      expect(result.estimatedYears).toBeLessThan(7.0);
    });

    it("handles explicit year mentions, overlapping date ranges, and avoids 'go' false positives", () => {
      const text = `
        Summary
        Backend Engineer with 4.5+ years of experience ready to go on day one.

        Experience
        Backend Developer (2022 - 2025)
        Freelance Consultant (2023 - 2024)
        Built services with Node and Go.
      `;

      const result = analyzeResumeText(text, new Date("2026-12-01T00:00:00Z"));
      const names = result.skills.map((s) => s.name);

      expect(names).toContain("Node.js");
      expect(names).toContain("Go");
      expect(result.detectedRoles).toContain("Backend Engineer");
      expect(result.estimatedYears).toBe(4.5);

      const nonGoText = "Product Manager with 3+ years of experience looking to go forward.";
      const nonGo = analyzeResumeText(nonGoText);
      expect(nonGo.skills.map((s) => s.name)).not.toContain("Go");
      expect(estimateExperienceYears(nonGoText)).toBe(3);
    });
  });
});
