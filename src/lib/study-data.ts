export type Priority = "High" | "Medium" | "Low";
export type StudentKind = "school" | "college";

export type TopicCheckQuestion = {
  id: string;
  question: string;
  options: string[];
  answer: number;
  explanation?: string;
};

export type Topic = {
  id: string;
  title: string;
  priority: Priority;
  reason?: string;
  summary: string;
  points: string[];
  checkQuestions?: TopicCheckQuestion[];
  sourceFileIds?: string[];
  sourceFileNames?: string[];
  question?: string;
  options?: string[];
  answer?: number;
  mastery: number;
};

export type StudyGuideItem = {
  topicId: string;
  order: number;
  title: string;
  priority: Priority;
  reason: string;
  summary: string;
  points: string[];
  checkQuestions?: TopicCheckQuestion[];
  sourceFileIds?: string[];
  sourceFileNames?: string[];
  estimatedTime: string;
  tips: string;
};

export type ExpectedQuestion = {
  id: string;
  question: string;
  topicTitle: string;
  priority: Priority;
  marks: number;
  type: "Long Answer" | "Short Answer" | "Problem";
};

export type QuizQuestion = {
  id: string;
  topicId?: string;
  topicTitle: string;
  question: string;
  options: string[];
  answer: number;
  explanation: string;
};

export type FlashcardItem = {
  id: string;
  topicTitle: string;
  priority: Priority;
  front: string;
  back: string;
  hint: string;
};

export type UploadedPaper = {
  id: string;
  subjectId: string;
  name: string;
  text: string;
  pageCount: number;
  size: number;
  uploadedAt: string;
};

export type QuizTopicResult = {
  topicId?: string;
  topicTitle: string;
  correct: number;
  total: number;
};

export type QuizAttempt = {
  id: string;
  subjectId: string;
  percent: number;
  correct: number;
  total: number;
  topicResults: QuizTopicResult[];
  createdAt: string;
};

export type SubjectFileCategory = "syllabus" | "notes" | "textbook";

export type SubjectFile = {
  id: string;
  subjectId: string;
  category: SubjectFileCategory;
  fileName: string;
  pageCount: number;
  charCount: number;
  size: number;
  isLegacy?: boolean;
  isGenerated?: boolean;
  generatedAt?: string | null;
  topics?: Topic[];
  studyGuide?: StudyGuideItem[];
  expectedQuestions?: ExpectedQuestion[];
  quiz?: QuizQuestion[];
  flashcards?: FlashcardItem[];
  createdAt?: string;
};

export type Subject = {
  id: string;
  name: string;
  kind: StudentKind;
  course: string;
  degree: string;
  klass: string;
  board: string;
  examInDays: number;
  examDate?: string;
  fileName: string | null;
  syllabusId?: string;
  syllabusText?: string;
  files?: SubjectFile[];
  hasLegacySyllabus?: boolean;
  topics?: Topic[];
  studyGuide?: StudyGuideItem[];
  expectedQuestions?: ExpectedQuestion[];
  quiz?: QuizQuestion[];
  flashcards?: FlashcardItem[];
  isGenerated?: boolean;
};

export const DEGREES = ["BE", "BTech", "BSc", "BCom", "BCA", "MCA", "MBA", "Diploma"] as const;

export const COURSES_BY_DEGREE: Record<string, string[]> = {
  BE: ["CSE", "ECE", "EEE", "Mechanical", "Civil", "IT", "AI and Data Science"],
  BTech: [
    "CSE",
    "ECE",
    "EEE",
    "Mechanical",
    "Civil",
    "IT",
    "AI and Data Science",
    "Data Science",
    "Cyber Security",
  ],
  BSc: [
    "Computer Science",
    "Mathematics",
    "Physics",
    "Chemistry",
    "Biology",
    "Data Science",
    "Information Technology",
  ],
  BCom: [
    "General",
    "Accounting and Finance",
    "Computer Applications",
    "Banking and Insurance",
    "Corporate Secretaryship",
  ],
  BCA: [
    "Computer Applications",
    "Data Science",
    "Cloud Computing",
    "Cyber Security",
    "AI and Machine Learning",
  ],
  MCA: [
    "Computer Applications",
    "Data Science",
    "Cloud Computing",
    "AI and Machine Learning",
    "Cyber Security",
  ],
  MBA: [
    "Finance",
    "Marketing",
    "Human Resources",
    "Operations",
    "Business Analytics",
    "Information Technology",
  ],
  Diploma: [
    "Computer Engineering",
    "Electronics and Communication",
    "Electrical and Electronics",
    "Mechanical Engineering",
    "Civil Engineering",
    "Information Technology",
  ],
};

