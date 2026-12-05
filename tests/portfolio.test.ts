import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { findConfidentialTerms } from "../scripts/confidential-terms.mjs";
import {
  type CaseStudy,
  caseMatchesCategory,
  caseStatusPill,
  cases,
  formatCasePeriod,
  LEGACY_CASE_ID_PATTERNS,
  LEGACY_CASE_IDS,
  portfolioOrder,
  resolveCaseId,
  resolveCaseStatus,
  sortCasesChronologically,
} from "../src/data/cases.ts";
import { skills } from "../src/data/skills.ts";
import { timeline } from "../src/data/timeline.ts";
import { de } from "../src/i18n/de.ts";
import { en } from "../src/i18n/en.ts";
import { CASE_STATUSES, isActiveStatus, parsePeriod } from "../src/lib/caseStatus.ts";

const publication = new Date("2026-10-12T10:00:00Z");
const byId = (id: string): CaseStudy => {
  const c = cases.find((x) => x.id === id);
  assert.ok(c, `case ${id} missing`);
  return c;
};

describe("portfolio content (Phase 2)", () => {
  it("contains exactly 29 cases: 27 employer + 2 own", () => {
    assert.equal(cases.length, 29);
    assert.equal(cases.filter((c) => c.origin === "employer").length, 27);
    assert.deepEqual(
      cases.filter((c) => c.origin === "own").map((c) => c.id),
      ["aboutexport-saas", "braum-x-hub"],
    );
  });

  it("has unique ids", () => {
    assert.equal(new Set(cases.map((c) => c.id)).size, cases.length);
  });

  it("no longer contains removed or merged ids", () => {
    const gone = [
      "tacto-ai-purchasing",
      "odw-central-eigenentwicklung",
      "copilot-agents-rollout",
      "kpi-restructuring-data-automation",
      "team-data-analytics",
      "hr-successfactors",
    ];
    for (const id of gone)
      assert.equal(
        cases.some((c) => c.id === id),
        false,
        id,
      );
  });

  it("contains the four new projects", () => {
    for (const id of [
      "microsoft-places-hybrid-workplace",
      "plm-web-client-evolution",
      "catena-x-preparation",
      "global-it-governance-service-management",
    ]) {
      byId(id);
    }
  });

  it("keeps public case texts free of obvious internals", () => {
    const text = JSON.stringify(cases);
    assert.doesNotMatch(text, /\b\d{1,3}(\.\d{1,3}){3}\b/, "IP address");
    assert.doesNotMatch(text, /CVE-\d/i, "CVE");
    assert.doesNotMatch(text, /€|\bMio\b|\bEUR\b/, "budget figures");
    assert.doesNotMatch(text, /tacto/i);
    assert.deepEqual(findConfidentialTerms(text), [], "confidential vendor name");
  });
});

describe("ordering", () => {
  it("source order equals chronological display order", () => {
    assert.deepEqual(
      portfolioOrder(cases, publication).map((c) => c.id),
      cases.map((c) => c.id),
    );
  });

  it("sorts by start year desc, active before completed, deterministically", () => {
    const sorted = sortCasesChronologically(cases, publication);
    for (let i = 1; i < sorted.length; i++) {
      const prev = sorted[i - 1] as CaseStudy;
      const cur = sorted[i] as CaseStudy;
      const py = parsePeriod(prev.period)?.startYear ?? 0;
      const cy = parsePeriod(cur.period)?.startYear ?? 0;
      assert.ok(py >= cy, `${prev.id} before ${cur.id}`);
      if (py === cy) {
        const pa = isActiveStatus(resolveCaseStatus(prev, publication));
        const ca = isActiveStatus(resolveCaseStatus(cur, publication));
        assert.ok(pa || !ca, `active ${cur.id} sorted after completed ${prev.id}`);
      }
    }
    const shuffled = [...cases].reverse();
    assert.deepEqual(
      sortCasesChronologically(shuffled, publication).map((c) => c.id),
      sortCasesChronologically([...shuffled], publication).map((c) => c.id),
    );
  });

  it("sets no featured cases without an editorial decision", () => {
    assert.ok(cases.every((c) => !c.featured && c.priority === undefined));
  });
});

