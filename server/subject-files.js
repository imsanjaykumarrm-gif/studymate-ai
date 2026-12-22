export const MAX_COMBINED_CHARS = 80000;
export const MAX_NOTES_PER_SUBJECT = 20;

export const NO_FILES_MESSAGE =
  "Please upload at least one PDF (Syllabus, Notes, or Textbook) before generating study material.";

export const ALREADY_GENERATED_MESSAGE =
  "Everything is already generated. Upload a new PDF to generate more study material.";

export const SHORT_CONTENT_MESSAGE =
  "This file only has a small amount of text (for example, just headings like \"Unit 1, Unit 2\"). Please also upload your Notes or a Textbook PDF so I can generate detailed study material.";

const CATEGORY_ORDER = { syllabus: 0, notes: 1, textbook: 2 };
const CATEGORY_LABEL = {
  syllabus: "SYLLABUS",
  notes: "NOTES",
  textbook: "TEXTBOOK",
};

/**
 * Remove common syllabus heading boilerplate so we can detect files that only
 * contain short outlines like "Unit 1, Unit 2, Module 3...".
 */
function stripHeadingBoilerplate(text) {
  return String(text ?? "")
    .replace(/\b(?:unit|module|chapter|section|part|topic|lecture|week|hour|hours|hrs|credit|credits|semester|sem|course|subject|syllabus|objectives?|outcomes?|references?|text\s*books?|total|marks?|internal|external|exam|code|l-t-p|ltp|co\d+|po\d+)\b/gi, " ")
    .replace(/\b[ivxlcdm]+\b/gi, " ")
    .replace(/[^a-zA-Z]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Detect when the only uploaded file contains very little readable content
 * (e.g. only unit headings).
 */
export function isSingleFileTooShort(text) {
  const cleaned = String(text ?? "").replace(/\s+/g, " ").trim();
  if (!cleaned) return true;

  const words = cleaned.split(/\s+/).filter(Boolean);
  if (cleaned.length < 250 || words.length < 40) {
    return true;
  }

  const meaningful = stripHeadingBoilerplate(cleaned);
  const meaningfulWords = meaningful.split(/\s+/).filter((w) => w.length >= 2);
  if (meaningful.length < 120 || meaningfulWords.length < 20) {
    return true;
  }

  return false;
}

/**
 * Combine multiple uploaded sources (syllabus, notes, textbook) into one
 * labeled text string within MAX_COMBINED_CHARS, ensuring every file is
 * represented fairly even when combined text is very large.
 */
export function combineSubjectSources(sources, maxTotalChars = MAX_COMBINED_CHARS) {
  const ordered = (Array.isArray(sources) ? sources : [])
    .filter((s) => s && typeof s.text === "string" && s.text.trim().length > 0)
    .sort((a, b) => (CATEGORY_ORDER[a.category] ?? 9) - (CATEGORY_ORDER[b.category] ?? 9));

  if (ordered.length === 0) {
    return { combinedText: "", fileCount: 0, totalChars: 0, truncated: false };
  }

  const separator = "\n\n";
  const entries = ordered.map((src) => {
    const label = CATEGORY_LABEL[src.category] ?? "MATERIAL";
    const safeName = String(src.fileName || "document.pdf").replace(/[\r\n]+/g, " ").trim();
    const header = `=== ${label}: ${safeName} ===\n`;
    const body = src.text.trim();
    return { header, body, fullLength: header.length + body.length };
  });

  const separatorOverhead = separator.length * Math.max(0, entries.length - 1);
  const rawTotal = entries.reduce((sum, e) => sum + e.fullLength, 0) + separatorOverhead;

  if (rawTotal <= maxTotalChars) {
    const combinedText = entries.map((e) => `${e.header}${e.body}`).join(separator);
    return {
      combinedText,
      fileCount: entries.length,
      totalChars: rawTotal,
      truncated: false,
    };
  }

  // Fair water-filling budget allocation so shorter files (like a syllabus)
  // are kept intact while larger files (notes/textbook) share the remaining room.
  const headersOverhead =
    entries.reduce((sum, e) => sum + e.header.length, 0) + separatorOverhead;
  const bodyBudget = Math.max(entries.length * 100, maxTotalChars - headersOverhead);
  const allocations = new Array(entries.length).fill(0);
  const remainingIndices = new Set(entries.map((_, idx) => idx));
  let remainingBudget = bodyBudget;

  while (remainingIndices.size > 0) {
    const share = Math.floor(remainingBudget / remainingIndices.size);
    let assignedSmall = false;

    for (const idx of Array.from(remainingIndices)) {
      if (entries[idx].body.length <= share) {
        allocations[idx] = entries[idx].body.length;
        remainingBudget -= entries[idx].body.length;
        remainingIndices.delete(idx);
        assignedSmall = true;
      }
    }

    if (!assignedSmall) {
      for (const idx of remainingIndices) {
        allocations[idx] = Math.max(0, share);
      }
      break;
    }
  }

  const combinedText = entries
    .map((e, idx) => {
      const limit = allocations[idx];
      const snippet =
        e.body.length <= limit
          ? e.body
          : `${e.body.slice(0, Math.max(0, limit)).trim()}`;
      return `${e.header}${snippet}`;
    })
    .join(separator)
    .slice(0, maxTotalChars)
    .trim();

  return {
    combinedText,
    fileCount: entries.length,
    totalChars: rawTotal,
    truncated: true,
  };
}