export const COURSES = COURSES_BY_DEGREE.BE;
export const CLASSES = ["Class 8", "Class 9", "Class 10", "Class 11", "Class 12"];
export const BOARDS = ["CBSE", "ICSE", "State Board"];

function t(
  id: string,
  title: string,
  priority: Priority,
  mastery: number,
  summary: string,
  points: string[],
  question: string,
  options: string[],
  answer: number,
): Topic {
  return { id, title, priority, mastery, summary, points, question, options, answer };
}

const BANK: Record<string, Topic[]> = {
  "data structures and algorithms": [
    t("dsa-1", "Arrays and Linked Lists", "High", 78,
      "Arrays store items side by side in memory for fast lookup by position. Linked lists connect items with pointers, so adding and removing is cheap but lookup is slow.",
      ["Array access is O(1), insertion in the middle is O(n)", "Linked list insertion at the head is O(1)", "Know singly, doubly and circular lists"],
      "What is the time taken to access the 5th element of an array?",
      ["O(1)", "O(log n)", "O(n)", "O(n log n)"], 0),
    t("dsa-2", "Stacks and Queues", "Medium", 71,
      "A stack removes the most recently added item first (LIFO). A queue removes the oldest item first (FIFO). Both can be built with arrays or linked lists.",
      ["Stack uses push and pop", "Queue uses enqueue and dequeue", "Stacks power recursion and undo features"],
      "Which data structure follows Last In, First Out?",
      ["Queue", "Stack", "Tree", "Graph"], 1),
    t("dsa-3", "Trees and Binary Search Trees", "High", 46,
      "A tree arranges data in parent-child levels. In a binary search tree, smaller values go left and larger values go right, which makes searching fast when the tree is balanced.",
      ["Inorder traversal of a BST gives sorted order", "Balanced BST search is O(log n)", "Know preorder, inorder and postorder"],
      "Which traversal of a binary search tree gives values in sorted order?",
      ["Preorder", "Postorder", "Inorder", "Level order"], 2),
    t("dsa-4", "Graph Traversal (BFS and DFS)", "High", 38,
      "Graphs model connections such as roads or friendships. BFS visits neighbours level by level using a queue; DFS goes deep along one path first using a stack or recursion.",
      ["BFS finds the shortest path in unweighted graphs", "DFS is used for cycle detection and topological sort", "Both run in O(V + E)"],
      "Which data structure does Breadth First Search use?",
      ["Stack", "Queue", "Heap", "Hash table"], 1),
    t("dsa-5", "Sorting and Searching", "Medium", 64,
      "Sorting arranges data in order; searching finds an item. Merge sort and quick sort are the fast general-purpose sorts, and binary search works only on sorted data.",
      ["Merge sort is always O(n log n)", "Quick sort worst case is O(n²)", "Binary search is O(log n)"],
      "Binary search can be applied only when the data is…",
      ["Sorted", "Stored in a linked list", "Unique", "Numeric"], 0),
    t("dsa-6", "Hashing", "Low", 82,
      "Hashing converts a key into a table position so that lookups take constant time on average. Collisions are handled by chaining or open addressing.",
      ["Average lookup is O(1)", "Load factor affects performance", "Chaining stores a list at each slot"],
      "Two keys landing in the same hash table slot is called a…",
      ["Overflow", "Collision", "Deadlock", "Rehash"], 1),
  ],
  "database management systems": [
    t("dbms-1", "ER Model", "Medium", 74,
      "The Entity-Relationship model is a drawing of the data before it becomes tables. Entities are things, attributes describe them and relationships connect them.",
      ["Know strong and weak entities", "Cardinality: one-to-one, one-to-many, many-to-many", "Practise converting ER diagrams to tables"],
      "In an ER diagram, a rectangle represents…",
      ["An attribute", "A relationship", "An entity", "A key"], 2),
    t("dbms-2", "Relational Model and SQL", "High", 58,
      "Data is stored in tables of rows and columns. SQL is the language used to create tables and to insert, update, delete and query the data in them.",
      ["SELECT, WHERE, GROUP BY and HAVING", "Know every type of JOIN", "Primary key and foreign key rules"],
      "Which SQL clause filters groups after GROUP BY?",
      ["WHERE", "HAVING", "ORDER BY", "DISTINCT"], 1),
    t("dbms-3", "Normalization", "High", 41,
      "Normalization splits tables to remove repeated data and update problems. Each normal form adds a stricter rule about how columns depend on keys.",
      ["1NF: no repeating groups", "2NF: no partial dependency", "3NF: no transitive dependency; also learn BCNF"],
      "A table with no transitive dependency is in at least…",
      ["1NF", "2NF", "3NF", "No normal form"], 2),
    t("dbms-4", "Transactions and ACID", "High", 52,
      "A transaction is a group of operations that must fully succeed or fully fail. ACID stands for Atomicity, Consistency, Isolation and Durability.",
      ["Commit saves, rollback undoes", "Know the transaction states", "Serializability keeps schedules correct"],
      "The 'A' in ACID stands for…",
      ["Availability", "Atomicity", "Accuracy", "Authority"], 1),
    t("dbms-5", "Indexing", "Medium", 67,
      "An index is like the index of a book: it helps the database find rows without scanning the whole table. B+ trees are the most common index structure.",
      ["Dense and sparse indexes", "B+ tree keeps data in leaf nodes", "Indexes speed reads but slow writes"],
      "Which structure is most commonly used for database indexes?",
      ["B+ tree", "Stack", "Linked list", "Queue"], 0),
    t("dbms-6", "Concurrency Control", "Low", 80,
      "When many users change data at once, the database uses locks or timestamps so that the result is the same as if they had worked one at a time.",
      ["Shared and exclusive locks", "Two-phase locking", "Deadlock prevention and detection"],
      "Two transactions waiting for each other's locks forever is called…",
      ["Starvation", "Deadlock", "Rollback", "Checkpoint"], 1),
  ],
  physics: [
    t("phy-1", "Light: Reflection and Refraction", "High", 49,
      "Light bounces off mirrors (reflection) and bends when it passes from one material to another (refraction). Mirror and lens formulas tell you where the image forms.",
      ["Mirror formula: 1/v + 1/u = 1/f", "Lens formula: 1/v − 1/u = 1/f", "Practise ray diagrams for concave mirrors and convex lenses"],
      "The bending of light when it passes from air into glass is called…",
      ["Reflection", "Refraction", "Dispersion", "Scattering"], 1),
    t("phy-2", "Electricity", "High", 55,
      "Electric current is the flow of charge. Ohm's law links voltage, current and resistance, and resistors can be joined in series or in parallel.",
      ["Ohm's law: V = IR", "Series: resistances add up", "Power: P = VI"],
      "According to Ohm's law, V is equal to…",
      ["I / R", "I × R", "R / I", "I + R"], 1),
    t("phy-3", "Magnetic Effects of Electric Current", "Medium", 63,
      "A wire carrying current produces a magnetic field around it. This idea is used in electric motors, and the reverse effect is used in generators.",
      ["Right-hand thumb rule", "Fleming's left-hand rule for motors", "Electromagnetic induction"],
      "Which rule gives the direction of force on a current-carrying wire in a magnetic field?",
      ["Right-hand thumb rule", "Fleming's left-hand rule", "Ohm's law", "Snell's law"], 1),
    t("phy-4", "The Human Eye and the Colourful World", "Medium", 72,
      "The eye lens focuses light on the retina. Defects such as short-sightedness are corrected with lenses. Prisms split white light into colours.",
      ["Myopia is corrected with a concave lens", "Hypermetropia is corrected with a convex lens", "Scattering makes the sky look blue"],
      "Myopia (short-sightedness) is corrected using a…",
      ["Convex lens", "Concave lens", "Plane mirror", "Prism"], 1),
    t("phy-5", "Sources of Energy", "Low", 84,
      "Energy sources are either renewable, like solar and wind, or non-renewable, like coal and petroleum. A good source is cheap, safe and easy to store.",
      ["Renewable vs non-renewable", "Solar cells turn light into electricity", "Fossil fuels cause pollution"],
      "Which of these is a renewable source of energy?",
      ["Coal", "Petroleum", "Wind", "Natural gas"], 2),
  ],
  mathematics: [
    t("mat-1", "Quadratic Equations", "High", 57,
      "A quadratic equation has the form ax² + bx + c = 0. It can be solved by factorising, completing the square or using the quadratic formula.",
      ["Formula: x = (−b ± √(b² − 4ac)) / 2a", "Discriminant b² − 4ac tells the nature of roots", "Practise word problems"],
      "If the discriminant of a quadratic equation is zero, the roots are…",
      ["Real and equal", "Real and different", "Not real", "Always zero"], 0),
    t("mat-2", "Trigonometry", "High", 44,
      "Trigonometry studies the link between the angles and sides of a right triangle using sine, cosine and tangent.",
      ["sin²θ + cos²θ = 1", "Memorise values for 0°, 30°, 45°, 60°, 90°", "Heights and distances problems"],
      "The value of sin 30° is…",
      ["0", "1/2", "√3/2", "1"], 1),
    t("mat-3", "Arithmetic Progressions", "Medium", 69,
      "An arithmetic progression is a list of numbers where each term increases by the same amount, called the common difference.",
      ["nth term: a + (n − 1)d", "Sum: n/2 × (2a + (n − 1)d)", "Find the common difference first"],
      "The common difference of 3, 7, 11, 15 is…",
      ["3", "4", "5", "7"], 1),
    t("mat-4", "Circles", "Medium", 66,
      "A tangent touches a circle at exactly one point and is perpendicular to the radius at that point.",
      ["Tangent is perpendicular to the radius", "Tangents from an outside point are equal", "Learn the two theorem proofs"],
      "How many tangents can be drawn to a circle from a point outside it?",
      ["One", "Two", "Three", "Infinitely many"], 1),
    t("mat-5", "Statistics", "Low", 79,
      "Statistics summarises data using the mean, median and mode. For grouped data each has its own formula.",
      ["Mean by the direct and assumed-mean methods", "Median from cumulative frequency", "Mode from the modal class"],
      "The middle value of an ordered data set is the…",
      ["Mean", "Median", "Mode", "Range"], 1),
    t("mat-6", "Probability", "Low", 86,
      "Probability measures how likely an event is, from 0 (impossible) to 1 (certain). It equals favourable outcomes divided by total outcomes.",
      ["P(E) + P(not E) = 1", "Coins, dice and cards problems", "Probability is never above 1"],
      "The probability of getting a head when a fair coin is tossed is…",
      ["0", "1/4", "1/2", "1"], 2),
  ],
};

