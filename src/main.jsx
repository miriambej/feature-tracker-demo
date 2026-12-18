import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { MIGRATION_FEATURE_NAMES } from "./migrationCatalog.js";
import SprintPlanning from "./SprintPlanning.jsx";
import DirectorSnapshot from "./DirectorSnapshot.jsx";
import SprintReviewSummary, { SPRINT_REVIEW_MANUAL_KEY } from "./SprintReviewSummary.jsx";
import { downloadSprintCommitmentsSvg } from "./SprintCommitmentsVector.js";
import "./styles.css";

const STORAGE_KEY = "feature-tracker-v2-full";
const LEGACY_RESULTS_BACKFILL_VERSION = 1;

// Historic S1–S6 goals predate result tracking. Treat only unassessed goals
// as achieved; never override an explicitly recorded missed/achieved result
// or change any allocation from S7 onward.
function backfillLegacyGoalResults(rows) {
  return (rows || []).map((allocation) => {
    const sprint = normaliseSprintName(allocation.sprint);
    const legacySprint = /^26Q1S[1-6]$/.test(sprint);
    const childOutcomes = Object.values(allocation.childOutcomes || {});
    const goal = childOutcomes.length
      ? childOutcomes.some(Boolean)
      : !!allocation.isStageComplete;
    const unassessed = !allocation.achievementStatus ||
      allocation.achievementStatus === "pending";
    return legacySprint && goal && unassessed
      ? { ...allocation, achievementStatus: "achieved", legacyResultBackfill: true }
      : allocation;
  });
}


const TODAY = new Date();
TODAY.setHours(0, 0, 0, 0);
const QUARTER_SPRINT_BASE = new Date(2026, 6, 1);
const sprintIndexToday = Math.max(
  0,
  Math.floor((TODAY.getTime() - QUARTER_SPRINT_BASE.getTime()) / 86400000 / 14),
);
const CURRENT_SPRINT_END = new Date(
  2026,
  6,
  14 + sprintIndexToday * 14,
);
const NEXT_SPRINT_END = new Date(
  2026,
  6,
  28 + sprintIndexToday * 14,
);

const STATUSES = [
  ["initial", "Initial"],
  ["build_in_progress", "Build"],
  ["build_done", "Build Done"],
  ["sit_in_progress", "SIT"],
  ["sit_done", "SIT Done"],
  ["deployment_in_progress", "Deploy"],
  ["deployment_done", "Deploy Done"],
  ["bs_signoff_in_progress", "BA Sign Off"],
  ["bs_signoff_done", "BA Sign Off Done"],
  ["uat_in_progress", "UAT"],
  ["uat_done", "Done"],
];
const STATUS_LABEL = Object.fromEntries(STATUSES);
const STATUS_WEIGHT = {
  initial: 0,
  build_in_progress: 15,
  build_done: 30,
  sit_in_progress: 40,
  sit_done: 50,
  deployment_in_progress: 55,
  deployment_done: 60,
  bs_signoff_in_progress: 70,
  bs_signoff_done: 80,
  uat_in_progress: 90,
  uat_done: 100,
};
const MILESTONES = [
  { key: "Build", label: "Build", target: "build_done", short: "B" },
  { key: "SIT", label: "SIT", target: "sit_done", short: "S" },
  {
    key: "UAT Internal",
    label: "UAT Internal",
    target: "bs_signoff_done",
    short: "U",
  },
];
const NEEDS_MAPPING_STAGE = "Needs Mapping";
const PLAN_STAGES = [
  "Requirement",
  "Build",
  "SIT",
  "Deploy",
  "BA Sign Off",
  "UAT",
];
const DEFAULT_FINAL_STAGE = "UAT";
const PLANNING_STAGE_OPTIONS = [
  "Requirement",
  "Tech Feasibility",
  "Deployment",
  "Build",
  "Build Support",
  "SIT Prep",
  "SIT",
  "SIT Support",
  "BA Sign off prep",
  "BA Sign off",
  "BA sign off Support",
  "SIT+BA Sign off Support",
  "UAT Prep",
  "UAT",
  "UAT Dev Support",
];
const STAGE_OPTIONS = [...PLANNING_STAGE_OPTIONS, NEEDS_MAPPING_STAGE];
const STAGE_TAG_BY_STAGE = {
  Requirement: "Requirement",
  "Tech Feasibility": "Tech Feasibility",
  Deployment: "Deployment",
  Build: "Build",
  "Build Support": "Build Support",
  "SIT Prep": "SIT",
  SIT: "SIT",
  "SIT Support": "SIT Dev Support",
  "BA Sign off prep": "BA Sign off",
  "BA Sign off": "BA Sign off",
  "BA sign off Support": "BA sign off Dev Support",
  "SIT+BA Sign off Support": "SIT Dev Support",
  "UAT Prep": "UAT",
  UAT: "UAT",
  "UAT Dev Support": "UAT Dev Support",
};
const STAGE_LIFECYCLE_BY_STAGE = {
  Requirement: "Requirement",
  "Tech Feasibility": "Requirement",
  Deployment: "Deploy",
  Build: "Build",
  "Build Support": "Build",
  "SIT Prep": "SIT",
  SIT: "SIT",
  "SIT Support": "SIT",
  "BA Sign off prep": "BA Sign Off",
  "BA Sign off": "BA Sign Off",
  "BA sign off Support": "BA Sign Off",
  "SIT+BA Sign off Support": "BA Sign Off",
  "UAT Prep": "UAT",
  UAT: "UAT",
  "UAT Dev Support": "UAT",
};
const DEVOPS_IDENTITY_BY_OWNER = {
  Andrew: "Andrew Montgomery <Andrew.Montgomery18@det.nsw.edu.au>",
  Annie: "Annie Bui (Annie) <Thi.Bui269@det.nsw.edu.au>",
  Encarmine: "Encarmine Morris <Encarmine.Morris@det.nsw.edu.au>",
  Fassahat: "Fassahat Qureshi <Fassahat.Qureshi@det.nsw.edu.au>",
  Sebin: "Sebin Sebastian <Sebin.Sebastian@det.nsw.edu.au>",
  Sujit: "Sujit Bal <Sujit.Bal@det.nsw.edu.au>",
  Wasim: "Syed Wasim <Wasim.Syed@det.nsw.edu.au>",
  Zhi: "Zhijun Ji <Zhijun.Ji@det.nsw.edu.au>",
};
const Q2_SPRINT_DATES = [
  ["26Q2S1", "2026-10-07", "2026-10-20"],
  ["26Q2S2", "2026-10-21", "2026-11-03"],
  ["26Q2S3", "2026-11-04", "2026-11-17"],
  ["26Q2S4", "2026-11-18", "2026-12-01"],
  ["26Q2S5", "2026-12-02", "2026-12-15"],
  ["26Q2S6", "2026-12-16", "2026-12-24"],
].map(([sprint, startDate, endDate]) => ({ sprint, startDate, endDate }));
const Q1_SPRINTS = [
  "26Q1S1",
  "26Q1S2",
  "26Q1S3",
  "26Q1S4",
  "26Q1S5",
  "26Q1S6",
  "26Q1S7",
];
const REQUIRED_SPRINTS = [
  ...Q1_SPRINTS,
  ...Q2_SPRINT_DATES.map((row) => row.sprint),
];
const Q2_TEAM = [
  "Andrew",
  "Annie",
  "Encarmine",
  "Fassahat",
  "Sebin",
  "Sujit",
  "Wasim",
  "Zhi",
];
const WHOLE_TEAM_VALUE = "__whole_team__";
const READY_NEXT_STAGE = {
  build_done: "Ready for SIT",
  sit_done: "Ready for Deployment",
  deployment_done: "Ready for BA Sign Off",
  bs_signoff_done: "Ready for UAT",
};
const NEXT_STAGE_MILESTONE = {
  build_done: "SIT",
  sit_done: "UAT Internal",
  deployment_done: "UAT Internal",
  bs_signoff_done: "UAT Internal",
};

function MultiSelectFilter({ label, options, values, onChange, allLabel }) {
  const selected = new Set(values);
  const summary =
    values.length === 0
      ? allLabel
      : values.length === 1
        ? values[0]
        : `${values.length} ${label.toLowerCase()}s`;
  const toggle = (option) =>
    onChange(
      selected.has(option)
        ? values.filter((value) => value !== option)
        : [...values, option],
    );
  return (
    <details className="multi-select-filter">
      <summary>
        <span className="multi-select-label">{label}</span>
        <b>{summary}</b>
        <i aria-hidden="true" />
      </summary>
      <div className="multi-select-menu">
        <div className="multi-select-menu-head">
          <strong>Select {label.toLowerCase()}s</strong>
          <button type="button" onClick={() => onChange([])}>
            Show all
          </button>
        </div>
        <div className="multi-select-options">
          {options.map((option) => (
            <label key={option}>
              <input
                type="checkbox"
                checked={selected.has(option)}
                onChange={() => toggle(option)}
              />
              <span>{option}</span>
            </label>
          ))}
        </div>
        <small>
          {values.length
            ? `${values.length} selected`
            : `Showing all ${label.toLowerCase()}s`}
        </small>
      </div>
    </details>
  );
}

function SearchableSingleFilter({
  label,
  options,
  value,
  onChange,
  allLabel,
}) {
  const [search, setSearch] = useState("");
  const filtered = options.filter((option) =>
    String(option || "")
      .trim()
      .toLowerCase()
      .includes(String(search || "").trim().toLowerCase()),
  );
  return (
    <details className="multi-select-filter searchable-single-filter">
      <summary>
        <span className="multi-select-label">{label}</span>
        <b>{value === "ALL" ? allLabel : value}</b>
        <i aria-hidden="true" />
      </summary>
      <div className="multi-select-menu">
        <div className="multi-select-menu-head">
          <strong>Select {label.toLowerCase()}</strong>
          <button
            type="button"
            onClick={() => {
              onChange("ALL");
              setSearch("");
            }}
          >
            Show all
          </button>
        </div>
        <input
          className="multi-select-search"
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={`Search ${label.toLowerCase()}...`}
          aria-label={`Search ${label.toLowerCase()}s`}
        />
        <div className="multi-select-options single-select-options">
          {filtered.map((option) => (
            <button
              type="button"
              key={option}
              className={value === option ? "selected" : ""}
              onClick={() => {
                onChange(option);
                setSearch("");
              }}
            >
              {option}
            </button>
          ))}
          {!filtered.length && <small>No matching {label.toLowerCase()}s</small>}
        </div>
      </div>
    </details>
  );
}

