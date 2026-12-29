export type Topic = { id: string; name: string };
export type Subject = { id: string; name: string; short: string; rank: number; color: string; topics: Topic[] };
export type TaskKind = "learn" | "pyq" | "revision" | "aptitude" | "review" | "break";
export type StudyTask = {
  id: string;
  date: string;
  subjectId: string;
  topicId?: string;
  kind: TaskKind;
  title: string;
  detail: string;
  minutes: number;
  questions: number;
  completed: boolean;
  priority: number;
  carried?: boolean;
  sourceTaskId?: string;
  generatedByPlanner?: boolean;
};
export type QuestionLog = {
  id: string;
  date: string;
  year: number;
  subjectId: string;
  topicId: string;
  attempted: number;
  correct: number;
  minutes: number;
  marked: number;
};
export type MockTest = {
  id: string;
  name: string;
  date: string;
  score: number;
  total: number;
  accuracy: number;
  negative: number;
  minutes: number;
  timeTarget: number;
  subjectScores: Record<string, number>;
  weakTopics: string[];
};
export type Revision = { topicId: string; step: number; dueDate: string; lastAccuracy?: number };
export type ThemeMode = "light" | "dark" | "system";
export type AccentColor = "indigo" | "blue" | "violet" | "emerald" | "teal" | "rose" | "orange";
export type LayoutDensity = "comfortable" | "compact";
export type CornerStyle = "subtle" | "rounded" | "extra-rounded";
export type FontSize = "small" | "medium" | "large";
export type Preferences = {
  dailyHours: number;
  targetScore: number;
  examDate: string;
  theme: ThemeMode;
  accentColor: AccentColor;
  layoutDensity: LayoutDensity;
  cornerStyle: CornerStyle;
  sidebarCollapsed: boolean;
  animationsEnabled: boolean;
  fontSize: FontSize;
  reducedMotion: boolean;
  pomodoroMinutes: number;
  breakMinutes: number;
  longBreakMinutes: number;
};
export type StudyData = {
  version: 1;
  preferences: Preferences;
  completedTopics: string[];
  subjectProficiency: Record<string, number>;
  topicAccuracy: Record<string, number>;
  topicAttempts: Record<string, number>;
  topicLastPracticed: Record<string, string>;
  topicNotes: Record<string, string>;
  tasks: StudyTask[];
  questions: QuestionLog[];
  revisions: Revision[];
  mocks: MockTest[];
  studySessions: { date: string; minutes: number }[];
  successfulDays: string[];
};

const groups: [string, string, string, string[]][] = [
  ["math", "Engineering Mathematics", "Maths", ["Discrete Mathematics", "Propositional and First Order Logic", "Sets, Relations and Functions", "Graph Theory", "Combinatorics", "Recurrence Relations", "Linear Algebra", "Matrices and Eigenvalues", "Calculus", "Probability and Statistics", "Conditional Probability and Bayes Theorem"]],
  ["ds", "Programming and Data Structures", "PDS", ["C Programming", "Pointers", "Recursion", "Arrays", "Linked Lists", "Stacks and Queues", "Trees", "Binary Search Trees", "Binary Heaps", "Graphs"]],
  ["algo", "Algorithms", "Algo", ["Time and Space Complexity", "Asymptotic Analysis", "Searching and Sorting", "Hashing", "Divide and Conquer", "Greedy Algorithms", "Dynamic Programming", "Graph Traversals", "Minimum Spanning Trees", "Shortest Path Algorithms"]],
  ["coa", "Computer Organization and Architecture", "COA", ["Instruction Sets", "Addressing Modes", "ALU", "Control Unit", "Memory Hierarchy", "Cache Memory", "Pipelining", "Pipeline Hazards", "I/O and DMA"]],
  ["os", "Operating Systems", "OS", ["Processes and Threads", "CPU Scheduling", "Process Synchronization", "Semaphores", "Deadlocks", "Memory Management", "Virtual Memory", "Paging", "File Systems"]],
  ["networks", "Computer Networks", "Networks", ["Network Architecture", "OSI and TCP/IP Models", "Data Link Layer", "Error Detection", "Ethernet", "Routing Algorithms", "IP Addressing", "Subnetting", "TCP and UDP", "Flow Control", "Congestion Control", "DNS and HTTP"]],
  ["dbms", "Database Management Systems", "DBMS", ["ER Model", "Relational Model", "Relational Algebra", "SQL", "Functional Dependencies", "Normalization", "Indexing", "B-Trees and B+ Trees", "Transactions", "Concurrency Control"]],
  ["toc", "Theory of Computation", "TOC", ["Finite Automata", "Regular Expressions", "Regular Languages", "Context-Free Grammars", "Pushdown Automata", "Pumping Lemma", "Turing Machines", "Undecidability"]],
  ["digital", "Digital Logic", "Digital", ["Boolean Algebra", "Karnaugh Maps", "Combinational Circuits", "Sequential Circuits", "Flip-Flops", "Number Representation", "Floating Point Arithmetic"]],
  ["compiler", "Compiler Design", "Compiler", ["Lexical Analysis", "Parsing", "LL and LR Parsers", "Syntax Directed Translation", "Intermediate Code Generation", "Runtime Environments", "Code Optimization", "Data Flow Analysis"]],
  ["aptitude", "General Aptitude", "Aptitude", ["Verbal Ability", "Quantitative Aptitude", "Numerical Ability", "Logical Reasoning", "Analytical Reasoning"]],
];