function genericTopics(name: string, id: string): Topic[] {
  return [
    t(`${id}-1`, `Fundamentals of ${name}`, "High", 52,
      `The basic terms, definitions and ideas that the rest of ${name} is built on. Questions from this unit appear in almost every exam.`,
      ["Learn the key definitions", "Draw the basic diagrams", "Revise this unit first"],
      `Which unit should you revise first in ${name}?`,
      ["Fundamentals", "Case studies", "Recent trends", "Appendix"], 0),
    t(`${id}-2`, `Core Concepts and Methods`, "High", 45,
      `The main methods of ${name} with worked examples. Expect long-answer questions from here.`,
      ["Practise two solved examples per method", "Note the steps in order", "Compare the methods in a table"],
      "Long-answer questions are most likely to come from…",
      ["Core concepts and methods", "The preface", "The glossary", "The index"], 0),
    t(`${id}-3`, `Problem Solving and Applications`, "Medium", 61,
      `How the ideas of ${name} are used to solve real problems.`,
      ["Solve previous year problems", "Write the formula before substituting", "Check units and final answers"],
      "The best way to prepare for application questions is to…",
      ["Skip them", "Solve previous year problems", "Only read the theory", "Memorise the answers"], 1),
    t(`${id}-4`, `Advanced Topics`, "Medium", 58,
      `Extensions of the core ideas that carry fewer marks but help you score higher.`,
      ["Read after finishing high-priority topics", "Focus on definitions and one example"],
      "Advanced topics should be studied…",
      ["Before everything else", "After the high-priority topics", "Never", "Only on exam day"], 1),
    t(`${id}-5`, `Case Studies and Recent Trends`, "Low", 77,
      `Short-answer material on where ${name} is used today.`,
      ["Skim once", "Remember two examples"],
      "Case studies usually appear as…",
      ["Short-answer questions", "Numerical problems", "Derivations", "Diagrams only"], 0),
  ];
}