describe("status", () => {
  const expected: Record<string, string> = {
    "aboutexport-saas": "ongoing",
    "braum-x-hub": "ongoing",
    "outline-knowledge-base": "transferred",
    "modern-intranet-ai-knowledge-agent": "handed-over",
    "power-platform-coe": "transferred",
    "hr-transformation-evaluation": "pre-evaluation-completed",
    "sap-modernization-azure": "transferred",
    "copilot-adoption-program": "transferred",
    "adobe-sign-digital-signature": "completed",
    "lexisnexis-patent-analytics": "completed",
    "global-bi-platform": "transferred",
    "sosafe-security-awareness": "in-operation",
    "ai-elearning-platform": "in-operation",
    "managed-soc-endpoint-security": "in-operation",
    "cyber-risk-bcm-framework": "completed",
    "it-due-diligence": "completed",
    "microsoft-places-hybrid-workplace": "transferred",
    "plm-web-client-evolution": "transferred",
    "catena-x-preparation": "transferred",
    "global-it-governance-service-management": "transferred",
  };

  it("uses the editorial status from the hand-over", () => {
    for (const [id, status] of Object.entries(expected)) {
      assert.equal(byId(id).status, status, id);
    }
  });

  it("keeps explicit statuses across year boundaries", () => {
    const later = new Date("2028-06-01T10:00:00Z");
    for (const id of [
      "power-platform-coe",
      "global-bi-platform",
      "copilot-adoption-program",
      "sap-modernization-azure",
    ]) {
      assert.equal(resolveCaseStatus(byId(id), later), "transferred", id);
    }
    assert.equal(resolveCaseStatus(byId("adobe-sign-digital-signature"), later), "completed");
  });

  it("renders pills that do not overstate progress", () => {
    const pill = (id: string) => caseStatusPill(byId(id), publication);
    assert.equal(pill("managed-soc-endpoint-security"), "in-operation");
    assert.equal(pill("microsoft-places-hybrid-workplace"), "transferred");
    assert.equal(pill("catena-x-preparation"), "transferred");
    assert.equal(pill("modern-intranet-ai-knowledge-agent"), "handed-over");
    assert.equal(pill("hr-transformation-evaluation"), "pre-evaluation-completed");
    assert.equal(pill("adobe-sign-digital-signature"), null);
    assert.equal(pill("team-aufbau-apps"), "transferred");
    assert.equal(pill("it-strategie-odw-gesamtlaufzeit"), "transferred");
  });

  it("has DE and EN labels and hints for every status", () => {
    for (const s of CASE_STATUSES) {
      for (const t of [de, en]) {
        assert.ok(t.cases.status[s], `${t.htmlLang} label ${s}`);
        assert.ok(t.cases.statusHint[s], `${t.htmlLang} hint ${s}`);
      }
    }
    assert.equal(de.cases.status["in-operation"], "Im Betrieb");
    assert.equal(en.cases.status["handed-over"], "Completed & handed over");
  });

  it("formats visible periods per language", () => {
    const de_ = { ongoing: de.cases.periodOngoing, since: de.cases.periodSince };
    const en_ = { ongoing: en.cases.periodOngoing, since: en.cases.periodSince };
    assert.equal(formatCasePeriod("seit 2024", de_), "seit 2024");
    assert.equal(formatCasePeriod("seit 2024", en_), "since 2024");
    assert.equal(formatCasePeriod("2026 - laufend", en_), "2026 - ongoing");
    assert.equal(formatCasePeriod("2019 - 2026", en_), "2019 - 2026");
    assert.equal(byId("sosafe-security-awareness").period, "seit 2024");
  });
});

describe("categories", () => {
  it("supports secondary categories for filtering", () => {
    const process = byId("power-platform-coe");
    assert.ok(caseMatchesCategory(process, "engineering"));
    assert.ok(caseMatchesCategory(process, "transformation"));
    assert.ok(!caseMatchesCategory(process, "ai"));
    const data = byId("global-bi-platform");
    assert.ok(caseMatchesCategory(data, "transformation"));
    assert.ok(caseMatchesCategory(data, "leadership"));
    assert.ok(caseMatchesCategory(data, null));
  });

  it("shows Modern Workplace as a domain tag, not as a new filter", () => {
    const places = byId("microsoft-places-hybrid-workplace");
    assert.equal(places.category, "enterprise");
    assert.deepEqual(places.domainTags, ["modern-workplace"]);
    assert.ok(de.cases.domainTags["modern-workplace"]);
  });
});

describe("references and deep links", () => {
  it("skills only reference existing cases, without duplicates", () => {
    const ids = new Set(cases.map((c) => c.id));
    for (const s of skills) {
      for (const p of s.projects) assert.ok(ids.has(p), `${s.id} -> ${p}`);
      assert.equal(new Set(s.projects).size, s.projects.length, `${s.id} duplicates`);
    }
  });

  it("resolves legacy ids of merged and renamed cases", () => {
    assert.equal(resolveCaseId("odw-central-eigenentwicklung"), "power-platform-coe");
    assert.equal(resolveCaseId("copilot-agents-rollout"), "copilot-adoption-program");
    assert.equal(resolveCaseId("kpi-restructuring-data-automation"), "global-bi-platform");
    assert.equal(resolveCaseId("team-data-analytics"), "global-bi-platform");
    assert.equal(resolveCaseId("hr-successfactors"), "hr-transformation-evaluation");
    assert.equal(resolveCaseId("managed-soc-legacy-name"), "managed-soc-endpoint-security");
    assert.equal(resolveCaseId("legacy-vendor-iam-rollout"), "enterprise-iam-self-service");
    assert.equal(resolveCaseId("outline-knowledge-base"), "outline-knowledge-base");
    assert.equal(resolveCaseId("tacto-ai-purchasing"), null);
  });

  it("only maps legacy ids to existing cases", () => {
    const ids = new Set(cases.map((c) => c.id));
    for (const target of Object.values(LEGACY_CASE_IDS)) assert.ok(ids.has(target), target);
    for (const { id } of LEGACY_CASE_ID_PATTERNS) assert.ok(ids.has(id), id);
    // Präfix-Aliase dürfen keine aktuelle ID eines anderen Cases verschlucken
    for (const c of cases) assert.equal(resolveCaseId(c.id), c.id);
  });

  it("keeps blog links intact", () => {
    assert.equal(
      byId("outline-knowledge-base").blogSlug,
      "2026-03-29-full-microsoft-stack-open-source-doku",
    );
    assert.equal(byId("aboutexport-saas").blogSlug, "2026-04-20-warum-ich-aboutexport-baue");
    assert.equal(byId("braum-x-hub").blogSlug, "2026-05-10-vier-websites-mit-claude-code");
  });
});