const colors = ["#9b8bc5", "#d4a36f", "#6889bb", "#6f9c82", "#c27f79", "#6d9d9a", "#b58b69", "#8584b5", "#b67d91", "#6c93b6", "#9d9e69"];
export const subjects: Subject[] = groups.map(([id, name, short, topics], rank) => ({
  id,
  name,
  short,
  rank: rank + 1,
  color: colors[rank],
  topics: topics.map((topic, index) => ({ id: `${id}-${index + 1}`, name: topic })),
}));
export const allTopics = subjects.flatMap((subject) => subject.topics.map((topic) => ({ ...topic, subjectId: subject.id })));
export const reviewIntervals = [1, 3, 7, 15, 30];

export function localDate(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function shiftDate(date: string, days: number): string {
  const next = new Date(`${date}T12:00:00`);
  next.setDate(next.getDate() + days);
  return localDate(next);
}

export function defaultStudyData(): StudyData {
  return {
    version: 1,
    preferences: {
      dailyHours: 5, targetScore: 70, examDate: "", theme: "system", accentColor: "emerald",
      layoutDensity: "comfortable", cornerStyle: "rounded", sidebarCollapsed: false,
      animationsEnabled: true, fontSize: "medium", reducedMotion: false,
      pomodoroMinutes: 25, breakMinutes: 5, longBreakMinutes: 15,
    },
    completedTopics: [],
    subjectProficiency: {},
    topicAccuracy: {},
    topicAttempts: {},
    topicLastPracticed: {},
    topicNotes: {},
    tasks: [],
    questions: [],
    revisions: [],
    mocks: [],
    studySessions: [],
    successfulDays: [],
  };
}

export function priorityScore(data: StudyData, subject: Subject, topic: Topic): number {
  const accuracy = data.topicAccuracy[topic.id] ?? 0;
  const attempts = data.topicAttempts[topic.id] ?? 0;
  const proficiency = data.subjectProficiency[subject.id] ?? 3;
  const due = data.revisions.find((item) => item.topicId === topic.id && item.dueDate <= localDate());
  const notStarted = !data.completedTopics.includes(topic.id);
  const personalRisk = attempts ? (100 - accuracy) * 0.3 : 15;
  return Math.round((12 - subject.rank) * 3.2 + personalRisk + (5 - proficiency) * 5 + (notStarted ? 12 : 0) + (due ? 25 : 0));
}

export function priorityLabel(score: number): string {
  if (score >= 75) return "Critical";
  if (score >= 60) return "Very High";
  if (score >= 43) return "High";
  if (score >= 25) return "Medium";
  return "Low";
}

export function dailyPlan(data: StudyData, date = localDate()): StudyTask[] {
  const already = data.tasks.filter((task) => task.date === date);
  const latestBySource = new Map<string, StudyTask>();
  for (const task of data.tasks) {
    const source = task.sourceTaskId ?? task.id;
    const previous = latestBySource.get(source);
    if (!previous || previous.date < task.date) latestBySource.set(source, task);
  }
  const carry: StudyTask[] = already.length ? [] : [...latestBySource.values()]
    .filter((task) => task.date < date && !task.completed)
    .slice(0, 2)
    .map((task) => ({ ...task, id: crypto.randomUUID(), sourceTaskId: task.sourceTaskId ?? task.id, date, carried: true }));
  const budget = Math.max(60, Math.round(data.preferences.dailyHours * 60));
  let spent = [...already, ...carry].filter((task) => !task.completed).reduce((sum, task) => sum + task.minutes, 0);
  const plan = [...already, ...carry];
  const plannedTopicIds = new Set(plan.filter((task) => task.topicId).map((task) => task.topicId));
  const remainingTopics = allTopics
    .filter((topic) => !data.completedTopics.includes(topic.id) && !plannedTopicIds.has(topic.id))
    .sort((a, b) => {
      const subjectA = subjects.find((item) => item.id === a.subjectId)!;
      const subjectB = subjects.find((item) => item.id === b.subjectId)!;
      return priorityScore(data, subjectB, b) - priorityScore(data, subjectA, a);
    });
  const dueRevisions = data.revisions.filter((revision) => revision.dueDate <= date && revision.step < reviewIntervals.length);
  for (const revision of dueRevisions.slice(0, 2)) {
    if (plan.some((task) => task.topicId === revision.topicId && task.kind === "revision")) continue;
    if (spent + 30 > budget) break;
    const topic = allTopics.find((item) => item.id === revision.topicId);
    if (!topic) continue;
    const subject = subjects.find((item) => item.id === topic.subjectId)!;
    plan.push(makeTask(date, subject.id, topic.id, "revision", `${subject.short} · ${topic.name}`, `Spaced review ${revision.step + 1} of ${reviewIntervals.length}. Recall first, then check your notes.`, 30, 8, 70));
    spent += 30;
  }

  const weakPractice = allTopics
    .filter((topic) => {
      const accuracy = data.topicAccuracy[topic.id];
      const last = data.topicLastPracticed[topic.id];
      return accuracy !== undefined && accuracy < 65 && (data.topicAttempts[topic.id] ?? 0) > 0
        && !plannedTopicIds.has(topic.id)
        && (!last || shiftDate(last, 2) <= date);
    })
    .sort((a, b) => (data.topicAccuracy[a.id] ?? 100) - (data.topicAccuracy[b.id] ?? 100));
  for (const topic of weakPractice.slice(0, 1)) {
    if (spent + 40 > budget) break;
    const subject = subjects.find((item) => item.id === topic.subjectId)!;
    plan.push(makeTask(date, subject.id, topic.id, "pyq", `Extra practice · ${topic.name}`, `Your recorded accuracy is ${data.topicAccuracy[topic.id]}%. Review the concept, then try a fresh question set.`, 40, 10, priorityScore(data, subject, topic) + 15));
    plannedTopicIds.add(topic.id);
    spent += 40;
  }

  const aptitude = subjects.find((item) => item.id === "aptitude")!;
  if (!plan.some((task) => task.kind === "aptitude") && spent + 25 <= budget) {
    const aptitudeTopic = aptitude.topics[Math.floor(new Date(`${date}T12:00:00`).getDate() % aptitude.topics.length)];
    plan.push(makeTask(date, aptitude.id, aptitudeTopic.id, "aptitude", `Daily aptitude · ${aptitudeTopic.name}`, "Build a daily habit with a short timed set.", 25, 10, 52));
    spent += 25;
  }

  for (const topic of remainingTopics) {
    if (plannedTopicIds.has(topic.id)) continue;
    if (spent + 75 > budget) break;
    const subject = subjects.find((item) => item.id === topic.subjectId)!;
    const score = priorityScore(data, subject, topic);
    const accuracy = data.topicAccuracy[topic.id];
    const learnMinutes = 45;
    const practiceMinutes = 30;
    plan.push(makeTask(date, subject.id, topic.id, "learn", `${subject.short} · ${topic.name}`, accuracy !== undefined && accuracy < 65 ? "Revisit the core idea, then work through a few examples." : "Learn the core concepts and make a concise recall sheet.", learnMinutes, 0, score));
    plan.push(makeTask(date, subject.id, topic.id, "pyq", `PYQs · ${topic.name}`, `Solve a focused set and record your accuracy. ${accuracy !== undefined && accuracy < 65 ? "Extra practice suggested from your recent results." : ""}`, practiceMinutes, accuracy !== undefined && accuracy < 60 ? 12 : 8, score + (accuracy !== undefined && accuracy < 60 ? 12 : 0)));
    plannedTopicIds.add(topic.id);
    spent += learnMinutes + practiceMinutes;
  }

  const sorted = plan.filter((task) => task.kind !== "break").sort((a, b) => Number(a.completed) - Number(b.completed) || b.priority - a.priority);
  const availableBreaks = plan.filter((task) => task.kind === "break");
  const withBreaks: StudyTask[] = [];
  let focusMinutes = 0;
  let breakIndex = 0;
  sorted.forEach((task, index) => {
    withBreaks.push(task);
    focusMinutes += task.minutes;
    if (focusMinutes >= 90 && index < sorted.length - 1) {
      withBreaks.push(availableBreaks[breakIndex++] ?? {
        id: crypto.randomUUID(), date, subjectId: "aptitude", kind: "break",
        title: "Take a short reset", detail: "Step away from the screen, stretch, and get some water.",
        minutes: 10, questions: 0, completed: false, priority: 0, generatedByPlanner: true,
      });
      focusMinutes = 0;
    }
  });
  return withBreaks;
}

function makeTask(date: string, subjectId: string, topicId: string, kind: TaskKind, title: string, detail: string, minutes: number, questions: number, priority: number): StudyTask {
  return { id: crypto.randomUUID(), date, subjectId, topicId, kind, title, detail, minutes, questions, completed: false, priority, generatedByPlanner: true };
}