export function getTopics(subject: Subject): Topic[] {
  if (subject.topics && subject.topics.length > 0) return subject.topics;
  if (subject.isGenerated) return [];
  return BANK[subject.name.trim().toLowerCase()] ?? genericTopics(subject.name.trim(), subject.id);
}

/** Real topics generated by the backend AI for a subject (no sample fallback). */
export function getRealTopics(subject: Subject | null): Topic[] {
  return subject?.topics ?? [];
}

const ORDER: Record<Priority, number> = { High: 0, Medium: 1, Low: 2 };

export function sortByPriority<T extends { priority: Priority }>(topics: T[]): T[] {
  return [...topics].sort((a, b) => ORDER[a.priority] - ORDER[b.priority]);
}

export function scoreQuiz(
  topics: { answer: number }[],
  answers: (number | null | undefined)[],
): { correct: number; total: number; percent: number } {
  const total = topics.length;
  const correct = topics.filter((q, i) => answers[i] === q.answer).length;
  return { correct, total, percent: total === 0 ? 0 : Math.round((correct / total) * 100) };
}

function sample(
  id: string,
  name: string,
  kind: StudentKind,
  a: string,
  b: string,
  examInDays: number,
): Subject {
  return {
    id,
    name,
    kind,
    course: kind === "college" ? a : "",
    degree: kind === "college" ? b : "",
    klass: kind === "school" ? a : "",
    board: kind === "school" ? b : "",
    examInDays,
    fileName: `${name.replace(/\s+/g, "_")}_Syllabus.pdf`,
  };
}