function id() {
  return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
}
function score(status) {
  return STATUS_WEIGHT[status] ?? 0;
}
function isAtLeast(status, target) {
  return score(status) >= score(target);
}
function priority(count) {
  const n = Number(count || 0);
  if (n >= 1000) return "Critical";
  if (n >= 500) return "High";
  if (n >= 100) return "Medium";
  return "Low";
}
function priorityClass(count) {
  return priority(count).toLowerCase();
}
function nextStageLabel(status) {
  return READY_NEXT_STAGE[status] || "";
}
function nextStageDueDate(feature, milestones) {
  const milestone = NEXT_STAGE_MILESTONE[feature.status];
  return milestone ? milestones[feature.workspace]?.[milestone] || "" : "";
}
function allocationFeatureIds(allocation) {
  const ids = Array.isArray(allocation.matchedFeatureIds)
    ? [...allocation.matchedFeatureIds]
    : [];
  if (Array.isArray(allocation.featureIds)) ids.push(...allocation.featureIds);
  if (allocation.featureId) ids.push(allocation.featureId);
  return Array.from(new Set(ids.filter(Boolean)));
}
function allocationHasFeature(allocation, featureId) {
  return allocationFeatureIds(allocation).includes(featureId);
}
function allocationFeatureComplete(allocation, featureId) {
  if (
    featureId &&
    allocation.childOutcomes &&
    Object.prototype.hasOwnProperty.call(allocation.childOutcomes, featureId)
  )
    return !!allocation.childOutcomes[featureId];
  const ids = allocationFeatureIds(allocation);
  if (featureId && ids.length > 1)
    return featureId === allocation.featureId
      ? !!allocation.isStageComplete
      : false;
  return !!allocation.isStageComplete;
}
function allocationAdvancesPlanning(allocation) {
  if (allocation?.achievementStatus === "achieved") return true;
  if (allocation?.achievementStatus === "not_achieved") return false;
  return !!allocation?.isStageComplete;
}
const PROD_SUPPORT_GROUP = "Prod Support";
const CREATE_PROD_STORY_VALUE = "__create_prod_support_story__";
function isProdSupportGroup(name) {
  return /\bprod(?:uction)?\s+support\b/i.test(String(name || ""));
}
function prodSupportStoryId(storyId) {
  return `prod-support-story:${storyId}`;
}
function prodSupportDisplayName(story) {
  return `${PROD_SUPPORT_GROUP} - ${story.name}`;
}
function prodSupportStoryFeature(story) {
  return {
    id: prodSupportStoryId(story.id),
    localStoryId: story.id,
    isProdSupportStory: true,
    feature_name: prodSupportDisplayName(story),
    workspace: story.workspace || PROD_SUPPORT_GROUP,
    status: "initial",
    owner: "",
    user_count: 0,
    notes: story.notes || "",
    parentUserStoryId: story.devOpsId || "",
  };
}
function commentStoryParts(comment) {
  let text = String(comment || "")
    .split(" | ")[0]
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ")
    .trim();
  const urlId = text.match(/\/_workitems\/edit\/(\d+)/i)?.[1] || "";
  text = text
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/^\s*reply\s*:\s*/i, " ")
    .replace(/\breply\s*:\s*/gi, " ");
  const devOpsId = text.match(/user\s*story\s*(\d+)/i)?.[1] || urlId;
  const ticketTitle = text.match(/\b[A-Z]{2,}\d+\s*-\s*(.+)$/i)?.[1] || "";
  const name = (ticketTitle || text)
    .replace(/user\s*story\s*\d+/gi, "")
    .replace(/\b[A-Z]{2,}\d+\s*-\s*/gi, "")
    .replace(/\bgoal\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  return { name, devOpsId };
}
function plannedThrough(featureId, allocations) {
  const stages = allocations
    .filter((a) => allocationHasFeature(a, featureId) && allocationAdvancesPlanning(a))
    .map((a) => stagePlanIndex(a.stage))
    .filter((i) => i >= 0);
  const max = stages.length ? Math.max(...stages) : -1;
  return max >= 0 ? PLAN_STAGES[max] : "Not planned";
}
function actualPlannedThrough(status) {
  if (["build_done"].includes(status)) return "Build";
  if (["sit_in_progress", "sit_done"].includes(status)) return "SIT";
  if (["deployment_in_progress", "deployment_done"].includes(status))
    return "Deploy";
  if (["bs_signoff_in_progress", "bs_signoff_done"].includes(status))
    return "BA Sign Off";
  if (["uat_in_progress", "uat_done"].includes(status)) return "UAT";
  return "Not planned";
}
function actualCompletedThrough(status) {
  if (["build_done"].includes(status)) return "Build";
  if (["sit_done"].includes(status)) return "SIT";
  if (["deployment_done"].includes(status)) return "Deploy";
  if (["bs_signoff_done"].includes(status)) return "BA Sign Off";
  if (["uat_done"].includes(status)) return "UAT";
  return "Not planned";
}
function boardPlanningFloor(status) {
  if (status === "build_in_progress") return "Build";
  if (status === "build_done" || status === "sit_in_progress") return "SIT";
  if (status === "sit_done" || status === "deployment_in_progress")
    return "Deploy";
  if (status === "deployment_done" || status === "bs_signoff_in_progress")
    return "BA Sign Off";
  if (status === "bs_signoff_done" || status === "uat_in_progress")
    return "UAT";
  if (status === "uat_done") return "Planning Complete";
  return "Requirement";
}
function effectivePlannedThrough(feature, allocations) {
  const actualIdx = PLAN_STAGES.indexOf(actualCompletedThrough(feature.status));
  const plannedIdx = PLAN_STAGES.indexOf(
    plannedThrough(feature.id, allocations),
  );
  const max = Math.max(actualIdx, plannedIdx);
  return max >= 0 ? PLAN_STAGES[max] : "Not planned";
}
function nextPlanStage(featureId, allocations, feature = null) {
  const through = feature
    ? effectivePlannedThrough(feature, allocations)
    : plannedThrough(featureId, allocations);
  const idx = PLAN_STAGES.indexOf(through);
  return idx >= PLAN_STAGES.length - 1
    ? "Planning Complete"
    : PLAN_STAGES[idx + 1];
}
function planningBadge(featureId, allocations) {
  const next = nextPlanStage(featureId, allocations);
  return next === "Planning Complete"
    ? `Planned to ${PLAN_STAGES.at(-1)}`
    : plannedThrough(featureId, allocations) === "Not planned"
      ? ""
      : `Next: ${next}`;
}
function priorityRank(count) {
  return { Critical: 0, High: 1, Medium: 2, Low: 3 }[priority(count)] ?? 4;
}
function latestPlannedSprint(featureId, allocations) {
  const sprints = allocations
    .filter((a) => allocationHasFeature(a, featureId) && a.sprint)
    .map((a) => a.sprint)
    .sort();
  return sprints.at(-1) || "-";
}
function normalisePlanStage(v) {
  const raw = String(v || "").trim();
  const clean = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
  const aliases = {
    req: "Requirement",
    requirement: "Requirement",
    requirements: "Requirement",
    "tech feasibility": "Tech Feasibility",
    "technical feasibility": "Tech Feasibility",
    build: "Build",
    development: "Build",
    "build support": "Build Support",
    "sit prep": "SIT Prep",
    sit: "SIT",
    "sit support": "SIT Support",
    deploy: "Deployment",
    deployment: "Deployment",
    "ba sign off prep": "BA Sign off prep",
    ba: "BA Sign off",
    "ba sign off": "BA Sign off",
    "ba signoff": "BA Sign off",
    "bs sign off": "BA Sign off",
    "business sign off": "BA Sign off",
    "skillpi sign off": "BA Sign off",
    "skillpi sign-off": "BA Sign off",
    "ba sign off support": "BA sign off Support",
    "sit ba sign off support": "SIT+BA Sign off Support",
    "uat prep": "UAT Prep",
    uat: "UAT",
    "uat internal": "UAT",
    "uat dev support": "UAT Dev Support",
    "user acceptance testing": "UAT",
    "needs mapping": NEEDS_MAPPING_STAGE,
    unmapped: NEEDS_MAPPING_STAGE,
  };
  if (STAGE_OPTIONS.includes(raw)) return raw;
  return aliases[clean] || "";
}
function stageLifecycle(stage) {
  return STAGE_LIFECYCLE_BY_STAGE[normalisePlanStage(stage) || stage] || stage;
}
function stagePlanIndex(stage) {
  return PLAN_STAGES.indexOf(stageLifecycle(stage));
}
function stageTag(stage) {
  const normalised = normalisePlanStage(stage) || stage;
  return STAGE_TAG_BY_STAGE[normalised] || normalised || "";
}
function devOpsIdentityForOwner(owner) {
  const normalised = normalisePersonName(owner);
  if (DEVOPS_IDENTITY_BY_OWNER[normalised])
    return DEVOPS_IDENTITY_BY_OWNER[normalised];
  const key = String(normalised || "").toLowerCase().replace(/\s+/g, " ").trim();
  const aliases = {
    "andrew montgomery": "Andrew",
    "annie bui": "Annie",
    "annie bui (annie)": "Annie",
    "thi bui": "Annie",
    "encarmine morris": "Encarmine",
    "fassahat qureshi": "Fassahat",
    "sebin sebastian": "Sebin",
    "sujit bal": "Sujit",
    "syed wasim": "Wasim",
    "wasim syed": "Wasim",
    "zhijun ji": "Zhi",
  };
  return DEVOPS_IDENTITY_BY_OWNER[aliases[key]] || "";
}
function stageSortIndex(stage) {
  const idx = STAGE_OPTIONS.indexOf(stage);
  return idx >= 0 ? idx : STAGE_OPTIONS.length;
}
function normaliseFinalStage(stage) {
  return PLAN_STAGES.includes(stage) ? stage : DEFAULT_FINAL_STAGE;
}
function finalStageIndex(stage) {
  return PLAN_STAGES.indexOf(normaliseFinalStage(stage));
}
function isTsnswAdultCommunityEducation(feature) {
  return /tsnsw\s+adult\s+community\s+education/i.test(
    String(feature?.feature_name || ""),
  );
}
function defaultFinalStageForFeature(feature) {
  if (isTsnswAdultCommunityEducation(feature)) return "UAT";
  if (feature && !feature.planningKey && !feature.isProdSupportStory)
    return "BA Sign Off";
  return DEFAULT_FINAL_STAGE;
}
function nextPlanningStageFromRows(
  feature,
  rows,
  finalStage = DEFAULT_FINAL_STAGE,
) {
  const targetIdx = finalStageIndex(finalStage);
  const doneIdx = PLAN_STAGES.indexOf(actualCompletedThrough(feature.status));
  const completedIdx = rows
    .filter((a) => allocationAdvancesPlanning(a))
    .map((a) => stagePlanIndex(a.stage))
    .filter((i) => i >= 0);
  if (
    Math.max(doneIdx, completedIdx.length ? Math.max(...completedIdx) : -1) >=
    targetIdx
  )
    return "Planning Complete";
  const actualIdx = PLAN_STAGES.indexOf(actualPlannedThrough(feature.status));
  const plannedIdx = rows
    .map((a) => stagePlanIndex(a.stage))
    .filter((i) => i >= 0);
  const max = Math.max(
    actualIdx,
    plannedIdx.length ? Math.max(...plannedIdx) : -1,
  );
  if (max >= targetIdx) return PLAN_STAGES[targetIdx];
  return max >= 0 ? PLAN_STAGES[max + 1] : "Requirement";
}
function normaliseSprintName(v, fallbackQuarter = "26Q1") {
  const raw = String(v || "").trim();
  if (!raw) return "";
  const squashed = raw.toUpperCase().replace(/\s+/g, "");
  const quarterMatch = squashed.match(/(\d{2}Q\d)S?(\d+)/);
  if (quarterMatch) return `${quarterMatch[1]}S${quarterMatch[2]}`;
  const sprintMatch = raw.match(/(?:sprint|s)\s*(\d+)/i);
  return sprintMatch ? `${fallbackQuarter}S${sprintMatch[1]}` : squashed;
}
function quarterFromSprint(sprintId, fallback = "26Q1") {
  return (
    normaliseSprintName(sprintId).match(/^(\d{2}Q\d)S\d+$/)?.[1] || fallback
  );
}
function normalisePersonName(v) {
  const name = String(v || "")
    .trim()
    .replace(/\s+/g, " ");
  const key = name.toLowerCase();
  const aliases = {
    erkarmine: "Encarmine",
    encarmine: "Encarmine",
    seven: "Sebin",
    tavish: "Tabish",
  };
  return aliases[key] || name;
}
const MIGRATION_FEATURE_KEYS = new Set(MIGRATION_FEATURE_NAMES.map(matchKey));
function isMigrationFeature(feature) {
  if (typeof feature?.migrationOverride === "boolean")
    return feature.migrationOverride;
  return MIGRATION_FEATURE_KEYS.has(matchKey(feature?.feature_name));
}
function normaliseWorkspaceName(v) {
  const name = String(v || "")
    .trim()
    .replace(/\s+/g, " ");
  return name.replace(/^PBI Dashboard Reporting\s+/i, "").trim();
}
function allocationSourceId(allocation) {
  return allocation.sourceAllocationId || allocation.id;
}
function expandSharedAllocation(allocation) {
  const featureIds = allocationFeatureIds(allocation);
  if (featureIds.length <= 1)
    return [
      {
        ...allocation,
        sourceAllocationId: allocationSourceId(allocation),
        workspace: normaliseWorkspaceName(allocation.workspace),
        workspaceName: normaliseWorkspaceName(allocation.workspaceName),
        planningGroup: normaliseWorkspaceName(allocation.planningGroup),
      },
    ];
  return featureIds.map((featureId, index) => ({
    ...allocation,
    id: index === 0 ? allocation.id : id(),
    sourceAllocationId: allocationSourceId(allocation),
    featureId,
    featureIds: [featureId],
    matchedFeatureIds: [featureId],
    days: index === 0 ? Number(allocation.days || 0) : 0,
    sharedVisibility: true,
    isStageComplete: allocationFeatureComplete(allocation, featureId),
    childOutcomes: {
      [featureId]: allocationFeatureComplete(allocation, featureId),
    },
    workspace: normaliseWorkspaceName(allocation.workspace),
    workspaceName: normaliseWorkspaceName(allocation.workspaceName),
    planningGroup: normaliseWorkspaceName(allocation.planningGroup),
  }));
}
function isRolePlaceholder(name) {
  return /^(developers?|testers?|tester|ba|bi|sd|solution designer|business analyst|developer)$/i.test(
    String(name || "").trim(),
  );
}
function isSplitPlanningGroup(name) {
  return (
    isProdSupportGroup(name) ||
    /(pbi|power\s*bi).*dashboards?|dashboard.*reporting|migration|workspace|parent/i.test(
      String(name || ""),
    )
  );
}
function planningKeywords(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/power\s*bi|pbi|pba|dashboards?|reporting|[-&]/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .split(/\s+/)
    .filter((w) => w && !["and", "the", "for", "of"].includes(w));
}
function getChildFeatureOptions(allocation, features) {
  const possibleNames = allocation.possibleMatches || [];
  const suggested = possibleNames.length
    ? features.filter((f) => possibleNames.includes(f.feature_name))
    : [];
  const label =
    allocation.planningGroup ||
    allocation.featureName ||
    allocation.workspaceName ||
    "";
  if (!isSplitPlanningGroup(label)) return suggested;
  const words = planningKeywords(label);
  const scoped = features.filter((f) =>
    words.every((w) =>
      String(f.workspace || "")
        .toLowerCase()
        .includes(w),
    ),
  );
  const byId = new Map([...suggested, ...scoped].map((f) => [f.id, f]));
  return Array.from(byId.values()).sort((a, b) => {
    const aSuggested = possibleNames.includes(a.feature_name) ? 0 : 1;
    const bSuggested = possibleNames.includes(b.feature_name) ? 0 : 1;
    return (
      aSuggested - bSuggested || a.feature_name.localeCompare(b.feature_name)
    );
  });
}
function matchTokens(value) {
  const stop = new Set([
    "power",
    "bi",
    "pbi",
    "dashboard",
    "reporting",
    "report",
    "goal",
    "goals",
    "story",
    "user",
    "and",
    "the",
    "for",
    "of",
    "to",
    "in",
    "by",
    "with",
  ]);
  return String(value || "")
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/user\s*story\s*\d+/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .split(/\s+/)
    .filter((w) => w && w.length > 1 && !stop.has(w));
}
function matchKey(value) {
  return matchTokens(value).join(" ");
}
function findFeatureFromComment(comment, parentLabel, features) {
  const commentTokens = Array.from(new Set(matchTokens(comment)));
  if (!commentTokens.length) return { match: null, matches: [] };
  const commentKey = commentTokens.join(" ");
  const parentTokens = matchTokens(parentLabel);
  const scoped = features.filter((f) =>
    parentTokens.length
      ? parentTokens.some(
          (w) =>
            matchTokens(f.workspace).includes(w) ||
            matchTokens(f.feature_name).includes(w),
        )
      : true,
  );
  const pool = scoped.length ? scoped : features;
  const contained = pool
    .map((f) => {
      const key = matchKey(f.feature_name);
      return { feature: f, index: key ? commentKey.indexOf(key) : -1 };
    })
    .filter((x) => x.index >= 0)
    .sort(
      (a, b) =>
        a.index - b.index ||
        a.feature.feature_name.localeCompare(b.feature.feature_name),
    )
    .map((x) => x.feature);
  if (contained.length) return { match: contained[0], matches: contained };
  const candidates = pool
    .map((f) => {
      const featureTokens = Array.from(
        new Set([...matchTokens(f.feature_name), ...matchTokens(f.workspace)]),
      );
      const hits = featureTokens.filter((t) => commentTokens.includes(t));
      return { feature: f, hits };
    })
    .filter(
      (x) =>
        x.hits.length >= 2 ||
        commentKey.includes(
          matchTokens(x.feature.feature_name).slice(0, 3).join(" "),
        ),
    );
  const maxHits = Math.max(0, ...candidates.map((x) => x.hits.length));
  const best = candidates.filter((x) => x.hits.length === maxHits);
  return {
    match: best.length === 1 ? best[0].feature : null,
    matches: best.map((x) => x.feature),
  };
}
function splitOwners(v) {
  const raw = String(v || "").trim();
  if (!raw) return ["Unassigned"];
  return raw
    .split(/\s*(?:,|\/|&|\+| and )\s*/i)
    .map((x) => x.trim())
    .filter(Boolean);
}
function normaliseStatus(v) {
  const raw = String(v || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_");
  const aliases = {
    "": "initial",
    initial: "initial",
    build: "build_in_progress",
    sit: "sit_in_progress",
    deploy: "deployment_in_progress",
    deployment: "deployment_in_progress",
    ba: "bs_signoff_in_progress",
    bs: "bs_signoff_in_progress",
    done: "uat_done",
    uat: "uat_in_progress",
  };
  return STATUS_LABEL[raw] ? raw : aliases[raw] || "initial";
}
function parseDate(v) {
  if (!v) return null;
  if (v instanceof Date && !Number.isNaN(v.getTime()))
    return new Date(v.getFullYear(), v.getMonth(), v.getDate());
  const s = String(v).trim();
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (iso) return new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
  const m = s.match(/^(\d{1,2})[/.\-](\d{1,2})(?:[/.\-](\d{2,4}))?$/);
  if (!m) return null;
  let y = m[3] ? Number(m[3]) : TODAY.getFullYear();
  if (y < 100) y += 2000;
  return new Date(y, Number(m[2]) - 1, Number(m[1]));
}
function toDateInputValue(v) {
  const d = v instanceof Date ? v : parseDate(v);
  if (!d) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function fmtDate(v) {
  const d = parseDate(v);
  return d
    ? d.toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "-";
}
function fmtSprintDate(v) {
  const d = parseDate(v);
  return d
    ? d.toLocaleDateString(undefined, { day: "numeric", month: "short" })
    : "";
}
function monthStart(d) {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}
function addMonth(d, n) {
  return new Date(d.getFullYear(), d.getMonth() + n, 1);
}
function monthLabel(d) {
  return d.toLocaleDateString(undefined, { month: "short", year: "2-digit" });
}
function monthIndex(date, months) {
  if (!date) return -1;
  return months.findIndex(
    (m) =>
      m.getFullYear() === date.getFullYear() &&
      m.getMonth() === date.getMonth(),
  );
}
function csvSplit(line) {
  const out = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    const nx = line[i + 1];
    if (ch === '"' && q && nx === '"') {
      cur += '"';
      i++;
    } else if (ch === '"') q = !q;
    else if (ch === "," && !q) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out;
}
function parseCsv(text) {
  const lines = text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .filter((l) => l.trim());
  if (!lines.length) return [];
  const headers = csvSplit(lines[0]).map((h) => h.trim());
  return lines.slice(1).map((line) => {
    const cells = csvSplit(line);
    const row = {};
    headers.forEach((h, i) => {
      row[h] = (cells[i] || "").trim();
    });
    return row;
  });
}
function csvEscape(v) {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}
function buildWorkspaceMilestones(features, existing = {}) {
  const map = { ...existing };
  features.forEach((f) => {
    const ws = f.workspace || "Unknown";
    if (!map[ws]) map[ws] = { Build: "", SIT: "", "UAT Internal": "" };
    if (!map[ws].Build && f.Build) map[ws].Build = f.Build;
    if (!map[ws].SIT && f.SIT) map[ws].SIT = f.SIT;
    if (!map[ws]["UAT Internal"] && f["UAT Internal"])
      map[ws]["UAT Internal"] = f["UAT Internal"];
  });
  return map;
}
function milestoneHealth(dueValue, features, target) {
  const due = parseDate(dueValue);
  const blockers = features.filter((f) => !isAtLeast(f.status, target));
  const critical = blockers.filter(
    (f) => priority(f.user_count) === "Critical",
  ).length;
  if (!due) return { label: "No date", tone: "neutral", blockers, critical };
  if (!blockers.length)
    return TODAY < due
      ? { label: "Ahead", tone: "ahead", blockers, critical }
      : { label: "Completed", tone: "completed", blockers, critical };
  if (TODAY > due)
    return { label: "Delayed", tone: "delayed", blockers, critical };
  if (due <= NEXT_SPRINT_END)
    return { label: "Due Next Sprint", tone: "due_next", blockers, critical };
  return { label: "On Track", tone: "track", blockers, critical };
}
function workspaceSummaries(features, milestones) {
  const byWs = {};
  features.forEach((f) => {
    const ws = f.workspace || "Unknown";
    if (!byWs[ws]) byWs[ws] = [];
    byWs[ws].push(f);
  });
  return Object.entries(byWs)
    .map(([workspace, items]) => {
      const dates = milestones[workspace] || {
        Build: "",
        SIT: "",
        "UAT Internal": "",
      };
      const ms = MILESTONES.map((m) => ({
        ...m,
        health: milestoneHealth(dates[m.key], items, m.target),
      }));
      const blockers = Array.from(
        new Map(
          ms.flatMap((m) => m.health.blockers).map((f) => [f.id, f]),
        ).values(),
      );
      const delayed = ms.some((m) => m.health.tone === "delayed");
      const dueNext = ms.some((m) => m.health.tone === "due_next");
      const allAhead = ms.every((m) => m.health.tone === "ahead");
      const allMet = ms.every((m) =>
        ["ahead", "completed"].includes(m.health.tone),
      );
      const overallTone = delayed
        ? "delayed"
        : dueNext
          ? "due_next"
          : allAhead
            ? "ahead"
            : allMet
              ? "completed"
              : "track";
      const overallLabel = delayed
        ? "Delayed"
        : dueNext
          ? "Due Next Sprint"
          : allAhead
            ? "Ahead"
            : allMet
              ? "Completed"
              : "On Track";
      return {
        workspace,
        features: items,
        dates,
        milestones: ms,
        blockers,
        overallTone,
        overallLabel,
        progress: items.length
          ? Math.round(
              items.reduce((sum, f) => sum + score(f.status), 0) / items.length,
            )
          : 0,
        totalUsers: items.reduce((s, f) => s + Number(f.user_count || 0), 0),
        criticalBlockers: blockers.filter(
          (f) => priority(f.user_count) === "Critical",
        ).length,
      };
    })
    .sort((a, b) => b.totalUsers - a.totalUsers);
}

function fmtDateValue(d) {
  return d
    ? d.toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "-";
}
function workingDaysBetween(start, end) {
  const s = parseDate(start);
  const e = parseDate(end);
  if (!s || !e || e < s) return 0;
  let days = 0;
  const d = new Date(s);
  while (d <= e) {
    const day = d.getDay();
    if (day !== 0 && day !== 6) days += 1;
    d.setDate(d.getDate() + 1);
  }
  return days;
}
function addDays(date, days) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}
function defaultSprintDateRange(sprintId) {
  const sprintKey = normaliseSprintName(sprintId);
  const q2 = Q2_SPRINT_DATES.find((row) => row.sprint === sprintKey);
  if (q2) return { ...q2 };
  const match = sprintKey.match(/^26Q1S(\d+)$/i);
  if (!match) return null;
  const index = Number(match[1]) - 1;
  const start = addDays(new Date(2026, 6, 1), index * 14);
  const end = addDays(start, 13);
  return {
    sprint: normaliseSprintName(sprintId),
    startDate: toDateInputValue(start),
    endDate: toDateInputValue(end),
  };
}
function effectiveSprintDateRows(sprints, sprintDates) {
  const bySprint = new Map(
    (sprintDates || []).map((row) => [normaliseSprintName(row.sprint), row]),
  );
  return sprints.map((sprintId) => {
    const sprintKey = normaliseSprintName(sprintId);
    const custom = bySprint.get(sprintKey);
    const fallback = defaultSprintDateRange(sprintKey) || {
      sprint: sprintKey,
      startDate: "",
      endDate: "",
    };
    return {
      ...fallback,
      ...custom,
      sprint: sprintKey,
      startDate: custom?.startDate || fallback.startDate,
      endDate: custom?.endDate || fallback.endDate,
    };
  });
}
function splitDaysOffBySprint(
  owner,
  startDate,
  endDate,
  sprintDateRows,
  note = "",
) {
  const start = parseDate(startDate);
  const end = parseDate(endDate || startDate);
  if (!owner || !start || !end || end < start) return [];
  return sprintDateRows.flatMap((row) => {
    const sprintStart = parseDate(row.startDate);
    const sprintEnd = parseDate(row.endDate);
    if (
      !sprintStart ||
      !sprintEnd ||
      !dateRangesOverlap(start, end, sprintStart, sprintEnd)
    )
      return [];
    const overlapStart = start > sprintStart ? start : sprintStart;
    const overlapEnd = end < sprintEnd ? end : sprintEnd;
    const days = workingDaysBetween(overlapStart, overlapEnd);
    return days > 0
      ? [
          {
            id: id(),
            owner,
            sprint: row.sprint,
            startDate: toDateInputValue(overlapStart),
            endDate: toDateInputValue(overlapEnd),
            days,
            note,
          },
        ]
      : [];
  });
}
const MONTH_INDEX = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
};
function workingDaysForMonthDays(
  startDay,
  endDay,
  monthName,
  year = TODAY.getFullYear(),
) {
  const month = MONTH_INDEX[String(monthName || "").toLowerCase()];
  if (month == null) return 0;
  let days = 0;
  for (let day = Number(startDay); day <= Number(endDay); day += 1) {
    const d = new Date(year, month, day);
    const weekday = d.getDay();
    if (d.getMonth() === month && weekday !== 0 && weekday !== 6) days += 1;
  }
  return days;
}
function daysOffCountFromText(value) {
  let text = String(value || "")
    .toLowerCase()
    .replace(/(\d+)(st|nd|rd|th)\b/g, "$1")
    .replace(/\s+/g, " ");
  let total = 0;
  text = text.replace(
    /\b(\d{1,2})\s*(?:-|to)\s*(\d{1,2})\s*(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/g,
    (_, start, end, month) => {
      total += workingDaysForMonthDays(start, end, month);
      return " ";
    },
  );
  const dateList =
    /((?:\d{1,2}\s*(?:,|and|&)?\s*)+)\s*(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/g;
  let match;
  while ((match = dateList.exec(text))) {
    const seen = new Set();
    (match[1].match(/\d{1,2}/g) || []).forEach((day) => {
      if (seen.has(day)) return;
      seen.add(day);
      total += workingDaysForMonthDays(day, day, match[2]);
    });
  }
  return total;
}
function personDayOffEntries(comment, owners, fallbackDays) {
  const text = String(comment || "")
    .replace(/\s+/g, " ")
    .trim();
  const found = owners
    .map((owner) => {
      const escaped = owner.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const match = text.match(new RegExp(`\\b${escaped}\\b\\s*:?`, "i"));
      return match
        ? { owner, index: match.index, end: match.index + match[0].length }
        : null;
    })
    .filter(Boolean)
    .sort((a, b) => a.index - b.index);
  if (!found.length) return [];
  return found
    .map((entry, idx) => {
      const next = found[idx + 1]?.index ?? text.length;
      const segment = text
        .slice(entry.end, next)
        .replace(/^[:\s-]+/, "")
        .trim();
      const days = daysOffCountFromText(segment);
      return {
        owner: entry.owner,
        days: days || Number(fallbackDays || 0),
        note: `${entry.owner}: ${segment || text}`,
      };
    })
    .filter((row) => row.days > 0);
}
function dateRangesOverlap(aStart, aEnd, bStart, bEnd) {
  const as = parseDate(aStart);
  const ae = parseDate(aEnd);
  const bs = parseDate(bStart);
  const be = parseDate(bEnd);
  return !!(as && ae && bs && be && as <= be && ae >= bs);
}
function sprintForDateRange(start, end, sprintDates) {
  return (
    sprintDates.find((s) =>
      dateRangesOverlap(start, end, s.startDate, s.endDate),
    )?.sprint || ""
  );
}
function dueThisSprint(features, milestones) {
  const incomplete = [];
  features.forEach((feature) => {
    const dates = milestones[feature.workspace] || {};
    MILESTONES.forEach((milestone) => {
      const due = parseDate(dates[milestone.key]);
      if (due && !isAtLeast(feature.status, milestone.target)) {
        incomplete.push({ feature, milestone, due });
      }
    });
  });
  const futureDueDates = incomplete
    .map((item) => item.due)
    .filter((d) => d > NEXT_SPRINT_END)
    .sort((a, b) => a - b);
  const sprintEnds = [CURRENT_SPRINT_END, NEXT_SPRINT_END, ...futureDueDates];
  const sprintEnd =
    sprintEnds.find((end) => incomplete.some((item) => item.due <= end)) ||
    null;
  const items = sprintEnd
    ? incomplete.filter((item) => item.due <= sprintEnd)
    : [];
  items.sort(
    (a, b) =>
      a.due - b.due ||
      Number(b.feature.user_count || 0) - Number(a.feature.user_count || 0),
  );
  return { sprintEnd, items };
}

function groupDueSprintItems(items) {
  return Object.values(
    items.reduce((groups, item) => {
      const workspace = item.feature.workspace || "Unknown";
      if (!groups[workspace])
        groups[workspace] = { workspace, items: [], critical: 0 };
      groups[workspace].items.push(item);
      if (priority(item.feature.user_count) === "Critical")
        groups[workspace].critical += 1;
      return groups;
    }, {}),
  ).sort(
    (a, b) =>
      b.items.length - a.items.length || a.workspace.localeCompare(b.workspace),
  );
}
function timelineMonths(summaries) {
  const points = [monthStart(CURRENT_SPRINT_END)];
  summaries.forEach((ws) =>
    MILESTONES.forEach((m) => {
      const d = parseDate(ws.dates[m.key]);
      if (d) points.push(monthStart(d));
    }),
  );
  const min = points.reduce((a, b) => (a < b ? a : b));
  const max = points.reduce((a, b) => (a > b ? a : b));
  const out = [];
  let c = monthStart(min);
  while (c <= max) {
    out.push(new Date(c));
    c = addMonth(c, 1);
  }
  return out;
}

function StatusPill({ tone, label }) {
  return <span className={`pill-status ${tone}`}>{label}</span>;
}
function SummaryCard({ label, value, hint, explanation, details = [] }) {
  return (
    <div className="summary-card executive-kpi-card" tabIndex={0} aria-label={`${label}: ${value}. ${explanation || hint}. Hover or focus to see details.`}>
      <div className="summary-label">{label} <span className="executive-kpi-info" aria-hidden="true">ⓘ</span></div>
      <div className="summary-value">{value}</div>
      <div className="summary-hint">{hint}</div>
      <div className="executive-kpi-popover" role="note">
        <strong>{label}: {value}</strong>
        <p>{explanation || hint}</p>
        <div className="executive-kpi-items">
          {details.length ? details.map((item, index) => <div key={index} className="executive-kpi-item">{item}</div>) : <div className="executive-kpi-item">No matching items in this view.</div>}
        </div>
      </div>
    </div>
  );
}

function FeatureCard({ feature, density, onEdit, onDragStart, allocations }) {
  return (
    <div
      className={`feature-card ${density} ${priorityClass(feature.user_count)}`}
      draggable
      onDragStart={(e) => onDragStart(e, feature.id)}
      onDoubleClick={() => onEdit(feature)}
    >
      <div className="card-top">
        <div className="card-title">{feature.feature_name}</div>
        <button onClick={() => onEdit(feature)}>Edit</button>
      </div>
      <div className="card-workspace">{feature.workspace}</div>
      <div className="card-meta">
        <span>{feature.owner || "-"}</span>
        <span className="user-pill">{feature.user_count || 0} users</span>
      </div>
      <div className="card-meta">
        <span>{priority(feature.user_count)}</span>
        <span>{STATUS_LABEL[feature.status]}</span>
      </div>
      {density !== "compact" && nextStageLabel(feature.status) && (
        <div className="ready-tag">{nextStageLabel(feature.status)}</div>
      )}
      {planningBadge(feature.id, allocations) && (
        <div className="plan-badge">
          {planningBadge(feature.id, allocations)}
        </div>
      )}
    </div>
  );
}
function BoardView({
  features,
  setFeatures,
  workspaces,
  owners,
  workspaceFilter,
  setWorkspaceFilter,
  ownerFilter,
  setOwnerFilter,
  onEdit,
  onAdd,
  allocations,
}) {
  const [density, setDensity] = useState("standard");
  const boardFeatures = features.filter(
    (f) =>
      (workspaceFilter === "ALL" || f.workspace === workspaceFilter) &&
      (ownerFilter === "ALL" || splitOwners(f.owner).includes(ownerFilter)),
  );
  const inFlight = boardFeatures.filter(
    (f) => !["initial", "uat_done"].includes(f.status),
  ).length;
  const readyNext = boardFeatures.filter((f) =>
    ["build_done", "sit_done", "deployment_done", "bs_signoff_done"].includes(
      f.status,
    ),
  ).length;
  function start(e, fid) {
    e.dataTransfer.setData("featureId", fid);
  }
  function drop(e, status) {
    e.preventDefault();
    const fid = e.dataTransfer.getData("featureId");
    setFeatures((prev) =>
      prev.map((f) => (f.id === fid ? { ...f, status } : f)),
    );
  }
  return (
    <>
      <div className="toolbar sub">
        <div className="toolbar-left">
          <strong>Board View</strong>
          <select
            value={workspaceFilter}
            onChange={(e) => setWorkspaceFilter(e.target.value)}
          >
            {workspaces.map((w) => (
              <option key={w}>{w}</option>
            ))}
          </select>
          <select
            value={ownerFilter}
            onChange={(e) => setOwnerFilter(e.target.value)}
          >
            {owners.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
          <select value={density} onChange={(e) => setDensity(e.target.value)}>
            <option value="standard">Standard</option>
            <option value="compact">Compact</option>
          </select>
        </div>
        <AddFeature workspaces={workspaces} onAdd={onAdd} />
        <div className="mini-stats">
          <span>
            In Flight <b>{inFlight}</b>
          </span>
          <span>
            Ready Next <b>{readyNext}</b>
          </span>
        </div>
      </div>
      <ReadyQueue features={boardFeatures} onEdit={onEdit} />
      <div className="board-scroll">
        <div className={`board ${density}`}>
          {STATUSES.map(([key, label]) => {
            const list = boardFeatures.filter((f) => f.status === key);
            return (
              <div
                className={`board-col ${density}`}
                key={key}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => drop(e, key)}
              >
                <div className="col-head">
                  <div>
                    <b>{label}</b>
                    <small>{list.length} shown</small>
                  </div>
                  <span>{list.length}</span>
                </div>
                {list.length ? (
                  list.map((f) => (
                    <FeatureCard
                      key={f.id}
                      feature={f}
                      density={density}
                      onEdit={onEdit}
                      onDragStart={start}
                      allocations={allocations}
                    />
                  ))
                ) : (
                  <div className="empty">Drop here</div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
function AddFeature({ workspaces, onAdd }) {
  const [form, setForm] = useState({
    feature_name: "",
    workspace: "",
    owner: "",
    user_count: "",
  });
  useEffect(() => {
    if (!form.workspace)
      setForm((p) => ({
        ...p,
        workspace: workspaces.find((w) => w !== "ALL") || "",
      }));
  }, [workspaces, form.workspace]);
  function add() {
    if (!form.feature_name.trim()) return;
    onAdd({
      id: id(),
      feature_name: form.feature_name.trim(),
      workspace: form.workspace || "Unknown",
      owner: form.owner.trim(),
      user_count: Number(form.user_count || 0),
      status: "initial",
      notes: "",
    });
    setForm((p) => ({ ...p, feature_name: "", owner: "", user_count: "" }));
  }
  return (
    <div className="add-feature">
      <input
        placeholder="Add new feature"
        value={form.feature_name}
        onChange={(e) => setForm({ ...form, feature_name: e.target.value })}
        onKeyDown={(e) => e.key === "Enter" && add()}
      />
      <select
        value={form.workspace}
        onChange={(e) => setForm({ ...form, workspace: e.target.value })}
      >
        {workspaces
          .filter((w) => w !== "ALL")
          .map((w) => (
            <option key={w}>{w}</option>
          ))}
      </select>
      <input
        placeholder="Owner"
        value={form.owner}
        onChange={(e) => setForm({ ...form, owner: e.target.value })}
      />
      <input
        placeholder="Users"
        type="number"
        value={form.user_count}
        onChange={(e) => setForm({ ...form, user_count: e.target.value })}
      />
      <button onClick={add}>Add</button>
    </div>
  );
}
function ReadyQueue({ features, onEdit }) {
  const buckets = [
    ["build_done", "Ready for SIT"],
    ["sit_done", "Ready for Deployment"],
    ["deployment_done", "Ready for BA Sign Off"],
    ["bs_signoff_done", "Ready for UAT"],
  ];
  return (
    <div className="panel">
      <h3>Planning queue</h3>
      <div className="queue-grid">
        {buckets.map(([status, title]) => (
          <div className="queue" key={status}>
            <h4>{title}</h4>
            {features
              .filter((f) => f.status === status)
              .sort(
                (a, b) => Number(b.user_count || 0) - Number(a.user_count || 0),
              )
              .map((f) => (
                <div
                  className={`queue-card ${priorityClass(f.user_count)}`}
                  key={f.id}
                >
                  <div>
                    <b>{f.feature_name}</b>
                    <small>
                      {f.workspace} · {f.owner || "No owner"}
                    </small>
                  </div>
                  <div className="detail-card-actions">
                    <span>
                      {Number(f.user_count || 0).toLocaleString()} users
                    </span>
                    <button onClick={() => onEdit(f)}>Edit</button>
                  </div>
                </div>
              )) || null}
          </div>
        ))}
      </div>
    </div>
  );
}

function ExecutiveDashboard({
  features,
  allocations,
  customSprints,
  sprintDates,
  finalStageByFeatureId,
  milestones,
  setMilestones,
  workspaces,
  workspaceFilter,
  setWorkspaceFilter,
  selectedWorkspace,
  setSelectedWorkspace,
  onEditFeature,
  backlogOrder = [],
  eyebrow = "Executive Dashboard",
  heading = "Portfolio milestone roadmap",
  showQuarterPipeline = true,
  showMigrationStatus = false,
}) {
  const [roadmapScale, setRoadmapScale] = useState("sprints");
  async function printExecutiveReport() {
    const source = document.querySelector(".executive-pipeline-panel");
    if (!source) return;
    const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
      import("html2canvas"),
      import("jspdf"),
    ]);
    const stage = document.createElement("div");
    stage.className = "pdf-export-stage";
    stage.appendChild(source.cloneNode(true));
    document.body.appendChild(stage);
    try {
      await document.fonts?.ready;
      const canvas = await html2canvas(stage.firstElementChild, {
        backgroundColor: "#ffffff",
        scale: 4,
        useCORS: true,
        logging: false,
      });
      const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
      const margin = 8;
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const imageWidth = pageWidth - margin * 2;
      const printableHeight = pageHeight - margin * 2;
      const pageSlicePixels = Math.floor(
        (canvas.width * printableHeight) / imageWidth,
      );
      let pixelOffset = 0;
      let page = 0;
      while (pixelOffset < canvas.height) {
        const sliceHeight = Math.min(
          pageSlicePixels,
          canvas.height - pixelOffset,
        );
        const pageCanvas = document.createElement("canvas");
        pageCanvas.width = canvas.width;
        pageCanvas.height = sliceHeight;
        const pageContext = pageCanvas.getContext("2d");
        pageContext.imageSmoothingEnabled = true;
        pageContext.imageSmoothingQuality = "high";
        pageContext.drawImage(
            canvas,
            0,
            pixelOffset,
            canvas.width,
            sliceHeight,
            0,
            0,
            canvas.width,
            sliceHeight,
          );
        const sliceImageHeight = (sliceHeight * imageWidth) / canvas.width;
        if (page > 0) pdf.addPage("a4", "landscape");
        pdf.addImage(
          pageCanvas.toDataURL("image/png"),
          "PNG",
          margin,
          margin,
          imageWidth,
          sliceImageHeight,
        );
        pixelOffset += sliceHeight;
        page += 1;
      }
      pdf.save("six-month-delivery-roadmap.pdf");
    } finally {
      stage.remove();
    }
  }
  const filtered =
    workspaceFilter === "ALL"
      ? features
      : features.filter((f) => f.workspace === workspaceFilter);
  const summaries = workspaceSummaries(filtered, milestones);
  const months = timelineMonths(summaries);
  const todayIdx = monthIndex(monthStart(CURRENT_SPRINT_END), months);
  const selected = summaries.find((s) => s.workspace === selectedWorkspace);
  const executiveSprintDates = effectiveSprintDateRows(
    Array.from(
      new Set(
        [
          ...REQUIRED_SPRINTS,
          ...customSprints,
          ...allocations.map((allocation) => allocation.sprint),
        ]
          .map(normaliseSprintName)
          .filter(Boolean),
      ),
    ).sort(),
    sprintDates,
  );
  const executiveSprintDateById = new Map(
    executiveSprintDates.map((row) => [normaliseSprintName(row.sprint), row]),
  );
  const executiveAllocationsForFeature = (feature) => {
    const featureNameKey = matchKey(feature.feature_name);
    const featureWorkspaceKey = matchKey(
      normaliseWorkspaceName(feature.workspace),
    );
    return allocations.filter((allocation) => {
      if (allocationHasFeature(allocation, feature.id)) return true;
      const savedNames = [
        ...(Array.isArray(allocation.possibleMatches)
          ? allocation.possibleMatches
          : []),
        allocation.actualFeatureName,
        allocation.featureName,
      ].filter(Boolean);
      if (!savedNames.some((name) => matchKey(name) === featureNameKey))
        return false;
      const allocationWorkspaceKey = matchKey(
        normaliseWorkspaceName(
          allocation.workspace ||
            allocation.workspaceName ||
            allocation.planningGroup,
        ),
      );
      return (
        !allocationWorkspaceKey ||
        !featureWorkspaceKey ||
        allocationWorkspaceKey === featureWorkspaceKey
      );
    });
  };
  const featureCompletionRows = filtered
    .map((feature) => {
      const featureAllocations = executiveAllocationsForFeature(feature);
      const configuredFinalStage = finalStageByFeatureId?.[feature.id]
        ? normaliseFinalStage(finalStageByFeatureId[feature.id])
        : defaultFinalStageForFeature(feature);
      // Executive-only safeguard: UAT work after BA Sign Off means this feature
      // is still in delivery. Do not mistake an outdated final-stage setting
      // for completion. This does not update the stored final stage or sprint KPIs.
      const finalStage = configuredFinalStage !== "UAT" &&
        featureAllocations.some((allocation) => stageLifecycle(allocation.stage) === "UAT")
          ? "UAT"
          : configuredFinalStage;
      const plannedCompletion = featureAllocations
        .filter((allocation) => {
          const ids = allocationFeatureIds(allocation);
          const directlyLinked = ids.includes(feature.id);
          const complete = directlyLinked
            ? allocationFeatureComplete(allocation, feature.id)
            : !!allocation.isStageComplete;
          const allocationStageIndex = stagePlanIndex(allocation.stage);
          return (
            complete &&
            normaliseSprintName(allocation.sprint) &&
            allocationStageIndex >= finalStageIndex(finalStage)
          );
        })
        .sort((a, b) => {
          const aSprint = normaliseSprintName(a.sprint);
          const bSprint = normaliseSprintName(b.sprint);
          const aEnd = parseDate(executiveSprintDateById.get(aSprint)?.endDate);
          const bEnd = parseDate(executiveSprintDateById.get(bSprint)?.endDate);
          return (
            (aEnd?.getTime() || Number.MAX_SAFE_INTEGER) -
              (bEnd?.getTime() || Number.MAX_SAFE_INTEGER) ||
            aSprint.localeCompare(bSprint)
          );
        })[0];
      const finishSprint = normaliseSprintName(plannedCompletion?.sprint);
      const plannedFinishValue = finishSprint
        ? executiveSprintDateById.get(finishSprint)?.endDate || ""
        : "";
      const workspaceFinishValue =
        feature["UAT Internal"] ||
        milestones[feature.workspace]?.["UAT Internal"] ||
        "";
      const finishValue = plannedCompletion
        ? plannedFinishValue
        : workspaceFinishValue;
      const finishDate = parseDate(finishValue);
      // Expected Completed is a commitment, not an achievement. A feature is
      // complete here only when the configured (or UAT-corrected) final stage
      // has an explicitly achieved allocation, or its saved status is Done.
      const achievedFinalStage = featureAllocations.some((allocation) => {
        // executiveAllocationsForFeature has already matched the allocation
        // by linked ID or exact feature name within the workspace. Imported
        // lines may retain a stale ID, so do not reject that name match here.
        // Still respect a child's explicit outcome on shared allocations.
        const childOutcome = allocation.childOutcomes &&
          Object.prototype.hasOwnProperty.call(allocation.childOutcomes, feature.id)
          ? allocation.childOutcomes[feature.id]
          : undefined;
        return allocation.achievementStatus === "achieved" &&
          childOutcome !== false &&
          stagePlanIndex(allocation.stage) >= finalStageIndex(finalStage);
      });
      const completed = isAtLeast(feature.status, "uat_done") || achievedFinalStage;
      const displayStatus = completed ? "Completed" : (STATUS_LABEL[feature.status] || "Initial");
      const tone = completed
        ? "completed"
        : plannedCompletion && !finishDate
          ? "track"
        : !finishDate
          ? "neutral"
          : finishDate < TODAY
            ? "delayed"
            : finishDate <= NEXT_SPRINT_END
              ? "due_next"
              : "track";
      const label = completed
        ? "Completed"
        : plannedCompletion && !finishDate
          ? "Planned in sprint"
        : !finishDate
          ? "No finish date"
          : finishDate < TODAY
            ? "Overdue"
            : finishDate <= NEXT_SPRINT_END
              ? "Due next sprint"
              : "Scheduled";
      return {
        feature,
        finishValue,
        finishDate,
        finishSprint,
        targetSource: plannedCompletion ? "feature-plan" : "workspace",
        displayStatus,
        tone,
        label,
      };
    })
    .sort((a, b) => {
      if (a.finishDate && !b.finishDate) return -1;
      if (!a.finishDate && b.finishDate) return 1;
      return (
        (a.finishDate?.getTime() || 0) - (b.finishDate?.getTime() || 0) ||
        String(a.finishSprint || "").localeCompare(
          String(b.finishSprint || ""),
        ) ||
        a.feature.feature_name.localeCompare(b.feature.feature_name)
      );
    });
  const [editWs, setEditWs] = useState(null);
  const pipelineFeaturePlans = filtered
    .map((feature) => {
      const rows = executiveAllocationsForFeature(feature)
        .filter((allocation) => normaliseSprintName(allocation.sprint))
        .sort((a, b) =>
          normaliseSprintName(a.sprint).localeCompare(normaliseSprintName(b.sprint)),
        );
      if (!rows.length) return null;
      const finalStage = finalStageByFeatureId?.[feature.id]
        ? normaliseFinalStage(finalStageByFeatureId[feature.id])
        : defaultFinalStageForFeature(feature);
      const completion = rows
        .filter(
          (row) =>
            stagePlanIndex(row.stage) >= finalStageIndex(finalStage) &&
            (allocationFeatureIds(row).includes(feature.id)
              ? allocationFeatureComplete(row, feature.id)
              : !!row.isStageComplete),
        )
        .at(-1);
      const fallbackFinish = parseDate(
        feature["UAT Internal"] ||
          milestones[feature.workspace]?.["UAT Internal"] ||
          "",
      );
      const completionSprint = normaliseSprintName(completion?.sprint);
      let quarterId = completionSprint.match(/^(\d{2}Q\d)/)?.[1] || "";
      if (!quarterId && fallbackFinish) {
        const time = fallbackFinish.getTime();
        if (time >= new Date(2026, 6, 1).getTime() && time < new Date(2026, 9, 7).getTime())
          quarterId = "26Q1";
        else if (time >= new Date(2026, 9, 7).getTime() && time <= new Date(2026, 11, 31).getTime())
          quarterId = "26Q2";
      }
      const latestSprint = normaliseSprintName(rows.at(-1)?.sprint);
      const firstSprint = normaliseSprintName(rows[0]?.sprint);
      if (!quarterId) quarterId = latestSprint.match(/^(\d{2}Q\d)/)?.[1] || "";
      if (!quarterId) return null;
      const endValue = completionSprint
        ? executiveSprintDateById.get(completionSprint)?.endDate || ""
        : fallbackFinish
          ? toDateInputValue(fallbackFinish)
          : "";
      const startValue = firstSprint
        ? executiveSprintDateById.get(firstSprint)?.startDate || ""
        : "";
      const plannedThroughValue = latestSprint
        ? executiveSprintDateById.get(latestSprint)?.endDate || ""
        : "";
      return {
        feature,
        quarter: quarterId,
        startValue,
        startDate: parseDate(startValue),
        plannedThroughDate: parseDate(plannedThroughValue),
        completionSprint,
        endValue,
        endDate: parseDate(endValue),
        isEndFinalised: !!completion || feature.status === "uat_done",
      };
    })
    .filter(Boolean);
  const claimedAllocationIds = new Set(
    pipelineFeaturePlans.flatMap((item) =>
      executiveAllocationsForFeature(item.feature).map((allocation) => allocation.id),
    ),
  );
  const allocationOnlyPlans = Array.from(
    allocations
      .filter(
        (allocation) =>
          normaliseSprintName(allocation.sprint) &&
          !claimedAllocationIds.has(allocation.id),
      )
      .reduce((groups, allocation) => {
        const featureName =
          allocation.actualFeatureName ||
          allocation.featureName ||
          allocation.planningGroup ||
          allocation.workspaceName ||
          "Unmapped planning work";
        const workspace = normaliseWorkspaceName(
          allocation.workspace ||
            allocation.workspaceName ||
            allocation.planningGroup ||
            featureName,
        );
        const key = `${matchKey(workspace)}||${matchKey(featureName)}`;
        if (!groups.has(key))
          groups.set(key, { key, featureName, workspace, rows: [] });
        groups.get(key).rows.push(allocation);
        return groups;
      }, new Map())
      .values(),
  ).map((group) => {
    const rows = group.rows.sort((a, b) =>
      normaliseSprintName(a.sprint).localeCompare(normaliseSprintName(b.sprint)),
    );
    // Only an explicitly Expected Completed final-stage UAT closes a plan.
    // A UAT allocation without that flag is ongoing work, including in S6.
    const plannedUat = rows
      .filter((row) => stageLifecycle(row.stage) === "UAT" && row.isStageComplete)
      .at(-1);
    const firstSprint = normaliseSprintName(rows[0]?.sprint);
    const latestSprint = normaliseSprintName(rows.at(-1)?.sprint);
    const completionSprint = normaliseSprintName(plannedUat?.sprint);
    const startValue = executiveSprintDateById.get(firstSprint)?.startDate || "";
    const plannedThroughValue =
      executiveSprintDateById.get(latestSprint)?.endDate || "";
    const endValue = completionSprint
      ? executiveSprintDateById.get(completionSprint)?.endDate || ""
      : "";
    return {
      feature: {
        id: `planning:${group.key}`,
        feature_name: group.featureName,
        workspace: group.workspace,
        status: "initial",
      },
      quarter: quarterFromSprint(latestSprint, ""),
      startValue,
      startDate: parseDate(startValue),
      plannedThroughDate: parseDate(plannedThroughValue),
      completionSprint,
      endValue,
      endDate: parseDate(endValue),
      isEndFinalised: !!plannedUat,
    };
  });
  const roadmapFeaturePlans = [...pipelineFeaturePlans, ...allocationOnlyPlans];
  const quarterPipeline = ["26Q1", "26Q2"].map((quarterId) => {
    const byWorkspace = new Map();
    pipelineFeaturePlans
      .filter((row) => row.quarter === quarterId)
      .forEach((row) => {
        if (!byWorkspace.has(row.feature.workspace))
          byWorkspace.set(row.feature.workspace, {
            workspace: row.feature.workspace,
            features: [],
            endDate: null,
            endValue: "",
          });
        const group = byWorkspace.get(row.feature.workspace);
        group.features.push(row);
        if (row.endDate && (!group.endDate || row.endDate > group.endDate)) {
          group.endDate = row.endDate;
          group.endValue = row.endValue;
        }
      });
    return {
      quarter: quarterId,
      rows: Array.from(byWorkspace.values()).sort((a, b) =>
        a.workspace.localeCompare(b.workspace),
      ),
    };
  });
  const deliveryWindowStart = new Date(2026, 6, 1);
  const deliveryWindowEnd = new Date(2026, 11, 31);
  const deliveryWindowMs = deliveryWindowEnd - deliveryWindowStart;
  const roadmapToday = Math.max(
    0,
    Math.min(100, ((TODAY - deliveryWindowStart) / deliveryWindowMs) * 100),
  );
  const roadmapSprints = executiveSprintDates
    .map((row) => ({
      ...row,
      sprint: normaliseSprintName(row.sprint),
      start: parseDate(row.startDate),
      end: parseDate(row.endDate),
    }))
    .filter(
      (row) =>
        row.sprint &&
        row.start &&
        row.end &&
        row.end >= deliveryWindowStart &&
        row.start <= deliveryWindowEnd,
    )
    .map((row) => {
      const visibleStart = row.start < deliveryWindowStart ? deliveryWindowStart : row.start;
      const visibleEnd = row.end > deliveryWindowEnd ? deliveryWindowEnd : row.end;
      const left = Math.max(
        0,
        ((visibleStart - deliveryWindowStart) / deliveryWindowMs) * 100,
      );
      const right = Math.min(
        100,
        ((visibleEnd - deliveryWindowStart) / deliveryWindowMs) * 100,
      );
      return { ...row, left, width: Math.max(.8, right - left) };
    })
    .sort((a, b) => a.start - b.start);
  const sixMonthWorkspacePlans = Array.from(
    roadmapFeaturePlans.reduce((groups, item) => {
      const workspace = item.feature.workspace || "Unknown";
      if (!groups.has(workspace))
        groups.set(workspace, {
          workspace,
          features: [],
          startDate: null,
          endDate: null,
          plannedThroughDate: null,
          continuing: false,
        });
      const group = groups.get(workspace);
      group.features.push(item);
      const itemStart = item.startDate || deliveryWindowStart;
      if (!group.startDate || itemStart < group.startDate)
        group.startDate = itemStart;
      if (item.endDate && (!group.endDate || item.endDate > group.endDate))
        group.endDate = item.endDate;
      if (
        item.plannedThroughDate &&
        (!group.plannedThroughDate ||
          item.plannedThroughDate > group.plannedThroughDate)
      )
        group.plannedThroughDate = item.plannedThroughDate;
      if (!item.isEndFinalised) group.continuing = true;
      return groups;
    }, new Map()).values(),
  )
    .map((group) => {
      const plannedFeatureIds = new Set(
        group.features.map((item) => item.feature.id),
      );
      const catalogWorkspaceFeatures = filtered.filter(
        (feature) => (feature.workspace || "Unknown") === group.workspace,
      );
      const workspaceFeatures = catalogWorkspaceFeatures.length
        ? catalogWorkspaceFeatures
        : group.features.map((item) => item.feature);
      const continuing =
        group.continuing ||
        workspaceFeatures.some(
          (feature) =>
            feature.status !== "uat_done" &&
            !plannedFeatureIds.has(feature.id),
        );
      const start = group.startDate || deliveryWindowStart;
      const visualEnd = continuing
        ? group.plannedThroughDate || group.endDate || start
        : group.endDate || group.plannedThroughDate || start;
      // S6 is the final Q2 sprint. Reaching S6 without an Expected
      // Completed final stage means the outstanding work rolls into Q3.
      const beyondQ2 = continuing && group.plannedThroughDate &&
        group.plannedThroughDate >= new Date(2026, 11, 24);
      const planningLabel = continuing
        ? beyondQ2 ? "Continues beyond Q2" : "Planning in progress"
        : "Planned completion";
      const left = Math.max(0, Math.min(100, ((start - deliveryWindowStart) / deliveryWindowMs) * 100));
      const right = Math.max(left + 1, Math.min(100, ((visualEnd - deliveryWindowStart) / deliveryWindowMs) * 100));
      return {
        ...group,
        features: workspaceFeatures,
        continuing,
        planningLabel,
        left,
        width: right - left,
      };
    })
    .sort((a, b) => {
      if (a.continuing !== b.continuing) return a.continuing ? 1 : -1;
      if (a.endDate && b.endDate) return a.endDate - b.endDate;
      if (a.endDate) return -1;
      if (b.endDate) return 1;
      return a.workspace.localeCompare(b.workspace);
    });
  const backlogRankById = new Map(
    backlogOrder.map((featureId, index) => [featureId, index]),
  );
  const executiveBacklog = Array.from(
    filtered
      .filter(
        (feature) =>
          feature.status !== "uat_done" &&
          !executiveAllocationsForFeature(feature).some((allocation) =>
            normaliseSprintName(allocation.sprint),
          ),
      )
      .sort(
        (a, b) =>
          (backlogRankById.get(a.id) ?? Number.MAX_SAFE_INTEGER) -
            (backlogRankById.get(b.id) ?? Number.MAX_SAFE_INTEGER) ||
          a.feature_name.localeCompare(b.feature_name),
      )
      .reduce((groups, feature) => {
        const workspace = feature.workspace || "Unknown";
        if (!groups.has(workspace))
          groups.set(workspace, { workspace, features: [], rank: Number.MAX_SAFE_INTEGER });
        const group = groups.get(workspace);
        group.features.push(feature);
        group.rank = Math.min(
          group.rank,
          backlogRankById.get(feature.id) ?? Number.MAX_SAFE_INTEGER,
        );
        return groups;
      }, new Map())
      .values(),
  ).sort(
    (a, b) =>
      a.rank - b.rank || a.workspace.localeCompare(b.workspace),
  );
  const migrationDone = filtered.filter((feature) => feature.status === "uat_done").length;
  const migrationPercent = filtered.length
    ? Math.round(
        filtered.reduce(
          (total, feature) => total + (STATUS_WEIGHT[feature.status] || 0),
          0,
        ) / filtered.length,
      )
    : 0;
  return (
    <div className="dashboard">
      <div className="dash-head">
        <div>
          <div className="eyebrow">{eyebrow}</div>
          <h1>{heading}</h1>
        </div>
        <div className="executive-head-actions">
          {showQuarterPipeline && (
            <button className="save-pdf-button" onClick={printExecutiveReport}>
              Download PDF
            </button>
          )}
          <select
            value={workspaceFilter}
            onChange={(e) => {
              setWorkspaceFilter(e.target.value);
              setSelectedWorkspace(null);
            }}
          >
            {workspaces.map((w) => (
              <option key={w}>{w}</option>
            ))}
          </select>
        </div>
      </div>
      {showMigrationStatus && (
        <div className="panel migration-status-panel">
          <div className="panel-top">
            <div>
              <h3>Migration project status</h3>
              <p className="muted">
                Weighted progress through Build, SIT, BA sign-off and UAT.
              </p>
            </div>
            <div className="migration-percent">{migrationPercent}% complete</div>
          </div>
          <div className="migration-progress-track">
            <i style={{ width: `${migrationPercent}%` }} />
          </div>
          <div className="migration-stage-grid">
            <SummaryCard label="Not started" value={filtered.filter((f) => f.status === "initial").length} hint="Initial" />
            <SummaryCard label="Build" value={filtered.filter((f) => /^build_/.test(f.status)).length} hint="In progress or done" />
            <SummaryCard label="SIT" value={filtered.filter((f) => /^sit_/.test(f.status)).length} hint="In progress or done" />
            <SummaryCard label="Deploy" value={filtered.filter((f) => /^deployment_/.test(f.status)).length} hint="In progress or done" />
            <SummaryCard label="BA Sign-off" value={filtered.filter((f) => /^bs_signoff_/.test(f.status)).length} hint="In progress or done" />
            <SummaryCard label="UAT" value={filtered.filter((f) => f.status === "uat_in_progress").length} hint="In progress" />
            <SummaryCard label="Completed" value={migrationDone} hint={`${filtered.length} migration features`} />
          </div>
        </div>
      )}
      <div className="summary-grid executive-kpi-grid">
        <SummaryCard
          label="Workspaces"
          value={summaries.length}
          hint="All workspaces in current filter"
          explanation="Distinct workspaces in the current Executive Dashboard filter. This is not a count of workspaces with work scheduled during the July–December roadmap."
          details={summaries.map((s) => `${s.workspace} · ${s.features.length} feature(s)`)}
        />
        <SummaryCard
          label="Delayed"
          value={summaries.filter((s) => s.overallTone === "delayed").length}
          hint="Workspaces with overdue milestones"
          explanation="A workspace is delayed when at least one outstanding Build, SIT or UAT Internal workspace milestone is earlier than today. These are legacy milestone dates, not necessarily current Planning Allocations deadlines."
          details={summaries.filter((s) => s.overallTone === "delayed").flatMap((s) =>
            s.milestones.filter((m) => m.health.tone === "delayed").map((m) =>
              `${s.workspace} · ${m.label} · due ${fmtDate(s.dates[m.key])} · ${m.health.blockers.length} outstanding feature(s)`
            )
          )}
        />
        <SummaryCard
          label="Due Next Sprint"
          value={summaries.filter((s) => s.overallTone === "due_next").length}
          hint="Workspace milestones due soon"
          explanation={`A workspace is due next sprint if it has an outstanding Build, SIT or UAT Internal milestone dated today through ${fmtDateValue(NEXT_SPRINT_END)} and is not already classified Delayed. This uses configured workspace milestone dates, not sprint allocation goals.`}
          details={summaries.filter((s) => s.overallTone === "due_next").flatMap((s) =>
            s.milestones.filter((m) => m.health.tone === "due_next").map((m) =>
              `${s.workspace} · ${m.label} · due ${fmtDate(s.dates[m.key])}`
            )
          )}
        />
        <SummaryCard
          label="Completed / Ahead"
          value={summaries.filter((s) => ["completed", "ahead"].includes(s.overallTone)).length}
          hint="Workspaces meeting milestone checks"
          explanation="This counts workspaces where all three legacy Build, SIT and UAT Internal milestone checks are met, not completed features or sprint achievements. 'Ahead' means those milestones are met before their target dates. This is why the total differs from delivery completions."
          details={summaries.filter((s) => ["completed", "ahead"].includes(s.overallTone)).map((s) =>
            `${s.workspace} · ${s.overallLabel} · ${s.features.length} feature(s)`
          )}
        />
        <SummaryCard
          label="Blocking Features"
          value={summaries.reduce((n, s) => n + s.blockers.length, 0)}
          hint="Features below milestone status"
          explanation="Each feature is counted once per workspace if its saved feature status falls below the required Build, SIT or UAT Internal milestone stage. The count does not necessarily mean that the feature is actively blocked, and currently does not use achieved Sprint Planning results."
          details={summaries.flatMap((s) => s.blockers.map((f) => {
            const missing = s.milestones.filter((m) => m.health.blockers.some((b) => b.id === f.id)).map((m) => m.label).join(", ");
            return `${s.workspace} · ${f.feature_name} · missing ${missing} · saved status: ${STATUS_LABEL[f.status] || "Initial"}`;
          }))}
        />
        <SummaryCard
          label="Critical Blocking"
          value={summaries.reduce((n, s) => n + s.criticalBlockers, 0)}
          hint="Blockers with 1,000+ users"
          explanation="Of the legacy milestone-blocking features, only those with user_count of at least 1,000 are classified Critical. This is a user-volume threshold, not a manually set delivery-risk rating."
          details={summaries.flatMap((s) => s.blockers.filter((f) => priority(f.user_count) === "Critical").map((f) =>
            `${s.workspace} · ${f.feature_name} · ${Number(f.user_count || 0).toLocaleString()} users`
          ))}
        />
      </div>
      {showQuarterPipeline && (
        <div className="panel executive-pipeline-panel">
          <div className="print-report-meta">
            <b>Six-month delivery roadmap</b>
            <span>Prepared {fmtDate(TODAY)} · July–December 2026</span>
          </div>
          <div className="panel-top">
            <div>
              <h3>Six-month delivery roadmap</h3>
              <p className="muted">
                Workspace-level plan from July to December, ordered by planned completion.
              </p>
            </div>
            <div className="roadmap-view-actions">
              <div className="timeline-scale-switch" aria-label="Roadmap timeline scale">
                <button
                  className={roadmapScale === "months" ? "active" : ""}
                  onClick={() => setRoadmapScale("months")}
                >
                  Months
                </button>
                <button
                  className={roadmapScale === "sprints" ? "active" : ""}
                  onClick={() => setRoadmapScale("sprints")}
                >
                  Sprints
                </button>
              </div>
              <span className="pill-status neutral">{sixMonthWorkspacePlans.length} workspaces</span>
            </div>
          </div>
          <div className="delivery-roadmap-axis">
            <span>Jul</span><span>Aug</span><span>Sep</span><span>Oct</span><span>Nov</span><span>Dec</span>
          </div>
          {roadmapScale === "sprints" && (
            <div className="delivery-roadmap-sprint-axis">
              <span className="sprint-axis-title">Sprint</span>
              <div className="sprint-axis-track">
                {roadmapSprints.map((sprintRow) => (
                  <span
                    key={sprintRow.sprint}
                    className={
                      TODAY >= sprintRow.start && TODAY <= sprintRow.end
                        ? "current"
                        : sprintRow.end < TODAY
                          ? "complete"
                          : "upcoming"
                    }
                    style={{
                      left: `${sprintRow.left}%`,
                      width: `${sprintRow.width}%`,
                    }}
                    title={`${sprintRow.sprint}: ${fmtDate(sprintRow.startDate)} to ${fmtDate(sprintRow.endDate)}`}
                  >
                    {sprintRow.sprint}
                  </span>
                ))}
                <i
                  className="roadmap-today-marker"
                  style={{ left: `${roadmapToday}%` }}
                  title={`Today: ${fmtDate(TODAY)}`}
                />
              </div>
            </div>
          )}
          <div className="delivery-roadmap-chart">
            {sixMonthWorkspacePlans.map((row) => (
              <div className="delivery-roadmap-row" key={row.workspace}>
                <div className="delivery-roadmap-name"><b>{row.workspace}</b><small>{row.features.length} feature{row.features.length === 1 ? "" : "s"}</small></div>
                <div className="delivery-roadmap-track">
                  {roadmapScale === "sprints" &&
                    roadmapSprints.map((sprintRow) => (
                      <span
                        aria-hidden="true"
                        className="roadmap-sprint-gridline"
                        key={sprintRow.sprint}
                        style={{ left: `${sprintRow.left}%` }}
                      />
                    ))}
                  {roadmapScale === "sprints" && (
                    <span
                      aria-hidden="true"
                      className="roadmap-today-line"
                      style={{ left: `${roadmapToday}%` }}
                    />
                  )}
                  <i
                    className={`${row.continuing ? "continuing" : ""} ${row.width < 22 ? "short-bar" : ""} ${row.left + row.width > 82 ? "label-before" : ""}`}
                    style={{ left: `${row.left}%`, width: `${row.width}%` }}
                  ><span>{row.continuing ? row.planningLabel : fmtDate(row.endDate)}</span></i>
                </div>
              </div>
            ))}
          </div>
          <div className="delivery-tables-grid">
            <div className="delivery-schedule-table-wrap">
              <table className="compact-table delivery-schedule-table">
                <thead><tr><th>Workspace</th><th>Features</th><th>Planned start</th><th>Planned completion</th></tr></thead>
                <tbody>{sixMonthWorkspacePlans.map((row) => (
                  <tr key={row.workspace}><td><b>{row.workspace}</b></td><td>{row.features.length}</td><td>{fmtDate(row.startDate)}</td><td>{row.continuing ? <span className="pill-status neutral">{row.planningLabel}</span> : fmtDate(row.endDate)}</td></tr>
                ))}</tbody>
              </table>
            </div>
            <div className="executive-backlog-wrap">
              <div className="executive-backlog-head">
                <div><b>Prioritised backlog</b><small>Unplanned workspaces from Delivery Plan</small></div>
                <span>{executiveBacklog.length}</span>
              </div>
              <table className="compact-table executive-backlog-table">
                <thead><tr><th>Priority</th><th>Workspace</th><th>To plan</th></tr></thead>
                <tbody>
                  {executiveBacklog.map((row, index) => (
                    <tr key={row.workspace}>
                      <td><span className="backlog-rank">{index + 1}</span></td>
                      <td><b>{row.workspace}</b><small>{row.features[0]?.feature_name}</small></td>
                      <td>{row.features.length}</td>
                    </tr>
                  ))}
                  {!executiveBacklog.length && <tr><td colSpan="3">Everything is planned.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
          <div className="quarter-pipeline-grid">
            {quarterPipeline.map((group) => (
              <div className="quarter-pipeline-card" key={group.quarter}>
                <div className="quarter-pipeline-title">
                  <div>
                    <span>{group.quarter}</span>
                    <b>{group.rows.reduce((sum, row) => sum + row.features.length, 0)} features</b>
                  </div>
                  <strong>
                    {group.rows.length} workspaces
                  </strong>
                </div>
                <div className="quarter-pipeline-list">
                  {group.rows.length ? (
                    group.rows.map((row) => {
                      const finalised = row.features.filter((item) => item.isEndFinalised);
                      const unfinalised = row.features.length - finalised.length;
                      return (
                        <details className="quarter-pipeline-row" key={row.workspace}>
                          <summary>
                            <span>
                              <b>{row.workspace}</b>
                              <small>{row.features.length} features</small>
                            </span>
                            <span>
                              <b>{row.endDate ? `Complete by ${fmtDate(row.endValue)}` : "End date not finalised"}</b>
                              <small>{finalised.length} completing · {unfinalised} not finalised</small>
                            </span>
                          </summary>
                          <div className="quarter-pipeline-feature-list">
                            {row.features.map((item) => (
                              <button key={item.feature.id} onClick={() => onEditFeature(item.feature)}>
                                <span>{item.feature.feature_name}</span>
                                <small>{item.isEndFinalised ? item.completionSprint || fmtDate(item.endValue) : "Started · end not finalised"}</small>
                              </button>
                            ))}
                          </div>
                        </details>
                      );
                    })
                  ) : (
                    <div className="empty">No features planned yet.</div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="panel roadmap-panel">
        <h3>Milestone roadmap</h3>
        <div
          className="timeline-head exec-roadmap-head"
          style={{
            gridTemplateColumns: `280px 180px repeat(${months.length}, minmax(88px,1fr)) 150px`,
          }}
        >
          <span>Workspace</span>
          <span>Progress</span>
          {months.map((m, i) => (
            <span key={i} className={i === todayIdx ? "today-month" : ""}>
              {monthLabel(m)}
            </span>
          ))}
          <span>Health</span>
        </div>
        {summaries.map((s) => (
          <div
            className="timeline-row exec-roadmap-row"
            style={{ gridTemplateColumns: `280px 180px 1fr 150px` }}
            key={s.workspace}
            onClick={() => setSelectedWorkspace(s.workspace)}
          >
            <div>
              <b>{s.workspace}</b>
              <small>
                {s.features.length} features · {s.blockers.length} blockers
              </small>
            </div>
            <div className="roadmap-progress">
              <div className="progress-track">
                <i
                  className={s.overallTone}
                  style={{ width: `${s.progress}%` }}
                />
              </div>
              <small>{s.progress}%</small>
            </div>
            <div
              className="timeline-track"
              style={{
                gridTemplateColumns: `repeat(${months.length}, minmax(88px,1fr))`,
              }}
            >
              {months.map((m, i) => (
                <div key={i} className={i === todayIdx ? "today-cell" : ""} />
              ))}
              {todayIdx >= 0 && (
                <div
                  className="today-line"
                  style={{
                    left: `calc(${((todayIdx + 0.5) / months.length) * 100}% - 1px)`,
                  }}
                />
              )}
              {s.milestones.map((m) => {
                const idx = monthIndex(parseDate(s.dates[m.key]), months);
                return idx < 0 ? null : (
                  <div
                    key={m.key}
                    className={`dot ${m.health.tone}`}
                    style={{
                      left: `calc(${((idx + 0.5) / months.length) * 100}% - 12px)`,
                    }}
                    title={`${m.label} ${fmtDate(s.dates[m.key])}`}
                  >
                    {m.short}
                  </div>
                );
              })}
            </div>
            <div className="row-actions">
              <StatusPill tone={s.overallTone} label={s.overallLabel} />
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setEditWs(s.workspace);
                }}
              >
                Edit dates
              </button>
            </div>
          </div>
        ))}
      </div>
      <div className="two-col">
        <div className="panel feature-completion-panel">
          <div className="panel-top">
            <div>
              <h3>Feature completion timeline</h3>
              <p className="muted">
                Target finish dates from earliest to latest. Completed features
                are marked separately from upcoming work.
              </p>
            </div>
            <span className="pill-status neutral">
              {featureCompletionRows.length} features
            </span>
          </div>
          <div className="feature-completion-table-wrap">
          <table className="compact-table feature-completion-table">
            <thead>
              <tr>
                <th>Target finish</th>
                <th>Feature</th>
                <th>Workspace</th>
                <th>Current status</th>
                <th>Owner</th>
                <th>Delivery</th>
              </tr>
            </thead>
            <tbody>
              {featureCompletionRows.map((row) => (
                <tr
                  key={row.feature.id}
                  onClick={() => setSelectedWorkspace(row.feature.workspace)}
                >
                  <td>
                    <b>
                      {row.finishDate
                        ? fmtDate(row.finishValue)
                        : row.finishSprint || "Not set"}
                    </b>
                    <small>
                      {row.targetSource === "feature-plan"
                        ? `${row.finishSprint} · Feature completion plan`
                        : "Workspace target fallback"}
                    </small>
                  </td>
                  <td><b>{row.feature.feature_name}</b></td>
                  <td>{row.feature.workspace}</td>
                  <td>{row.displayStatus}</td>
                  <td>{row.feature.owner || "Not assigned"}</td>
                  <td><StatusPill tone={row.tone} label={row.label} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
        <WorkspaceDetail
          summary={selected}
          onClose={() => setSelectedWorkspace(null)}
          onEdit={onEditFeature}
        />
      </div>
      {editWs && (
        <WorkspaceModal
          workspace={editWs}
          dates={milestones[editWs]}
          onClose={() => setEditWs(null)}
          onSave={(ws, dates) => {
            setMilestones((p) => ({ ...p, [ws]: dates }));
            setEditWs(null);
          }}
        />
      )}
    </div>
  );
}
function WorkspaceDetail({ summary, onClose, onEdit }) {
  if (!summary)
    return (
      <div className="panel">
        <h3>Workspace detail</h3>
        <p className="muted">Select a workspace to view blockers.</p>
      </div>
    );
  return (
    <div className="panel">
      <div className="panel-top">
        <div>
          <h3>{summary.workspace}</h3>
          <small>Blocking features by milestone</small>
        </div>
        <button onClick={onClose}>Close</button>
      </div>
      {summary.milestones.map((m) => {
        const ranked = m.health.blockers
          .slice()
          .sort(
            (a, b) => Number(b.user_count || 0) - Number(a.user_count || 0),
          );
        return (
          <div className="detail-section" key={m.key}>
            <div className="panel-top">
              <div>
                <b>{m.label}</b>
                <small>Due {fmtDate(summary.dates[m.key])}</small>
              </div>
              <StatusPill tone={m.health.tone} label={m.health.label} />
            </div>
            {ranked.length ? (
              ranked.map((f) => (
                <div
                  className={`queue-card ${priorityClass(f.user_count)}`}
                  key={f.id}
                >
                  <div>
                    <b>{f.feature_name}</b>
                    <small>
                      {f.owner || "Unassigned"} · {STATUS_LABEL[f.status]}
                    </small>
                  </div>
                  <div className="detail-card-actions">
                    <span>
                      {Number(f.user_count || 0).toLocaleString()} users
                    </span>
                    <button onClick={() => onEdit(f)}>Edit</button>
                  </div>
                </div>
              ))
            ) : (
              <p className="muted">No blocking features.</p>
            )}
          </div>
        );
      })}
    </div>
  );
}
function WorkspaceModal({ workspace, dates, onClose, onSave }) {
  const [form, setForm] = useState(
    dates || { Build: "", SIT: "", "UAT Internal": "" },
  );
  return (
    <div className="modal">
      <div className="modal-card small">
        <div className="panel-top">
          <h2>Edit workspace milestones</h2>
          <button onClick={onClose}>Close</button>
        </div>
        <h3>{workspace}</h3>
        {MILESTONES.map((m) => (
          <label key={m.key}>
            {m.label} due
            <input
              value={form[m.key] || ""}
              onChange={(e) => setForm({ ...form, [m.key]: e.target.value })}
              placeholder="19/05/2026"
            />
          </label>
        ))}
        <div className="modal-actions">
          <button onClick={onClose}>Cancel</button>
          <button onClick={() => onSave(workspace, form)}>Save</button>
        </div>
      </div>
    </div>
  );
}
function FeatureModal({ feature, workspaces, owners, onClose, onSave }) {
  const [form, setForm] = useState(feature || {});
  useEffect(() => setForm(feature || {}), [feature]);
  if (!feature) return null;
  return (
    <div className="modal">
      <div className="modal-card">
        <div className="panel-top">
          <h2>Edit feature</h2>
          <button onClick={onClose}>Close</button>
        </div>
        <div className="form-grid">
          <label>
            Feature name
            <input
              value={form.feature_name || ""}
              onChange={(e) =>
                setForm({ ...form, feature_name: e.target.value })
              }
            />
          </label>
          <label>
            Workspace
            <select
              value={form.workspace || ""}
              onChange={(e) => setForm({ ...form, workspace: e.target.value })}
            >
              {workspaces
                .filter((w) => w !== "ALL")
                .map((w) => (
                  <option key={w}>{w}</option>
                ))}
            </select>
          </label>
          <label>
            Owner
            <input
              value={form.owner || ""}
              onChange={(e) => setForm({ ...form, owner: e.target.value })}
              list="owners"
            />
          </label>
          <label>
            User count
            <input
              type="number"
              value={form.user_count || 0}
              onChange={(e) =>
                setForm({ ...form, user_count: Number(e.target.value || 0) })
              }
            />
          </label>
          <label>
            Status
            <select
              value={form.status || "initial"}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
            >
              {STATUSES.map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <label>
            Parent User Story ID
            <input
              inputMode="numeric"
              value={form.parentUserStoryId || ""}
              onChange={(e) =>
                setForm({
                  ...form,
                  parentUserStoryId: e.target.value.replace(/\D/g, ""),
                })
              }
              placeholder="e.g. 123456"
            />
            <small>Existing Azure DevOps User Story that these planning tasks belong to.</small>
          </label>
          <label className="migration-toggle">
            <input
              type="checkbox"
              checked={isMigrationFeature(form)}
              onChange={(e) =>
                setForm({ ...form, migrationOverride: e.target.checked })
              }
            />
            Migration work
            <small>Include this feature in the Migration Dashboard.</small>
          </label>
          <label className="full">
            Notes
            <textarea
              value={form.notes || ""}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
            />
          </label>
        </div>
        <datalist id="owners">
          {owners
            .filter((o) => o !== "ALL")
            .map((o) => (
              <option key={o} value={o} />
            ))}
        </datalist>
        <div className="modal-actions">
          <button onClick={onClose}>Cancel</button>
          <button onClick={() => onSave(form)}>Save</button>
        </div>
      </div>
    </div>
  );
}
function OverviewDashboard({
  features,
  milestones,
  workspaces,
  workspaceFilter,
  setWorkspaceFilter,
}) {
  const filtered =
    workspaceFilter === "ALL"
      ? features
      : features.filter((f) => f.workspace === workspaceFilter);
  const grouped = Object.fromEntries(
    STATUSES.map(([k]) => [k, filtered.filter((f) => f.status === k).length]),
  );
  const total = filtered.length;
  const totalUsers = filtered.reduce(
    (s, f) => s + Number(f.user_count || 0),
    0,
  );
  const nextActions = filtered
    .filter((f) =>
      ["build_done", "sit_done", "deployment_done", "bs_signoff_done"].includes(
        f.status,
      ),
    )
    .sort((a, b) => Number(b.user_count || 0) - Number(a.user_count || 0))
    .slice(0, 8);
  const dueSprint = dueThisSprint(filtered, milestones);
  const dueGroups = groupDueSprintItems(dueSprint.items);
  return (
    <div className="dashboard">
      <div className="dash-head">
        <div>
          <div className="eyebrow">Overview Dashboard</div>
          <h1>Stage health and next sprint focus</h1>
        </div>
        <select
          value={workspaceFilter}
          onChange={(e) => setWorkspaceFilter(e.target.value)}
        >
          {workspaces.map((w) => (
            <option key={w}>{w}</option>
          ))}
        </select>
      </div>
      <div className="summary-grid">
        <SummaryCard label="Total Features" value={total} hint="Current view" />
        <SummaryCard
          label="In Flight"
          value={
            filtered.filter((f) => !["initial", "uat_done"].includes(f.status))
              .length
          }
          hint="Not initial or done"
        />
        <SummaryCard
          label="Ready Next"
          value={nextActions.length}
          hint="Ready for next stage"
        />
        <SummaryCard
          label="Total Users"
          value={totalUsers.toLocaleString()}
          hint="Usage impact"
        />
        <SummaryCard
          label="Done"
          value={grouped.uat_done || 0}
          hint="UAT done"
        />
        <SummaryCard
          label="Progress"
          value={`${total ? Math.round(filtered.reduce((s, f) => s + score(f.status), 0) / total) : 0}%`}
          hint="Weighted maturity"
        />
      </div>
      <div className="two-col overview-grid">
        <div className="panel due-panel">
          <div className="panel-top">
            <div>
              <h3>Due This Sprint</h3>
              <p className="muted">
                Sprint ending {fmtDateValue(dueSprint.sprintEnd)}
              </p>
            </div>
            <span className="pill-status due_next">
              {dueSprint.items.length} items
            </span>
          </div>
          {dueGroups.length ? (
            dueGroups.map((group) => (
              <div
                className="priority-block workspace-due-block"
                key={group.workspace}
              >
                <div className="workspace-due-head">
                  <div>
                    <b>{group.workspace}</b>
                    <small>
                      {group.items.length} blocking features · {group.critical}{" "}
                      critical
                    </small>
                  </div>
                  <span className="ready-tag">
                    {group.items[0].milestone.label}
                  </span>
                </div>
                {group.items.map(({ feature: f, milestone: m, due }) => (
                  <div
                    key={`${f.id}-${m.key}`}
                    className={`next-action-card ${priorityClass(f.user_count)}`}
                  >
                    <div className="next-action-main">
                      <b>{f.feature_name}</b>
                      <small>
                        {f.workspace} · {STATUS_LABEL[f.status]}
                      </small>
                      <small>
                        Milestone needed: {m.label} · Due {fmtDateValue(due)}
                      </small>
                    </div>
                    <div className="next-action-impact">
                      <span>
                        {Number(f.user_count || 0).toLocaleString()} users
                      </span>
                      <b>{priority(f.user_count)}</b>
                    </div>
                  </div>
                ))}
              </div>
            ))
          ) : (
            <p className="muted">
              No incomplete milestone work has a due date.
            </p>
          )}
        </div>
        <div className="panel stage-panel">
          <h3>Stage breakdown</h3>
          {STATUSES.map(([k, l]) => (
            <div className="bar-row" key={k}>
              <span>{l}</span>
              <b>{grouped[k] || 0}</b>
              <div>
                <i
                  style={{
                    width: `${total ? ((grouped[k] || 0) / total) * 100 : 0}%`,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="panel">
        <h3>Top next actions</h3>
        {nextActions.length ? (
          nextActions.map((f) => (
            <div
              className={`next-action-card ${priorityClass(f.user_count)}`}
              key={f.id}
            >
              <div className="next-action-main">
                <b>{f.feature_name}</b>
                <small>{f.workspace}</small>
                <small>Current: {STATUS_LABEL[f.status]}</small>
                <small>Next: {nextStageLabel(f.status)}</small>
                <small>Due: {fmtDate(nextStageDueDate(f, milestones))}</small>
              </div>
              <div className="next-action-impact">
                <span>{Number(f.user_count || 0).toLocaleString()} users</span>
                <b>{priority(f.user_count)}</b>
              </div>
            </div>
          ))
        ) : (
          <p className="muted">
            No features currently ready for the next action.
          </p>
        )}
      </div>
    </div>
  );
}

function DeliveryPlan({
  features,
  allocations,
  setAllocations,
  capacities,
  setCapacities,
  customSprints,
  setCustomSprints,
  owners,
  daysOff,
  setDaysOff,
  sprintDates,
  setSprintDates,
  prodSupportStories,
  setProdSupportStories,
  finalStageByFeatureId,
  setFinalStageByFeatureId,
  onAddFeature,
  onEditFeature,
  onUpdateFeature,
  onDeleteFeature,
  backlogOrder,
  setBacklogOrder,
  sprintPlanningMeta,
  setSprintPlanningMeta,
  sprintPlanningDisplay,
  setSprintPlanningDisplay,
  completedFeatureClosures,
  setCompletedFeatureClosures,
  completedFeatureComments,
  setCompletedFeatureComments,
}) {
  const sprintOptions = useMemo(() => {
    const fromData = Array.from(
      new Set(
        [
          ...customSprints,
          ...capacities.map((c) => c.sprint),
          ...allocations.map((a) => a.sprint),
        ]
          .map((s) => normaliseSprintName(s))
          .filter(Boolean),
      ),
    );
    return fromData.sort();
  }, [customSprints, capacities, allocations]);
  const quarterOptions = useMemo(
    () =>
      Array.from(
        new Set([
          "26Q1",
          "26Q2",
          ...sprintOptions
            .map((s) => String(s).match(/^(\d{2}Q\d)S\d+$/)?.[1])
            .filter(Boolean),
        ]),
      ).sort(),
    [sprintOptions],
  );
  const [quarter, setQuarter] = useState("26Q2");
  const visibleSprintOptions = useMemo(
    () => sprintOptions.filter((s) => s.startsWith(quarter)),
    [sprintOptions, quarter],
  );
  const [sprint, setSprint] = useState(sprintOptions[0] || "26Q1S1");
  const ownerOptions = useMemo(() => {
    const combined = Array.from(
      new Set(
        [
          ...owners.filter((o) => o !== "ALL"),
          ...capacities.map((c) => c.owner),
          ...allocations.map((a) => a.owner),
          ...daysOff.map((d) => d.owner),
        ]
          .map(normalisePersonName)
          .filter((o) => o && !isRolePlaceholder(o)),
      ),
    ).sort();
    return quarter === "26Q2"
      ? combined.filter((owner) => Q2_TEAM.includes(owner))
      : combined;
  }, [owners, capacities, allocations, daysOff, quarter]);
  const [ownerFilter, setOwnerFilter] = useState("ALL");
  const [planWorkspaceFilter, setPlanWorkspaceFilter] = useState("ALL");
  const [stageFilter, setStageFilter] = useState("ALL");
  const [allocationMatrixView, setAllocationMatrixView] = useState("feature");
  const [allocationOwnerFilters, setAllocationOwnerFilters] = useState([]);
  const [allocationSprintFilters, setAllocationSprintFilters] = useState([]);
  const [warning, setWarning] = useState("");
  const [importMessage, setImportMessage] = useState("");
  const [importDiagnostics, setImportDiagnostics] = useState([]);
  const [newSprint, setNewSprint] = useState("");
  const [showAddFeature, setShowAddFeature] = useState(false);
  const [featurePendingDelete, setFeaturePendingDelete] = useState(null);
  const [capacityTooltip, setCapacityTooltip] = useState(null);
  const [featureDraft, setFeatureDraft] = useState({
    feature_name: "",
    workspace: "",
    owner: "",
    user_count: "",
    parentUserStoryId: "",
    notes: "",
  });
  const [selectedPlanFeature, setSelectedPlanFeature] = useState(null);
  const [editingPlanItem, setEditingPlanItem] = useState(null);
  const [editingAllocation, setEditingAllocation] = useState(null);
  const [showAllDiagnostics, setShowAllDiagnostics] = useState(false);
  const [dayOffForm, setDayOffForm] = useState({
    owner: "",
    startDate: "",
    endDate: "",
    note: "",
  });
  const [dayOffWarning, setDayOffWarning] = useState("");
  const [prodStoryDraft, setProdStoryDraft] = useState({
    name: "",
    devOpsId: "",
    notes: "",
  });
  function showCapacityTooltip(event, text, owner, sprintId) {
    if (!text) return;
    const rect = event.currentTarget.getBoundingClientRect();
    setCapacityTooltip({
      text,
      owner,
      sprintId,
      left: Math.min(window.innerWidth - 170, Math.max(170, rect.left + rect.width / 2)),
      top: Math.max(12, rect.top - 10),
    });
  }
  function showCommentTooltip(event, allocation) {
    const text = String(allocation?.stageComment || "").trim();
    if (!text) return;
    const rect = event.currentTarget.getBoundingClientRect();
    setCapacityTooltip({
      text,
      owner: "Comment",
      sprintId: allocation?.sprint || "",
      left: Math.min(window.innerWidth - 170, Math.max(170, rect.left + rect.width / 2)),
      top: Math.max(12, rect.top - 10),
    });
  }
  function showFeatureRowComments(event, row) {
    // Feature-level notes are maintained in Edit Feature, not in sprint tasks.
    const feature = featureForAllocationMatrixRow(row);
    const notes = String(feature?.notes || "").trim();
    if (!notes) {
      setCapacityTooltip(null);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    setCapacityTooltip({
      text: notes,
      owner: "Feature notes",
      sprintId: row.item,
      left: Math.min(window.innerWidth - 170, Math.max(170, rect.left + rect.width / 2)),
      top: Math.max(12, rect.top - 10),
    });
  }
  function showWorkspaceFeatureNotes(event, group) {
    // Workspace view aggregates saved feature notes. Never include task
    // stageComment fields: those belong to individual allocations.
    const entries = group.features.map((row) => {
      const notes = String(featureForAllocationMatrixRow(row)?.notes || "").trim();
      return notes ? `${row.item}: ${notes}` : "";
    }).filter(Boolean);
    if (!entries.length) {
      setCapacityTooltip(null);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    setCapacityTooltip({
      text: entries.join("; "),
      owner: "Workspace feature notes",
      sprintId: group.workspace,
      left: Math.min(window.innerWidth - 170, Math.max(170, rect.left + rect.width / 2)),
      top: Math.max(12, rect.top - 10),
    });
  }
  const [quickPlan, setQuickPlan] = useState({
    stage: "Requirement",
    sprint: sprintOptions[0] || "26Q1S1",
    owner: "",
    days: 1,
    isStageComplete: false,
  });
  useEffect(() => {
    setQuickPlan((q) => ({
      ...q,
      sprint: q.sprint || sprintOptions[0] || "26Q1S1",
      owner: q.owner || ownerOptions[0] || "",
    }));
  }, [sprintOptions, ownerOptions]);
  useEffect(() => {
    setAllocationSprintFilters((current) =>
      current.filter((sprintId) => sprintId.startsWith(quarter)),
    );
  }, [quarter]);
  useEffect(() => {
    const q2Sprints = Q2_SPRINT_DATES.map((row) => row.sprint);
    setCustomSprints((prev) =>
      Array.from(new Set([...prev.map(normaliseSprintName), ...q2Sprints])).sort(),
    );
    setSprintDates((prev) => {
      const existing = new Set(prev.map((row) => normaliseSprintName(row.sprint)));
      return [
        ...prev,
        ...Q2_SPRINT_DATES.filter((row) => !existing.has(row.sprint)),
      ];
    });
    setCapacities((prev) => {
      const existing = new Set(
        prev.map(
          (row) =>
            `${normaliseSprintName(row.sprint)}||${normalisePersonName(row.owner)}`,
        ),
      );
      const seeded = Q2_SPRINT_DATES.flatMap((row) => {
        const workingDays = workingDaysBetween(row.startDate, row.endDate);
        return Q2_TEAM.flatMap((owner) => {
          const key = `${row.sprint}||${owner}`;
          if (existing.has(key)) return [];
          return [{
            sprint: row.sprint,
            owner,
            availableDays: owner === "Sujit" ? workingDays / 2 : workingDays,
          }];
        });
      });
      return seeded.length ? [...prev, ...seeded] : prev;
    });
  }, [setCapacities, setCustomSprints, setSprintDates]);
  useEffect(() => {
    const nextSprint = visibleSprintOptions[0];
    if (!nextSprint) return;
    if (!visibleSprintOptions.includes(sprint)) setSprint(nextSprint);
    setQuickPlan((current) =>
      visibleSprintOptions.includes(current.sprint)
        ? current
        : { ...current, sprint: nextSprint },
    );
  }, [quarter, visibleSprintOptions, sprint]);
  const prodSupportFeatures = useMemo(
    () => prodSupportStories.map(prodSupportStoryFeature),
    [prodSupportStories],
  );
  const mappingFeatures = useMemo(
    () => [...features, ...prodSupportFeatures],
    [features, prodSupportFeatures],
  );
  const allFeatureWorkspaces = useMemo(
    () =>
      Array.from(
        new Set(
          [
            ...features.map((f) => f.workspace),
            ...prodSupportFeatures.map((f) => f.workspace),
            ...allocations.map((a) =>
              normaliseWorkspaceName(
                a.planningGroup ||
                  a.workspace ||
                  a.workspaceName ||
                  (!allocationFeatureIds(a).length ? a.featureName : ""),
              ),
            ),
          ].filter(Boolean),
        ),
      ).sort(),
    [features, prodSupportFeatures, allocations],
  );
  const featureById = useMemo(
    () => new Map(mappingFeatures.map((f) => [f.id, f])),
    [mappingFeatures],
  );
  const featuresByNameKey = useMemo(() => {
    const map = new Map();
    mappingFeatures.forEach((feature) => {
      const key = matchKey(feature.feature_name);
      if (!key) return;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(feature);
    });
    return map;
  }, [mappingFeatures]);
  const resolvedAllocationFeatureIds = (allocation) => {
    const storedIds = allocationFeatureIds(allocation);
    const currentIds = storedIds.filter((featureId) =>
      featureById.has(featureId),
    );
    if (currentIds.length) return currentIds;
    const resolved = [];
    const allocationWorkspaceKey = matchKey(
      normaliseWorkspaceName(
        allocation.workspace ||
          allocation.workspaceName ||
          allocation.planningGroup,
      ),
    );
    const addMatches = (name) => {
      const matches = featuresByNameKey.get(matchKey(name)) || [];
      const workspaceMatches = allocationWorkspaceKey
        ? matches.filter(
            (feature) =>
              matchKey(normaliseWorkspaceName(feature.workspace)) ===
              allocationWorkspaceKey,
          )
        : [];
      (workspaceMatches.length ? workspaceMatches : matches).forEach((feature) => {
        if (!resolved.includes(feature.id)) resolved.push(feature.id);
      });
    };
    (Array.isArray(allocation.possibleMatches)
      ? allocation.possibleMatches
      : []
    ).forEach(addMatches);
    addMatches(allocation.actualFeatureName);
    addMatches(allocation.featureName);
    if (!resolved.length && allocation.actualFeatureName) {
      const compositeKey = matchKey(allocation.actualFeatureName);
      mappingFeatures.forEach((feature) => {
        const featureKey = matchKey(feature.feature_name);
        if (
          featureKey &&
          compositeKey.includes(featureKey) &&
          !resolved.includes(feature.id)
        )
          resolved.push(feature.id);
      });
    }
    return resolved.length ? resolved : storedIds;
  };
  const allocationById = useMemo(
    () => new Map(allocations.map((a) => [a.id, a])),
    [allocations],
  );
  const allocationWorkspace = (a) => {
    const visibleFeatureId =
      a.visibleFeatureId ||
      (allocationFeatureIds(a).length === 1 ? allocationFeatureIds(a)[0] : "");
    const linkedWorkspace = visibleFeatureId
      ? featureById.get(visibleFeatureId)?.workspace
      : "";
    return normaliseWorkspaceName(
      linkedWorkspace ||
        a.planningGroup ||
        a.workspace ||
        a.featureName ||
        a.workspaceName ||
        "Unknown",
    );
  };
  const allocationDisplayName = (a) =>
    a.featureName && a.planningGroup
      ? a.featureName
      : a.actualFeatureName ||
        a.featureName ||
        a.planningGroup ||
        a.workspaceName ||
        "Planning item";
  const allocationsByFeatureId = useMemo(() => {
    const map = new Map();
    allocations.forEach((a) =>
      resolvedAllocationFeatureIds(a).forEach((featureId) => {
        if (!map.has(featureId)) map.set(featureId, []);
        map
          .get(featureId)
          .push({
            ...a,
            visibleFeatureId: featureId,
            isStageComplete: allocationFeatureComplete(a, featureId),
          });
      }),
    );
    return map;
  }, [allocations, featureById, featuresByNameKey, mappingFeatures]);
  const standaloneAllocationsByKey = useMemo(() => {
    const map = new Map();
    allocations.forEach((a) => {
      if (
        allocationFeatureIds(a).length ||
        isSplitPlanningGroup(a.planningGroup || a.featureName)
      )
        return;
      const key = a.featureName || a.planningGroup || a.workspaceName;
      if (!key) return;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(a);
    });
    return map;
  }, [allocations]);
  const standaloneKeys = Array.from(standaloneAllocationsByKey.keys());
  const planningFeatures = useMemo(
    () => [
      ...features,
      ...prodSupportFeatures,
      ...standaloneKeys.map((key) => ({
        id: `standalone:${key}`,
        planningKey: key,
        feature_name: key,
        workspace: standaloneAllocationsByKey.get(key)?.[0]?.workspace || key,
        status: "initial",
        owner: "",
        user_count: 0,
        parentUserStoryId:
          standaloneAllocationsByKey
            .get(key)
            ?.find((allocation) => allocation.parentUserStoryId)
            ?.parentUserStoryId || "",
      })),
    ],
    [
      features,
      prodSupportFeatures,
      standaloneKeys.join("|"),
      standaloneAllocationsByKey,
    ],
  );
  const entityAllocations = (feature) =>
    feature.planningKey
      ? standaloneAllocationsByKey.get(feature.planningKey) || []
      : allocationsByFeatureId.get(feature.id) || [];
  const featureFinalStage = (feature) =>
    finalStageByFeatureId?.[feature.id]
      ? normaliseFinalStage(finalStageByFeatureId[feature.id])
      : defaultFinalStageForFeature(feature);
  const updateFeatureFinalStage = (featureId, stage) =>
    setFinalStageByFeatureId((prev) => ({
      ...prev,
      [featureId]: normaliseFinalStage(stage),
    }));
  const entityThrough = (feature) => {
    const rows = entityAllocations(feature);
    const actualIdx = PLAN_STAGES.indexOf(
      actualCompletedThrough(feature.status),
    );
    const completed = rows
      .filter((a) => allocationAdvancesPlanning(a))
      .map((a) => stagePlanIndex(a.stage))
      .filter((i) => i >= 0);
    const max = Math.max(
      actualIdx,
      completed.length ? Math.max(...completed) : -1,
    );
    return max >= 0 ? PLAN_STAGES[max] : "Not planned";
  };
  const entityIsPlanningComplete = (feature) =>
    PLAN_STAGES.indexOf(entityThrough(feature)) >=
    finalStageIndex(featureFinalStage(feature));
  const entityLatestPlannedStage = (feature) => {
    if (entityIsPlanningComplete(feature)) return "Planning Complete";
    const rows = entityAllocations(feature);
    const floor = boardPlanningFloor(feature.status);
    if (floor === "Planning Complete") return floor;
    const targetIdx = finalStageIndex(featureFinalStage(feature));
    const floorIdx = PLAN_STAGES.indexOf(floor);
    const plannedOnly = rows
      .filter((a) => !allocationAdvancesPlanning(a))
      .map((a) => stagePlanIndex(a.stage))
      .filter((i) => i >= 0);
    const completedNext = rows
      .filter((a) => allocationAdvancesPlanning(a))
      .map((a) => stagePlanIndex(a.stage))
      .filter((i) => i >= 0)
      .map((i) => Math.min(i + 1, targetIdx));
    const max = Math.min(
      targetIdx,
      Math.max(
        floorIdx,
        plannedOnly.length ? Math.max(...plannedOnly) : -1,
        completedNext.length ? Math.max(...completedNext) : -1,
      ),
    );
    if (max >= 0) return PLAN_STAGES[max];
    return rows.some((a) => a.stage === NEEDS_MAPPING_STAGE)
      ? NEEDS_MAPPING_STAGE
      : "Requirement";
  };
  const entityNext = (feature) =>
    nextPlanningStageFromRows(
      feature,
      entityAllocations(feature),
      featureFinalStage(feature),
    );
  const entityLatestSprint = (feature) =>
    entityAllocations(feature)
      .map((a) => a.sprint)
      .filter(Boolean)
      .sort()
      .at(-1) || "-";
  const entityPeopleSummary = (feature) => {
    const daysByOwner = new Map();
    const isAssignedPerson = (owner) =>
      !!owner && !/^(?:unassigned|none|n\/?a|-)$/i.test(owner);
    entityAllocations(feature).forEach((allocation) => {
      const owner = normalisePersonName(allocation.owner);
      const days = Number(allocation.days || 0);
      if (!isAssignedPerson(owner) || days <= 0) return;
      daysByOwner.set(owner, (daysByOwner.get(owner) || 0) + days);
    });
    const boardOwners = Array.from(
      new Set(
        splitOwners(feature.owner)
          .map(normalisePersonName)
          .filter(isAssignedPerson),
      ),
    );
    const plannedOwners = Array.from(daysByOwner.keys())
      .filter((owner) => !boardOwners.includes(owner))
      .sort(
        (a, b) =>
          daysByOwner.get(b) - daysByOwner.get(a) || a.localeCompare(b),
      );
    return [...boardOwners, ...plannedOwners].join(", ");
  };
  const entityMilestones = (feature) =>
    STAGE_OPTIONS.map((stage) => {
      const rows = entityAllocations(feature)
        .filter((a) => a.stage === stage && a.sprint)
        .sort((a, b) => String(a.sprint).localeCompare(String(b.sprint)));
      const latest = rows.at(-1);
      return latest
        ? {
            stage,
            sprint: latest.sprint,
            sourceStage: latest.sourceStage,
            complete: !!latest.isStageComplete,
          }
        : null;
    }).filter(Boolean);
  const ownerSprintKey = (owner, sprintId) =>
    `${normalisePersonName(owner)}||${normaliseSprintName(sprintId)}`;
  const capacityByOwnerSprint = useMemo(() => {
    const map = new Map();
    capacities.forEach((c) => map.set(ownerSprintKey(c.owner, c.sprint), c));
    return map;
  }, [capacities]);
  const plannedByOwnerSprint = useMemo(() => {
    const map = new Map();
    allocations.forEach((a) => {
      const key = ownerSprintKey(a.owner, a.sprint);
      map.set(key, (map.get(key) || 0) + Number(a.days || 0));
    });
    return map;
  }, [allocations]);
  const effectiveSprintDates = useMemo(
    () => effectiveSprintDateRows(sprintOptions, sprintDates),
    [sprintOptions, sprintDates],
  );
  function capacityDayOffDetails(owner, sprintId) {
    const matches = daysOff.filter((row) => {
      const rowSprint =
        normaliseSprintName(row.sprint) ||
        sprintForDateRange(row.startDate, row.endDate, effectiveSprintDates);
      return (
        normalisePersonName(row.owner) === normalisePersonName(owner) &&
        rowSprint === normaliseSprintName(sprintId)
      );
    });
    return matches
      .map((row) => {
        const hasDates = !!row.startDate;
        const dateText = hasDates
          ? row.endDate && row.endDate !== row.startDate
            ? `${fmtDate(row.startDate)} to ${fmtDate(row.endDate)}`
            : fmtDate(row.startDate)
          : "";
        if (dateText && row.note) return `${dateText} — ${row.note}`;
        return dateText || row.note || `${Number(row.days || 0)} day(s) off`;
      })
      .join("; ");
  }
  const daysOffByOwnerSprint = useMemo(() => {
    const map = new Map();
    daysOff.forEach((row) => {
      const owner = normalisePersonName(row.owner);
      const sprintId =
        normaliseSprintName(row.sprint) ||
        sprintForDateRange(row.startDate, row.endDate, effectiveSprintDates);
      const days = Number(
        row.days || workingDaysBetween(row.startDate, row.endDate) || 0,
      );
      if (owner && sprintId && days > 0) {
        const key = ownerSprintKey(owner, sprintId);
        map.set(key, (map.get(key) || 0) + days);
      }
    });
    return map;
  }, [daysOff, effectiveSprintDates]);
  const visibleOwners =
    ownerFilter === "ALL"
      ? ownerOptions
      : ownerOptions.filter((o) => o === ownerFilter);
  const capacityRows = visibleOwners.map((owner) => {
    const ownerKey = normalisePersonName(owner);
    const key = ownerSprintKey(ownerKey, sprint);
    const cap = capacityByOwnerSprint.get(key);
    const base = cap ? Number(cap.availableDays || 0) : null;
    const off = daysOffByOwnerSprint.get(key) || 0;
    const available = base == null ? null : Math.max(0, base - off);
    const planned = plannedByOwnerSprint.get(key) || 0;
    return {
      owner: ownerKey,
      base,
      off,
      available,
      planned,
      remaining: available == null ? null : available - planned,
      counted: [],
    };
  });
  const allocationCapacityOwners = allocationOwnerFilters.length
    ? ownerOptions.filter((owner) => allocationOwnerFilters.includes(owner))
    : ownerOptions;
  const capacityOverviewRows = allocationCapacityOwners.map((owner) => ({
    owner,
    sprints: visibleSprintOptions.map((sprintId) => {
      const key = ownerSprintKey(owner, sprintId);
      const cap = capacityByOwnerSprint.get(key);
      const base = cap ? Number(cap.availableDays || 0) : null;
      const off = daysOffByOwnerSprint.get(key) || 0;
      const available = base == null ? null : Math.max(0, base - off);
      const allocated = plannedByOwnerSprint.get(key) || 0;
      const remaining = available == null ? null : available - allocated;
      const tone =
        available == null
          ? "unset"
          : allocated > available
            ? "over"
            : allocated === available
              ? "complete"
              : "pending";
      return {
        sprint: sprintId,
        base,
        off,
        offDetails: capacityDayOffDetails(owner, sprintId),
        available,
        allocated,
        remaining,
        tone,
      };
    }),
  }));
  const capacityOverviewTotals = visibleSprintOptions.map((sprintId) => {
    const cells = capacityOverviewRows.map((row) =>
      row.sprints.find((cell) => cell.sprint === sprintId),
    );
    const available = cells.reduce(
      (sum, cell) => sum + Number(cell?.available || 0),
      0,
    );
    const allocated = cells.reduce(
      (sum, cell) => sum + Number(cell?.allocated || 0),
      0,
    );
    return { sprint: sprintId, available, allocated, remaining: available - allocated };
  });
  const visibleAllocationRows = useMemo(
    () =>
      allocations.flatMap((a) => {
        const ids = resolvedAllocationFeatureIds(a);
        if (ids.length <= 1) {
          const featureId = ids[0] || "";
          return [
            {
              ...a,
              sourceAllocationId: allocationSourceId(a),
              visibleFeatureId: featureId,
              visibleFeatureName:
                featureById.get(featureId)?.feature_name ||
                allocationDisplayName(a),
              isStageComplete: allocationFeatureComplete(a, featureId),
            },
          ];
        }
        return ids.map((featureId) => {
          const feature = featureById.get(featureId);
          const visibleName =
            feature?.feature_name ||
            String(a.featureName || a.actualFeatureName || "")
              .split(" / ")
              .find(Boolean) ||
            allocationDisplayName(a);
          return {
            ...a,
            id: `${a.id}::${featureId}`,
            sourceAllocationId: allocationSourceId(a),
            visibleFeatureId: featureId,
            visibleFeatureName: visibleName,
            isStageComplete: allocationFeatureComplete(a, featureId),
          };
        });
      }),
    [allocations, featureById, featuresByNameKey, mappingFeatures],
  );
  function remainingFor(owner, sprintId) {
    const key = ownerSprintKey(owner, sprintId);
    const cap = capacityByOwnerSprint.get(key);
    if (!cap) return null;
    return (
      Math.max(
        0,
        Number(cap.availableDays || 0) - (daysOffByOwnerSprint.get(key) || 0),
      ) - (plannedByOwnerSprint.get(key) || 0)
    );
  }
  function availabilityForSprint(sprintId) {
    if (!sprintId) return [];
    return ownerOptions
      .map((owner) => {
        const remaining = remainingFor(owner, sprintId);
        return {
          owner,
          remaining,
          tone:
            remaining == null
              ? "unset"
              : remaining < 0
                ? "over"
                : remaining === 0
                  ? "full"
                  : remaining <= 3
                    ? "tight"
                    : "available",
        };
      })
      .sort((a, b) => {
        if (a.remaining == null && b.remaining != null) return 1;
        if (a.remaining != null && b.remaining == null) return -1;
        return (
          Number(b.remaining || 0) - Number(a.remaining || 0) ||
          a.owner.localeCompare(b.owner)
        );
      });
  }
  function updateCapacity(owner, availableDays) {
    const ownerKey = normalisePersonName(owner);
    const sprintKey = normaliseSprintName(sprint);
    setCapacities((prev) => {
      const rest = prev.filter(
        (c) =>
          !(
            normaliseSprintName(c.sprint) === sprintKey &&
            normalisePersonName(c.owner) === ownerKey
          ),
      );
      return [
        ...rest,
        {
          sprint: sprintKey,
          owner: ownerKey,
          availableDays: Number(availableDays || 0),
        },
      ];
    });
  }
  function addDayOff() {
    const isWholeTeam = dayOffForm.owner === WHOLE_TEAM_VALUE;
    const targetOwners = isWholeTeam
      ? ownerOptions
      : [normalisePersonName(dayOffForm.owner)].filter(Boolean);
    const startDate = dayOffForm.startDate;
    const endDate = dayOffForm.endDate || startDate;
    const groupId = isWholeTeam ? id() : "";
    const note = dayOffForm.note || (isWholeTeam ? "Whole team day off" : "");
    const rows = targetOwners.flatMap((owner) =>
      splitDaysOffBySprint(
        owner,
        startDate,
        endDate,
        effectiveSprintDates,
        note,
      ).map((row) => ({ ...row, groupId, isWholeTeam })),
    );
    if (!rows.length) {
      setDayOffWarning(
        "No sprint date range matched that leave date. Check Sprint date setup.",
      );
      return;
    }
    setDaysOff((prev) => [...rows, ...prev]);
    setDayOffWarning("");
    setSprint(rows[0].sprint);
    setDayOffForm({ owner: "", startDate: "", endDate: "", note: "" });
  }
  function deleteDayOff(dayOffRow) {
    setDaysOff((prev) =>
      prev.filter((row) =>
        dayOffRow.groupId
          ? row.groupId !== dayOffRow.groupId
          : row.id !== dayOffRow.id,
      ),
    );
  }
  function updateSprintDates(sprintId, patch) {
    const sprintKey = normaliseSprintName(sprintId);
    setSprintDates((prev) => {
      const rest = prev.filter(
        (row) => normaliseSprintName(row.sprint) !== sprintKey,
      );
      const current = prev.find(
        (row) => normaliseSprintName(row.sprint) === sprintKey,
      ) || { sprint: sprintKey, startDate: "", endDate: "" };
      return [...rest, { ...current, ...patch, sprint: sprintKey }].sort(
        (a, b) => a.sprint.localeCompare(b.sprint),
      );
    });
  }
  function updateAllocation(allocationId, patch) {
    setAllocations((prev) =>
      prev.map((a) =>
        a.id === allocationId
          ? {
              ...a,
              ...patch,
              stage: patch.stage ? normalisePlanStage(patch.stage) : a.stage,
              owner: patch.owner ? normalisePersonName(patch.owner) : a.owner,
              sprint: patch.sprint
                ? normaliseSprintName(patch.sprint)
                : a.sprint,
            }
          : a,
      ),
    );
  }
  function updateStandaloneUserStoryId(planningKey, value) {
    const cleanValue = String(value || "").replace(/\D/g, "");
    setAllocations((prev) =>
      prev.map((allocation) => {
        const key =
          allocation.featureName ||
          allocation.planningGroup ||
          allocation.workspaceName;
        if (key !== planningKey || allocationFeatureIds(allocation).length)
          return allocation;
        return { ...allocation, parentUserStoryId: cleanValue };
      }),
    );
    setSelectedPlanFeature((current) =>
      current?.planningKey === planningKey
        ? { ...current, parentUserStoryId: cleanValue }
        : current,
    );
  }
  function updatePlanUserStoryId(feature, value) {
    const cleanValue = String(value || "").replace(/\D/g, "");
    if (feature.planningKey) {
      updateStandaloneUserStoryId(feature.planningKey, cleanValue);
      return;
    }
    if (feature.isProdSupportStory) {
      setProdSupportStories((prev) =>
        prev.map((story) =>
          story.id === feature.localStoryId
            ? { ...story, devOpsId: cleanValue }
            : story,
        ),
      );
    } else if (onUpdateFeature) {
      onUpdateFeature({ ...feature, parentUserStoryId: cleanValue });
    }
    setSelectedPlanFeature((current) =>
      current?.id === feature.id
        ? { ...current, parentUserStoryId: cleanValue }
        : current,
    );
  }
  function openPlanningItemEditor(feature) {
    if (!feature.planningKey && !feature.isProdSupportStory) {
      onEditFeature(feature);
      setSelectedPlanFeature(null);
      return;
    }
    setEditingPlanItem({ ...feature });
    setSelectedPlanFeature(null);
  }
  function savePlanningItemEdits() {
    if (!editingPlanItem) return;
    const nextName = String(editingPlanItem.feature_name || "").trim();
    const nextWorkspace = String(editingPlanItem.workspace || "").trim();
    const nextUserStoryId = String(
      editingPlanItem.parentUserStoryId || "",
    ).replace(/\D/g, "");
    if (!nextName || !nextWorkspace) return;

    if (editingPlanItem.planningKey) {
      const planningKey = editingPlanItem.planningKey;
      setAllocations((prev) =>
        prev.map((allocation) => {
          const key =
            allocation.featureName ||
            allocation.planningGroup ||
            allocation.workspaceName;
          if (key !== planningKey || allocationFeatureIds(allocation).length)
            return allocation;
          return {
            ...allocation,
            featureName: nextName,
            planningGroup: nextWorkspace,
            workspace: nextWorkspace,
            workspaceName: nextWorkspace,
            parentUserStoryId: nextUserStoryId,
          };
        }),
      );
    } else if (editingPlanItem.isProdSupportStory) {
      setProdSupportStories((prev) =>
        prev.map((story) =>
          story.id === editingPlanItem.localStoryId
            ? {
                ...story,
                name: nextName.replace(/^Prod Support\s*-\s*/i, ""),
                workspace: nextWorkspace,
                devOpsId: nextUserStoryId,
                notes: editingPlanItem.notes || story.notes || "",
              }
            : story,
        ),
      );
      setAllocations((prev) =>
        prev.map((allocation) =>
          allocationHasFeature(allocation, editingPlanItem.id)
            ? {
                ...allocation,
                planningGroup: nextWorkspace,
                workspace: nextWorkspace,
                workspaceName: nextWorkspace,
                parentUserStoryId: nextUserStoryId,
              }
            : allocation,
        ),
      );
    }
    setEditingPlanItem(null);
  }

  function addReconcileLine(source) {
    const sourceId = allocationSourceId(source);
    setAllocations((prev) => [
      {
        ...source,
        id: id(),
        sourceAllocationId: sourceId,
        featureId: source.featureId || "",
        featureIds: source.featureId ? [source.featureId] : [],
        matchedFeatureIds: source.featureId ? [source.featureId] : [],
        owner: "",
        days: 0,
        sharedVisibility: false,
        isStageComplete: false,
        childOutcomes: source.featureId ? { [source.featureId]: false } : {},
      },
      ...prev,
    ]);
  }
  function deletePlanningLine(lineId) {
    if (confirm("Delete this planning line?"))
      setAllocations((prev) => prev.filter((a) => a.id !== lineId));
  }
  function deleteAllocationSource(sourceId) {
    if (confirm("Delete this source allocation and all of its planning lines?"))
      setAllocations((prev) =>
        prev.filter((a) => allocationSourceId(a) !== sourceId),
      );
  }
  function updateChildOutcome(allocationId, featureId, isComplete) {
    setAllocations((prev) =>
      prev.map((a) => {
        if (a.id !== allocationId) return a;
        const ids = allocationFeatureIds(a);
        const complete = !!isComplete;
        const keepSourceAligned = ids.length <= 1 || featureId === a.featureId;
        return {
          ...a,
          isStageComplete: keepSourceAligned ? complete : a.isStageComplete,
          childOutcomes: { ...(a.childOutcomes || {}), [featureId]: complete },
        };
      }),
    );
  }
  function allocationOutcomeFeatureId(allocation) {
    const ids = allocationFeatureIds(allocation);
    return allocation.visibleFeatureId || (ids.length === 1 ? ids[0] : "");
  }
  function allocationOutcomeComplete(allocation) {
    const featureId = allocationOutcomeFeatureId(allocation);
    return featureId
      ? allocationFeatureComplete(allocation, featureId)
      : !!allocation.isStageComplete;
  }
  function updateAllocationOutcome(allocation, isComplete) {
    const featureId = allocationOutcomeFeatureId(allocation);
    const allocationId = allocation.sourceAllocationId || allocation.id;
    if (featureId) updateChildOutcome(allocationId, featureId, isComplete);
    else updateAllocation(allocationId, { isStageComplete: !!isComplete });
  }
  function linkAllocationToFeature(allocationId, feature) {
    if (!feature) return;
    const allocation = allocationById.get(allocationId) || {};
    updateAllocation(allocationId, {
      featureId: feature.id,
      featureIds: [feature.id],
      matchedFeatureIds: [feature.id],
      childOutcomes: { [feature.id]: !!allocation.isStageComplete },
      actualFeatureName: feature.feature_name,
      featureName: feature.feature_name,
      workspace: feature.workspace,
      mappingStatus: "matched",
    });
  }
  function updateAllocationFeature(allocationId, featureId) {
    if (featureId === CREATE_PROD_STORY_VALUE) {
      const allocation = allocationById.get(allocationId);
      createProdSupportStoryForAllocation(
        allocationId,
        allocation?.stageComment || "",
      );
      return;
    }
    linkAllocationToFeature(allocationId, featureById.get(featureId));
  }
  function createProdSupportStory(seed = {}) {
    const name = String(seed.name || prodStoryDraft.name || "").trim();
    if (!name) return null;
    const story = {
      id: id(),
      name,
      devOpsId: String(seed.devOpsId || prodStoryDraft.devOpsId || "").trim(),
      notes: String(seed.notes || prodStoryDraft.notes || "").trim(),
    };
    setProdSupportStories((prev) => [story, ...prev]);
    setProdStoryDraft({ name: "", devOpsId: "", notes: "" });
    return prodSupportStoryFeature(story);
  }
  function createProdSupportStoryForAllocation(allocationId, comment = "") {
    const parts = commentStoryParts(comment);
    const feature = createProdSupportStory({
      name: parts.name,
      devOpsId: parts.devOpsId,
      notes: comment,
    });
    if (feature) linkAllocationToFeature(allocationId, feature);
  }
  function updateDiagnosticFeatureObjects(
    diagnosticIndex,
    allocationId,
    selected,
  ) {
    setAllocations((prev) =>
      prev.map((a) => {
        if (a.id !== allocationId) return a;
        if (!selected.length)
          return {
            ...a,
            featureId: "",
            featureIds: [],
            matchedFeatureIds: [],
            childOutcomes: {},
            actualFeatureName: "",
            featureName: a.planningGroup ? "" : a.featureName,
            workspace: a.planningGroup ? "" : a.workspace,
            mappingStatus: "manual",
          };
        const previous = a.childOutcomes || {};
        const childOutcomes = Object.fromEntries(
          selected.map((f, idx) => [
            f.id,
            Object.prototype.hasOwnProperty.call(previous, f.id)
              ? !!previous[f.id]
              : f.id === a.featureId
                ? !!a.isStageComplete
                : idx === 0 && !!a.isStageComplete,
          ]),
        );
        return {
          ...a,
          featureId: selected[0].id,
          featureIds: selected.map((f) => f.id),
          matchedFeatureIds: selected.map((f) => f.id),
          childOutcomes,
          actualFeatureName: selected.map((f) => f.feature_name).join(" / "),
          featureName: selected.map((f) => f.feature_name).join(" / "),
          workspace: selected[0].workspace,
          mappingStatus: "matched",
        };
      }),
    );
    setImportDiagnostics((prev) =>
      prev.map((row, idx) =>
        idx === diagnosticIndex
          ? {
              ...row,
              matchedFeature: selected.map((f) => f.feature_name).join(" | "),
              mappingStatus: selected.length ? "matched" : "manual",
            }
          : row,
      ),
    );
  }
  function handleDiagnosticFeatureSelect(row, value) {
    if (value === CREATE_PROD_STORY_VALUE) {
      const feature = createProdSupportStory(commentStoryParts(row.comment));
      if (feature) {
        const current = allocationFeatureIds(
          allocationById.get(row.allocationId) || {},
        )
          .map((featureId) => featureById.get(featureId))
          .filter(Boolean);
        updateDiagnosticFeatureObjects(row.diagnosticIndex, row.allocationId, [
          ...current,
          feature,
        ]);
      }
      return;
    }
    addDiagnosticFeature(row.diagnosticIndex, row.allocationId, value);
  }
  function updateDiagnosticFeatures(diagnosticIndex, allocationId, featureIds) {
    const cleanIds = Array.from(new Set(featureIds.filter(Boolean)));
    updateDiagnosticFeatureObjects(
      diagnosticIndex,
      allocationId,
      cleanIds.map((featureId) => featureById.get(featureId)).filter(Boolean),
    );
  }
  function addDiagnosticFeature(diagnosticIndex, allocationId, featureId) {
    if (!featureId) return;
    updateDiagnosticFeatures(diagnosticIndex, allocationId, [
      ...allocationFeatureIds(allocationById.get(allocationId) || {}),
      featureId,
    ]);
  }
  function removeDiagnosticFeature(diagnosticIndex, allocationId, featureId) {
    updateDiagnosticFeatures(
      diagnosticIndex,
      allocationId,
      allocationFeatureIds(allocationById.get(allocationId) || {}).filter(
        (id) => id !== featureId,
      ),
    );
  }
  function deleteAllocation(allocationId) {
    deletePlanningLine(allocationId);
  }
  function saveRecommendedAllocation(feature) {
    const stage = normalisePlanStage(quickPlan.stage) || entityNext(feature);
    if (stage === "Planning Complete") return false;
    const sprintToUse = normaliseSprintName(
      quickPlan.sprint === "ALL" ? sprintOptions[0] : quickPlan.sprint,
    );
    const owner = normalisePersonName(quickPlan.owner || ownerOptions[0] || "");
    const days = Number(quickPlan.days || 0);
    const remaining = remainingFor(owner, sprintToUse);
    setWarning(
      remaining != null && days > remaining
        ? `${owner} will be over capacity by ${days - remaining} day(s) in ${sprintToUse}.`
        : "",
    );
    const base = {
      id: id(),
      featureName: feature.feature_name,
      workspace: feature.workspace,
      stage,
      sprint: sprintToUse,
      owner,
      days,
      isStageComplete: !!quickPlan.isStageComplete,
    };
    setAllocations((prev) => [
      feature.planningKey
        ? { ...base, planningGroup: "", workspaceName: feature.planningKey }
        : { ...base, featureId: feature.id },
      ...prev,
    ]);
    setQuickPlan((current) => ({
      ...current,
      owner: "",
      days: 1,
    }));
    return true;
  }
  function addSprint() {
    const name = normaliseSprintName(newSprint);
    if (!name) return;
    setCustomSprints((prev) =>
      Array.from(new Set([...prev.map(normaliseSprintName), name])).sort(),
    );
    setSprint(name);
    setQuickPlan((q) => ({ ...q, sprint: name }));
    setNewSprint("");
  }
  function exportPlanningData() {
    const payload = {
      version: 2,
      exportedAt: new Date().toISOString(),
      featureCatalog: mappingFeatures.map((feature) => ({
        id: feature.id,
        featureName: feature.feature_name,
        workspace: normaliseWorkspaceName(feature.workspace),
        isProdSupportStory: !!feature.isProdSupportStory,
      })),
      customSprints,
      allocations,
      capacities,
      daysOff,
      sprintDates,
      prodSupportStories,
      finalStageByFeatureId,
      sprintPlanningMeta,
      sprintPlanningDisplay,
      completedFeatureClosures,
      completedFeatureComments,
      legacyResultsBackfillVersion,
      sprintReviewManual: (() => { try { return JSON.parse(localStorage.getItem(SPRINT_REVIEW_MANUAL_KEY)||"{}"); } catch { return {}; } })(),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "planning-kanban-data.json";
    a.click();
    URL.revokeObjectURL(url);
  }
  function importPlanningData(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result || "{}"));
        if (!Array.isArray(data.allocations) || !Array.isArray(data.capacities))
          throw new Error(
            "File does not contain planning allocations and capacities.",
          );
        const restoredSprints = Array.isArray(data.customSprints)
          ? data.customSprints.map(normaliseSprintName).filter(Boolean)
          : [];
        const importedCatalogById = new Map(
          (Array.isArray(data.featureCatalog) ? data.featureCatalog : []).map(
            (feature) => [feature.id, feature],
          ),
        );
        const currentFeaturesByName = new Map();
        mappingFeatures.forEach((feature) => {
          const key = matchKey(feature.feature_name);
          if (!key) return;
          if (!currentFeaturesByName.has(key)) currentFeaturesByName.set(key, []);
          currentFeaturesByName.get(key).push(feature);
        });
        const importedFeatureIdMap = new Map();
        let reboundAllocationCount = 0;
        const findCurrentFeature = (name, workspace = "") => {
          const candidates = currentFeaturesByName.get(matchKey(name)) || [];
          if (candidates.length <= 1) return candidates[0] || null;
          const workspaceKey = matchKey(normaliseWorkspaceName(workspace));
          return (
            candidates.find(
              (feature) =>
                matchKey(normaliseWorkspaceName(feature.workspace)) ===
                workspaceKey,
            ) || candidates[0]
          );
        };
        const rebindImportedAllocation = (allocation) => {
          const oldIds = allocationFeatureIds(allocation);
          const resolvedFeatures = [];
          const addResolved = (feature) => {
            if (
              feature &&
              !resolvedFeatures.some((candidate) => candidate.id === feature.id)
            )
              resolvedFeatures.push(feature);
          };
          oldIds.forEach((oldId) => {
            const currentFeature = featureById.get(oldId);
            if (currentFeature) {
              importedFeatureIdMap.set(oldId, oldId);
              addResolved(currentFeature);
              return;
            }
            const catalogFeature = importedCatalogById.get(oldId);
            const rebound = catalogFeature
              ? findCurrentFeature(
                  catalogFeature.featureName,
                  catalogFeature.workspace,
                )
              : null;
            if (rebound) {
              importedFeatureIdMap.set(oldId, rebound.id);
              addResolved(rebound);
            }
          });
          if (!resolvedFeatures.length) {
            const savedNames = [
              ...(Array.isArray(allocation.possibleMatches)
                ? allocation.possibleMatches
                : []),
              allocation.actualFeatureName,
              allocation.featureName,
            ].filter(Boolean);
            savedNames.forEach((name) =>
              addResolved(
                findCurrentFeature(
                  name,
                  allocation.workspace ||
                    allocation.workspaceName ||
                    allocation.planningGroup,
                ),
              ),
            );
          }
          if (!resolvedFeatures.length && allocation.actualFeatureName) {
            const compositeKey = matchKey(allocation.actualFeatureName);
            mappingFeatures.forEach((feature) => {
              const featureKey = matchKey(feature.feature_name);
              if (featureKey && compositeKey.includes(featureKey))
                addResolved(feature);
            });
          }
          if (!resolvedFeatures.length) return allocation;
          const resolvedIds = resolvedFeatures.map((feature) => feature.id);
          oldIds.forEach((oldId, index) => {
            if (!importedFeatureIdMap.has(oldId))
              importedFeatureIdMap.set(
                oldId,
                resolvedIds[index] || resolvedIds[0],
              );
          });
          const childOutcomes = Object.fromEntries(
            Object.entries(allocation.childOutcomes || {}).map(
              ([oldId, complete]) => [
                importedFeatureIdMap.get(oldId) || oldId,
                complete,
              ],
            ),
          );
          const idsChanged = oldIds.some(
            (oldId, index) =>
              (importedFeatureIdMap.get(oldId) || oldId) !== oldId ||
              resolvedIds[index] !== oldId,
          );
          if (idsChanged) reboundAllocationCount += 1;
          return {
            ...allocation,
            featureId: resolvedIds[0],
            featureIds: resolvedIds,
            matchedFeatureIds: resolvedIds,
            childOutcomes,
            actualFeatureName: resolvedFeatures
              .map((feature) => feature.feature_name)
              .join(" / "),
            featureName: resolvedFeatures
              .map((feature) => feature.feature_name)
              .join(" / "),
            mappingStatus: "matched",
          };
        };
        const restoredAllocations = data.allocations.flatMap((a) => {
          const sourceStage = a.sourceStage || a.stage;
          return expandSharedAllocation(rebindImportedAllocation({
            ...a,
            sprint: normaliseSprintName(a.sprint),
            owner: normalisePersonName(a.owner),
            stage:
              normalisePlanStage(sourceStage) ||
              normalisePlanStage(a.stage) ||
              NEEDS_MAPPING_STAGE,
            sourceStage,
            days: Number(a.days || 0),
            workspace: normaliseWorkspaceName(a.workspace),
            workspaceName: normaliseWorkspaceName(a.workspaceName),
            planningGroup: normaliseWorkspaceName(a.planningGroup),
          }));
        });
        const restoredCapacities = data.capacities.map((c) => ({
          ...c,
          sprint: normaliseSprintName(c.sprint),
          owner: normalisePersonName(c.owner),
          availableDays: Number(c.availableDays || 0),
        }));
        const restoredDaysOff = Array.isArray(data.daysOff)
          ? data.daysOff.map((row) => ({
              ...row,
              id: row.id || id(),
              owner: normalisePersonName(row.owner),
              sprint: normaliseSprintName(row.sprint),
              days: Number(
                row.days || workingDaysBetween(row.startDate, row.endDate) || 0,
              ),
            }))
          : [];
        const restoredSprintDates = Array.isArray(data.sprintDates)
          ? data.sprintDates.map((row) => ({
              ...row,
              sprint: normaliseSprintName(row.sprint),
            }))
          : [];
        const restoredProdStories = Array.isArray(data.prodSupportStories)
          ? data.prodSupportStories
              .map((row) => ({
                ...row,
                id: row.id || id(),
                name: String(row.name || "").trim(),
              }))
              .filter((row) => row.name)
          : [];
        const restoredFinalStages = Object.fromEntries(
          Object.entries(data.finalStageByFeatureId || {}).map(
            ([featureId, stage]) => {
              const catalogFeature = importedCatalogById.get(featureId);
              const currentFeature = catalogFeature
                ? findCurrentFeature(
                    catalogFeature.featureName,
                    catalogFeature.workspace,
                  )
                : null;
              const currentFeatureId =
                importedFeatureIdMap.get(featureId) ||
                currentFeature?.id ||
                featureId;
              if (currentFeatureId !== featureId)
                importedFeatureIdMap.set(featureId, currentFeatureId);
              return [currentFeatureId, normaliseFinalStage(stage)];
            },
          ),
        );
        const nextSprint =
          Array.from(
            new Set(
              [
                ...restoredSprints,
                ...restoredCapacities.map((c) => c.sprint),
                ...restoredAllocations.map((a) => a.sprint),
              ].filter(Boolean),
            ),
          ).sort()[0] || "26Q1S1";
        setAllocations(
          (data.legacyResultsBackfillVersion || 0) < LEGACY_RESULTS_BACKFILL_VERSION
            ? backfillLegacyGoalResults(restoredAllocations)
            : restoredAllocations,
        );
        setLegacyResultsBackfillVersion(LEGACY_RESULTS_BACKFILL_VERSION);
        setCapacities(restoredCapacities);
        setDaysOff(restoredDaysOff);
        setSprintDates(restoredSprintDates);
        setProdSupportStories(restoredProdStories);
        setFinalStageByFeatureId(restoredFinalStages);
        setSprintPlanningMeta(data.sprintPlanningMeta || {});
        setSprintPlanningDisplay(data.sprintPlanningDisplay || {});
        setCompletedFeatureClosures(data.completedFeatureClosures || {});
        setCompletedFeatureComments(data.completedFeatureComments || {});
        if (data.sprintReviewManual && typeof data.sprintReviewManual==="object") {
          localStorage.setItem(SPRINT_REVIEW_MANUAL_KEY,JSON.stringify(data.sprintReviewManual));
          window.dispatchEvent(new Event("sprint-review-manual-imported"));
        }
        setCustomSprints(restoredSprints);
        setImportDiagnostics([]);
        setSprint(nextSprint);
        setQuickPlan((q) => ({ ...q, sprint: nextSprint }));
        setImportMessage(
          `Imported planning backup with ${restoredAllocations.length} allocation(s), ${restoredCapacities.length} capacity row(s), ${restoredDaysOff.length} day-off row(s), ${restoredProdStories.length} Prod Support stories, ${Object.keys(restoredFinalStages).length} final-stage setting(s), and ${restoredSprints.length} custom sprint(s). Reconnected ${reboundAllocationCount} allocation(s) to this dashboard's feature IDs.`,
        );
      } catch (err) {
        setImportMessage(`Planning data import failed: ${err.message}`);
      } finally {
        e.target.value = "";
      }
    };
    reader.readAsText(file);
  }
  async function importPlanningExcel(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const XLSX = await import(
        /* @vite-ignore */ "https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs"
      );
      const workbookBuffer = await file.arrayBuffer();
      const wb = XLSX.read(workbookBuffer, {
        type: "array",
        cellStyles: true,
        bookFiles: true,
      });
      const sheet = wb.Sheets["26Q1 Planner"];
      if (!sheet) {
        setImportMessage('Sheet "26Q1 Planner" was not found.');
        return;
      }
      const rawCell = (r, c) => sheet[XLSX.utils.encode_cell({ r, c })];
      const cell = (r, c) => rawCell(r, c)?.v;
      const text = (r, c) => String(cell(r, c) ?? "").trim();
      const excelIndexedColors = {
        4: "00FF00",
        6: "FFFF00",
        10: "008000",
        35: "CCFFCC",
        36: "FFFFCC",
        43: "92D050",
      };
      const normaliseFillColor = (color) => {
        if (!color) return "";
        if (typeof color === "string")
          return color.toUpperCase().replace(/^FF([0-9A-F]{6})$/, "$1");
        if (color.rgb)
          return String(color.rgb)
            .toUpperCase()
            .replace(/^FF([0-9A-F]{6})$/, "$1");
        if (color.indexed != null)
          return (
            excelIndexedColors[color.indexed] || `INDEXED:${color.indexed}`
          );
        if (color.theme != null)
          return `THEME:${color.theme}:${color.tint ?? ""}`;
        return "";
      };
      const isExpectedCompleteColor = (color) =>
        ["FFFF00", "92D050"].includes(normaliseFillColor(color));
      const fileText = (name) => {
        const fileEntry = wb.files?.[name] || wb.files?.[`/${name}`];
        const content = fileEntry?.content ?? fileEntry?.data ?? fileEntry;
        if (!content) return "";
        if (typeof content === "string") return content;
        return new TextDecoder().decode(content);
      };
      const parseXml = (text) =>
        text ? new DOMParser().parseFromString(text, "application/xml") : null;
      const cleanCommentText = (value) =>
        String(value || "")
          .replace(/\r/g, "\n")
          .replace(/\[Threaded comment\][\s\S]*?Comment:\s*/i, "")
          .replace(/\s+/g, " ")
          .trim();
      const commentCompareKey = (value) =>
        String(value || "")
          .replace(/&amp;/gi, "&")
          .replace(/&lt;/gi, "<")
          .replace(/&gt;/gi, ">")
          .replace(/&quot;/gi, '"')
          .replace(/&#39;|&apos;/gi, "'")
          .toLowerCase()
          .replace(/\s+/g, " ")
          .trim();
      const mergeCommentText = (...values) => {
        const seen = new Set();
        return values
          .flatMap((value) => String(value || "").split(" | "))
          .map(cleanCommentText)
          .filter(Boolean)
          .filter((txt) => {
            const key = commentCompareKey(txt);
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
          })
          .join(" | ");
      };
      const xmlCommentMap = (() => {
        try {
          const comments = {};
          Object.keys(wb.files || {}).forEach((name) => {
            const rawName = String(name);
            const cleanName = rawName.startsWith("/")
              ? rawName.slice(1)
              : rawName;
            if (
              cleanName.startsWith("xl/comments") &&
              cleanName.endsWith(".xml")
            ) {
              const xml = parseXml(fileText(cleanName));
              xml?.querySelectorAll("comment").forEach((node) => {
                const ref = node.getAttribute("ref");
                const txt = cleanCommentText(
                  Array.from(node.querySelectorAll("t"))
                    .map((t) => t.textContent || "")
                    .join(" "),
                );
                if (ref && txt)
                  comments[ref] = mergeCommentText(comments[ref], txt);
              });
            }
            if (
              cleanName.startsWith("xl/threadedComments/threadedComment") &&
              cleanName.endsWith(".xml")
            ) {
              const xml = parseXml(fileText(cleanName));
              xml?.querySelectorAll("threadedComment").forEach((node) => {
                const ref = node.getAttribute("ref");
                const txt = cleanCommentText(
                  node.querySelector("text")?.textContent || "",
                );
                if (ref && txt)
                  comments[ref] = mergeCommentText(comments[ref], txt);
              });
            }
          });
          return comments;
        } catch (err) {
          console.warn("Planning Excel comment diagnostics failed", err);
          return {};
        }
      })();
      const stageComment = (r, c) => {
        const ref = XLSX.utils.encode_cell({ r, c });
        const fromXml = xmlCommentMap[ref] || "";
        const fromSheet = (rawCell(r, c)?.c || [])
          .map((c) => c.t || c.a || "")
          .join(" | ");
        return mergeCommentText(fromXml, fromSheet);
      };
      const xmlFillMap = (() => {
        try {
          const workbookXml = parseXml(fileText("xl/workbook.xml"));
          const relsXml = parseXml(fileText("xl/_rels/workbook.xml.rels"));
          const stylesXml = parseXml(fileText("xl/styles.xml"));
          if (!workbookXml || !relsXml || !stylesXml) return null;
          const relTargetById = Object.fromEntries(
            Array.from(relsXml.querySelectorAll("Relationship")).map((rel) => [
              rel.getAttribute("Id"),
              rel.getAttribute("Target"),
            ]),
          );
          const sheetNode = Array.from(
            workbookXml.querySelectorAll("sheet"),
          ).find((node) => node.getAttribute("name") === "26Q1 Planner");
          const relId = sheetNode?.getAttribute("r:id");
          const target = relTargetById[relId];
          if (!target) return null;
          const cleanTarget = target.replace(/^\/xl\//, "").replace(/^\//, "");
          const sheetPath = cleanTarget.startsWith("xl/")
            ? cleanTarget
            : `xl/${cleanTarget}`;
          const sheetXml = parseXml(fileText(sheetPath));
          if (!sheetXml) return null;
          const fillValues = Array.from(
            stylesXml.querySelectorAll("fills > fill"),
          ).map((fill) => {
            const fg = fill.querySelector("patternFill > fgColor");
            const bg = fill.querySelector("patternFill > bgColor");
            return (
              normaliseFillColor({
                rgb: fg?.getAttribute("rgb"),
                indexed: fg?.getAttribute("indexed"),
                theme: fg?.getAttribute("theme"),
                tint: fg?.getAttribute("tint"),
              }) ||
              normaliseFillColor({
                rgb: bg?.getAttribute("rgb"),
                indexed: bg?.getAttribute("indexed"),
                theme: bg?.getAttribute("theme"),
                tint: bg?.getAttribute("tint"),
              })
            );
          });
          const fillIdByStyle = Array.from(
            stylesXml.querySelectorAll("cellXfs > xf"),
          ).map((xf) => Number(xf.getAttribute("fillId") || 0));
          const fills = {};
          sheetXml.querySelectorAll("c").forEach((node) => {
            const ref = node.getAttribute("r");
            const styleIdx = Number(node.getAttribute("s") || 0);
            const fillId = fillIdByStyle[styleIdx] || 0;
            const color = fillValues[fillId] || "";
            if (ref && color) fills[ref] = color;
          });
          return fills;
        } catch (err) {
          console.warn("Planning Excel XML fill diagnostics failed", err);
          return null;
        }
      })();
      const styleFillColors = (r, c) => {
        const style = rawCell(r, c)?.s || {};
        const fill = style.fill || {};
        return [
          style.fgColor,
          style.bgColor,
          fill.fgColor,
          fill.bgColor,
          style.patternFill?.fgColor,
          style.patternFill?.bgColor,
        ]
          .map(normaliseFillColor)
          .filter(Boolean);
      };
      const fillColors = (r, c) => {
        const ref = XLSX.utils.encode_cell({ r, c });
        return Array.from(
          new Set([
            ...(xmlFillMap?.[ref] ? [xmlFillMap[ref]] : []),
            ...styleFillColors(r, c),
          ]),
        );
      };
      const hasReadableStyle = (r, c) =>
        [c, c + 1, c + 2].some(
          (col) =>
            fillColors(r, col).length ||
            Object.keys(rawCell(r, col)?.s || {}).length > 0,
        );
      const expectedComplete = (r, c) =>
        [c, c + 1, c + 2].some((col) =>
          fillColors(r, col).some(isExpectedCompleteColor),
        );
      const sprintCols = Array.from({ length: 7 }, (_, i) => ({
        label: `S${i + 1}`,
        col: 17 + i * 3,
        sprint: normaliseSprintName(`26Q1S${i + 1}`),
      }));
      const ownersFromComment = (comment) =>
        ownerOptions.filter((owner) =>
          new RegExp(
            `\\b${owner.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`,
            "i",
          ).test(comment),
        );
      const range = XLSX.utils.decode_range(sheet["!ref"] || "A1:A220");
      const imported = [];
      const diagnostics = [];
      const pendingProdSupportStories = [];
      let styledAllocationCount = 0;
      let expectedCompleteCount = 0;
      let currentFeature = "";
      let capacityStart = -1;

      for (let r = 12; r <= range.e.r; r++) {
        if (/^name$/i.test(text(r, 17)) && /^capacity$/i.test(text(r, 18))) {
          capacityStart = r;
          break;
        }
        const featureCell = text(r, 2);
        if (featureCell) currentFeature = featureCell;
        if (!currentFeature) continue;
        if (
          /^name$/i.test(text(r, 17)) ||
          /^total$/i.test(text(r, 17)) ||
          /^capacity$/i.test(text(r, 18))
        )
          continue;
        sprintCols.forEach(({ sprint, col }) => {
          const owner = normalisePersonName(text(r, col));
          const sourceStage = text(r, col + 1);
          const stage = normalisePlanStage(sourceStage) || NEEDS_MAPPING_STAGE;
          const days = Number(cell(r, col + 2) || 0);
          const isStageComplete = expectedComplete(r, col);
          if (
            owner &&
            !/^total$/i.test(owner) &&
            days &&
            !isRolePlaceholder(owner)
          ) {
            const allocationFillColors =
              Array.from(
                new Set(
                  [col, col + 1, col + 2].flatMap((fillCol) =>
                    fillColors(r, fillCol),
                  ),
                ),
              ).join(", ") || "none";
            if (hasReadableStyle(r, col)) styledAllocationCount += 1;
            if (isStageComplete) expectedCompleteCount += 1;
            const split = isSplitPlanningGroup(currentFeature);
            const exactMatch = !split
              ? features.find(
                  (f) =>
                    f.feature_name.trim().toLowerCase() ===
                    currentFeature.toLowerCase(),
                )
              : null;
            const comment = stageComment(r, col + 1);
            const prodSupportMatch =
              split && isProdSupportGroup(currentFeature) && comment
                ? (() => {
                    const parts = commentStoryParts(comment);
                    if (!parts.name) return null;
                    let story = [
                      ...prodSupportStories,
                      ...pendingProdSupportStories,
                    ].find((st) => matchKey(st.name) === matchKey(parts.name));
                    if (!story) {
                      story = {
                        id: id(),
                        name: parts.name,
                        devOpsId: parts.devOpsId,
                        notes: comment,
                      };
                    }
                    if (
                      !pendingProdSupportStories.some(
                        (st) => matchKey(st.name) === matchKey(story.name),
                      )
                    )
                      pendingProdSupportStories.push(story);
                    return prodSupportStoryFeature(story);
                  })()
                : null;
            const commentMatch =
              split && comment && !prodSupportMatch
                ? findFeatureFromComment(
                    comment,
                    currentFeature,
                    mappingFeatures,
                  )
                : { match: null, matches: [] };
            const matchedFeatures = prodSupportMatch
              ? [prodSupportMatch]
              : commentMatch.matches.length
                ? commentMatch.matches
                : commentMatch.match
                  ? [commentMatch.match]
                  : exactMatch
                    ? [exactMatch]
                    : [];
            const match = matchedFeatures[0] || null;
            const possibleMatches = matchedFeatures.length
              ? matchedFeatures.map((f) => f.feature_name)
              : commentMatch.matches.map((f) => f.feature_name);
            const commentHasGoal = /\bgoal\b/i.test(comment);
            const allocationExpectedComplete =
              !!isStageComplete || commentHasGoal;
            const childOutcomes = Object.fromEntries(
              matchedFeatures.map((f, idx) => [
                f.id,
                commentHasGoal ? idx === 0 : allocationExpectedComplete,
              ]),
            );
            const mappingStatus = matchedFeatures.length
              ? "matched"
              : comment
                ? "unmatched"
                : "manual";
            const allocationId = id();
            diagnostics.push({
              allocationId,
              row: r + 1,
              stageCell: XLSX.utils.encode_cell({ r, c: col + 1 }),
              sprint,
              person: owner,
              feature: currentFeature,
              stage: sourceStage || stage,
              days,
              fillColor: allocationFillColors,
              expectedComplete: allocationExpectedComplete,
              comment,
              matchedFeature: matchedFeatures
                .map((f) => f.feature_name)
                .join(" | "),
              possibleMatches: possibleMatches.join(" | "),
              mappingStatus,
            });
            const sourceAllocation = {
              id: allocationId,
              sourceAllocationId: allocationId,
              sourceRow: r + 1,
              stageCell: XLSX.utils.encode_cell({ r, c: col + 1 }),
              featureId: match?.id || "",
              featureIds: matchedFeatures.map((f) => f.id),
              matchedFeatureIds: matchedFeatures.map((f) => f.id),
              childOutcomes,
              featureName: matchedFeatures.length
                ? matchedFeatures.map((f) => f.feature_name).join(" / ")
                : split
                  ? ""
                  : currentFeature,
              actualFeatureName: matchedFeatures
                .map((f) => f.feature_name)
                .join(" / "),
              planningGroup: split
                ? normaliseWorkspaceName(currentFeature)
                : "",
              workspaceName: normaliseWorkspaceName(currentFeature),
              workspace: normaliseWorkspaceName(
                match?.workspace || (!split ? currentFeature : ""),
              ),
              sprint,
              owner,
              originalOwner: owner,
              stage,
              sourceStage,
              stageComment: comment,
              possibleMatches,
              mappingStatus,
              days,
              sourceDays: days,
              isStageComplete:
                matchedFeatures.length === 1
                  ? !!childOutcomes[match.id]
                  : allocationExpectedComplete,
            };
            imported.push(...expandSharedAllocation(sourceAllocation));
          }
        });
      }

      const importedDaysOff = [];
      for (let r = 5; r <= 8; r++) {
        const days = Number(cell(r, 19) || 0);
        const comment = stageComment(r, 19) || text(r, 19);
        if (days > 0 && comment) {
          const matchedOwners = ownersFromComment(comment);
          personDayOffEntries(comment, matchedOwners, days).forEach((row) =>
            importedDaysOff.push({
              id: id(),
              owner: row.owner,
              sprint: "26Q1S1",
              days: row.days,
              startDate: "",
              endDate: "",
              note: row.note,
              source: "26Q1 Planner T6:T9",
            }),
          );
        }
      }

      const importedCaps = [];
      if (capacityStart >= 0) {
        for (let r = capacityStart + 1; r <= range.e.r; r++) {
          const hasAnyCapacity = sprintCols.some(
            ({ col }) => text(r, col) || cell(r, col + 1),
          );
          if (!hasAnyCapacity) break;
          sprintCols.forEach(({ sprint, col }) => {
            const owner = normalisePersonName(text(r, col));
            const availableDays = Number(cell(r, col + 1) || 0);
            if (
              owner &&
              !/^total$/i.test(owner) &&
              Number.isFinite(availableDays) &&
              availableDays > 0 &&
              !isRolePlaceholder(owner)
            ) {
              importedCaps.push({ sprint, owner, availableDays });
            }
          });
        }
      }
      console.log("imported allocations", imported);
      console.log("imported capacities", importedCaps);
      console.log("imported days off", importedDaysOff);
      setProdSupportStories(() => {
        const byKey = new Map();
        pendingProdSupportStories.forEach((st) => {
          const key = matchKey(st.name);
          if (key && !byKey.has(key)) byKey.set(key, st);
        });
        return Array.from(byKey.values());
      });
      setAllocations(backfillLegacyGoalResults(imported));
      setLegacyResultsBackfillVersion(LEGACY_RESULTS_BACKFILL_VERSION);
      setCapacities(importedCaps);
      setDaysOff(importedDaysOff);
      setImportDiagnostics(diagnostics);
      console.table(diagnostics);
      const styleWarning =
        imported.length && !styledAllocationCount
          ? " Background colours could not be read; expected-complete markers were not imported. Use the Stage Outcome field to mark expected complete manually."
          : styledAllocationCount && !expectedCompleteCount
            ? " No yellow or green expected-complete fills were detected. Use the Stage Outcome field to mark expected complete manually if needed."
            : ` Imported ${expectedCompleteCount} expected-complete allocation(s) from yellow/green fills.`;
      const commentedCount = diagnostics.filter((d) => d.comment).length;
      const autoMatchedCount = diagnostics.filter(
        (d) => d.matchedFeature,
      ).length;
      const commentMessage = commentedCount
        ? ` Read ${commentedCount} stage-cell comment(s) and auto-linked ${autoMatchedCount} allocation(s) to child features.`
        : " No stage-cell comments were available to the browser parser; manual child-feature mapping remains available.";
      setImportMessage(
        `Imported ${imported.length} allocation(s). Imported ${importedCaps.length} capacity row(s). Imported ${importedDaysOff.length} day-off row(s).${styleWarning}${commentMessage}`,
      );
    } catch (err) {
      setImportMessage(`Excel import failed: ${err.message}`);
    } finally {
      e.target.value = "";
    }
  }
  const kanbanBase = planningFeatures.filter(
    (f) =>
      (planWorkspaceFilter === "ALL" || f.workspace === planWorkspaceFilter) &&
      (ownerFilter === "ALL" ||
        splitOwners(f.owner).includes(ownerFilter) ||
        entityAllocations(f).some((a) => a.owner === ownerFilter)),
  );
  const planningBacklogRank = new Map(
    (backlogOrder || []).map((featureId, index) => [featureId, index]),
  );
  const kanbanItems = kanbanBase
    .map((feature) => {
      const finalStage = featureFinalStage(feature);
      const latestStage = entityIsPlanningComplete(feature)
        ? "Planning Complete"
        : entityLatestPlannedStage(feature);
      return {
        feature,
        finalStage,
        latest: entityLatestSprint(feature),
        people: entityPeopleSummary(feature),
        latestStage,
        milestones: entityMilestones(feature),
      };
    })
    .sort(
      (a, b) => {
        if (a.latestStage !== b.latestStage)
          return (
            [...PLAN_STAGES, "Planning Complete"].indexOf(a.latestStage) -
            [...PLAN_STAGES, "Planning Complete"].indexOf(b.latestStage)
          );
        if (a.latestStage === "Requirement" && b.latestStage === "Requirement")
          return (
            (planningBacklogRank.get(a.feature.id) ?? Number.MAX_SAFE_INTEGER) -
              (planningBacklogRank.get(b.feature.id) ?? Number.MAX_SAFE_INTEGER) ||
            priorityRank(a.feature.user_count) -
              priorityRank(b.feature.user_count) ||
            Number(b.feature.user_count || 0) - Number(a.feature.user_count || 0)
          );
        return (
          priorityRank(a.feature.user_count) -
          priorityRank(b.feature.user_count) ||
          Number(b.feature.user_count || 0) - Number(a.feature.user_count || 0)
        );
      },
    );
  const requirementFeatureIds = kanbanItems
    .filter((item) => item.latestStage === "Requirement")
    .map((item) => item.feature.id);
  useEffect(() => {
    if (!requirementFeatureIds.length) return;
    setBacklogOrder((current) => {
      const next = Array.from(
        new Set([...(current || []), ...requirementFeatureIds]),
      );
      return next.length === (current || []).length ? current : next;
    });
  }, [requirementFeatureIds.join("|"), setBacklogOrder]);
  function moveBacklogFeature(featureId, direction) {
    const visibleOrder = [...requirementFeatureIds];
    const index = visibleOrder.indexOf(featureId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= visibleOrder.length) return;
    [visibleOrder[index], visibleOrder[target]] = [
      visibleOrder[target],
      visibleOrder[index],
    ];
    setBacklogOrder((current) => {
      const visibleIds = new Set(requirementFeatureIds);
      let replacementIndex = 0;
      const next = (current || []).map((savedId) =>
        visibleIds.has(savedId)
          ? visibleOrder[replacementIndex++]
          : savedId,
      );
      visibleOrder.slice(replacementIndex).forEach((visibleId) =>
        next.push(visibleId),
      );
      return Array.from(new Set(next));
    });
  }
  const kanbanLabels = {
    Requirement: "Requirement Planning",
    Build: "Build Planning",
    SIT: "SIT Planning",
    Deploy: "Deploy Planning",
    "BA Sign Off": "BA Sign Off Planning",
    UAT: "UAT Planning",
    "Planning Complete": "Planning Complete",
  };
  const kanbanColumns = [...PLAN_STAGES, "Planning Complete"].map((stage) => ({
    stage,
    label: kanbanLabels[stage],
    items: kanbanItems.filter((item) => item.latestStage === stage),
  }));
  const selectedAllocations = selectedPlanFeature
    ? entityAllocations(selectedPlanFeature).sort(
        (a, b) =>
          String(a.sprint).localeCompare(String(b.sprint)) ||
          stageSortIndex(a.stage) - stageSortIndex(b.stage),
      )
    : [];
  const selectedRemaining = quickPlan.owner
    ? remainingFor(quickPlan.owner, quickPlan.sprint)
    : null;
  const quickPlanQuarter = quarterFromSprint(quickPlan.sprint, quarter);
  const quickPlanQuarterSprints = sprintOptions.filter((sprintId) =>
    sprintId.startsWith(quickPlanQuarter),
  );
  const quarterAvailabilityRows = ownerOptions.map((owner) => ({
    owner,
    sprints: quickPlanQuarterSprints.map((sprintId) => {
      const remaining = remainingFor(owner, sprintId);
      return {
        sprint: sprintId,
        remaining,
        tone:
          remaining == null
            ? "unset"
            : remaining < 0
              ? "over"
              : remaining === 0
                ? "complete"
                : "pending",
      };
    }),
  }));
  const selectedCapacityTone =
    selectedRemaining == null
      ? ""
      : selectedRemaining < 0
        ? "over"
        : selectedRemaining === 0
          ? "full"
          : selectedRemaining <= 3
            ? "tight"
            : "available";
  const visibleDaysOff = daysOff
    .filter(
      (row) =>
        sprint === "ALL" ||
        normaliseSprintName(
          row.sprint ||
            sprintForDateRange(
              row.startDate,
              row.endDate,
              effectiveSprintDates,
            ),
        ) === normaliseSprintName(sprint),
    )
    .slice()
    .sort(
      (a, b) =>
        normalisePersonName(a.owner).localeCompare(
          normalisePersonName(b.owner),
        ) || String(a.startDate || "").localeCompare(String(b.startDate || "")),
    );
  const openPlanFeature = (feature) => {
    const stage = entityNext(feature);
    setSelectedPlanFeature(feature);
    setQuickPlan((q) => ({
      ...q,
      stage:
        stage === "Planning Complete"
          ? "UAT"
          : normalisePlanStage(stage) || "Requirement",
      sprint: visibleSprintOptions.includes(q.sprint)
        ? q.sprint
        : visibleSprintOptions[0],
      owner: q.owner || ownerOptions[0] || "",
      days: q.days || 1,
      isStageComplete: false,
    }));
  };
  const allocationNeedsMapping = (a) => {
    const ids = allocationFeatureIds(a);
    if (a.stage === NEEDS_MAPPING_STAGE) return true;
    if (ids.length > 0) return false;
    return isProdSupportGroup(
      a.planningGroup || a.workspaceName || a.featureName,
    );
  };
  const allocationFacetBase = visibleAllocationRows.filter(
    (a) =>
      (!a.sprint || String(a.sprint).startsWith(quarter)) &&
      (allocationSprintFilters.length === 0 ||
        allocationSprintFilters.includes(a.sprint)) &&
      (ownerFilter === "ALL" || a.owner === ownerFilter) &&
      (allocationOwnerFilters.length === 0 ||
        allocationOwnerFilters.includes(a.owner)),
  );
  const availableWorkspaceFilters = Array.from(
    new Set(
      allocationFacetBase
        .filter((a) => stageFilter === "ALL" || a.stage === stageFilter)
        .map((a) => allocationWorkspace(a))
        .filter(Boolean),
    ),
  ).sort();
  const availableStageFilters = Array.from(
    new Set(
      allocationFacetBase
        .filter(
          (a) =>
            planWorkspaceFilter === "ALL" ||
            allocationWorkspace(a) === planWorkspaceFilter,
        )
        .map((a) => a.stage)
        .filter(Boolean),
    ),
  ).sort((a, b) => stageSortIndex(a) - stageSortIndex(b) || a.localeCompare(b));
  const filteredAllocations = allocationFacetBase
    .filter(
      (a) =>
        (planWorkspaceFilter === "ALL" ||
          allocationWorkspace(a) === planWorkspaceFilter) &&
        (stageFilter === "ALL" || a.stage === stageFilter),
    )
    .sort(
      (a, b) =>
        String(a.sprint).localeCompare(String(b.sprint)) ||
        stageSortIndex(a.stage) - stageSortIndex(b.stage),
    );
  useEffect(() => {
    if (
      stageFilter !== "ALL" &&
      !availableStageFilters.includes(stageFilter)
    )
      setStageFilter("ALL");
  }, [stageFilter, availableStageFilters.join("|")]);
  useEffect(() => {
    if (
      planWorkspaceFilter !== "ALL" &&
      !allFeatureWorkspaces.includes(planWorkspaceFilter)
    )
      setPlanWorkspaceFilter("ALL");
  }, [planWorkspaceFilter, allFeatureWorkspaces.join("|")]);
  const matrixSprints = Array.from(
    new Set(
      [
        ...(allocationSprintFilters.length
          ? visibleSprintOptions.filter((sprintId) =>
              allocationSprintFilters.includes(sprintId),
            )
          : visibleSprintOptions),
        ...filteredAllocations.map((a) => a.sprint || "Unscheduled"),
      ].filter(Boolean),
    ),
  ).sort();
  const allocationMatrixRows = Object.values(
    filteredAllocations.reduce((groups, a) => {
      const item = a.visibleFeatureName || allocationDisplayName(a);
      const key = `${item}||${allocationWorkspace(a)}`;
      groups[key] ||
        (groups[key] = {
          key,
          item,
          workspace: allocationWorkspace(a),
          allocations: [],
          days: 0,
          needsMapping: false,
        });
      groups[key].allocations.push(a);
      groups[key].needsMapping =
        groups[key].needsMapping || allocationNeedsMapping(a);
      groups[key].days += Number(a.days || 0);
      return groups;
    }, {}),
  ).sort(
    (a, b) =>
      a.item.localeCompare(b.item) || a.workspace.localeCompare(b.workspace),
  );
  const workspaceMatrixRows = Object.values(
    filteredAllocations.reduce((groups, allocation) => {
      const workspace = allocationWorkspace(allocation);
      groups[workspace] ||
        (groups[workspace] = {
          key: workspace,
          workspace,
          allocations: [],
          days: 0,
        });
      groups[workspace].allocations.push(allocation);
      groups[workspace].days += Number(allocation.days || 0);
      return groups;
    }, {}),
  )
    .map((row) => {
      const featureKeys = new Set(
        row.allocations.map((allocation) =>
          (allocation.visibleFeatureName || allocationDisplayName(allocation)) + "||" + row.workspace,
        ),
      );
      const goalKeys = new Set(
        row.allocations
          .filter((allocation) => allocation.isStageComplete)
          .map((allocation) =>
            (allocation.visibleFeatureName || allocationDisplayName(allocation)) + "||" + row.workspace,
          ),
      );
      return {
        ...row,
        featureCount: featureKeys.size,
        goalCount: goalKeys.size,
        features: allocationMatrixRows.filter(
          (featureRow) => featureRow.workspace === row.workspace,
        ),
      };
    })
    .sort((a, b) => a.workspace.localeCompare(b.workspace));
  const sprintWorkspaceCount = new Set(
    filteredAllocations.map((allocation) => allocationWorkspace(allocation)),
  ).size;
  const sprintGoalCount = allocationMatrixRows.filter((row) =>
    row.allocations.some((allocation) => allocation.isStageComplete),
  ).length;
  const featureForAllocationMatrixRow = (row) => {
    const linkedIds = Array.from(
      new Set(
        row.allocations.flatMap((allocation) =>
          resolvedAllocationFeatureIds(allocation),
        ),
      ),
    ).filter((featureId) => featureById.has(featureId));
    if (linkedIds.length === 1) return featureById.get(linkedIds[0]);

    const itemKey = matchKey(row.item);
    const workspaceKey = matchKey(normaliseWorkspaceName(row.workspace));
    const exactMatches = mappingFeatures.filter(
      (feature) =>
        matchKey(feature.feature_name) === itemKey &&
        (!workspaceKey ||
          matchKey(normaliseWorkspaceName(feature.workspace)) === workspaceKey),
    );
    if (exactMatches.length === 1) return exactMatches[0];

    const standaloneMatches = planningFeatures.filter(
      (feature) =>
        feature.planningKey &&
        matchKey(feature.feature_name) === itemKey &&
        (!workspaceKey ||
          matchKey(normaliseWorkspaceName(feature.workspace)) === workspaceKey),
    );
    return standaloneMatches.length === 1 ? standaloneMatches[0] : null;
  };
  // Completion timeline is based on the *actual achieved final stage*, not a
  // planned goal or a stretch badge. For a workspace, every child must finish.
  const completionSprintForRow = (row) => {
    const feature = featureForAllocationMatrixRow(row);
    const finalStage = feature
      ? normaliseFinalStage(finalStageByFeatureId[feature.id] || defaultFinalStageForFeature(feature))
      : DEFAULT_FINAL_STAGE;
    const targetIndex = finalStageIndex(finalStage);
    const achievedFinal = row.allocations
      .filter((a) => a.achievementStatus === "achieved" && stagePlanIndex(a.stage) >= targetIndex)
      .map((a) => normaliseSprintName(a.sprint))
      .filter(Boolean)
      .sort();
    if (!achievedFinal.length) return null;
    const completionSprint = achievedFinal[achievedFinal.length - 1];
    // Any later allocations indicate additional work and must not be hidden
    // behind a misleading completed background.
    if (row.allocations.some((a) => normaliseSprintName(a.sprint) > completionSprint)) return null;
    return completionSprint;
  };
  const workspaceCompletionSprint = (group) => {
    if (!group.features.length) return null;
    const completed = group.features.map(completionSprintForRow);
    return completed.every(Boolean) ? completed.sort().at(-1) : null;
  };
  const editingAllocationRow = editingAllocation
    ? allocations.find((a) => a.id === editingAllocation.id)
    : null;
  const reconciliationLines = editingAllocationRow
    ? allocations.filter(
        (a) =>
          allocationSourceId(a) === allocationSourceId(editingAllocationRow),
      )
    : [];
  const reconciledDays = reconciliationLines.reduce(
    (sum, line) => sum + Number(line.days || 0),
    0,
  );
  const sprintPlanRows = allocations
    .filter(
      (a) =>
        (ownerFilter === "ALL" || a.owner === ownerFilter) &&
        (planWorkspaceFilter === "ALL" ||
          allocationWorkspace(a) === planWorkspaceFilter),
    )
    .map((a) => {
      const linkedFeatureIds = resolvedAllocationFeatureIds(a);
      const linkedFeature =
        linkedFeatureIds.length === 1
          ? featureById.get(linkedFeatureIds[0])
          : null;
      return {
        sprint: a.sprint || "Unscheduled",
        item: allocationDisplayName(a),
        workspace: allocationWorkspace(a),
        stage: a.stage || NEEDS_MAPPING_STAGE,
        sourceStage: a.sourceStage || a.stage || "",
        owner: a.owner || "",
        days: Number(a.days || 0),
        outcome: a.isStageComplete ? "Expected Completed" : "Planned",
        comment: String(a.stageComment || "").trim(),
        parentUserStoryId: String(
          linkedFeature?.parentUserStoryId ||
            linkedFeature?.devOpsId ||
            a.parentUserStoryId ||
            "",
        ).trim(),
        parentUserStoryTitle:
          linkedFeature?.feature_name || allocationDisplayName(a),
      };
    })
    .sort(
      (a, b) =>
        a.sprint.localeCompare(b.sprint) ||
        stageSortIndex(a.stage) - stageSortIndex(b.stage) ||
        a.item.localeCompare(b.item),
    );
  const sprintPlanGroups = Object.values(
    sprintPlanRows.reduce((groups, row) => {
      groups[row.sprint] ||
        (groups[row.sprint] = { sprint: row.sprint, rows: [], days: 0 });
      groups[row.sprint].rows.push(row);
      groups[row.sprint].days += row.days;
      return groups;
    }, {}),
  );
  const devOpsExportSprint =
    allocationSprintFilters.length === 1
      ? normaliseSprintName(allocationSprintFilters[0])
      : "";

  function exportSprintPlanCsv() {
    if (!devOpsExportSprint) {
      setWarning(
        "Select exactly one Sprint in Planning Allocations before exporting to DevOps.",
      );
      return;
    }
    const rowsForSprint = sprintPlanRows.filter(
      (row) =>
        normaliseSprintName(row.sprint) === devOpsExportSprint &&
        row.stage !== NEEDS_MAPPING_STAGE,
    );
    const unmappedOwners = Array.from(
      new Set(
        rowsForSprint
          .filter((row) => !devOpsIdentityForOwner(row.owner))
          .map((row) => row.owner || "Unassigned"),
      ),
    );
    if (unmappedOwners.length) {
      setWarning(
        `DevOps export stopped. Assign a current team member to: ${unmappedOwners.join(", ")}.`,
      );
      return;
    }
    if (!rowsForSprint.length) {
      setWarning(`No DevOps tasks found for ${devOpsExportSprint}.`);
      return;
    }
    const headers = [
      "Work Item Type",
      "Title",
      "Iteration Path",
      "Assigned To",
      "State",
      "Tags",
      "Description",
      "Original Estimate",
      "Remaining Work",
      "Completed Work",
    ];
    const rows = rowsForSprint.map((row) => {
      const selectedStage = normalisePlanStage(row.stage) || row.stage;
      const title = `${selectedStage}: ${row.item}`;
      const tag = stageTag(selectedStage);
      const tags =
        row.outcome === "Expected Completed" ? `${tag},Goal` : tag;
      const descriptionParts = [
        `${String(selectedStage).toUpperCase()}: ${row.item}`,
      ];
      if (row.parentUserStoryId) {
        descriptionParts.push(
          `USER STORY ID: ${row.parentUserStoryId}`,
        );
      }
      if (row.comment) {
        descriptionParts.push(`COMMENT: ${row.comment}`);
      }
      const description = descriptionParts.join(". ");
      const estimate = Number(row.days || 0) * 6.5;
      const sprintId = normaliseSprintName(row.sprint);
      const sprintQuarter = quarterFromSprint(sprintId, quarter);
      return [
        "Task",
        title,
        `Skilling for Recovery\\${sprintQuarter}\\Sprint ${sprintId}`,
        devOpsIdentityForOwner(row.owner),
        "New",
        tags,
        description,
        Number(estimate.toFixed(2)),
        Number(estimate.toFixed(2)),
        0,
      ];
    });
    const csv = [
      headers.map(csvEscape).join(","),
      ...rows.map((row) => row.map(csvEscape).join(",")),
    ].join("\n");
    const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `devops-tasks-${devOpsExportSprint}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    setWarning(
      `Exported ${rows.length} DevOps task(s) for ${devOpsExportSprint}. Existing User Stories are not included or modified.`,
    );
  }
  const diagnosticsWithIndex = useMemo(
    () =>
      importDiagnostics.map((row, idx) => ({ ...row, diagnosticIndex: idx })),
    [importDiagnostics],
  );
  const diagnosticOptionCache = useMemo(() => {
    const cache = new Map();
    diagnosticsWithIndex.forEach((row) => {
      const key = `${row.feature}||${row.possibleMatches || ""}`;
      if (!cache.has(key)) {
        cache.set(
          key,
          getChildFeatureOptions(
            {
              planningGroup: row.feature,
              featureName: row.feature,
              workspaceName: row.feature,
              possibleMatches: row.possibleMatches
                ? row.possibleMatches.split(" | ")
                : [],
            },
            mappingFeatures,
          )
            .slice()
            .sort((a, b) => a.feature_name.localeCompare(b.feature_name)),
        );
      }
    });
    return cache;
  }, [diagnosticsWithIndex, mappingFeatures]);
  const diagnosticFeatureOptions = (row) =>
    diagnosticOptionCache.get(`${row.feature}||${row.possibleMatches || ""}`) ||
    [];
  const diagnosticFeatureIds = (row) =>
    allocationFeatureIds(allocationById.get(row.allocationId) || {});
  const diagnosticNeedsReview = (row) => {
    const allocation = allocationById.get(row.allocationId) || {};
    const selectedIds = allocationFeatureIds(allocation);
    const options = diagnosticFeatureOptions(row);
    const hasChildContext = !!row.comment || isSplitPlanningGroup(row.feature);
    const fill = String(row.fillColor || "").toUpperCase();
    const expectedFill =
      (fill.includes("FFFF00") || fill.includes("92D050")) &&
      !row.expectedComplete;
    const possibleCount = String(row.possibleMatches || "")
      .split(" | ")
      .filter(Boolean).length;
    const stillAddingMultiple =
      possibleCount > 1 && selectedIds.length < possibleCount;
    return (
      row.stage === NEEDS_MAPPING_STAGE ||
      row.mappingStatus === "ambiguous" ||
      row.mappingStatus === "unmatched" ||
      stillAddingMultiple ||
      (row.comment && selectedIds.length === 0) ||
      (!row.comment &&
        hasChildContext &&
        options.length > 1 &&
        selectedIds.length === 0) ||
      expectedFill ||
      (hasChildContext && options.length === 0)
    );
  };
  const reviewDiagnostics = useMemo(
    () => diagnosticsWithIndex.filter(diagnosticNeedsReview),
    [diagnosticsWithIndex, allocationById, diagnosticOptionCache],
  );
  const visibleDiagnostics = showAllDiagnostics
    ? diagnosticsWithIndex
    : reviewDiagnostics;
  const diagnosticRowLimit = showAllDiagnostics ? 120 : 80;
  const importDiagnosticsPanel = importDiagnostics.length ? (
    <div className="panel import-diagnostics">
      <div className="panel-top">
        <div>
          <h3>Planning Import Diagnostics</h3>
          <p className="muted">Showing rows that need review or correction.</p>
        </div>
        <div className="toolbar-left">
          <button onClick={() => setShowAllDiagnostics((v) => !v)}>
            {showAllDiagnostics
              ? "Show action needed only"
              : "Show all imported rows"}
          </button>
          <span className="pill-status neutral">
            {showAllDiagnostics
              ? importDiagnostics.length
              : reviewDiagnostics.length}{" "}
            / {importDiagnostics.length} rows
          </span>
        </div>
      </div>
      {visibleDiagnostics.length ? (
        <table className="compact-table">
          <thead>
            <tr>
              <th>Row</th>
              <th>Cell</th>
              <th>Sprint</th>
              <th>Person</th>
              <th>Feature</th>
              <th>Stage</th>
              <th>Days</th>
              <th>Expected</th>
              <th>Comment</th>
              <th>Matched Feature</th>
            </tr>
          </thead>
          <tbody>
            {visibleDiagnostics.slice(0, diagnosticRowLimit).map((row) => {
              const options = diagnosticFeatureOptions(row);
              const selectedIds = diagnosticFeatureIds(row);
              const selectedFeatures = selectedIds
                .map((id) => featureById.get(id))
                .filter(Boolean);
              const availableOptions = options.filter(
                (f) => !selectedIds.includes(f.id),
              );
              const noContext =
                !row.comment && !isSplitPlanningGroup(row.feature);
              const isProdSupportRow = isProdSupportGroup(row.feature);
              return (
                <tr key={`${row.row}-${row.sprint}-${row.diagnosticIndex}`}>
                  <td>{row.row}</td>
                  <td>{row.stageCell}</td>
                  <td>{row.sprint}</td>
                  <td>{row.person}</td>
                  <td>{row.feature}</td>
                  <td>{row.stage}</td>
                  <td>{row.days}</td>
                  <td>{row.expectedComplete ? "true" : "false"}</td>
                  <td>{row.comment || "-"}</td>
                  <td>
                    {noContext ? (
                      <span className="diagnostic-na">
                        No child mapping needed
                      </span>
                    ) : options.length || isProdSupportRow ? (
                      <div className="diagnostic-mapping-cell">
                        <div className="diagnostic-selected-list">
                          {selectedFeatures.length ? (
                            selectedFeatures.map((f) => (
                              <span
                                className="diagnostic-selected-feature"
                                key={f.id}
                              >
                                {f.feature_name}
                                <button
                                  type="button"
                                  onClick={() =>
                                    removeDiagnosticFeature(
                                      row.diagnosticIndex,
                                      row.allocationId,
                                      f.id,
                                    )
                                  }
                                >
                                  x
                                </button>
                              </span>
                            ))
                          ) : (
                            <span className="diagnostic-na">
                              No child feature selected
                            </span>
                          )}
                        </div>
                        {availableOptions.length || isProdSupportRow ? (
                          <select
                            className="diagnostic-feature-select"
                            value=""
                            onChange={(e) => {
                              handleDiagnosticFeatureSelect(
                                row,
                                e.target.value,
                              );
                              e.target.value = "";
                            }}
                          >
                            <option value="">Add feature...</option>
                            {isProdSupportRow && (
                              <option value={CREATE_PROD_STORY_VALUE}>
                                + Create new Prod Support story
                              </option>
                            )}
                            {availableOptions.map((f) => (
                              <option key={f.id} value={f.id}>
                                {f.feature_name}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <small>All scoped child features selected.</small>
                        )}
                        <small>
                          Capacity days stay on this one allocation.
                        </small>
                        {row.possibleMatches && (
                          <small>Suggested: {row.possibleMatches}</small>
                        )}
                      </div>
                    ) : (
                      <span className="diagnostic-na">
                        No scoped child features
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <p className="muted">
          No diagnostics rows need review. Use Show all imported rows for an
          audit view.
        </p>
      )}
      {visibleDiagnostics.length > diagnosticRowLimit && (
        <p className="muted">
          Showing first {diagnosticRowLimit} diagnostics rows.
        </p>
      )}
    </div>
  ) : null;
  const kanbanPanel = (
    <div className="panel planning-kanban-panel">
      <div className="panel-top">
        <div>
          <h3>Planning Kanban</h3>
          <p className="muted">
            Shows the planning timeline for {quarter}.
          </p>
        </div>
        <div className="mini-stats">
          <span>{ownerFilter === "ALL" ? "All Owners" : ownerFilter}</span>
          <span>
            {planWorkspaceFilter === "ALL"
              ? "All Workspaces"
              : planWorkspaceFilter}
          </span>
          <span>
            {customSprints.length} custom sprint
            {customSprints.length === 1 ? "" : "s"}
          </span>
        </div>
      </div>
      <div className="board-scroll">
        <div className="board compact planning-board">
          {kanbanColumns.map((col) => (
            <div className="board-col compact" key={col.stage}>
              <div className="col-head">
                <div>
                  <b>{col.label}</b>
                  <small>{col.items.length} shown</small>
                </div>
                <span>{col.items.length}</span>
              </div>
              {col.items.length ? (
                col.items.map(
                  ({
                    feature,
                    finalStage,
                    latest,
                    latestStage,
                    milestones,
                    people,
                  }) => (
                    <div
                      className={`feature-card compact ${priorityClass(feature.user_count)}`}
                      key={feature.id}
                      onClick={() => openPlanFeature(feature)}
                    >
                      <div className="card-top">
                        <div className="card-title">{feature.feature_name}</div>
                        <div className="planning-card-actions">
                          {latestStage === "Requirement" && (
                            <>
                              <button
                                title="Move higher in backlog"
                                disabled={requirementFeatureIds[0] === feature.id}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  moveBacklogFeature(feature.id, -1);
                                }}
                              >
                                ↑
                              </button>
                              <button
                                title="Move lower in backlog"
                                disabled={requirementFeatureIds.at(-1) === feature.id}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  moveBacklogFeature(feature.id, 1);
                                }}
                              >
                                ↓
                              </button>
                            </>
                          )}
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              openPlanFeature(feature);
                            }}
                          >
                            Edit
                          </button>
                        </div>
                      </div>
                      <div className="card-workspace">{feature.workspace}</div>
                      <div className="card-meta">
                        <span>
                          Current:{" "}
                          {STATUS_LABEL[feature.status] || "Standalone"}
                        </span>
                        {latestStage === "Requirement" && (
                          <span>
                            Backlog #{requirementFeatureIds.indexOf(feature.id) + 1}
                          </span>
                        )}
                        <span>
                          {Number(feature.user_count || 0).toLocaleString()}{" "}
                          users / {priority(feature.user_count)}
                        </span>
                      </div>
                      <div className="planning-milestones">
                        {milestones.length ? (
                          milestones.map((m) => (
                            <span
                              className={m.complete ? "complete" : ""}
                              key={`${m.stage}-${m.sprint}`}
                              title={
                                m.sourceStage && m.sourceStage !== m.stage
                                  ? `Source stage: ${m.sourceStage}`
                                  : ""
                              }
                            >
                              {m.stage}: {m.sprint}
                              {m.sourceStage && m.sourceStage !== m.stage
                                ? ` (${m.sourceStage})`
                                : ""}
                              {m.complete ? " done" : ""}
                            </span>
                          ))
                        ) : (
                          <span>No sprint milestones yet</span>
                        )}
                      </div>
                      <div className="card-meta card-people">
                        <span>People: {people || "Not assigned"}</span>
                      </div>
                      <div className="card-meta">
                        <span>Latest: {latest}</span>
                        <span>Final stage: {finalStage}</span>
                      </div>
                    </div>
                  ),
                )
              ) : (
                <div className="empty">Nothing here yet.</div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
  const renderAllocationFeatureRow = (
    row,
    { nested = false, showWorkspace = true } = {},
  ) => (
    <tr key={row.key} className={`${nested ? "allocation-nested-feature-row" : ""}${completionSprintForRow(row) ? " allocation-fully-complete" : ""}`}>
      <td className="allocation-feature-cell">
        <div className={nested ? "allocation-nested-feature-name" : ""}>
          {featureForAllocationMatrixRow(row) ? (
            <button
              type="button"
              className="allocation-feature-link"
              onClick={() =>
                openPlanFeature(featureForAllocationMatrixRow(row))
              }
              onMouseEnter={(event) => showFeatureRowComments(event, row)}
              onMouseLeave={() => setCapacityTooltip(null)}
              onFocus={(event) => showFeatureRowComments(event, row)}
              onBlur={() => setCapacityTooltip(null)}
              title="Open feature planning — hover to view feature notes"
            >
              {row.item}
            </button>
          ) : (
            <b>{row.item}</b>
          )}
          {showWorkspace && <small>{row.workspace}</small>}
        </div>
        <small className="allocation-feature-summary">
          <span>
            {row.allocations.length} allocation
            {row.allocations.length === 1 ? "" : "s"} / {row.days} day
            {row.days === 1 ? "" : "s"}
          </span>
          {(() => {
            const feature = featureForAllocationMatrixRow(row);
            const userStoryId =
              feature?.parentUserStoryId ||
              row.allocations.find((allocation) => allocation.parentUserStoryId)
                ?.parentUserStoryId ||
              "";
            return userStoryId ? (
              <a
                className="user-story-id linked devops-user-story-link"
                href={`https://educationbi.visualstudio.com/Skilling%20for%20Recovery/_workitems/edit/${userStoryId}`}
                target="_blank"
                rel="noreferrer"
                title={`Open User Story ${userStoryId} in Azure DevOps`}
              >
                US: {userStoryId}
              </a>
            ) : (
              <span className="user-story-id missing">US: Not linked</span>
            );
          })()}
        </small>
        {row.needsMapping && (
          <span className="mapping-chip">Needs Mapping</span>
        )}
      </td>
      {matrixSprints.map((sprintId) => {
        const sprintAllocs = row.allocations.filter(
          (a) => (a.sprint || "Unscheduled") === sprintId,
        );
        const completedIn = completionSprintForRow(row);
        const finishedEarlier = !sprintAllocs.length && completedIn && sprintId > completedIn;
        return (
          <td
            className={`allocation-sprint-cell${finishedEarlier ? " allocation-post-completion" : ""}`}
            title={finishedEarlier ? "Final stage achieved — no further work planned" : undefined}
            key={`${row.key}-${sprintId}`}
          >
            {sprintAllocs.length ? (
              sprintAllocs.map((a) => (
                <button
                  type="button"
                  className={`allocation-chip ${a.isStageComplete ? "goal" : ""} ${a.achievementStatus === "achieved" ? (a.isStageComplete ? "goal-achieved" : "stretch-achieved") : ""} ${a.achievementStatus === "not_achieved" ? "not-achieved" : ""} ${allocationNeedsMapping(a) ? "needs-map" : ""} ${a.stageComment ? "has-comment" : ""}`}
                  key={a.id}
                  aria-label={
                    a.stageComment
                      ? `${a.owner || "Unassigned"}, ${a.stage}, ${Number(a.days || 0)} days. Comment: ${a.stageComment}`
                      : undefined
                  }
                  onMouseEnter={(event) => showCommentTooltip(event, a)}
                  onMouseLeave={() => setCapacityTooltip(null)}
                  onFocus={(event) => showCommentTooltip(event, a)}
                  onBlur={() => setCapacityTooltip(null)}
                  onClick={() =>
                    setEditingAllocation({
                      id: String(a.id).includes("::")
                        ? String(a.id).split("::")[0]
                        : a.id,
                    })
                  }
                >
                  <span>
                    {a.owner || "Unassigned"} / {a.stage} /{" "}
                    {Number(a.days || 0)}d
                  </span>
                  <small>
                    {a.achievementStatus === "achieved"
                      ? a.isStageComplete
                        ? "Goal achieved"
                        : "Stretch achieved"
                      : a.achievementStatus === "not_achieved"
                        ? "Not achieved"
                        : a.isStageComplete
                          ? "Goal"
                          : "Planned"}
                    {a.featureIds?.length > 1 ? " / shared allocation" : ""}
                  </small>
                  {a.stageComment && (
                    <small className="allocation-comment-indicator">
                      Comment
                    </small>
                  )}
                </button>
              ))
            ) : finishedEarlier ? null : (
              <span className="allocation-empty">-</span>
            )}
          </td>
        );
      })}
    </tr>
  );

  const renderAllocationMatrixEditor = () => (
    <div className="panel allocation-matrix-panel">
      <div className="panel-top allocation-panel-heading">
        <div>
          <div className="allocation-title-row">
            <h3>Planning Allocations</h3>
            <div
              className="allocation-view-toggle"
              role="group"
              aria-label="View planning allocations by"
            >
              <button
                type="button"
                className={allocationMatrixView === "feature" ? "active" : ""}
                onClick={() => setAllocationMatrixView("feature")}
              >
                Features
              </button>
              <button
                type="button"
                className={allocationMatrixView === "workspace" ? "active" : ""}
                onClick={() => setAllocationMatrixView("workspace")}
              >
                Workspaces
              </button>
            </div>
          </div>
          <p className="muted">
            Feature view shows individual work. Workspace view groups those
            features so you can see the full breakdown.
          </p>
        </div>
        <span className="pill-status neutral">
          {sprintWorkspaceCount} workspace
          {sprintWorkspaceCount === 1 ? "" : "s"} /{" "}
          {sprintGoalCount} goal{sprintGoalCount === 1 ? "" : "s"} /{" "}
          {filteredAllocations.length} allocation
          {filteredAllocations.length === 1 ? "" : "s"}
        </span>
      </div>
      <div className="allocation-filter-bar">
        <div className="allocation-filter-primary">
          <label className="linked-filter">
            Quarter
            <select value={quarter} onChange={(e) => setQuarter(e.target.value)}>
              {quarterOptions.map((q) => (
                <option key={q}>{q}</option>
              ))}
            </select>
          </label>
          <MultiSelectFilter
            label="Sprint"
            options={visibleSprintOptions}
            values={allocationSprintFilters}
            onChange={setAllocationSprintFilters}
            allLabel={`All ${quarter} sprints`}
          />
          <MultiSelectFilter
            label="Owner"
            options={ownerOptions}
            values={allocationOwnerFilters}
            onChange={setAllocationOwnerFilters}
            allLabel="All Owners"
          />
        </div>
        <div className="allocation-filter-secondary">
          <SearchableSingleFilter
            label="Workspace"
            options={availableWorkspaceFilters}
            value={planWorkspaceFilter}
            onChange={setPlanWorkspaceFilter}
            allLabel="All Workspaces"
          />
          <select
            value={stageFilter}
            onChange={(e) => setStageFilter(e.target.value)}
            aria-label="Filter planning allocations by stage"
          >
            <option value="ALL">All Stages</option>
            {availableStageFilters.map((stage) => (
              <option key={stage} value={stage}>
                {stage}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div
        className="allocation-matrix-wrap"
      >
        <div className="allocation-feature-scroll">
          <table className="allocation-matrix">
          <colgroup>
            <col className="allocation-feature-column" />
            {matrixSprints.map((s) => (
              <col className="allocation-sprint-column" key={s} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th>
                {allocationMatrixView === "workspace"
                  ? "Workspace / Feature"
                  : "Feature / Group"}
              </th>
              {matrixSprints.map((s) => {
                const dates = effectiveSprintDates.find(
                  (row) => row.sprint === normaliseSprintName(s),
                );
                const dateRange = dates?.startDate
                  ? `${fmtSprintDate(dates.startDate)} – ${fmtSprintDate(dates.endDate || dates.startDate)}`
                  : "Dates not set";
                return (
                  <th className="allocation-sprint-heading" key={s}>
                    <span>{s}</span>
                    <small>{dateRange}</small>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {allocationMatrixView === "workspace"
              ? workspaceMatrixRows.map((group) => (
                  <React.Fragment key={group.key}>
                    <tr className={`allocation-workspace-group-row${workspaceCompletionSprint(group) ? " allocation-fully-complete" : ""}`}>
                      <td>
                        <div
                          className="allocation-workspace-group-heading"
                          onMouseEnter={(event) => showWorkspaceFeatureNotes(event, group)}
                          onMouseLeave={() => setCapacityTooltip(null)}
                          onFocus={(event) => showWorkspaceFeatureNotes(event, group)}
                          onBlur={() => setCapacityTooltip(null)}
                          tabIndex={0}
                          aria-label={`Workspace ${group.workspace}. Hover or focus to read saved feature notes.`}
                        >
                          <div>
                            <strong>{group.workspace}</strong>
                            <small>
                              {group.featureCount} feature
                              {group.featureCount === 1 ? "" : "s"} ·{" "}
                              {group.goalCount} goal
                              {group.goalCount === 1 ? "" : "s"} ·{" "}
                              {group.days} day{group.days === 1 ? "" : "s"}
                            </small>
                          </div>
                          <span>
                            {group.allocations.length} allocation
                            {group.allocations.length === 1 ? "" : "s"}
                          </span>
                        </div>
                      </td>
                      {matrixSprints.map((sprintId) => {
                        const completedIn = workspaceCompletionSprint(group);
                        const finishedEarlier = completedIn && sprintId > completedIn;
                        return <td
                          key={`${group.key}-${sprintId}`}
                          className={finishedEarlier ? "allocation-post-completion" : "allocation-workspace-sprint"}
                          title={finishedEarlier ? "All workspace user stories finished — no further work planned" : undefined}
                        />;
                      })}
                    </tr>
                    {group.features.map((row) =>
                      renderAllocationFeatureRow(row, {
                        nested: true,
                        showWorkspace: false,
                      }),
                    )}
                  </React.Fragment>
                ))
              : allocationMatrixRows.map((row) =>
                  renderAllocationFeatureRow(row),
                )}
          </tbody>
          </table>
          {!(
            allocationMatrixView === "workspace"
              ? workspaceMatrixRows.length
              : allocationMatrixRows.length
          ) && (
            <p className="muted">No allocations match the current filters.</p>
          )}
        </div>
        {quarterCapacityOverview}
      </div>
    </div>
  );
  const quarterCapacityOverview = (
    <div className="quarter-capacity-panel quarter-capacity-inline">
      <div
        className="sprint-capacity-grid"
        style={{
          gridTemplateColumns: `14% repeat(${matrixSprints.length}, minmax(0, 1fr))`,
        }}
      >
        <div className="capacity-grid-spacer">
          <div className="capacity-legend" aria-label="Capacity colour legend">
            <span className="complete">Fully allocated</span>
            <span className="pending">Still to allocate</span>
            <span className="over">Over allocated</span>
          </div>
        </div>
          {matrixSprints.map((sprintId) => {
            const total = capacityOverviewTotals.find(
              (row) => row.sprint === sprintId,
            );
            return (
              <div
                className="sprint-capacity-card"
                key={sprintId}
                aria-label={`${sprintId} team capacity and allocation`}
              >
                <div className="sprint-capacity-row sprint-capacity-header">
                  <span>Name</span>
                  <span>Capacity</span>
                  <span>Allocation</span>
                </div>
                  {capacityOverviewRows.map((row) => {
                    const cell = row.sprints.find(
                      (item) => item.sprint === sprintId,
                    );
                    return (
                      <div className="sprint-capacity-row" key={row.owner}>
                        <span>{row.owner}</span>
                        <span
                          className={cell?.offDetails ? "capacity-hover-target" : ""}
                          tabIndex={cell?.offDetails ? 0 : undefined}
                          aria-label={
                            cell?.offDetails
                              ? `${row.owner}, ${sprintId}: ${cell.offDetails}`
                              : undefined
                          }
                          onMouseEnter={(event) =>
                            showCapacityTooltip(
                              event,
                              cell?.offDetails,
                              row.owner,
                              sprintId,
                            )
                          }
                          onMouseLeave={() => setCapacityTooltip(null)}
                          onFocus={(event) =>
                            showCapacityTooltip(
                              event,
                              cell?.offDetails,
                              row.owner,
                              sprintId,
                            )
                          }
                          onBlur={() => setCapacityTooltip(null)}
                        >
                          {cell?.available ?? "-"}
                        </span>
                        <span
                          className={`allocation-status ${cell?.tone || "unset"}`}
                          style={{
                            "--allocation-progress": `${
                              cell?.available > 0
                                ? Math.min(
                                    100,
                                    Math.max(
                                      0,
                                      (Number(cell.allocated || 0) /
                                        Number(cell.available)) *
                                        100,
                                    ),
                                  )
                                : 0
                            }%`,
                          }}
                          title={
                            cell?.available == null
                              ? "Capacity not set"
                              : `${cell.allocated} of ${cell.available} days allocated`
                          }
                        >
                          {cell?.available == null ? "-" : cell.allocated}
                        </span>
                      </div>
                    );
                  })}
                  <div className="sprint-capacity-row sprint-capacity-total">
                    <span>Total</span>
                    <span>{total?.available ?? 0}</span>
                    <span
                      className={`allocation-status ${
                        total?.allocated > total?.available
                          ? "over"
                          : total?.allocated === total?.available
                            ? "complete"
                            : "pending"
                      }`}
                      style={{
                        "--allocation-progress": `${
                          total?.available > 0
                            ? Math.min(
                                100,
                                Math.max(
                                  0,
                                  (Number(total?.allocated || 0) /
                                    Number(total.available)) *
                                    100,
                                ),
                              )
                            : 0
                        }%`,
                      }}
                    >
                      {total?.allocated ?? 0}
                    </span>
                  </div>
              </div>
            );
          })}
      </div>
    </div>
  );
  const allocationEditModal = editingAllocationRow && (
    <div className="modal">
      <div className="modal-card small">
        <div className="panel-top">
          <div>
            <h2>Edit allocation</h2>
            <small>
              {editingAllocationRow.sprint || "Unscheduled"} /{" "}
              {editingAllocationRow.planningGroup ||
                editingAllocationRow.featureName ||
                editingAllocationRow.workspaceName ||
                "Planning item"}
            </small>
          </div>
          <button onClick={() => setEditingAllocation(null)}>Close</button>
        </div>
        <div className="form-grid">
          <label className="full">
            Planning item
            <input
              value={
                editingAllocationRow.planningGroup ||
                editingAllocationRow.featureName ||
                editingAllocationRow.workspaceName ||
                ""
              }
              readOnly
            />
          </label>
          {isSplitPlanningGroup(
            editingAllocationRow.planningGroup ||
              editingAllocationRow.featureName,
          ) && (
            <label className="full">
              Child feature
              <select
                value={editingAllocationRow.featureId || ""}
                onChange={(e) =>
                  updateAllocationFeature(
                    editingAllocationRow.id,
                    e.target.value,
                  )
                }
              >
                <option value="">Select child feature</option>
                {isProdSupportGroup(
                  editingAllocationRow.planningGroup ||
                    editingAllocationRow.featureName,
                ) && (
                  <option value={CREATE_PROD_STORY_VALUE}>
                    + Create new Prod Support story
                  </option>
                )}
                {getChildFeatureOptions(
                  editingAllocationRow,
                  mappingFeatures,
                ).map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.feature_name}
                  </option>
                ))}
              </select>
              {editingAllocationRow.possibleMatches?.length > 0 && (
                <small>
                  Possible matches:{" "}
                  {editingAllocationRow.possibleMatches.join(" / ")}
                </small>
              )}
              {isProdSupportGroup(
                editingAllocationRow.planningGroup ||
                  editingAllocationRow.featureName,
              ) && (
                <div className="prod-story-create">
                  <input
                    placeholder="Story name"
                    value={prodStoryDraft.name}
                    onChange={(e) =>
                      setProdStoryDraft({
                        ...prodStoryDraft,
                        name: e.target.value,
                      })
                    }
                  />
                  <input
                    placeholder="DevOps ID"
                    value={prodStoryDraft.devOpsId}
                    onChange={(e) =>
                      setProdStoryDraft({
                        ...prodStoryDraft,
                        devOpsId: e.target.value,
                      })
                    }
                  />
                  <input
                    placeholder="Notes"
                    value={prodStoryDraft.notes}
                    onChange={(e) =>
                      setProdStoryDraft({
                        ...prodStoryDraft,
                        notes: e.target.value,
                      })
                    }
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const feature = createProdSupportStory();
                      if (feature)
                        linkAllocationToFeature(
                          editingAllocationRow.id,
                          feature,
                        );
                    }}
                  >
                    Create and link
                  </button>
                </div>
              )}
            </label>
          )}
          <label>
            Quarter
            <select
              value={quarterFromSprint(editingAllocationRow.sprint, quarter)}
              onChange={(e) =>
                updateAllocation(editingAllocationRow.id, {
                  sprint:
                    sprintOptions.find((s) => s.startsWith(e.target.value)) ||
                    "",
                })
              }
            >
              {quarterOptions.map((q) => (
                <option key={q}>{q}</option>
              ))}
            </select>
          </label>
          <label>
            Sprint
            <select
              value={editingAllocationRow.sprint || ""}
              onChange={(e) =>
                updateAllocation(editingAllocationRow.id, {
                  sprint: e.target.value,
                })
              }
            >
              {sprintOptions
                .filter((s) =>
                  s.startsWith(
                    quarterFromSprint(editingAllocationRow.sprint, quarter),
                  ),
                )
                .map((s) => (
                  <option key={s}>{s}</option>
                ))}
            </select>
          </label>
          <label>
            Owner
            <select
              value={editingAllocationRow.owner || ""}
              onChange={(e) =>
                updateAllocation(editingAllocationRow.id, {
                  owner: e.target.value,
                })
              }
            >
              {ownerOptions.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
            <small>
              {remainingFor(
                editingAllocationRow.owner,
                editingAllocationRow.sprint,
              ) == null
                ? "No capacity"
                : remainingFor(
                      editingAllocationRow.owner,
                      editingAllocationRow.sprint,
                    ) < 0
                  ? `Over capacity by ${Math.abs(remainingFor(editingAllocationRow.owner, editingAllocationRow.sprint))} days`
                  : `Remaining in ${editingAllocationRow.sprint}: ${remainingFor(editingAllocationRow.owner, editingAllocationRow.sprint)} days`}
            </small>
          </label>
          <label>
            Stage
            <select
              value={editingAllocationRow.stage}
              onChange={(e) =>
                updateAllocation(editingAllocationRow.id, {
                  stage: e.target.value,
                })
              }
            >
              {STAGE_OPTIONS.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label>
            Days
            <input
              type="number"
              min="0"
              value={editingAllocationRow.days}
              onChange={(e) =>
                updateAllocation(editingAllocationRow.id, {
                  days: Number(e.target.value || 0),
                })
              }
            />
          </label>
          {allocationFeatureIds(editingAllocationRow).length > 1 ? (
            <div className="full child-outcome-list">
              <b>Child feature outcomes</b>
              {allocationFeatureIds(editingAllocationRow).map((featureId) => {
                const feature = featureById.get(featureId);
                return (
                  <label key={featureId}>
                    {feature?.feature_name || featureId}
                    <select
                      value={
                        allocationFeatureComplete(
                          editingAllocationRow,
                          featureId,
                        )
                          ? "complete"
                          : "planned"
                      }
                      onChange={(e) =>
                        updateChildOutcome(
                          editingAllocationRow.id,
                          featureId,
                          e.target.value === "complete",
                        )
                      }
                    >
                      <option value="planned">Planned only</option>
                      <option value="complete">Expected complete</option>
                    </select>
                  </label>
                );
              })}
              <small>Capacity days stay on the shared source allocation.</small>
            </div>
          ) : (
            <label className="full">
              Stage outcome
              <select
                value={
                  allocationOutcomeComplete(editingAllocationRow)
                    ? "complete"
                    : "planned"
                }
                onChange={(e) =>
                  updateAllocationOutcome(
                    editingAllocationRow,
                    e.target.value === "complete",
                  )
                }
              >
                <option value="planned">Planned only</option>
                <option value="complete">Expected complete</option>
              </select>
            </label>
          )}
          <label className="full allocation-comment-field">
            Comment
            <textarea
              value={editingAllocationRow.stageComment || ""}
              placeholder="Add a comment for this task, e.g. Power App changes"
              onChange={(e) =>
                updateAllocation(editingAllocationRow.id, {
                  stageComment: e.target.value,
                })
              }
            />
            <small>
              Saved with this task and shown when you hover over it in Planning Allocations.
            </small>
          </label>
        </div>
        <div className="modal-actions">
          <button
            onClick={() => {
              deleteAllocation(editingAllocationRow.id);
              setEditingAllocation(null);
            }}
          >
            Delete
          </button>
          <button onClick={() => setEditingAllocation(null)}>Done</button>
        </div>
      </div>
    </div>
  );
  const originalSourceDays = Number(editingAllocationRow?.sourceDays ?? editingAllocationRow?.days ?? 0);
  const reconcileAllocationModal = editingAllocationRow && (
    <div className="modal"><div className="modal-card reconcile-modal">
      <div className="panel-top"><div><h2>Reconcile Allocation</h2><small>{editingAllocationRow.sprint || "Unscheduled"} / {allocationWorkspace(editingAllocationRow)}</small></div><button onClick={() => setEditingAllocation(null)}>Close</button></div>
      <div className="source-context">
        <div><b>Source row / cell</b><span>{editingAllocationRow.sourceRow || editingAllocationRow.stageCell || "Imported allocation"}</span></div>
        <div><b>Sprint</b><span>{editingAllocationRow.sprint || "Unscheduled"}</span></div>
        <div><b>Workspace / group</b><span>{allocationWorkspace(editingAllocationRow)}</span></div>
        <div><b>Original owner</b><span>{editingAllocationRow.originalOwner || editingAllocationRow.owner || "Unassigned"}</span></div>
        <div><b>Original stage</b><span>{editingAllocationRow.sourceStage || editingAllocationRow.stage || "-"}</span></div>
        <div><b>Original days</b><span>{originalSourceDays}d</span></div>
        <div className="source-comment">
          <b>Comment</b>
          <textarea
            value={editingAllocationRow.stageComment || ""}
            placeholder="Add a comment for this task, e.g. Power App changes"
            onChange={(e) =>
              updateAllocation(editingAllocationRow.id, {
                stageComment: e.target.value,
              })
            }
          />
          <small>
            This comment is saved with the task, shown on hover, and included in the DevOps Description export.
          </small>
        </div>
      </div>
      <div className={`reconcile-total ${reconciledDays === originalSourceDays ? "balanced" : "unbalanced"}`}>Planning lines total: {reconciledDays}d / original {originalSourceDays}d {reconciledDays === originalSourceDays ? "(reconciled)" : "(split total differs from source)"}</div>
      <div className="reconcile-table-wrap"><table className="compact-table reconcile-table">
        <thead><tr><th>Child Feature</th><th>Sprint</th><th>Owner</th><th>Stage</th><th>Days</th><th>Goal</th><th>Result</th><th>Delete</th></tr></thead>
        <tbody>{reconciliationLines.map(line => {
          const availability = availabilityForSprint(line.sprint);
          const selectedAvailability = availability.find(
            (row) => normalisePersonName(row.owner) === normalisePersonName(line.owner),
          );
          return <React.Fragment key={line.id}>
            <tr>
              <td><select value={line.featureId || ""} onChange={e => updateAllocationFeature(line.id, e.target.value)}><option value="">Select feature</option>{mappingFeatures.map(f => <option key={f.id} value={f.id}>{f.feature_name}</option>)}</select></td>
              <td><select value={line.sprint || ""} onChange={e => updateAllocation(line.id, { sprint: e.target.value })}>{matrixSprints.map(s => <option key={s}>{s}</option>)}</select></td>
              <td><select value={line.owner || ""} onChange={e => updateAllocation(line.id, { owner: e.target.value })}><option value="">Unassigned</option>{ownerOptions.map(o => <option key={o}>{o}</option>)}</select></td>
              <td><select value={line.stage || NEEDS_MAPPING_STAGE} onChange={e => updateAllocation(line.id, { stage: e.target.value })}>{STAGE_OPTIONS.map(s => <option key={s}>{s}</option>)}</select></td>
              <td><input type="number" min="0" value={Number(line.days || 0)} onChange={e => updateAllocation(line.id, { days: Number(e.target.value || 0), sharedVisibility: false })}/></td>
              <td><select value={allocationOutcomeComplete(line) ? "complete" : "planned"} onChange={e => updateAllocationOutcome(line, e.target.value === "complete")}><option value="planned">Planned</option><option value="complete">Goal</option></select></td>
              <td><select value={line.achievementStatus || "pending"} onChange={e => updateAllocation(line.id, { achievementStatus: e.target.value })}><option value="pending">Not confirmed</option><option value="achieved">Achieved</option><option value="not_achieved">Not achieved</option></select></td>
              <td><button onClick={() => deletePlanningLine(line.id)}>Delete</button></td>
            </tr>
            <tr className="reconcile-availability-row">
              <td colSpan="8">
                <div className="capacity-chip-section reconcile-capacity">
                  <div className="reconcile-capacity-heading">
                    <b>Team availability · {line.sprint || "Select a sprint"}</b>
                    {selectedAvailability && (
                      <span className={`selected-capacity ${selectedAvailability.tone}`}>
                        {selectedAvailability.owner}: {selectedAvailability.remaining == null
                          ? "capacity not set"
                          : `${selectedAvailability.remaining}d remaining after this allocation`}
                      </span>
                    )}
                  </div>
                  {availability.length ? (
                    <div className="capacity-chip-list reconcile-capacity-list">
                      {availability.map((row) => (
                        <button
                          type="button"
                          key={row.owner}
                          className={`capacity-chip ${row.tone}${normalisePersonName(row.owner) === normalisePersonName(line.owner) ? " selected" : ""}`}
                          onClick={() => updateAllocation(line.id, { owner: row.owner })}
                          title={`Assign ${row.owner} to this planning line`}
                        >
                          <b>{row.owner}</b>
                          <span>{row.remaining == null ? "not set" : `${row.remaining}d`}</span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <small>No team members are available for this sprint.</small>
                  )}
                  {selectedAvailability?.remaining < 0 && (
                    <p className="capacity-warning">
                      Warning: {selectedAvailability.owner} is over capacity by {Math.abs(selectedAvailability.remaining)} day(s) in {line.sprint}.
                    </p>
                  )}
                </div>
              </td>
            </tr>
          </React.Fragment>;
        })}</tbody>
      </table></div>
      <div className="modal-actions reconcile-actions"><button onClick={() => { deleteAllocationSource(allocationSourceId(editingAllocationRow)); setEditingAllocation(null); }}>Delete Source Allocation</button><button onClick={() => addReconcileLine(editingAllocationRow)}>Add Person / Split</button><button onClick={() => setEditingAllocation(null)}>Done</button></div>
    </div></div>
  );
  const planModal = selectedPlanFeature && (
    <div className="modal">
      <div className="modal-card">
        <div className="panel-top">
          <div>
            <h2>
              {selectedPlanFeature.parentUserStoryId ? (
                <a
                  className="devops-user-story-link"
                  href={`https://educationbi.visualstudio.com/Skilling%20for%20Recovery/_workitems/edit/${selectedPlanFeature.parentUserStoryId}`}
                  target="_blank"
                  rel="noreferrer"
                  title={`Open User Story ${selectedPlanFeature.parentUserStoryId} in Azure DevOps`}
                >
                  {selectedPlanFeature.feature_name}
                </a>
              ) : (
                selectedPlanFeature.feature_name
              )}
            </h2>
            <small>
              {selectedPlanFeature.workspace} / Current:{" "}
              {STATUS_LABEL[selectedPlanFeature.status] ||
                "Standalone planning item"}
            </small>
            <small>
              Planned Through: {entityThrough(selectedPlanFeature)} / Next
              recommended: {entityNext(selectedPlanFeature)}
            </small>
            <small>
              Final stage: {featureFinalStage(selectedPlanFeature)} /{" "}
              {priority(selectedPlanFeature.user_count)} /{" "}
              {Number(selectedPlanFeature.user_count || 0).toLocaleString()}{" "}
              users /{" "}
              <span className="standalone-us-editor">
                US:
                <input
                  inputMode="numeric"
                  aria-label="User Story ID"
                  value={selectedPlanFeature.parentUserStoryId || ""}
                  placeholder="Not linked"
                  onChange={(e) =>
                    updatePlanUserStoryId(selectedPlanFeature, e.target.value)
                  }
                />
              </span>
            </small>
          </div>
          <div className="feature-plan-actions">
            <button
              onClick={() => openPlanningItemEditor(selectedPlanFeature)}
            >
              Edit Feature
            </button>
            {!selectedPlanFeature.planningKey &&
              !selectedPlanFeature.isProdSupportStory && (
                <button
                  className="danger-button"
                  onClick={() => setFeaturePendingDelete(selectedPlanFeature)}
                >
                  Delete Feature
                </button>
              )}
            <button onClick={() => setSelectedPlanFeature(null)}>Close</button>
          </div>
        </div>
        <div className="final-stage-control">
          <label>
            Complete this item when
            <select
              value={featureFinalStage(selectedPlanFeature)}
              onChange={(e) =>
                updateFeatureFinalStage(selectedPlanFeature.id, e.target.value)
              }
            >
              {PLAN_STAGES.filter((stage) => stage !== "Requirement").map(
                (stage) => (
                  <option key={stage} value={stage}>
                    {stage}
                  </option>
                ),
              )}
            </select>
          </label>
          <small>
            When this stage is Expected complete, the card moves to Planning
            Complete. Board View items default to BA Sign-off; TSNSW Adult
            Community Education defaults to UAT.
          </small>
        </div>
        <h3>Existing planning allocations</h3>
        <table>
          <thead>
            <tr>
              <th>Sprint</th>
              <th>Stage</th>
              <th>Owner</th>
              <th>Days</th>
              <th>Outcome</th>
              <th>Availability</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {selectedAllocations.length ? (
              selectedAllocations.map((a) => (
                <tr key={a.id}>
                  <td>
                    <div className="allocation-sprint-edit">
                      <select
                        aria-label="Allocation quarter"
                        value={quarterFromSprint(a.sprint, quarter)}
                        onChange={(e) =>
                          updateAllocation(a.id, {
                            sprint:
                              sprintOptions.find((s) =>
                                s.startsWith(e.target.value),
                              ) || "",
                          })
                        }
                      >
                        {quarterOptions.map((q) => (
                          <option key={q}>{q}</option>
                        ))}
                      </select>
                      <select
                        aria-label="Allocation sprint"
                        value={a.sprint || ""}
                        onChange={(e) =>
                          updateAllocation(a.id, { sprint: e.target.value })
                        }
                      >
                        {sprintOptions
                          .filter((s) =>
                            s.startsWith(quarterFromSprint(a.sprint, quarter)),
                          )
                          .map((s) => (
                            <option key={s}>{s}</option>
                          ))}
                      </select>
                    </div>
                  </td>
                  <td>
                    <select
                      value={a.stage}
                      onChange={(e) =>
                        updateAllocation(a.id, { stage: e.target.value })
                      }
                    >
                      {STAGE_OPTIONS.map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <select
                      value={a.owner}
                      onChange={(e) =>
                        updateAllocation(a.id, { owner: e.target.value })
                      }
                    >
                      {ownerOptions.map((o) => (
                        <option key={o}>{o}</option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <input
                      type="number"
                      min="0"
                      value={a.days}
                      onChange={(e) =>
                        updateAllocation(a.id, {
                          days: Number(e.target.value || 0),
                        })
                      }
                    />
                  </td>
                  <td>
                    <select
                      value={
                        allocationOutcomeComplete(a) ? "complete" : "planned"
                      }
                      onChange={(e) =>
                        updateAllocationOutcome(
                          a,
                          e.target.value === "complete",
                        )
                      }
                    >
                      <option value="planned">Planned</option>
                      <option value="complete">Expected complete</option>
                    </select>
                  </td>
                  <td>
                    {remainingFor(a.owner, a.sprint) == null ? (
                      <small>No capacity set</small>
                    ) : remainingFor(a.owner, a.sprint) < 0 ? (
                      <small className="capacity-negative">
                        Over by {Math.abs(remainingFor(a.owner, a.sprint))}d
                      </small>
                    ) : (
                      <small>{remainingFor(a.owner, a.sprint)}d remaining</small>
                    )}
                  </td>
                  <td>
                    <button onClick={() => deleteAllocation(a.id)}>
                      Delete
                    </button>
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan="7">No planning allocations yet.</td>
              </tr>
            )}
          </tbody>
        </table>
        <>
            <h3>Add planning allocation</h3>
            <div className="form-grid">
              <label>
                Stage
                <select
                  value={quickPlan.stage}
                  onChange={(e) =>
                    setQuickPlan({ ...quickPlan, stage: e.target.value })
                  }
                >
                  {STAGE_OPTIONS.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              <label>
                Quarter
                <select
                  value={quarterFromSprint(quickPlan.sprint, quarter)}
                  onChange={(e) =>
                    setQuickPlan({
                      ...quickPlan,
                      sprint:
                        sprintOptions.find((s) =>
                          s.startsWith(e.target.value),
                        ) || "",
                    })
                  }
                >
                  {quarterOptions.map((q) => (
                    <option key={q}>{q}</option>
                  ))}
                </select>
              </label>
              <label>
                Sprint
                <select
                  value={quickPlan.sprint}
                  onChange={(e) =>
                    setQuickPlan({ ...quickPlan, sprint: e.target.value })
                  }
                >
                  {sprintOptions
                    .filter((s) =>
                      s.startsWith(
                        quarterFromSprint(quickPlan.sprint, quarter),
                      ),
                    )
                    .map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                </select>
              </label>
              <label>
                Owner
                <select
                  value={quickPlan.owner}
                  onChange={(e) =>
                    setQuickPlan({ ...quickPlan, owner: e.target.value })
                  }
                >
                  <option value="">Select another person</option>
                  {ownerOptions.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              </label>
              <label>
                Days
                <input
                  type="number"
                  min="0"
                  value={quickPlan.days}
                  onChange={(e) =>
                    setQuickPlan({ ...quickPlan, days: e.target.value })
                  }
                />
              </label>
              <label>
                Stage outcome
                <select
                  value={quickPlan.isStageComplete ? "complete" : "planned"}
                  onChange={(e) =>
                    setQuickPlan({
                      ...quickPlan,
                      isStageComplete: e.target.value === "complete",
                    })
                  }
                >
                  <option value="planned">Planned</option>
                  <option value="complete">Expected complete</option>
                </select>
              </label>
              <div className="capacity-chip-section">
                {quickPlan.owner && selectedRemaining != null && (
                  <p className={"selected-capacity " + selectedCapacityTone}>
                    {quickPlan.owner}: {selectedRemaining} day
                    {Math.abs(selectedRemaining) === 1 ? "" : "s"} remaining in{" "}
                    {quickPlan.sprint}
                  </p>
                )}
                <div className="quarter-availability-head">
                  <div>
                    <b>{quickPlanQuarter} availability</b>
                    <small>Open days by person. Click a cell to select that sprint and owner.</small>
                  </div>
                  <div className="capacity-legend compact">
                    <span className="pending">Capacity open</span>
                    <span className="complete">Fully allocated</span>
                    <span className="over">Over allocated</span>
                  </div>
                </div>
                <div className="quarter-availability-wrap">
                  <table className="quarter-availability-table">
                    <thead>
                      <tr>
                        <th>Person</th>
                        {quickPlanQuarterSprints.map((sprintId) => (
                          <th key={sprintId}>{sprintId}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {quarterAvailabilityRows.map((row) => (
                        <tr key={row.owner}>
                          <th>{row.owner}</th>
                          {row.sprints.map((cell) => (
                            <td key={cell.sprint}>
                              <button
                                type="button"
                                className={`quarter-availability-cell ${cell.tone} ${
                                  quickPlan.owner === row.owner &&
                                  quickPlan.sprint === cell.sprint
                                    ? "selected"
                                    : ""
                                }`}
                                onClick={() =>
                                  setQuickPlan({
                                    ...quickPlan,
                                    owner: row.owner,
                                    sprint: cell.sprint,
                                  })
                                }
                                title={`${row.owner}: ${
                                  cell.remaining == null
                                    ? "capacity not set"
                                    : `${cell.remaining} open day(s)`
                                } in ${cell.sprint}`}
                              >
                                {cell.remaining == null ? "-" : cell.remaining}
                              </button>
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {selectedRemaining != null &&
                  Number(quickPlan.days || 0) > selectedRemaining && (
                    <p className="capacity-warning">
                      Warning: this exceeds remaining capacity by{" "}
                      {Number(quickPlan.days || 0) - selectedRemaining} day(s).
                    </p>
                  )}
              </div>
            </div>
            <div className="modal-actions">
              <button onClick={() => setSelectedPlanFeature(null)}>
                Close
              </button>
              <button
                disabled={!quickPlan.owner || Number(quickPlan.days || 0) < 0}
                onClick={() => saveRecommendedAllocation(selectedPlanFeature)}
              >
                Add Allocation &amp; Keep Planning
              </button>
            </div>
          </>
      </div>
    </div>
  );
  const capacityTools = (
    <div className="capacity-tools">
      <div className="panel sprint-planner-panel compact-capacity-panel">
        <div className="panel-top compact-panel-top">
          <div>
            <h3>Sprint Planner</h3>
            <p className="muted">Capacity input for the selected sprint.</p>
          </div>
          <label>
            Capacity Quarter
            <select value={quarter} onChange={(e) => setQuarter(e.target.value)}>
              {quarterOptions.map((q) => (
                <option key={q}>{q}</option>
              ))}
            </select>
          </label>
          <label>
            Capacity Sprint
            <select value={sprint} onChange={(e) => setSprint(e.target.value)}>
              {visibleSprintOptions.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
        </div>
        <table className="compact-table capacity-table">
          <thead>
            <tr>
              <th>Owner</th>
              <th>Base</th>
              <th>Off</th>
              <th>Avail</th>
              <th>Plan</th>
              <th>Remain</th>
            </tr>
          </thead>
          <tbody>
            {capacityRows.map((r) => (
              <tr key={r.owner}>
                <td>{r.owner}</td>
                <td>
                  <input
                    type="number"
                    value={r.base ?? ""}
                    placeholder="-"
                    onChange={(e) => updateCapacity(r.owner, e.target.value)}
                  />
                </td>
                <td>{r.off || ""}</td>
                <td>{r.available == null ? "-" : r.available}</td>
                <td>{r.planned}</td>
                <td className={r.remaining < 0 ? "capacity-negative" : ""}>
                  {r.remaining == null ? "-" : r.remaining}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="panel days-off-panel">
        <div className="panel-top compact-panel-top">
          <div>
            <h3>Days Off / Capacity</h3>
            <p className="muted">Days off deduct from available capacity.</p>
          </div>
        </div>
        <div className="days-off-form">
          <label>
            Leave Sprint
            <select value={sprint} onChange={(e) => setSprint(e.target.value)}>
              {visibleSprintOptions.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label>
            Person
            <select
              value={dayOffForm.owner}
              onChange={(e) =>
                setDayOffForm({ ...dayOffForm, owner: e.target.value })
              }
            >
              <option value="">Select person</option>
              <option value={WHOLE_TEAM_VALUE}>Whole team</option>
              {ownerOptions.map((owner) => (
                <option key={owner} value={owner}>{owner}</option>
              ))}
            </select>
          </label>
          <label>
            Start Date
            <input
              type="date"
              value={dayOffForm.startDate}
              onChange={(e) =>
                setDayOffForm({
                  ...dayOffForm,
                  startDate: e.target.value,
                  endDate: dayOffForm.endDate || e.target.value,
                })
              }
            />
          </label>
          <label>
            End Date
            <input
              type="date"
              value={dayOffForm.endDate}
              onChange={(e) =>
                setDayOffForm({ ...dayOffForm, endDate: e.target.value })
              }
            />
          </label>
          <label>
            Note
            <input
              value={dayOffForm.note}
              onChange={(e) =>
                setDayOffForm({ ...dayOffForm, note: e.target.value })
              }
            />
          </label>
          <button onClick={addDayOff}>Add</button>
        </div>
        {dayOffWarning && <p className="capacity-warning">{dayOffWarning}</p>}
        <details className="sprint-date-setup">
          <summary>Sprint date setup</summary>
          <div className="sprint-date-grid">
            {effectiveSprintDates
              .filter((row) => row.sprint.startsWith(quarter))
              .map((row) => (
              <div key={row.sprint} className="sprint-date-row">
                <b>{row.sprint}</b>
                <input
                  type="date"
                  value={toDateInputValue(row.startDate)}
                  onChange={(e) =>
                    updateSprintDates(row.sprint, { startDate: e.target.value })
                  }
                />
                <input
                  type="date"
                  value={toDateInputValue(row.endDate)}
                  onChange={(e) =>
                    updateSprintDates(row.sprint, { endDate: e.target.value })
                  }
                />
              </div>
            ))}
          </div>
        </details>
        <table className="compact-table days-off-table">
          <thead>
            <tr>
              <th>Person</th>
              <th>Sprint</th>
              <th>Dates</th>
              <th>Days</th>
              <th>Note</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {visibleDaysOff.length ? (
              visibleDaysOff.map((row) => (
                <tr key={row.id}>
                  <td>{row.owner}</td>
                  <td>
                    <b>
                      {row.sprint ||
                        sprintForDateRange(
                          row.startDate,
                          row.endDate,
                          effectiveSprintDates,
                        ) ||
                        "-"}
                    </b>
                  </td>
                  <td>
                    {fmtDate(row.startDate)}
                    {row.endDate && row.endDate !== row.startDate
                      ? ` to ${fmtDate(row.endDate)}`
                      : ""}
                  </td>
                  <td>
                    {Number(
                      row.days ||
                        workingDaysBetween(row.startDate, row.endDate) ||
                        0,
                    )}
                  </td>
                  <td>{row.note || "-"}</td>
                  <td>
                    <button onClick={() => deleteDayOff(row)}>
                      {row.groupId ? "Remove team day" : "Remove"}
                    </button>
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan="6">No days off for this sprint.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
  return (
    <div className="dashboard">
      <div className="dash-head">
        <div>
          <div className="eyebrow">Delivery Plan</div>
          <h1>Stage-by-stage sprint planning</h1>
        </div>
        <div className="toolbar-left">
          <button
            onClick={() => document.getElementById("planning-xlsx").click()}
          >
            Import 26Q1 Planning Excel
          </button>
          <input
            id="planning-xlsx"
            type="file"
            accept=".xlsx,.xls"
            hidden
            onChange={importPlanningExcel}
          />
          <button onClick={exportPlanningData}>Export Planning Data</button>
          <button onClick={exportSprintPlanCsv}>
            Export DevOps CSV{devOpsExportSprint ? ` (${devOpsExportSprint})` : " (select 1 sprint)"}
          </button>
          <button
            onClick={() => document.getElementById("planning-json").click()}
          >
            Import Planning Data
          </button>
          <input
            id="planning-json"
            type="file"
            accept=".json,application/json"
            hidden
            onChange={importPlanningData}
          />
          <select
            aria-label="Planning quarter"
            value={quarter}
            onChange={(e) => setQuarter(e.target.value)}
          >
            {quarterOptions.map((q) => (
              <option key={q} value={q}>
                {q} Planning
              </option>
            ))}
          </select>
          <button onClick={() => setShowAddFeature(true)}>Add Feature</button>
          <select
            value={ownerFilter}
            onChange={(e) => setOwnerFilter(e.target.value)}
          >
            <option value="ALL">All Owners</option>
            {ownerOptions.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
          <SearchableSingleFilter
            label="Workspace"
            options={allFeatureWorkspaces}
            value={planWorkspaceFilter}
            onChange={setPlanWorkspaceFilter}
            allLabel="All Workspaces"
          />
        </div>
      </div>
      <div className="panel planning-controls">
        <div className="toolbar-left">
          <input
            value={newSprint}
            onChange={(e) => setNewSprint(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") addSprint();
            }}
            placeholder={`Add sprint, e.g. ${quarter}S1`}
          />
          <button onClick={addSprint}>Add Sprint</button>
        </div>
      </div>
      {importMessage && (
        <div className="panel import-message">{importMessage}</div>
      )}
      {warning && (
        <div className="panel import-message" role="status">
          {warning}
        </div>
      )}
      {importDiagnosticsPanel}
      {kanbanPanel}
      {renderAllocationMatrixEditor()}
      {capacityTools}
      {reconcileAllocationModal}
      {planModal}
      {capacityTooltip && (
        <div
          className="modern-capacity-tooltip"
          role="tooltip"
          style={{ left: capacityTooltip.left, top: capacityTooltip.top }}
        >
          <div className="modern-tooltip-heading">
            <b>{capacityTooltip.owner}</b>
            <span>{capacityTooltip.sprintId}</span>
          </div>
          <div className="modern-tooltip-list">
            {capacityTooltip.text.split("; ").map((entry, index) => (
              <div className="modern-tooltip-body" key={`${entry}-${index}`}>
                <span className="modern-tooltip-dot" />
                <span>{entry}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {editingPlanItem && (
        <div className="modal">
          <div className="modal-card small">
            <div className="panel-top">
              <div>
                <div className="eyebrow">Delivery Plan</div>
                <h2>Edit feature</h2>
              </div>
              <button onClick={() => setEditingPlanItem(null)}>Close</button>
            </div>
            <div className="form-grid">
              <label className="full">
                Feature name
                <input
                  value={editingPlanItem.feature_name || ""}
                  onChange={(e) =>
                    setEditingPlanItem({
                      ...editingPlanItem,
                      feature_name: e.target.value,
                    })
                  }
                />
              </label>
              <label className="full">
                Workspace
                <input
                  list="planning-edit-workspaces"
                  value={editingPlanItem.workspace || ""}
                  onChange={(e) =>
                    setEditingPlanItem({
                      ...editingPlanItem,
                      workspace: e.target.value,
                    })
                  }
                />
                <datalist id="planning-edit-workspaces">
                  {allFeatureWorkspaces.map((workspace) => (
                    <option key={workspace} value={workspace} />
                  ))}
                </datalist>
              </label>
              <label>
                User Story ID
                <input
                  inputMode="numeric"
                  value={editingPlanItem.parentUserStoryId || ""}
                  onChange={(e) =>
                    setEditingPlanItem({
                      ...editingPlanItem,
                      parentUserStoryId: e.target.value.replace(/\D/g, ""),
                    })
                  }
                />
              </label>
            </div>
            <div className="modal-actions">
              <button onClick={() => setEditingPlanItem(null)}>Cancel</button>
              <button onClick={savePlanningItemEdits}>Save</button>
            </div>
          </div>
        </div>
      )}
      {featurePendingDelete && (
        <div className="modal confirmation-modal">
          <div className="modal-card small">
            <div className="eyebrow">Confirm deletion</div>
            <h2>Delete this feature?</h2>
            <p>
              <b>{featurePendingDelete.feature_name}</b> and its planning
              allocations will be permanently removed from this tracker.
            </p>
            <p className="capacity-warning">
              This action cannot be undone. Cancel if you selected it by mistake.
            </p>
            <div className="modal-actions">
              <button onClick={() => setFeaturePendingDelete(null)}>Cancel</button>
              <button
                className="danger-button"
                onClick={() => {
                  onDeleteFeature(featurePendingDelete.id);
                  setFeaturePendingDelete(null);
                  setSelectedPlanFeature(null);
                }}
              >
                Yes, delete feature
              </button>
            </div>
          </div>
        </div>
      )}
      {showAddFeature && (
        <div className="modal">
          <div className="modal-card small">
            <div className="panel-top">
              <div>
                <div className="eyebrow">Delivery Plan</div>
                <h2>Add feature for planning</h2>
              </div>
              <button onClick={() => setShowAddFeature(false)}>Close</button>
            </div>
            <div className="form-grid">
              <label className="full">
                Feature name
                <input
                  autoFocus
                  value={featureDraft.feature_name}
                  onChange={(e) =>
                    setFeatureDraft({
                      ...featureDraft,
                      feature_name: e.target.value,
                    })
                  }
                />
              </label>
              <label>
                Workspace
                <input
                  list="planning-workspaces"
                  value={featureDraft.workspace}
                  onChange={(e) =>
                    setFeatureDraft({ ...featureDraft, workspace: e.target.value })
                  }
                />
                <datalist id="planning-workspaces">
                  {allFeatureWorkspaces.map((workspace) => (
                    <option key={workspace} value={workspace} />
                  ))}
                </datalist>
              </label>
              <label>
                Owner
                <input
                  list="capacity-owners"
                  value={featureDraft.owner}
                  onChange={(e) =>
                    setFeatureDraft({ ...featureDraft, owner: e.target.value })
                  }
                />
              </label>
              <label>
                User count
                <input
                  type="number"
                  min="0"
                  value={featureDraft.user_count}
                  onChange={(e) =>
                    setFeatureDraft({
                      ...featureDraft,
                      user_count: e.target.value,
                    })
                  }
                />
              </label>
              <label>
                Parent User Story ID
                <input
                  inputMode="numeric"
                  value={featureDraft.parentUserStoryId}
                  placeholder="e.g. 123456"
                  onChange={(e) =>
                    setFeatureDraft({
                      ...featureDraft,
                      parentUserStoryId: e.target.value.replace(/\D/g, ""),
                    })
                  }
                />
              </label>
              <label className="full">
                Notes
                <textarea
                  value={featureDraft.notes}
                  onChange={(e) =>
                    setFeatureDraft({ ...featureDraft, notes: e.target.value })
                  }
                />
              </label>
            </div>
            <div className="modal-actions">
              <button onClick={() => setShowAddFeature(false)}>Cancel</button>
              <button
                disabled={!featureDraft.feature_name.trim()}
                onClick={() => {
                  onAddFeature({
                    id: id(),
                    feature_name: featureDraft.feature_name.trim(),
                    workspace: featureDraft.workspace.trim() || "Unassigned",
                    owner: featureDraft.owner.trim(),
                    user_count: Number(featureDraft.user_count || 0),
                    status: "initial",
                    parentUserStoryId: featureDraft.parentUserStoryId.trim(),
                    notes: featureDraft.notes.trim(),
                  });
                  setFeatureDraft({
                    feature_name: "",
                    workspace: "",
                    owner: "",
                    user_count: "",
                    parentUserStoryId: "",
                    notes: "",
                  });
                  setShowAddFeature(false);
                }}
              >
                Add to plan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SprintReview({
  allocations,
  customSprints,
  features,
  prodSupportStories,
  sprintPlanningMeta,
  completedFeatureClosures,
  reportFeatures,
  getFinalStage,
}) {
  const reviewAllocationWorkspace = (allocation) =>
    normaliseWorkspaceName(
      allocation.planningGroup ||
        allocation.workspace ||
        allocation.workspaceName ||
        "Unknown",
    );
  const featureById = useMemo(
    () =>
      new Map(
        [...features, ...prodSupportStories.map(prodSupportStoryFeature)].map(
          (feature) => [feature.id, feature],
        ),
      ),
    [features, prodSupportStories],
  );

  const sprintOptions = useMemo(
    () =>
      Array.from(
        new Set(
          allocations
            .map((allocation) => normaliseSprintName(allocation.sprint))
            .filter(Boolean),
        ),
      ).sort(),
    [allocations],
  );
  const currentSprint = useMemo(() => {
    const today = TODAY.getTime();
    const datedSprint = Q2_SPRINT_DATES.find((row) => {
      const start = new Date(`${row.startDate}T00:00:00`).getTime();
      const end = new Date(`${row.endDate}T23:59:59`).getTime();
      return today >= start && today <= end;
    })?.sprint;
    return datedSprint && sprintOptions.includes(datedSprint)
      ? datedSprint
      : sprintOptions[sprintOptions.length-1] || "";
  }, [sprintOptions.join("|")]);
  const [sprint, setSprint] = useState("");
  // Reporting results are separate from the sprint whose commitments are shown.
  const [resultsSprint, setResultsSprint] = useState("");
  const [copyStatus, setCopyStatus] = useState("");

  useEffect(() => {
    if (!sprintOptions.length) {
      if (sprint) setSprint("");
      return;
    }
    if (!sprint || !sprintOptions.includes(sprint)) {
      setSprint(currentSprint);
    }
  }, [sprint, currentSprint, sprintOptions.join("|")]);

  const reviewQuarter=sprint.match(/^\d{2}Q[1-4]/)?.[0]||"26Q2";
  useEffect(() => {
    if (!sprint) return;
    const quarterSprints=sprintOptions.filter(s=>s.startsWith(reviewQuarter));
    if (resultsSprint && quarterSprints.includes(resultsSprint)) return;
    // Default to the most recent sprint with assessed committed goals.
    const assessed=[...quarterSprints].reverse().find(sp=>allocations.some(a=>
      normaliseSprintName(a.sprint)===sp &&
      a.isStageComplete &&
      (a.achievementStatus==="achieved"||a.achievementStatus==="not_achieved")
    ));
    const currentIndex=quarterSprints.indexOf(sprint);
    setResultsSprint(assessed||(currentIndex>0?quarterSprints[currentIndex-1]:quarterSprints[0]||sprint));
  }, [reviewQuarter,sprint,sprintOptions.join("|"),resultsSprint,allocations]);

  const reviewRows = useMemo(() => {
    if (!sprint) return [];

    return allocations
      .filter(
        (allocation) =>
          normaliseSprintName(allocation.sprint) === normaliseSprintName(sprint),
      )
      .map((allocation) => {
        const linkedId = allocationFeatureIds(allocation)[0] || "";
        const linkedFeature = linkedId ? featureById.get(linkedId) : null;
        const featureName =
          allocation.visibleFeatureName ||
          allocation.actualFeatureName ||
          allocation.featureName ||
          linkedFeature?.feature_name ||
          allocation.planningGroup ||
          allocation.workspaceName ||
          "Planning item";
        const workspace =
          normaliseWorkspaceName(
            allocation.planningGroup ||
              allocation.workspace ||
              linkedFeature?.workspace ||
              allocation.workspaceName ||
              "Unknown",
          );

        return {
          key: `${workspace}||${matchKey(featureName)}`,
          featureId: linkedId,
          featureName,
          workspace,
          owner: allocation.owner || "Unassigned",
          stage:
            normalisePlanStage(allocation.stage || allocation.sourceStage || "") ||
            allocation.stage ||
            allocation.sourceStage ||
            "Not set",
          isGoal: Boolean(allocation.isStageComplete),
        };
      });
  }, [allocations, featureById, sprint]);

  const workspaceRows = useMemo(() => {
    const groups = new Map();

    reviewRows.forEach((row) => {
      if (!groups.has(row.workspace)) {
        groups.set(row.workspace, {
          workspace: row.workspace,
          rows: [],
        });
      }
      groups.get(row.workspace).rows.push(row);
    });

    return Array.from(groups.values())
      .map((group) => {
        const displayRows = [];
        const seen = new Set();

        group.rows
          .sort(
            (a, b) =>
              stageSortIndex(a.stage) - stageSortIndex(b.stage) ||
              a.owner.localeCompare(b.owner) ||
              a.featureName.localeCompare(b.featureName),
          )
          .forEach((row) => {
            const dedupeKey = row.isGoal
              ? `goal||${row.key}||${row.owner}||${row.stage}`
              : `planned||${row.owner}||${row.stage}`;
            if (seen.has(dedupeKey)) return;
            seen.add(dedupeKey);
            displayRows.push(row);
          });

        return {
          workspace: group.workspace,
          rows: displayRows,
        };
      })
      .sort((a, b) => a.workspace.localeCompare(b.workspace));
  }, [reviewRows]);

  const numberedWorkspaceRows = useMemo(() => {
    const seenGoals = new Set();
    let nextGoalNumber = 1;

    return workspaceRows.map((group) => ({
      ...group,
      rows: group.rows.map((row) => {
        let goalNumber = null;
        if (row.isGoal && !seenGoals.has(row.key)) {
          seenGoals.add(row.key);
          goalNumber = nextGoalNumber;
          nextGoalNumber += 1;
        }
        return { ...row, goalNumber };
      }),
    }));
  }, [workspaceRows]);

  const goalCount = useMemo(
    () =>
      numberedWorkspaceRows.reduce(
        (count, group) =>
          count + group.rows.filter((row) => row.goalNumber !== null).length,
        0,
      ),
    [numberedWorkspaceRows],
  );

  function sprintReviewCopyContent() {
    const headers = ["Feature", "People", sprint || "Sprint"];
    const rows = [];
    numberedWorkspaceRows.forEach((group) => {
      group.rows.forEach((item, index) => {
        rows.push([
          index === 0 ? group.workspace : "",
          item.owner || "",
          item.stage || "",
        ]);
      });
    });

    const escapeHtml = (value) =>
      String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");

    const html =
      "<table><thead><tr>" +
      headers.map((header) => `<th>${escapeHtml(header)}</th>`).join("") +
      "</tr></thead><tbody>" +
      rows
        .map(
          (row) =>
            "<tr>" +
            row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("") +
            "</tr>",
        )
        .join("") +
      "</tbody></table>";

    const text = [
      headers.join("\t"),
      ...rows.map((row) => row.join("\t")),
    ].join("\n");

    return { html, text };
  }

  function legacyCopyText(text) {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand("copy");
    document.body.removeChild(textarea);
    if (!copied) throw new Error("Legacy clipboard copy failed.");
  }

  function downloadSprintReviewVector() {
    try {
      const table=document.querySelector(".sprint-review-compact-panel .sprint-review-compact-table");
      downloadSprintCommitmentsSvg(table,sprint);
      setCopyStatus("Vector SVG downloaded — insert into PowerPoint for sharp text");
      window.setTimeout(() => setCopyStatus(""), 3000);
    } catch (error) {
      console.error(error);
      setCopyStatus("Could not export vector image");
      window.setTimeout(() => setCopyStatus(""), 3000);
    }
  }

  async function copySprintReviewImage() {
    const source = document.querySelector(".sprint-review-compact-panel");
    if (!source) return;
    setCopyStatus("Copying…");

    try {
      if (navigator.clipboard?.write && typeof ClipboardItem !== "undefined") {
        try {
          const { default: html2canvas } = await import("html2canvas");
          const canvas = await html2canvas(source, {
            backgroundColor: "#ffffff",
            scale: 4,
            useCORS: true,
            logging: false,
          });
          const blob = await new Promise((resolve) =>
            canvas.toBlob(resolve, "image/png"),
          );
          if (blob) {
            await navigator.clipboard.write([
              new ClipboardItem({ "image/png": blob }),
            ]);
            setCopyStatus("Copied image");
            window.setTimeout(() => setCopyStatus(""), 1800);
            return;
          }
        } catch (imageError) {
          console.warn("Image clipboard copy failed; using table fallback.", imageError);
        }
      }

      const { html, text } = sprintReviewCopyContent();

      if (navigator.clipboard?.write && typeof ClipboardItem !== "undefined") {
        try {
          await navigator.clipboard.write([
            new ClipboardItem({
              "text/html": new Blob([html], { type: "text/html" }),
              "text/plain": new Blob([text], { type: "text/plain" }),
            }),
          ]);
          setCopyStatus("Copied table");
          window.setTimeout(() => setCopyStatus(""), 1800);
          return;
        } catch (richCopyError) {
          console.warn("Rich table copy failed; using text fallback.", richCopyError);
        }
      }

      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        legacyCopyText(text);
      }

      setCopyStatus("Copied table");
      window.setTimeout(() => setCopyStatus(""), 1800);
    } catch (error) {
      console.error(error);
      setCopyStatus("Could not copy");
      window.setTimeout(() => setCopyStatus(""), 2500);
    }
  }

  return (
    <div className="dashboard sprint-review-dashboard">
      <div className="sprint-review-capture">
        <div className="sprint-review-compact-head">
          <div>
            <div className="eyebrow">Sprint Review</div>
            <h2>Current sprint commitments</h2>
          </div>
          <div className="sprint-review-compact-actions">
            <span className="sprint-review-total">
              <b>{numberedWorkspaceRows.length}</b> workspaces · <b>{goalCount}</b> goals
            </span>
            <label data-html2canvas-ignore="true">
              Sprint
              <select value={sprint} onChange={(event) => setSprint(event.target.value)}>
                {sprintOptions.map((sprintId) => (
                  <option key={sprintId} value={sprintId}>
                    {sprintId}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="sprint-review-copy-button"
              onClick={copySprintReviewImage}
              title="Copy Sprint Review as image"
              aria-label="Copy Sprint Review as image"
              data-html2canvas-ignore="true"
            >
              <span aria-hidden="true">⧉</span>
            </button>
            <button
              type="button"
              className="sprint-review-svg-button"
              onClick={downloadSprintReviewVector}
              title="Download sharp vector image for PowerPoint"
              aria-label="Download current sprint commitments as SVG"
              data-html2canvas-ignore="true"
            >SVG</button>
            {copyStatus && (
              <small className="sprint-review-copy-status" data-html2canvas-ignore="true">
                {copyStatus}
              </small>
            )}
          </div>
        </div>

        <div className="panel sprint-review-workspace-panel sprint-review-compact-panel">
          <div className="sprint-review-table-wrap">
            <table className="compact-table sprint-review-workspace-table sprint-review-compact-table">
              <thead>
                <tr>
                  <th>Feature</th>
                  <th>People</th>
                  <th>{sprint || "Sprint"}</th>
                </tr>
              </thead>
              <tbody>
                {numberedWorkspaceRows.length ? (
                  numberedWorkspaceRows.flatMap((group) =>
                    group.rows.map((item, index) => (
                      <tr key={`${group.workspace}-${item.key}-${item.owner}-${item.stage}-${index}`}>
                        {index === 0 && (
                          <td
                            className="sprint-review-workspace-name"
                            rowSpan={group.rows.length}
                          >
                            <strong>{group.workspace}</strong>
                          </td>
                        )}
                        <td className="sprint-review-person-cell">
                          <span>{item.owner}</span>
                          {item.goalNumber !== null && (
                            <b
                              className="sprint-review-goal-number"
                              title={`Goal ${item.goalNumber}: ${item.featureName}`}
                            >
                              {item.goalNumber}
                            </b>
                          )}
                        </td>
                        <td
                          className={item.isGoal ? "sprint-review-stage-goal" : ""}
                          title={item.featureName}
                        >
                          {item.stage}
                        </td>
                      </tr>
                    )),
                  )
                ) : (
                  <tr>
                    <td colSpan="3">No planning allocations for this sprint.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      <SprintReviewSummary sprint={sprint} reviewRows={reviewRows} goalCount={goalCount} sprintPlanningMeta={sprintPlanningMeta}/>
      <DirectorSnapshot allocations={allocations} features={[...features, ...prodSupportStories.map(prodSupportStoryFeature)]} quarter={reviewQuarter} selectedSprint={resultsSprint} onSprintChange={setResultsSprint} sprintPlanningMeta={sprintPlanningMeta} completedFeatureClosures={completedFeatureClosures} reportFeatures={reportFeatures} getFinalStage={getFinalStage} />
    </div>
  );}

function App() {
  const [features, setFeatures] = useState([]);
  const [milestones, setMilestones] = useState({});
  const [allocations, setAllocations] = useState([]);
  const [capacities, setCapacities] = useState([]);
  const [daysOff, setDaysOff] = useState([]);
  const [sprintDates, setSprintDates] = useState([]);
  const [prodSupportStories, setProdSupportStories] = useState([]);
  const [finalStageByFeatureId, setFinalStageByFeatureId] = useState({});
  const [backlogOrder, setBacklogOrder] = useState([]);
  const [customSprints, setCustomSprints] = useState([]);
  const [sprintPlanningMeta, setSprintPlanningMeta] = useState({});
  const [sprintPlanningDisplay, setSprintPlanningDisplay] = useState({});
  const [completedFeatureClosures, setCompletedFeatureClosures] = useState({});
  const [completedFeatureComments, setCompletedFeatureComments] = useState({});
  const [mode, setMode] = useState("executive");
  const [theme, setTheme] = useState(
    () => localStorage.getItem("feature-tracker-theme") || "dark",
  );
  const [workspaceFilter, setWorkspaceFilter] = useState("ALL");
  const [ownerFilter, setOwnerFilter] = useState("ALL");
  const [selectedWorkspace, setSelectedWorkspace] = useState(null);
  const [migrationWorkspaceFilter, setMigrationWorkspaceFilter] = useState("ALL");
  const [selectedMigrationWorkspace, setSelectedMigrationWorkspace] = useState(null);
  const [editing, setEditing] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [legacyResultsBackfillVersion, setLegacyResultsBackfillVersion] = useState(LEGACY_RESULTS_BACKFILL_VERSION);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      if (saved?.features) {
        const normalisedFeatures = saved.features.map((feature) => ({ ...feature, workspace: normaliseWorkspaceName(feature.workspace) }));
        setFeatures(normalisedFeatures);
        setMilestones(
          buildWorkspaceMilestones(normalisedFeatures, saved.milestones || {}),
        );
        const savedAllocations = (saved.allocations || []).flatMap(expandSharedAllocation);
        const needsLegacyBackfill = (saved.legacyResultsBackfillVersion || 0) < LEGACY_RESULTS_BACKFILL_VERSION;
        setAllocations(needsLegacyBackfill ? backfillLegacyGoalResults(savedAllocations) : savedAllocations);
        setLegacyResultsBackfillVersion(LEGACY_RESULTS_BACKFILL_VERSION);
        setCapacities(saved.capacities || []);
        setDaysOff(saved.daysOff || []);
        setSprintDates(saved.sprintDates || []);
        setProdSupportStories(saved.prodSupportStories || []);
        setFinalStageByFeatureId(saved.finalStageByFeatureId || {});
        setBacklogOrder(saved.backlogOrder || []);
        setCustomSprints(saved.customSprints || []);
        setSprintPlanningMeta(saved.sprintPlanningMeta || {});
        setSprintPlanningDisplay(saved.sprintPlanningDisplay || {});
        setCompletedFeatureClosures(saved.completedFeatureClosures || {});
        setCompletedFeatureComments(saved.completedFeatureComments || {});
      }
    } catch {
    } finally {
      setLoaded(true);
    }
  }, []);
  useEffect(() => {
    if (!loaded) return;
    const handle = setTimeout(
      () =>
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({
            features,
            milestones,
            allocations,
            capacities,
            daysOff,
            sprintDates,
            prodSupportStories,
            finalStageByFeatureId,
            backlogOrder,
            customSprints,
            sprintPlanningMeta,
            sprintPlanningDisplay,
            completedFeatureClosures,
            completedFeatureComments,
            legacyResultsBackfillVersion,
          }),
        ),
      200,
    );
    return () => clearTimeout(handle);
  }, [
    features,
    milestones,
    allocations,
    capacities,
    daysOff,
    sprintDates,
    prodSupportStories,
    finalStageByFeatureId,
    backlogOrder,
    customSprints,
    sprintPlanningMeta,
    sprintPlanningDisplay,
    completedFeatureClosures,
    completedFeatureComments,
    legacyResultsBackfillVersion,
    loaded,
  ]);
  useEffect(() => {
    localStorage.setItem("feature-tracker-theme", theme);
  }, [theme]);
  const workspaces = useMemo(
    () => [
      "ALL",
      ...Array.from(
        new Set(features.map((f) => f.workspace).filter(Boolean)),
      ).sort(),
    ],
    [features],
  );
  const executiveFeatures = useMemo(
    () => [...features, ...prodSupportStories.map(prodSupportStoryFeature)],
    [features, prodSupportStories],
  );
  const executiveWorkspaces = useMemo(
    () => [
      "ALL",
      ...Array.from(
        new Set(executiveFeatures.map((f) => f.workspace).filter(Boolean)),
      ).sort(),
    ],
    [executiveFeatures],
  );
  const owners = useMemo(
    () => [
      "ALL",
      ...Array.from(
        new Set(features.flatMap((f) => splitOwners(f.owner))),
      ).sort(),
    ],
    [features],
  );
  function importFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const rows = parseCsv(String(reader.result || ""));
      const cleaned = rows
        .filter((r) => r.feature_name)
        .map((r) => {
          const feature = {
            id: id(),
            feature_name: r.feature_name,
            status: normaliseStatus(r.status),
            workspace: normaliseWorkspaceName(r.workspace || "Unknown"),
            owner: r.owner || "",
            user_count: Number(r.user_count || 0),
            parentUserStoryId:
              r.parent_user_story_id || r.parentUserStoryId || "",
            notes: r.notes || "",
            Build: r.Build || "",
            SIT: r.SIT || "",
            "UAT Internal": r["UAT Internal"] || "",
          };
          return feature;
        });
      setFeatures(cleaned);
      const inputMilestones = Object.fromEntries(
        rows
          .filter((r) => r.workspace)
          .map((r) => [
            String(r.workspace).trim(),
            {
              Build: r.Build || "",
              SIT: r.SIT || "",
              "UAT Internal": r["UAT Internal"] || "",
            },
          ]),
      );
      setMilestones(buildWorkspaceMilestones(cleaned, inputMilestones));
    };
    reader.readAsText(file);
    e.target.value = "";
  }
  function exportFile() {
    const headers = [
      "feature_name",
      "status",
      "workspace",
      "owner",
      "user_count",
      "parent_user_story_id",
      "notes",
      "Build",
      "SIT",
      "UAT Internal",
    ];
    const rows = features.map((f) => [
      f.feature_name,
      f.status,
      f.workspace,
      f.owner,
      f.user_count,
      f.parentUserStoryId || "",
      f.notes,
      milestones[f.workspace]?.Build || "",
      milestones[f.workspace]?.SIT || "",
      milestones[f.workspace]?.["UAT Internal"] || "",
    ]);
    const csv = [
      headers.join(","),
      ...rows.map((r) => r.map(csvEscape).join(",")),
    ].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "feature-tracker-export.csv";
    a.click();
    URL.revokeObjectURL(url);
  }
  function addFeature(f) {
    setFeatures((prev) => [f, ...prev]);
    setMilestones((prev) => buildWorkspaceMilestones([f, ...features], prev));
  }
  function saveFeature(f) {
    if (f?.isProdSupportStory) {
      setProdSupportStories((prev) =>
        prev.map((story) =>
          story.id === f.localStoryId
            ? {
                ...story,
                name: String(f.feature_name || "").replace(/^Prod Support\s*-\s*/i, ""),
                workspace: f.workspace || story.workspace || PROD_SUPPORT_GROUP,
                devOpsId: String(f.parentUserStoryId || ""),
                notes: f.notes || story.notes || "",
              }
            : story,
        ),
      );
      setAllocations((prev) =>
        prev.map((allocation) =>
          allocationHasFeature(allocation, f.id)
            ? {
                ...allocation,
                planningGroup: f.workspace || allocation.planningGroup,
                workspace: f.workspace || allocation.workspace,
                workspaceName: f.workspace || allocation.workspaceName,
                parentUserStoryId: String(f.parentUserStoryId || ""),
              }
            : allocation,
        ),
      );
    } else {
      setFeatures((prev) => prev.map((x) => (x.id === f.id ? f : x)));
      setAllocations((prev) =>
        prev.map((allocation) => {
          const linkedIds = allocationFeatureIds(allocation);
          if (linkedIds.length !== 1 || linkedIds[0] !== f.id) return allocation;
          return {
            ...allocation,
            planningGroup: f.workspace || allocation.planningGroup,
            workspace: f.workspace || allocation.workspace,
            workspaceName: f.workspace || allocation.workspaceName,
            parentUserStoryId:
              String(f.parentUserStoryId || "") ||
              allocation.parentUserStoryId ||
              "",
          };
        }),
      );
    }
    setEditing(null);
  }
  const migrationFeatures = features.filter(isMigrationFeature);
  const migrationWorkspaces = [
    "ALL",
    ...Array.from(
      new Set(migrationFeatures.map((feature) => feature.workspace).filter(Boolean)),
    ).sort(),
  ];
  function deleteFeature(featureId) {
    setFeatures((prev) => {
      const next = prev.filter((feature) => feature.id !== featureId);
      setMilestones((current) => buildWorkspaceMilestones(next, current));
      return next;
    });
    setAllocations((prev) =>
      prev.flatMap((allocation) => {
        if (!allocationHasFeature(allocation, featureId)) return [allocation];
        const remainingIds = allocationFeatureIds(allocation).filter(
          (id) => id !== featureId,
        );
        if (!remainingIds.length) return [];
        const childOutcomes = { ...(allocation.childOutcomes || {}) };
        delete childOutcomes[featureId];
        return [{
          ...allocation,
          featureId:
            allocation.featureId === featureId
              ? remainingIds[0] || ""
              : allocation.featureId,
          featureIds: Array.isArray(allocation.featureIds)
            ? allocation.featureIds.filter((id) => id !== featureId)
            : allocation.featureIds,
          matchedFeatureIds: Array.isArray(allocation.matchedFeatureIds)
            ? allocation.matchedFeatureIds.filter((id) => id !== featureId)
            : allocation.matchedFeatureIds,
          childOutcomes,
        }];
      }),
    );
    setFinalStageByFeatureId((prev) => {
      const next = { ...prev };
      delete next[featureId];
      return next;
    });
    setEditing((current) => (current?.id === featureId ? null : current));
  }
  return (
    <div className={`app ${theme}`}>
      <div className="toolbar">
        <div className="toolbar-left">
          <div className="product-identity" aria-label="Delivery Intelligence">
            <span className="product-logo" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <span className="product-name">
              <b>Delivery Intelligence</b>
              <small>Portfolio planning</small>
            </span>
          </div>
          <button onClick={() => document.getElementById("csv").click()}>
            Import
          </button>
          <button onClick={exportFile}>Export</button>
          <button
            className={mode === "executive" ? "active" : ""}
            onClick={() => setMode("executive")}
          >
            Executive Dashboard
          </button>
          <button
            className={mode === "overview" ? "active" : ""}
            onClick={() => setMode("overview")}
          >
            Overview Dashboard
          </button>
          <button
            className={mode === "migration" ? "active" : ""}
            onClick={() => setMode("migration")}
          >
            Migration Dashboard
          </button>
          <button
            className={mode === "board" ? "active" : ""}
            onClick={() => setMode("board")}
          >
            Board View
          </button>
          <button
            className={mode === "delivery" ? "active" : ""}
            onClick={() => setMode("delivery")}
          >
            Delivery Plan
          </button>
          <button
            className={mode === "sprintPlanning" ? "active" : ""}
            onClick={() => setMode("sprintPlanning")}
          >
            Sprint Planning
          </button>
          <button
            className={mode === "sprintReview" ? "active" : ""}
            onClick={() => setMode("sprintReview")}
          >
            Sprint Review
          </button>
          <button
            className="theme-toggle"
            title={
              theme === "dark" ? "Switch to light mode" : "Switch to dark mode"
            }
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          >
            <span className="theme-glyph">
              {theme === "dark" ? "\u263E" : "\u2600"}
            </span>
          </button>
          <input
            id="csv"
            type="file"
            accept=".csv"
            hidden
            onChange={importFile}
          />
        </div>
        <div className="mini-stats">
          <span>
            Total <b>{features.length}</b>
          </span>
          <span>
            Done <b>{features.filter((f) => f.status === "uat_done").length}</b>
          </span>
        </div>
      </div>
      {mode === "executive" && (
        <ExecutiveDashboard
          features={executiveFeatures}
          allocations={allocations}
          customSprints={customSprints}
          sprintDates={sprintDates}
          finalStageByFeatureId={finalStageByFeatureId}
          milestones={milestones}
          setMilestones={setMilestones}
          workspaces={executiveWorkspaces}
          workspaceFilter={workspaceFilter}
          setWorkspaceFilter={setWorkspaceFilter}
          selectedWorkspace={selectedWorkspace}
          setSelectedWorkspace={setSelectedWorkspace}
          onEditFeature={setEditing}
          backlogOrder={backlogOrder}
        />
      )}{" "}
      {mode === "overview" && (
        <OverviewDashboard
          features={features}
          milestones={milestones}
          workspaces={workspaces}
          workspaceFilter={workspaceFilter}
          setWorkspaceFilter={setWorkspaceFilter}
        />
      )}{" "}
      {mode === "migration" && (
        <ExecutiveDashboard
          features={migrationFeatures}
          allocations={allocations}
          customSprints={customSprints}
          sprintDates={sprintDates}
          finalStageByFeatureId={finalStageByFeatureId}
          milestones={milestones}
          setMilestones={setMilestones}
          workspaces={migrationWorkspaces}
          workspaceFilter={migrationWorkspaceFilter}
          setWorkspaceFilter={setMigrationWorkspaceFilter}
          selectedWorkspace={selectedMigrationWorkspace}
          setSelectedWorkspace={setSelectedMigrationWorkspace}
          onEditFeature={setEditing}
          eyebrow="Migration Dashboard"
          heading="Migration milestone roadmap"
          showQuarterPipeline={false}
          showMigrationStatus
        />
      )}{" "}
      {mode === "board" && (
        <BoardView
          features={migrationFeatures}
          setFeatures={setFeatures}
          workspaces={migrationWorkspaces}
          owners={owners}
          workspaceFilter={migrationWorkspaceFilter}
          setWorkspaceFilter={setMigrationWorkspaceFilter}
          ownerFilter={ownerFilter}
          setOwnerFilter={setOwnerFilter}
          onEdit={setEditing}
          onAdd={(feature) =>
            addFeature({ ...feature, migrationOverride: true })
          }
          allocations={allocations}
        />
      )}{" "}
      {mode === "delivery" && (
        <DeliveryPlan
          features={features}
          allocations={allocations}
          setAllocations={setAllocations}
          capacities={capacities}
          setCapacities={setCapacities}
          customSprints={customSprints}
          setCustomSprints={setCustomSprints}
          owners={owners}
          daysOff={daysOff}
          setDaysOff={setDaysOff}
          sprintDates={sprintDates}
          setSprintDates={setSprintDates}
          prodSupportStories={prodSupportStories}
          setProdSupportStories={setProdSupportStories}
          finalStageByFeatureId={finalStageByFeatureId}
          setFinalStageByFeatureId={setFinalStageByFeatureId}
          onAddFeature={addFeature}
          onEditFeature={setEditing}
          onUpdateFeature={saveFeature}
          onDeleteFeature={deleteFeature}
          backlogOrder={backlogOrder}
          setBacklogOrder={setBacklogOrder}
          sprintPlanningMeta={sprintPlanningMeta}
          setSprintPlanningMeta={setSprintPlanningMeta}
          sprintPlanningDisplay={sprintPlanningDisplay}
          setSprintPlanningDisplay={setSprintPlanningDisplay}
          completedFeatureClosures={completedFeatureClosures}
          setCompletedFeatureClosures={setCompletedFeatureClosures}
          completedFeatureComments={completedFeatureComments}
          setCompletedFeatureComments={setCompletedFeatureComments}
        />
      )}{" "}
      {mode === "sprintPlanning" && (
        <SprintPlanning
          allocations={allocations}
          setAllocations={setAllocations}
          customSprints={customSprints}
          sprintDates={sprintDates}
          features={executiveFeatures}
          getFinalStage={(feature) =>
            finalStageByFeatureId?.[feature.id]
              ? normaliseFinalStage(finalStageByFeatureId[feature.id])
              : defaultFinalStageForFeature(feature)
          }
          sprintPlanningMeta={sprintPlanningMeta}
          setSprintPlanningMeta={setSprintPlanningMeta}
          sprintPlanningDisplay={sprintPlanningDisplay}
          setSprintPlanningDisplay={setSprintPlanningDisplay}
          completedFeatureClosures={completedFeatureClosures}
          setCompletedFeatureClosures={setCompletedFeatureClosures}
          completedFeatureComments={completedFeatureComments}
          setCompletedFeatureComments={setCompletedFeatureComments}
        />
      )}{" "}
      {mode === "sprintReview" && (
        <SprintReview
          allocations={allocations}
          customSprints={customSprints}
          features={features}
          prodSupportStories={prodSupportStories}
          sprintPlanningMeta={sprintPlanningMeta}
          completedFeatureClosures={completedFeatureClosures}
          reportFeatures={executiveFeatures}
          getFinalStage={(feature) => finalStageByFeatureId?.[feature.id] ? normaliseFinalStage(finalStageByFeatureId[feature.id]) : defaultFinalStageForFeature(feature)}
        />
      )}
      <FeatureModal
        feature={editing}
        workspaces={workspaces}
        owners={owners}
        onClose={() => setEditing(null)}
        onSave={saveFeature}
      />
    </div>
  );
}

createRoot(document.getElementById("root")).render(<App />);