describe("finishing pass (content QA)", () => {
  it("provides complete English texts for all 29 cases", () => {
    const fields = ["kind", "title", "anchor", "context", "intervention", "metrics"] as const;
    for (const c of cases) {
      for (const f of fields) assert.ok(c.en?.[f], `${c.id}: en.${f} missing`);
      assert.equal(c.en?.metrics?.length, c.metrics.length, `${c.id}: metric count differs`);
    }
  });

  it("translates every career entry", () => {
    for (const e of timeline) {
      assert.ok(e.role.en, `${e.id}: role.en missing`);
      assert.ok(e.summary.en, `${e.id}: summary.en missing`);
    }
  });

  it("states six direct reports consistently (case DE/EN + timeline DE/EN)", () => {
    const team = byId("team-aufbau-apps");
    assert.match(team.intervention, /sechs disziplinarischen Direct Reports/);
    assert.match(team.en?.intervention ?? "", /six direct reports/);
    assert.ok(team.metrics.some((m) => m.value === "6 DR"));
    assert.ok(team.en?.metrics?.some((m) => m.value === "6 DR"));
    const lead = timeline.find((e) => e.id === "odw-team-lead-apps");
    assert.match(lead?.summary.de ?? "", /6 disziplinarische Direct Reports/);
    assert.match(lead?.summary.en ?? "", /6 direct reports/);
  });

  it("publishes no budget, investment or contract amounts", () => {
    const text = JSON.stringify({ cases, timeline, skills });
    assert.doesNotMatch(text, /€|\bMio\b|\bMrd\b|\bEUR\b|\$\s*\d|\bbudget (of|up to)\b/i);
  });

  it("keeps the anonymized IAM and SOC cases free of vendor names", () => {
    const iam = byId("enterprise-iam-self-service");
    assert.equal(iam.title, "Enterprise IAM – Identity Lifecycle & Self-Service");
    assert.equal(iam.en?.title, "Enterprise IAM – Identity Lifecycle & Self-Service");
    const text = JSON.stringify({ cases, skills, timeline });
    assert.deepEqual(findConfidentialTerms(text), []);
    assert.ok(!skills.some((s) => s.projects.some((p) => p.endsWith("-iam-rollout"))));
  });
});

describe("editorial tone (final QA)", () => {
  it("avoids disparaging or security-sensitive statements about former states", () => {
    const text = JSON.stringify(cases);
    const phrases = [
      /Audit-Readiness/i,
      /auf Papier/i,
      /Friedhof/i,
      /Wildwuchs/i,
      /größter realer Angriffspfad/i,
      /lückenhaft/i,
      /Kommunikationspfade in einer Krise unklar/i,
      /graveyard/i,
      /\bsprawl/i,
      /\bon paper\b/i,
      /started from zero/i,
      /most realistic attack path/i,
      /gaps in audit trails/i,
      /technical debt/i,
      /Schulden-Niveau/i,
    ];
    for (const re of phrases) assert.doesNotMatch(text, re);
  });

  it("frames the reworked security and governance cases as intended", () => {
    assert.match(byId("isms-iso27001-tisax").context, /einheitlichen ISMS- und Audit-Struktur/);
    assert.match(byId("m365-zero-trust-identity").context, /konzernweiten Zero-Trust-Architektur/);
    assert.match(byId("cyber-risk-bcm-framework").context, /übergreifenden Cyber-Risk-Governance/);
    assert.match(byId("sosafe-security-awareness").context, /zentrale Risikofelder/);
    assert.match(byId("sosafe-security-awareness").en?.context ?? "", /central risk areas/);
  });

  it("does not claim personal end-to-end delivery of the SAP program", () => {
    const sap = byId("sap-modernization-azure");
    assert.match(sap.intervention, /nicht die Gesamtumsetzung/);
    assert.match(sap.en?.intervention ?? "", /not the end-to-end delivery/);
  });
});
