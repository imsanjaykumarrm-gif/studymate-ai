export const DEFAULT_CHUNK_SIZE = 12000;
export const PRIORITY_ORDER = { High: 0, Medium: 1, Low: 2 };

export function normalizePriority(value) {
  const v = String(value ?? "").trim().toLowerCase();
  if (v === "high") return "High";
  if (v === "low") return "Low";
  return "Medium";
}

/**
 * Split long text into chunks of roughly `chunkSize` characters,
 * preferring paragraph, line, sentence, or word boundaries.
 */
export function splitTextIntoChunks(text, chunkSize = DEFAULT_CHUNK_SIZE) {
  const cleaned = String(text ?? "").trim();
  if (!cleaned) return [];
  if (chunkSize <= 0 || cleaned.length <= chunkSize) return [cleaned];

  const chunks = [];
  let start = 0;

  while (start < cleaned.length) {
    const remaining = cleaned.length - start;
    if (remaining <= chunkSize) {
      const tail = cleaned.slice(start).trim();
      if (tail) chunks.push(tail);
      break;
    }

    const hardEnd = start + chunkSize;
    const minBreak = start + Math.floor(chunkSize * 0.5);
    const windowText = cleaned.slice(start, hardEnd);

    let splitAt = -1;

    // 1. Prefer paragraph break
    const paraBreak = windowText.lastIndexOf("\n\n");
    if (start + paraBreak >= minBreak && paraBreak !== -1) {
      splitAt = start + paraBreak + 2;
    }

    // 2. Prefer single newline
    if (splitAt === -1) {
      const lineBreak = windowText.lastIndexOf("\n");
      if (start + lineBreak >= minBreak && lineBreak !== -1) {
        splitAt = start + lineBreak + 1;
      }
    }

    // 3. Prefer sentence ending
    if (splitAt === -1) {
      const sentenceMatches = [
        windowText.lastIndexOf(". "),
        windowText.lastIndexOf("? "),
        windowText.lastIndexOf("! "),
      ];
      const bestSentence = Math.max(...sentenceMatches);
      if (start + bestSentence >= minBreak && bestSentence !== -1) {
        splitAt = start + bestSentence + 2;
      }
    }

    // 4. Prefer word boundary
    if (splitAt === -1) {
      const spaceBreak = windowText.lastIndexOf(" ");
      if (start + spaceBreak >= minBreak && spaceBreak !== -1) {
        splitAt = start + spaceBreak + 1;
      }
    }

    // 5. Fallback hard cut
    if (splitAt === -1 || splitAt <= start) {
      splitAt = hardEnd;
    }

    const piece = cleaned.slice(start, splitAt).trim();
    if (piece) chunks.push(piece);
    start = splitAt;
  }

  return chunks;
}

export function normalizeKey(text) {
  const raw = String(text ?? "").toLowerCase().trim();
  const stripped = raw.replace(
    /^\s*(?:unit|module|chapter|section|part|topic)\s*\d+\s*[:.\-–—]?\s*/i,
    "",
  );
  const base = stripped.replace(/[^a-z0-9]+/g, " ").trim();
  if (base.length >= 3) return base;
  return raw.replace(/[^a-z0-9]+/g, " ").trim();
}

function mergePoints(existingPoints = [], incomingPoints = [], maxPoints = 6) {
  const seen = new Set();
  const merged = [];

  for (const point of [...existingPoints, ...incomingPoints]) {
    const cleaned = String(point ?? "").trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    merged.push(cleaned);
    if (merged.length >= maxPoints) break;
  }

  return merged;
}

function pickHigherPriority(a, b) {
  return PRIORITY_ORDER[a] <= PRIORITY_ORDER[b] ? a : b;
}

function pickRicherText(current, incoming, fallback) {
  const cur = String(current ?? "").trim();
  const inc = String(incoming ?? "").trim();
  if (!cur) return inc || fallback;
  if (!inc) return cur;
  return inc.length > cur.length ? inc : cur;
}

/**
 * Round-robin selection across chunk arrays so merged results cover the full syllabus.
 */
export function selectBalancedAcrossChunks(chunkArrays, maxCount, getKey) {
  const seen = new Set();
  const selected = [];
  const cursors = chunkArrays.map(() => 0);

  while (selected.length < maxCount) {
    let progressed = false;

    for (let cIdx = 0; cIdx < chunkArrays.length; cIdx += 1) {
      const list = chunkArrays[cIdx];
      while (cursors[cIdx] < list.length) {
        const item = list[cursors[cIdx]];
        cursors[cIdx] += 1;
        const key = getKey(item);
        if (key && seen.has(key)) {
          continue;
        }
        if (key) seen.add(key);
        selected.push(item);
        progressed = true;
        break;
      }

      if (selected.length >= maxCount) break;
    }

    if (!progressed) break;
  }

  return selected;
}

/**
 * Merge analyzed results from one or more syllabus chunks into a single
 * deduplicated, priority-ordered set of topics, studyGuide, and expectedQuestions
 * with guaranteed unique IDs.
 */