export function sampleSubjects(kind: StudentKind): Subject[] {
  return kind === "college"
    ? [
        sample("dsa", "Data Structures and Algorithms", "college", "CSE", "BE", 18),
        sample("dbms", "Database Management Systems", "college", "CSE", "BE", 26),
      ]
    : [
        sample("physics", "Physics", "school", "Class 10", "CBSE", 21),
        sample("maths", "Mathematics", "school", "Class 10", "CBSE", 29),
      ];
}

export function subjectMeta(s: Subject): string {
  return s.kind === "college" ? `${s.course} · ${s.degree}` : `${s.klass} · ${s.board}`;
}

export type Paper = { id: string; year: number; title: string; session: string; marks: number };

export function samplePapers(subject: Subject): Paper[] {
  const years = [2025, 2024, 2023, 2022, 2021];
  if (subject.kind === "school") {
    return years.map((year) => ({
      id: `${subject.id}-${year}`,
      year,
      title: `${subject.name} ${subject.board} Board Examination`,
      session: "March",
      marks: 80,
    }));
  }
  return years.flatMap((year) =>
    ["Nov/Dec", "Apr/May"].map((session) => ({
      id: `${subject.id}-${year}-${session}`,
      year,
      title: `${subject.name} End Semester Examination`,
      session,
      marks: 100,
    })),
  );
}

export function paperText(paper: Paper, topics: Topic[]): string {
  const partA = topics.map((q, i) => `${i + 1}. ${q.question ?? `Define ${q.title}.`} (2 marks)`).join("\n");
  const partB = topics
    .map((q, i) => `${topics.length + i + 1}. Explain ${q.title} with a suitable example. (13 marks)`)
    .join("\n");
  return `${paper.title}\n${paper.session} ${paper.year} · Maximum marks: ${paper.marks} · Time: 3 hours\n\nPART A\n${partA}\n\nPART B\n${partB}\n`;
}