export function mergeAnalysisResults(
  chunkResults,
  { subject = "Subject", maxTopics = 30, maxQuestions = 30 } = {},
) {
  const topicMap = new Map();
  const chunkTopicRefMap = new Map();
  const guideByTopicKey = new Map();
  const questionChunks = [];

  for (let cIdx = 0; cIdx < chunkResults.length; cIdx += 1) {
    const raw = chunkResults[cIdx] ?? {};
    const rawTopics = Array.isArray(raw.topics) ? raw.topics : [];

    for (let tIdx = 0; tIdx < rawTopics.length; tIdx += 1) {
      const item = rawTopics[tIdx];
      if (!item || typeof item.title !== "string" || !item.title.trim()) continue;

      const title = item.title.trim().slice(0, 180);
      const key = normalizeKey(title);
      if (!key) continue;

      const priority = normalizePriority(item.priority);
      const reason =
        typeof item.reason === "string" && item.reason.trim() ? item.reason.trim() : "";
      const summary =
        typeof item.summary === "string" && item.summary.trim() ? item.summary.trim() : "";
      const points = Array.isArray(item.points)
        ? item.points.map((p) => String(p ?? "").trim()).filter(Boolean)
        : [];

      const rawId = typeof item.id === "string" && item.id.trim() ? item.id.trim() : `topic-${tIdx + 1}`;
      chunkTopicRefMap.set(`${cIdx}::${rawId}`, key);

      const existing = topicMap.get(key);
      if (!existing) {
        topicMap.set(key, {
          key,
          title,
          priority,
          reason: reason || "Key concept highlighted in the syllabus.",
          summary: summary || "Review the core concepts and definitions for this topic.",
          points: mergePoints([], points, 6),
          mastery: 0,
        });
      } else {
        existing.priority = pickHigherPriority(existing.priority, priority);
        existing.reason = pickRicherText(existing.reason, reason, existing.reason);
        existing.summary = pickRicherText(existing.summary, summary, existing.summary);
        existing.points = mergePoints(existing.points, points, 6);
      }
    }

    const rawGuide = Array.isArray(raw.studyGuide) ? raw.studyGuide : [];
    for (const item of rawGuide) {
      if (!item || typeof item.title !== "string" || !item.title.trim()) continue;
      const rawTopicId =
        typeof item.topicId === "string" && item.topicId.trim()
          ? item.topicId.trim()
          : typeof item.id === "string" && item.id.trim()
            ? item.id.trim()
            : "";

      const refKey = rawTopicId ? chunkTopicRefMap.get(`${cIdx}::${rawTopicId}`) : undefined;
      const titleKey = normalizeKey(item.title);
      const key = refKey || (topicMap.has(titleKey) ? titleKey : "");
      if (!key) continue;

      const entry = {
        reason: typeof item.reason === "string" && item.reason.trim() ? item.reason.trim() : "",
        summary: typeof item.summary === "string" && item.summary.trim() ? item.summary.trim() : "",
        points: Array.isArray(item.points)
          ? item.points.map((p) => String(p ?? "").trim()).filter(Boolean)
          : [],
        estimatedTime:
          typeof item.estimatedTime === "string" && item.estimatedTime.trim()
            ? item.estimatedTime.trim()
            : "",
        tips: typeof item.tips === "string" && item.tips.trim() ? item.tips.trim() : "",
      };

      const prevGuide = guideByTopicKey.get(key);
      if (!prevGuide) {
        guideByTopicKey.set(key, entry);
      } else {
        prevGuide.reason = pickRicherText(prevGuide.reason, entry.reason, "");
        prevGuide.summary = pickRicherText(prevGuide.summary, entry.summary, "");
        prevGuide.points = mergePoints(prevGuide.points, entry.points, 6);
        prevGuide.estimatedTime = prevGuide.estimatedTime || entry.estimatedTime;
        prevGuide.tips = pickRicherText(prevGuide.tips, entry.tips, "");
      }
    }

    const allowedTypes = new Set(["Long Answer", "Short Answer", "Problem"]);
    const rawQuestions = Array.isArray(raw.expectedQuestions) ? raw.expectedQuestions : [];
    const cleanedQuestions = rawQuestions
      .filter((q) => q && typeof q.question === "string" && q.question.trim())
      .map((q) => {
        const rawTopicTitle =
          typeof q.topicTitle === "string" && q.topicTitle.trim() ? q.topicTitle.trim() : "";
        const matchedTopic = rawTopicTitle ? topicMap.get(normalizeKey(rawTopicTitle)) : undefined;
        return {
          question: q.question.trim(),
          topicTitle: matchedTopic?.title || rawTopicTitle || subject,
          priority: normalizePriority(q.priority),
          marks:
            Number.isFinite(Number(q.marks)) && Number(q.marks) > 0 && Number(q.marks) <= 100
              ? Math.round(Number(q.marks))
              : 10,
          type: allowedTypes.has(q.type) ? q.type : "Long Answer",
        };
      });

    questionChunks.push(cleanedQuestions);
  }

  // Sort unique topics strictly High -> Medium -> Low, cap, and assign unique topic IDs
  const sortedTopicEntries = Array.from(topicMap.values())
    .sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority])
    .slice(0, maxTopics);

  const topics = sortedTopicEntries.map((entry, idx) => ({
    id: `topic-${idx + 1}`,
    title: entry.title,
    priority: entry.priority,
    reason: entry.reason,
    summary: entry.summary,
    points: entry.points,
    mastery: 0,
  }));

  // Build aligned study guide ordered strictly High -> Medium -> Low
  const studyGuide = sortedTopicEntries.map((entry, idx) => {
    const g = guideByTopicKey.get(entry.key);
    return {
      topicId: topics[idx].id,
      order: idx + 1,
      title: entry.title,
      priority: entry.priority,
      reason: g?.reason || entry.reason || "Important area from your syllabus.",
      summary: g?.summary || entry.summary || "Focus on core concepts, definitions, and examples.",
      points: mergePoints(entry.points, g?.points ?? [], 6),
      estimatedTime: g?.estimatedTime || "45 mins",
      tips: g?.tips || "Practice writing key points clearly and concisely.",
    };
  });

  // Deduplicate expected questions, keep balanced coverage across chunks, sort High -> Medium -> Low
  const balancedQuestions = selectBalancedAcrossChunks(
    questionChunks,
    maxQuestions,
    (q) => normalizeKey(q.question),
  );

  const expectedQuestions = balancedQuestions
    .sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority])
    .map((q, idx) => ({
      id: `eq-${idx + 1}`,
      question: q.question,
      topicTitle: q.topicTitle || topics[0]?.title || subject,
      priority: q.priority,
      marks: q.marks,
      type: q.type,
    }));

  return { topics, studyGuide, expectedQuestions };
}

/**
 * Merge quiz questions generated from one or more syllabus chunks.
 */
export function mergeQuizResults(chunkQuestionLists, { count = 6, topics = [], subject = "Subject" } = {}) {
  const sanitizedChunks = chunkQuestionLists.map((rawList) =>
    (Array.isArray(rawList) ? rawList : [])
      .filter(
        (q) =>
          q &&
          typeof q.question === "string" &&
          q.question.trim() &&
          Array.isArray(q.options) &&
          q.options.length >= 4,
      )
      .map((q, idx) => {
        const options = q.options.slice(0, 4).map((opt) => String(opt ?? "").trim());
        const answerNum = Number(q.answer);
        const answer = Number.isInteger(answerNum) && answerNum >= 0 && answerNum < 4 ? answerNum : 0;
        return {
          topicId: typeof q.topicId === "string" && q.topicId.trim() ? q.topicId.trim() : undefined,
          topicTitle:
            typeof q.topicTitle === "string" && q.topicTitle.trim()
              ? q.topicTitle.trim()
              : topics[idx % Math.max(topics.length, 1)]?.title ?? subject,
          question: q.question.trim(),
          options,
          answer,
          explanation:
            typeof q.explanation === "string" && q.explanation.trim()
              ? q.explanation.trim()
              : `The correct answer is ${options[answer]}.`,
        };
      }),
  );

  const selected = selectBalancedAcrossChunks(
    sanitizedChunks,
    count,
    (q) => normalizeKey(q.question),
  );

  return selected.map((q, idx) => ({
    id: `q-${idx + 1}`,
    ...(q.topicId ? { topicId: q.topicId } : {}),
    topicTitle: q.topicTitle,
    question: q.question,
    options: q.options,
    answer: q.answer,
    explanation: q.explanation,
  }));
}

/**
 * Merge flashcards generated from one or more syllabus chunks.
 */
export function mergeFlashcardResults(
  chunkFlashcardLists,
  { count = 8, topics = [], subject = "Subject" } = {},
) {
  const sanitizedChunks = chunkFlashcardLists.map((rawList) =>
    (Array.isArray(rawList) ? rawList : [])
      .filter(
        (c) =>
          c &&
          typeof c.front === "string" &&
          c.front.trim() &&
          typeof c.back === "string" &&
          c.back.trim(),
      )
      .map((c, idx) => ({
        topicTitle:
          typeof c.topicTitle === "string" && c.topicTitle.trim()
            ? c.topicTitle.trim()
            : topics[idx % Math.max(topics.length, 1)]?.title ?? subject,
        priority: normalizePriority(c.priority),
        front: c.front.trim(),
        back: c.back.trim(),
        hint: typeof c.hint === "string" ? c.hint.trim() : "",
      })),
  );

  const selected = selectBalancedAcrossChunks(
    sanitizedChunks,
    count,
    (c) => normalizeKey(c.front),
  );

  return selected
    .sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority])
    .map((c, idx) => ({
      id: `fc-${idx + 1}`,
      topicTitle: c.topicTitle,
      priority: c.priority,
      front: c.front,
      back: c.back,
      hint: c.hint,
    }));
}
