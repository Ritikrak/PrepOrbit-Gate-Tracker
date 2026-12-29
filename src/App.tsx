import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import {
  Activity, ArrowDownRight, ArrowRight, ArrowUpRight, BarChart3, Bell, BookOpen,
  Brain, Calendar, CalendarCheck, Check, ChevronDown, ChevronLeft,
  ChevronRight, Circle, Clock3, Command, Database, Flame, GraduationCap, ListChecks,
  LogOut, Menu, Monitor, Moon, MoreHorizontal, PanelLeftClose, PanelLeftOpen, Pencil, Play, Plus, Search, Settings, ShieldCheck, StickyNote, Sun,
  Sparkles, Target, TrendingUp, Trophy, X, Zap,
} from "lucide-react";
import {
  Bar, BarChart, CartesianGrid, ComposedChart, Legend, Line, LineChart,
  PolarAngleAxis, PolarGrid, Radar, RadarChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import type { Session } from "@supabase/supabase-js";
import supabase from "./lib/supabase";
import {
  allTopics, dailyPlan, defaultStudyData, localDate, priorityLabel, priorityScore,
  reviewIntervals, shiftDate, subjects,
} from "./gate/model";
import type { AccentColor, CornerStyle, FontSize, LayoutDensity, MockTest, Preferences, QuestionLog, StudyData, StudyTask, Subject, TaskKind, ThemeMode } from "./gate/model";

type Page = "Dashboard" | "Today's Tasks" | "My Syllabus" | "Concept Notes" | "Subject Priorities" | "PYQ Tracker" | "Revision Planner" | "Mock Tests" | "Analytics" | "Settings";
type Toast = { text: string; tone?: "error" | "success" } | null;
type Modal = "task" | "pyq" | "mock" | null;
type TimerMode = "focus" | "short-break" | "long-break";
const STORAGE_KEY = "gate-2027-study-plan-v1";
const APPEARANCE_STORAGE_KEY = "gate-2027-appearance-v1";
type AppearancePreferences = Pick<Preferences, "theme" | "accentColor" | "layoutDensity" | "cornerStyle" | "sidebarCollapsed" | "animationsEnabled" | "fontSize" | "reducedMotion">;

function readAppearancePreferences(): Partial<AppearancePreferences> {
  try {
    const saved = localStorage.getItem(APPEARANCE_STORAGE_KEY);
    if (!saved) return {};
    const value: unknown = JSON.parse(saved);
    if (!value || typeof value !== "object") throw new Error("Saved appearance preferences have an invalid format.");
    return value as Partial<AppearancePreferences>;
  } catch (error) {
    console.error("Could not read saved appearance preferences:", error);
    return {};
  }
}

function persistAppearancePreferences(preferences: Preferences) {
  const { theme, accentColor, layoutDensity, cornerStyle, sidebarCollapsed, animationsEnabled, fontSize, reducedMotion } = preferences;
  try {
    localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ theme, accentColor, layoutDensity, cornerStyle, sidebarCollapsed, animationsEnabled, fontSize, reducedMotion }));
  } catch (error) {
    console.error("Could not persist appearance preferences locally:", error);
  }
}

function applySavedAppearance(data: StudyData): StudyData {
  return { ...data, preferences: { ...data.preferences, ...readAppearancePreferences() } };
}

const navItems: { label: Page; icon: typeof Activity }[] = [
  { label: "Dashboard", icon: BarChart3 },
  { label: "Today's Tasks", icon: ListChecks },
  { label: "My Syllabus", icon: BookOpen },
  { label: "Concept Notes", icon: StickyNote },
  { label: "Subject Priorities", icon: Target },
  { label: "PYQ Tracker", icon: Brain },
  { label: "Revision Planner", icon: CalendarCheck },
  { label: "Mock Tests", icon: Trophy },
  { label: "Analytics", icon: TrendingUp },
  { label: "Settings", icon: Settings },
];

function readLocal(): StudyData {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return defaultStudyData();
    const value: unknown = JSON.parse(saved);
    if (!value || typeof value !== "object" || (value as StudyData).version !== 1) throw new Error("Unsupported saved study-plan format.");
    return { ...defaultStudyData(), ...(value as StudyData), preferences: { ...defaultStudyData().preferences, ...(value as StudyData).preferences } };
  } catch (error) {
    console.error("Could not read the saved study plan:", error);
    return defaultStudyData();
  }
}

function dateLabel(date: string, options: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" }) {
  return new Intl.DateTimeFormat("en", options).format(new Date(`${date}T12:00:00`));
}

function daysUntil(date: string) {
  if (!date) return null;
  return Math.max(0, Math.ceil((new Date(`${date}T00:00:00`).getTime() - new Date(`${localDate()}T00:00:00`).getTime()) / 86400000));
}

function useStudyState() {
  const [data, setData] = useState<StudyData>(readLocal);
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(!supabase);
  const [hydrated, setHydrated] = useState(!supabase);
  const [cloudError, setCloudError] = useState(false);
  const [cloudLoadBlocked, setCloudLoadBlocked] = useState(false);
  const cloudSaveQueue = useRef<Promise<void>>(Promise.resolve());

  function enqueueCloudSave(snapshot: StudyData, userId: string): Promise<void> {
    const client = supabase;
    if (!client) return Promise.resolve();
    const save = cloudSaveQueue.current.catch(() => undefined).then(async () => {
      const { error } = await client.from("gate_study_data").upsert(
        { user_id: userId, data: snapshot, updated_at: new Date().toISOString() },
        { onConflict: "user_id" },
      );
      if (error) throw error;
    });
    cloudSaveQueue.current = save;
    return save;
  }

  async function flushCloudData() {
    if (!supabase || !session) return;
    if (!hydrated || cloudLoadBlocked) throw new Error("Cloud study data is not ready to save.");
    await enqueueCloudSave(data, session.user.id);
    setCloudError(false);
  }

  async function retryCloudSync() {
    const client = supabase;
    if (!client || !session || !hydrated) throw new Error("Cloud study data is not ready to retry.");
    const { data: row, error } = await client.from("gate_study_data").select("data").eq("user_id", session.user.id).maybeSingle();
    if (error) throw error;
    if (row?.data && typeof row.data === "object") {
      const saved = row.data as StudyData;
      setData({ ...defaultStudyData(), ...saved, preferences: { ...defaultStudyData().preferences, ...(saved.preferences ?? {}) } });
    } else {
      await enqueueCloudSave(data, session.user.id);
    }
    setCloudLoadBlocked(false);
    setCloudError(false);
  }

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    void supabase.auth.getSession().then(({ data: result, error }) => {
      if (!active) return;
      if (error) console.error("Could not restore the Supabase session:", error);
      setSession(result.session);
    }).catch((error: unknown) => {
      if (!active) return;
      console.error("Could not restore the Supabase session:", error);
      setSession(null);
    }).finally(() => { if (active) setReady(true); });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => { active = false; subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    const client = supabase;
    if (!client) { setHydrated(true); return; }
    if (!ready) return;
    if (!session) {
      setData(applySavedAppearance(defaultStudyData()));
      setCloudError(false);
      setCloudLoadBlocked(false);
      setHydrated(true);
      return;
    }
    let active = true;
    setHydrated(false);
    setData(applySavedAppearance(defaultStudyData()));
    setCloudError(false);
    setCloudLoadBlocked(false);
    void (async () => {
      try {
        const { data: row, error } = await client.from("gate_study_data").select("data").eq("user_id", session.user.id).maybeSingle();
        if (error) throw error;
        if (!active) return;
        if (row?.data && typeof row.data === "object") {
          const saved = row.data as StudyData;
          setData({ ...defaultStudyData(), ...saved, preferences: { ...defaultStudyData().preferences, ...(saved.preferences ?? {}) } });
        } else setData(applySavedAppearance(defaultStudyData()));
        setHydrated(true);
      } catch (error) {
        if (!active) return;
        console.error("Could not load cloud study data:", error);
        setData(applySavedAppearance(defaultStudyData()));
        setCloudError(true);
        setCloudLoadBlocked(true);
        setHydrated(true);
      }
    })();
    return () => { active = false; };
  }, [ready, session?.user.id]);

  useEffect(() => {
    if (!hydrated) return;
    const client = supabase;
    if (!client) {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); }
      catch (error) { console.error("Could not persist study data locally:", error); }
      return;
    }
    if (!session || cloudLoadBlocked) return;
    let active = true;
    const timeout = window.setTimeout(() => {
      void enqueueCloudSave(data, session.user.id).then(() => {
        if (active) setCloudError(false);
      }).catch((error: unknown) => {
        console.error("Could not save study data to Supabase:", error);
        if (active) setCloudError(true);
      });
    }, 500);
    return () => { active = false; window.clearTimeout(timeout); };
  }, [data, hydrated, cloudLoadBlocked, session?.user.id]);

  return { data, setData, session, ready, hydrated, cloudError, cloudLoadBlocked, flushCloudData, retryCloudSync };
}

function App() {
  const { data, setData, session, ready, hydrated, cloudError, cloudLoadBlocked, flushCloudData, retryCloudSync } = useStudyState();
  const [showLanding, setShowLanding] = useState(true);
  const [authMode, setAuthMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [page, setPage] = useState<Page>("Dashboard");
  const [settingsSection, setSettingsSection] = useState<"study" | "appearance">("study");
  const [subjectTab, setSubjectTab] = useState(subjects[0].id);
  const [selectedNoteTopicId, setSelectedNoteTopicId] = useState("");
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [snoozedUntil, setSnoozedUntil] = useState<number | null>(null);
  const [modal, setModal] = useState<Modal>(null);
  const [editTask, setEditTask] = useState<StudyTask | null>(null);
  const [toast, setToast] = useState<Toast>(null);
  const [focusMode, setFocusMode] = useState(false);
  const [syncRetrying, setSyncRetrying] = useState(false);
  const [timerRunning, setTimerRunning] = useState(false);
  const [timerMode, setTimerMode] = useState<TimerMode>("focus");
  const [focusCycles, setFocusCycles] = useState(0);
  const [selectedTimerTaskId, setSelectedTimerTaskId] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(() => readLocal().preferences.pomodoroMinutes * 60);
  const [mobileNav, setMobileNav] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const timerDeadline = useRef<number | null>(null);
  const timerCompletionHandled = useRef(false);
  const today = localDate();
  const sidebarCollapsed = data.preferences.sidebarCollapsed;
  const reduceMotion = !data.preferences.animationsEnabled || data.preferences.reducedMotion;
  const todayTasks = useMemo(() => data.tasks.filter((task) => task.date === today).sort((a, b) => Number(a.completed) - Number(b.completed) || b.priority - a.priority), [data.tasks, today]);
  const completedToday = todayTasks.filter((task) => task.completed).length;
  const syllabusPct = Math.round(data.completedTopics.length / allTopics.length * 100);
  const questionsDone = data.questions.filter((item) => item.date === today).reduce((sum, item) => sum + item.attempted, 0);
  const questionsAllTime = data.questions.reduce((sum, item) => sum + item.attempted, 0);
  const questionGoal = Math.max(20, Math.round(data.preferences.dailyHours * 8));
  const hoursToday = Math.round(data.studySessions.filter((item) => item.date === today).reduce((sum, item) => sum + item.minutes, 0) / 60 * 10) / 10;
  const dueRevisions = data.revisions.filter((item) => item.dueDate <= today);
  const countdown = daysUntil(data.preferences.examDate);
  const nextTask = todayTasks.find((task) => !task.completed);
  const timerTasks = todayTasks.filter((task) => !task.completed && task.kind !== "break");
  const selectedTimerTask = timerTasks.find((task) => task.id === selectedTimerTaskId);
  const recommendedSubject = subjects.find((subject) => subject.id === nextTask?.subjectId);
  const timerMinutes = (mode: TimerMode) => mode === "focus"
    ? data.preferences.pomodoroMinutes
    : mode === "short-break" ? data.preferences.breakMinutes : data.preferences.longBreakMinutes;
  const plannerSignature = JSON.stringify([data.completedTopics, data.topicAccuracy, data.topicAttempts, data.topicLastPracticed, data.subjectProficiency, data.revisions, data.preferences.dailyHours]);

  useEffect(() => {
    if (!hydrated) return;
    setData((current) => {
      const stableToday = current.tasks.filter((task) => task.date === today && (task.completed || !task.generatedByPlanner));
      const stableIds = new Set(stableToday.map((task) => task.id));
      const otherDays = current.tasks.filter((task) => task.date !== today);
      const base = { ...current, tasks: [...otherDays, ...stableToday] };
      const planned = dailyPlan(base, today);
      const tasks = [...otherDays, ...stableToday, ...planned.filter((task) => !stableIds.has(task.id))];
      return { ...current, tasks };
    });
  }, [hydrated, today, plannerSignature, setData]);

  useEffect(() => {
    timerDeadline.current = null;
    timerCompletionHandled.current = false;
    setTimerRunning(false);
    setTimerMode("focus");
    setSecondsLeft(data.preferences.pomodoroMinutes * 60);
    setFocusCycles(0);
    setSelectedTimerTaskId("");
    setFocusMode(false);
  }, [session?.user.id]);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch((error: unknown) => console.error("Could not register the study reminder service worker:", error));
  }, []);

  useEffect(() => {
    if (!timerRunning) return;
    const interval = window.setInterval(() => {
      const deadline = timerDeadline.current;
      if (deadline === null) return;
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setSecondsLeft((current) => current === remaining ? current : remaining);
      if (remaining > 0 || timerCompletionHandled.current) return;
      timerCompletionHandled.current = true;
      timerDeadline.current = null;
      setTimerRunning(false);
      if (timerMode === "focus") {
        const nextCycle = focusCycles + 1;
        const nextMode: TimerMode = nextCycle % 4 === 0 ? "long-break" : "short-break";
        setFocusCycles(nextCycle);
        setData((current) => ({ ...current, studySessions: [...current.studySessions, { date: today, minutes: current.preferences.pomodoroMinutes }] }));
        setTimerMode(nextMode);
        setSecondsLeft(timerMinutes(nextMode) * 60);
        setToast({ text: nextMode === "long-break" ? "Four focus sessions complete. Take a longer break." : "Focus sprint complete. Your short break is ready.", tone: "success" });
      } else {
        setTimerMode("focus");
        setSecondsLeft(timerMinutes("focus") * 60);
        setToast({ text: "Break complete. Ready for another sprint?", tone: "success" });
      }
    }, 250);
    return () => window.clearInterval(interval);
  }, [timerRunning, timerMode, focusCycles, data.preferences.pomodoroMinutes, data.preferences.breakMinutes, data.preferences.longBreakMinutes, setData, today]);

  useEffect(() => {
    if (!timerRunning) setSecondsLeft(timerMinutes(timerMode) * 60);
  }, [data.preferences.pomodoroMinutes, data.preferences.breakMinutes, data.preferences.longBreakMinutes, timerMode]);

  useLayoutEffect(() => {
    const root = document.documentElement;
    const colorScheme = window.matchMedia("(prefers-color-scheme: dark)");
    const applyAppearance = () => {
      root.dataset.theme = data.preferences.theme === "system"
        ? (colorScheme.matches ? "dark" : "light")
        : data.preferences.theme;
      root.dataset.themeMode = data.preferences.theme;
      root.dataset.accent = data.preferences.accentColor;
      root.dataset.density = data.preferences.layoutDensity;
      root.dataset.corners = data.preferences.cornerStyle;
      root.dataset.fontSize = data.preferences.fontSize;
      root.dataset.motion = reduceMotion ? "off" : "on";
      const themeColor = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
      if (themeColor) themeColor.content = root.dataset.theme === "dark" ? "#171c1a" : "#f7f8f6";
    };
    applyAppearance();
    if (data.preferences.theme !== "system") return;
    colorScheme.addEventListener("change", applyAppearance);
    return () => colorScheme.removeEventListener("change", applyAppearance);
  }, [
    data.preferences.theme, data.preferences.accentColor, data.preferences.layoutDensity,
    data.preferences.cornerStyle, data.preferences.fontSize, data.preferences.animationsEnabled,
    data.preferences.reducedMotion, reduceMotion,
  ]);

  useEffect(() => {
    if (!hydrated) return;
    persistAppearancePreferences(data.preferences);
  }, [
    hydrated, data.preferences.theme, data.preferences.accentColor, data.preferences.layoutDensity,
    data.preferences.cornerStyle, data.preferences.sidebarCollapsed, data.preferences.animationsEnabled,
    data.preferences.fontSize, data.preferences.reducedMotion,
  ]);

  useEffect(() => {
    if (searchOpen) searchRef.current?.focus();
  }, [searchOpen]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") { event.preventDefault(); setSearchOpen(true); }
      if (event.key === "Escape") { setModal(null); setSearchOpen(false); setFocusMode(false); setMobileNav(false); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!focusMode) return;
    const onTimerKey = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.target instanceof HTMLElement && event.target.closest("button, input, select, textarea, [contenteditable=true]")) return;
      if (event.code === "Space") { event.preventDefault(); toggleTimer(); }
      else if (event.key.toLowerCase() === "r") { event.preventDefault(); resetTimer(); }
      else if (event.key.toLowerCase() === "s") { event.preventDefault(); skipTimer(); }
    };
    window.addEventListener("keydown", onTimerKey);
    return () => window.removeEventListener("keydown", onTimerKey);
  }, [focusMode, timerRunning, secondsLeft, timerMode, focusCycles]);

  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(null), 3600);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  useEffect(() => {
    if (!snoozedUntil) return;
    const timer = window.setTimeout(() => setSnoozedUntil(null), Math.max(0, snoozedUntil - Date.now()));
    return () => window.clearTimeout(timer);
  }, [snoozedUntil]);

  function updatePreferences(patch: Partial<StudyData["preferences"]>) {
    setData((current) => ({ ...current, preferences: { ...current.preferences, ...patch } }));
  }

  function toggleTimer() {
    if (timerRunning) {
      const remaining = timerDeadline.current === null
        ? secondsLeft
        : Math.max(0, Math.ceil((timerDeadline.current - Date.now()) / 1000));
      timerDeadline.current = null;
      setSecondsLeft(remaining);
      setTimerRunning(false);
      return;
    }
    if (secondsLeft <= 0) return;
    timerCompletionHandled.current = false;
    timerDeadline.current = Date.now() + secondsLeft * 1000;
    setTimerRunning(true);
  }

  function selectTimerMode(mode: TimerMode) {
    timerDeadline.current = null;
    timerCompletionHandled.current = false;
    setTimerRunning(false);
    setTimerMode(mode);
    setSecondsLeft(timerMinutes(mode) * 60);
  }

  function resetTimer() {
    selectTimerMode("focus");
  }

  function skipTimer() {
    const nextMode: TimerMode = timerMode === "focus"
      ? ((focusCycles + 1) % 4 === 0 ? "long-break" : "short-break")
      : "focus";
    selectTimerMode(nextMode);
  }

  function regeneratePlan() {
    setData((current) => {
      const finished = current.tasks.filter((task) => task.date === today && task.completed);
      const fresh = dailyPlan({ ...current, tasks: current.tasks.filter((task) => task.date !== today) }, today);
      return { ...current, tasks: [...current.tasks.filter((task) => task.date !== today), ...finished, ...fresh] };
    });
    setToast({ text: "Your plan has been recalculated from your current progress.", tone: "success" });
  }

  function completeTask(task: StudyTask) {
    const updated = !task.completed;
    setData((current) => {
      const tasks = current.tasks.map((item) => item.id === task.id ? { ...item, completed: updated } : item);
      if (!updated) return { ...current, tasks };
      const studySessions = task.kind === "break" ? current.studySessions : [...current.studySessions, { date: today, minutes: task.minutes }];
      if (task.kind === "learn" && task.topicId && !current.completedTopics.includes(task.topicId)) {
        return {
          ...current,
          tasks,
          studySessions,
          completedTopics: [...current.completedTopics, task.topicId],
          revisions: [...current.revisions.filter((item) => item.topicId !== task.topicId), { topicId: task.topicId, step: 0, dueDate: shiftDate(today, reviewIntervals[0]) }],
        };
      }
      if (task.kind === "revision" && task.topicId) {
        const revision = current.revisions.find((item) => item.topicId === task.topicId);
        if (revision) {
          const nextStep = revision.step + 1;
          const revisions = nextStep >= reviewIntervals.length
            ? current.revisions.filter((item) => item.topicId !== task.topicId)
            : current.revisions.map((item) => item.topicId === task.topicId ? { ...item, step: nextStep, dueDate: shiftDate(today, reviewIntervals[nextStep]) } : item);
          return { ...current, tasks, studySessions, revisions };
        }
      }
      return { ...current, tasks, studySessions };
    });
    setToast({ text: updated ? (task.kind === "learn" ? "Topic completed. Its first spaced revision is booked for tomorrow." : "Session checked off. Your study time is logged.") : "Task reopened.", tone: "success" });
  }

  function saveTask(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const topicId = String(form.get("topic") ?? "");
    const kind = String(form.get("kind") ?? "learn") as TaskKind;
    const title = String(form.get("title") ?? "").trim();
    const minutes = Math.max(5, Number(form.get("minutes")) || 30);
    if (!title) { setToast({ text: "Give your study session a name.", tone: "error" }); return; }
    const subjectId = allTopics.find((topic) => topic.id === topicId)?.subjectId ?? String(form.get("subject") || subjects[0].id);
    const item: StudyTask = {
      id: editTask?.id ?? crypto.randomUUID(), date: String(form.get("date") ?? today), subjectId,
      ...(topicId ? { topicId } : {}), kind, title, detail: String(form.get("detail") ?? ""), minutes,
      questions: Math.max(0, Number(form.get("questions")) || 0), completed: editTask?.completed ?? false,
      priority: Number(form.get("priority")) || 40,
    };
    setData((current) => ({ ...current, tasks: editTask ? current.tasks.map((task) => task.id === item.id ? item : task) : [...current.tasks, item] }));
    setEditTask(null); setModal(null); setToast({ text: editTask ? "Study session updated." : "Study session added to your plan.", tone: "success" });
  }

  function savePyq(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const subjectId = String(form.get("subject"));
    const topicId = String(form.get("topic"));
    const attempted = Math.max(1, Number(form.get("attempted")) || 1);
    const correct = Math.min(attempted, Math.max(0, Number(form.get("correct")) || 0));
    const log: QuestionLog = {
      id: crypto.randomUUID(), date: today, year: Number(form.get("year")), subjectId, topicId, attempted, correct,
      minutes: Math.max(1, Number(form.get("minutes")) || attempted * 2), marked: Math.max(0, Number(form.get("marked")) || 0),
    };
    const previousAttempted = data.topicAttempts[topicId] ?? 0;
    const previousCorrect = Math.round(previousAttempted * (data.topicAccuracy[topicId] ?? 0) / 100);
    const total = previousAttempted + attempted;
    setData((current) => ({
      ...current,
      questions: [...current.questions, log],
      topicAttempts: { ...current.topicAttempts, [topicId]: total },
      topicAccuracy: { ...current.topicAccuracy, [topicId]: Math.round((previousCorrect + correct) / total * 100) },
      topicLastPracticed: { ...current.topicLastPracticed, [topicId]: today },
    }));
    setModal(null); setToast({ text: "Practice set recorded. Your topic accuracy was updated.", tone: "success" });
  }

  function saveMock(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const score = Math.max(0, Number(form.get("score")) || 0);
    const total = Math.max(1, Number(form.get("total")) || 100);
    const weakTopics = String(form.get("weakTopics") ?? "").split(",").map((part) => part.trim()).filter(Boolean);
    const accuracyEntry = form.get("accuracy");
    const subjectScores: Record<string, number> = {};
    for (const entry of String(form.get("subjectScores") ?? "").split(",")) {
      const [subjectName, rawScore] = entry.split(":").map((part) => part.trim());
      const subject = subjects.find((item) => item.name.toLowerCase() === subjectName?.toLowerCase() || item.short.toLowerCase() === subjectName?.toLowerCase());
      if (subject && rawScore && Number.isFinite(Number(rawScore))) subjectScores[subject.id] = Number(rawScore);
    }
    const test: MockTest = {
      id: crypto.randomUUID(), name: String(form.get("name") ?? "Mock test").trim() || "Mock test", date: String(form.get("date") ?? today),
      score, total, accuracy: Math.min(100, Math.max(0, accuracyEntry === null || accuracyEntry === "" ? score / total * 100 : Number(accuracyEntry) || 0)),
      negative: Math.max(0, Number(form.get("negative")) || 0), minutes: Math.max(0, Number(form.get("minutes")) || 0),
      timeTarget: Math.max(0, Number(form.get("timeTarget")) || 180),
      subjectScores, weakTopics,
    };
    setData((current) => {
      let tasks = current.tasks;
      for (const name of weakTopics) {
        const match = allTopics.find((topic) => topic.name.toLowerCase() === name.toLowerCase() || topic.id === name);
        if (match) tasks = [...tasks, {
          id: crypto.randomUUID(), date: shiftDate(today, 1), subjectId: match.subjectId, topicId: match.id, kind: "pyq",
          title: `Mock review · ${match.name}`, detail: `Review the mistake from ${test.name} and solve a few related problems.`,
          minutes: 45, questions: 8, completed: false, priority: 72,
        }];
      }
      return { ...current, mocks: [...current.mocks, test], tasks };
    });
    setModal(null); setToast({ text: `Mock saved${weakTopics.length ? " — review practice was added for tomorrow" : ""}.`, tone: "success" });
  }

  function markDay(success: boolean) {
    setData((current) => ({ ...current, successfulDays: success ? [...new Set([...current.successfulDays, today])] : current.successfulDays.filter((day) => day !== today) }));
    setToast({ text: success ? "Day marked as a win. Keep your streak alive!" : "Day saved as a work in progress.", tone: "success" });
  }

  async function signOut() {
    if (!supabase) return;
    try {
      await flushCloudData();
    } catch (error) {
      console.error("Could not sync study data before signing out:", error);
      setToast({ text: "Your latest changes could not be synced. You're still signed in; try again.", tone: "error" });
      return;
    }
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      resetTimer();
      setFocusMode(false);
      setShowLanding(true);
    } catch (error) {
      console.error("Could not sign out:", error);
      setToast({ text: "Sign out failed. Try again.", tone: "error" });
    }
  }

  async function handleRetryCloudSync() {
    setSyncRetrying(true);
    try {
      await retryCloudSync();
      setToast({ text: "Cloud sync restored. Your study data is saved.", tone: "success" });
    } catch (error) {
      console.error("Could not retry cloud study-data sync:", error);
      setToast({ text: "Cloud sync is still unavailable. Check the table setup and try again.", tone: "error" });
    } finally {
      setSyncRetrying(false);
    }
  }

  async function allowNotifications() {
    if (!("Notification" in window)) { setToast({ text: "This browser does not support notifications.", tone: "error" }); return; }
    const permission = await Notification.requestPermission();
    setToast({ text: permission === "granted" ? "Study reminders are enabled for this browser." : "Notification permission was not granted.", tone: permission === "granted" ? "success" : "error" });
  }

  if (!ready || !hydrated) return <div className="loading-screen"><span className="brand-icon"><GraduationCap size={21} /></span><span>Opening your study desk…</span></div>;
  if (!session && showLanding) return <LandingPage
    accountEnabled={Boolean(supabase)}
    themeMode={data.preferences.theme}
    onThemeChange={(theme) => updatePreferences({ theme })}
    onExplore={() => setShowLanding(false)}
    onSignIn={() => { setAuthMode("sign-in"); setShowLanding(false); }}
    onSignUp={() => { setAuthMode("sign-up"); setShowLanding(false); }}
  />;
  if (supabase && !session) return <AuthGate initialMode={authMode} onBack={() => setShowLanding(true)} />;

  const metadataName = session?.user.user_metadata?.full_name ?? session?.user.user_metadata?.name;
  const preferredName = typeof metadataName === "string" ? metadataName.trim() : "";
  const namePart = (preferredName || session?.user.email?.split("@")[0] || "there").split(/[.\s_-]+/)[0] || "there";
  const firstName = `${namePart.charAt(0).toLocaleUpperCase()}${namePart.slice(1)}`;
  const mainContent = (() => {
    switch (page) {
      case "Dashboard": return <Dashboard data={data} firstName={firstName} todayTasks={todayTasks} completedToday={completedToday} syllabusPct={syllabusPct} questionsDone={questionsDone} questionsAllTime={questionsAllTime} questionGoal={questionGoal} hoursToday={hoursToday} dueRevisions={dueRevisions.length} countdown={countdown} nextTask={nextTask} recommendedSubject={recommendedSubject} onGo={setPage} onComplete={completeTask} onFocus={() => { setSelectedTimerTaskId(nextTask?.id ?? ""); setFocusMode(true); }} onPlan={regeneratePlan} onDay={markDay} />;
      case "Today's Tasks": return <TodayPage tasks={todayTasks} today={today} goal={data.preferences.dailyHours * 60} doneMinutes={data.studySessions.filter((item) => item.date === today).reduce((sum, item) => sum + item.minutes, 0)} onComplete={completeTask} onEdit={(task) => { setEditTask(task); setModal("task"); }} onStartTimer={(task) => { setSelectedTimerTaskId(task.id); setFocusMode(true); }} onAdd={() => { setEditTask(null); setModal("task"); }} onPlan={regeneratePlan} onDay={markDay} questionsDone={questionsDone} questionGoal={questionGoal} />;
      case "My Syllabus": return <SyllabusPage data={data} subjectId={subjectTab} query={query} onSubject={setSubjectTab} onToggle={(topicId) => setData((current) => {
        const completed = current.completedTopics.includes(topicId);
        return { ...current, completedTopics: completed ? current.completedTopics.filter((id) => id !== topicId) : [...current.completedTopics, topicId], revisions: completed ? current.revisions.filter((item) => item.topicId !== topicId) : [...current.revisions.filter((item) => item.topicId !== topicId), { topicId, step: 0, dueDate: shiftDate(today, 1) }] };
      })} onNote={(topicId) => { setSelectedNoteTopicId(topicId); setPage("Concept Notes"); }} />;
      case "Concept Notes": return <ConceptNotesPage
        data={data}
        initialTopicId={selectedNoteTopicId}
        onSave={(topicId, note) => setData((current) => {
          const topicNotes = { ...current.topicNotes };
          if (note.trim()) topicNotes[topicId] = note;
          else delete topicNotes[topicId];
          return { ...current, topicNotes };
        })}
      />;
      case "Subject Priorities": return <PrioritiesPage data={data} onStart={(topic) => { setEditTask({ id: "", date: today, subjectId: topic.subjectId, topicId: topic.id, kind: "learn", title: topic.name, detail: "", minutes: 60, questions: 0, completed: false, priority: 60 }); setModal("task"); }} />;
      case "PYQ Tracker": return <PyqPage data={data} onAdd={() => setModal("pyq")} />;
      case "Revision Planner": return <RevisionPage data={data} onComplete={(topicId) => setData((current) => {
        const rev = current.revisions.find((item) => item.topicId === topicId);
        if (!rev) return current;
        const step = rev.step + 1;
        return { ...current, revisions: step >= reviewIntervals.length ? current.revisions.filter((item) => item.topicId !== topicId) : current.revisions.map((item) => item.topicId === topicId ? { ...item, step, dueDate: shiftDate(today, reviewIntervals[step]) } : item), studySessions: [...current.studySessions, { date: today, minutes: 25 }] };
      })} />;
      case "Mock Tests": return <MocksPage data={data} onAdd={() => setModal("mock")} />;
      case "Analytics": return <AnalyticsPage data={data} />;
      case "Settings": return <SettingsPage
        data={data}
        section={settingsSection}
        onSection={setSettingsSection}
        onUpdate={updatePreferences}
        onProficiency={(subjectId, value) => setData((current) => ({ ...current, subjectProficiency: { ...current.subjectProficiency, [subjectId]: value } }))}
        onNotify={allowNotifications}
        onSignOut={signOut}
        signedIn={Boolean(session)}
      />;
    }
  })();

  return <MotionConfig reducedMotion={reduceMotion ? "always" : "user"}>
  <div className={`gate-app ${focusMode ? "focus-mode" : ""} ${sidebarCollapsed ? "sidebar-collapsed" : ""}`}>
    {!focusMode && <aside id="gate-navigation" className={`gate-sidebar ${mobileNav ? "nav-open" : ""}`} aria-label="Primary navigation">
      <a className="gate-brand" href="#" onClick={(event) => { event.preventDefault(); setPage("Dashboard"); }}><span className="brand-icon"><GraduationCap size={21} /></span><span>Prep<span>Orbit</span></span><i>GATE 2027</i></a>
      <div className="exam-chip"><span className="live-dot" /><span>GATE CSE 2027</span><strong>{countdown === null ? "Set date" : `${countdown}d`}</strong></div>
      <p className="side-label">YOUR PREP</p>
      <nav className="gate-nav">{navItems.map(({ label, icon: Icon }) => <button key={label} title={sidebarCollapsed ? label : undefined} aria-label={label} onClick={() => { setPage(label); setMobileNav(false); }} className={page === label ? "current" : ""}><Icon size={17} /><span>{label}</span>{label === "Revision Planner" && dueRevisions.length > 0 && <b>{dueRevisions.length}</b>}</button>)}</nav>
      <div className="side-bottom">
        <div className="streak-card"><div className="streak-flame"><Flame size={17} /></div><div><strong>{streakCount(data)} day streak</strong><small>One session at a time</small></div><ArrowUpRight size={14} /></div>
        <div className="side-user"><span>{session?.user.email?.slice(0, 1).toUpperCase() ?? "S"}</span><div><strong>{session?.user.email?.split("@")[0] ?? "Study space"}</strong><small>{supabase ? "Synced to your account" : "Saved on this device"}</small></div><button aria-label="Settings" onClick={() => setPage("Settings")}><Settings size={16} /></button></div>
      </div>
    </aside>}
    <main className="gate-main">
      {!focusMode && <header className="gate-topbar">
        <button className="sidebar-toggle" onClick={() => updatePreferences({ sidebarCollapsed: !sidebarCollapsed })} aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"} title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}><span className="desktop-sidebar-icon">{sidebarCollapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}</span></button>
        <button className="mobile-menu" onClick={() => setMobileNav((open) => !open)} aria-label="Toggle navigation" aria-expanded={mobileNav} aria-controls="gate-navigation"><Menu size={19} /></button>
        <div className="crumb"><span>Study desk</span><ChevronRight size={14} /><strong>{page}</strong></div>
        <div className="top-actions">
          <button className="global-search" onClick={() => setSearchOpen(true)}><Search size={15} /><span>Search topics, subjects...</span><kbd><Command size={10} /> K</kbd></button>
          <ThemeToggle mode={data.preferences.theme} onChange={(theme) => updatePreferences({ theme })} />
          <div className="notification-anchor"><button className={`icon-action ${notificationsOpen ? "notification-active" : ""}`} title="Notifications" aria-label="Notifications" onClick={() => setNotificationsOpen((open) => !open)}><Bell size={17} />{dueRevisions.length > 0 && <i />}</button>{notificationsOpen && <NotificationCenter dueCount={dueRevisions.length} nextTask={nextTask} snoozed={Boolean(snoozedUntil && snoozedUntil > Date.now())} onResume={() => setSnoozedUntil(null)} onClose={() => setNotificationsOpen(false)} onEnable={allowNotifications} onSnooze={() => { setSnoozedUntil(Date.now() + 30 * 60 * 1000); setNotificationsOpen(false); setToast({ text: "In-app reminders snoozed for 30 minutes.", tone: "success" }); }} />}</div>
          <button className="user-button" onClick={() => setPage("Settings")}><span className="user-avatar">{session?.user.email?.slice(0, 1).toUpperCase() ?? "S"}</span><ChevronDown size={13} /></button>
        </div>
      </header>}
      {cloudError && <div className="sync-warning"><Database size={15} /> Cloud sync has a problem. Your changes remain in this session; check the Supabase table setup.{cloudLoadBlocked && <button disabled={syncRetrying} onClick={() => void handleRetryCloudSync()}>{syncRetrying ? "Retrying…" : "Retry sync"}</button>}<button onClick={() => setToast({ text: "Run supabase/schema.sql in your Supabase project's SQL Editor.", tone: "error" })}>Setup help</button></div>}
      <div className="gate-content">{mainContent}</div>
    </main>
    <AnimatePresence>
      {modal && <ModalFrame onClose={() => { setModal(null); setEditTask(null); }}>
        {modal === "task" && <TaskForm task={editTask} today={today} onSave={saveTask} onDelete={editTask?.id ? () => { setData((current) => ({ ...current, tasks: current.tasks.filter((task) => task.id !== editTask.id) })); setModal(null); setToast({ text: "Study session removed.", tone: "success" }); } : undefined} />}
        {modal === "pyq" && <PyqForm onSave={savePyq} />}
        {modal === "mock" && <MockForm onSave={saveMock} today={today} />}
      </ModalFrame>}
      {searchOpen && <SearchModal value={query} inputRef={searchRef} onChange={setQuery} onClose={() => setSearchOpen(false)} onNavigate={(target, subject) => { setPage(target); if (subject) setSubjectTab(subject); setSearchOpen(false); setQuery(""); }} />}
      {focusMode && <FocusOverlay seconds={secondsLeft} totalSeconds={timerMinutes(timerMode) * 60} mode={timerMode} running={timerRunning} tasks={timerTasks} selectedTaskId={selectedTimerTaskId} selectedTask={selectedTimerTask} onTaskChange={setSelectedTimerTaskId} onSelectMode={selectTimerMode} onSaveDuration={(mode, minutes) => {
        timerDeadline.current = null;
        timerCompletionHandled.current = false;
        setTimerRunning(false);
        setData((current) => ({ ...current, preferences: { ...current.preferences, [mode === "focus" ? "pomodoroMinutes" : mode === "short-break" ? "breakMinutes" : "longBreakMinutes"]: minutes } }));
        setSecondsLeft(minutes * 60);
      }} onToggle={toggleTimer} onReset={resetTimer} onSkip={skipTimer} onExit={() => setFocusMode(false)} onComplete={() => { if (selectedTimerTask) completeTask(selectedTimerTask); }} />}
    </AnimatePresence>
    {toast && <motion.div className={`gate-toast ${toast.tone ?? "success"}`} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}><span>{toast.tone === "error" ? <X size={15} /> : <Check size={15} />}</span>{toast.text}<button onClick={() => setToast(null)} aria-label="Dismiss"><X size={14} /></button></motion.div>}
  </div>
  </MotionConfig>;
}

function Dashboard({ data, firstName, todayTasks, completedToday, syllabusPct, questionsDone, questionsAllTime, questionGoal, hoursToday, dueRevisions, countdown, nextTask, recommendedSubject, onGo, onComplete, onFocus, onPlan, onDay }: {
  data: StudyData; firstName: string; todayTasks: StudyTask[]; completedToday: number; syllabusPct: number; questionsDone: number; questionsAllTime: number; questionGoal: number; hoursToday: number; dueRevisions: number; countdown: number | null; nextTask?: StudyTask; recommendedSubject?: Subject;
  onGo: (page: Page) => void; onComplete: (task: StudyTask) => void; onFocus: () => void; onPlan: () => void; onDay: (success: boolean) => void;
}) {
  const topSubjects = subjects.slice(0, 5).map((subject) => ({ ...subject, progress: Math.round(subject.topics.filter((topic) => data.completedTopics.includes(topic.id)).length / subject.topics.length * 100) }));
  const mock = [...data.mocks].sort((a, b) => b.date.localeCompare(a.date))[0];
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const performanceScore = Math.round(
    (todayTasks.length ? completedToday / todayTasks.length * 60 : 0)
    + (data.preferences.dailyHours ? Math.min(1, hoursToday / data.preferences.dailyHours) * 25 : 0)
    + (questionGoal ? Math.min(1, questionsDone / questionGoal) * 15 : 0),
  );
  return <div className="page-stack">
    <div className="dashboard-hero">
      <div><p className="overline"><span className="sunmark">✳</span> {new Intl.DateTimeFormat("en", { weekday: "long", month: "long", day: "numeric" }).format(new Date()).toUpperCase()} <span className="overline-divider">·</span> YOUR PREP, IN FOCUS</p><h1>{greeting}, {firstName}.</h1><p className="muted-intro">The next few hours can move you closer to your goal.</p></div>
      <div className="countdown-card"><div className="countdown-icon"><Calendar size={17} /></div><div><small>COUNTDOWN TO GATE</small><strong><b>{countdown ?? "—"}</b> {countdown === null ? "days" : countdown === 1 ? "day" : "days"}</strong><span>{data.preferences.examDate ? `Exam date · ${dateLabel(data.preferences.examDate, { month: "long", day: "numeric", year: "numeric" })}` : "Set your exam date in Settings"}</span></div><div className="countdown-orbit"><span /></div></div>
    </div>
    <div className="metric-grid">
      <Metric icon={<Clock3 size={17} />} label="Study time today" value={`${hoursToday.toFixed(1)}h`} foot={`of ${data.preferences.dailyHours}h daily target`} tone="sage" />
      <Metric icon={<BookOpen size={17} />} label="Syllabus covered" value={`${syllabusPct}%`} foot={`${data.completedTopics.length} of ${allTopics.length} topics`} tone="lilac" />
      <Metric icon={<Brain size={17} />} label="PYQs solved today" value={questionsDone.toLocaleString()} foot={`${questionsAllTime} total · ${Math.max(0, questionGoal - questionsDone)} to daily target`} tone="peach" />
      <Metric icon={<CalendarCheck size={17} />} label="Revisions due" value={dueRevisions} foot={dueRevisions ? "Ready for a quick recall" : "You're all caught up"} tone="blue" />
    </div>
    <section className="right-now-card">
      <div className="right-now-decoration"><span /><i /><b /></div>
      <div className="right-now-copy"><p className="overline"><Sparkles size={13} /> WHAT SHOULD I STUDY RIGHT NOW?</p><h2>{nextTask?.title ?? "Your plan is clear for now."}</h2><p>{nextTask?.detail ?? "Add study hours or refresh your plan to get your next recommended step."}</p><div className="recommendation-tags"><span><Clock3 size={13} /> {nextTask ? `${nextTask.minutes} min` : "Ready when you are"}</span>{recommendedSubject && <span><span className="mini-dot" style={{ background: recommendedSubject.color }} />{recommendedSubject.name}</span>}{nextTask && <span className={`priority-chip ${priorityLabel(nextTask.priority).toLowerCase().replace(" ", "-")}`}>{priorityLabel(nextTask.priority)} priority</span>}</div><div className="right-now-actions"><button className="button-primary" onClick={onFocus}><Play size={15} fill="currentColor" /> Start focus</button><button className="button-quiet" onClick={() => onGo("Today's Tasks")}>See full plan <ChevronRight size={15} /></button></div></div>
      <div className="recommendation-aside"><div className="recommendation-aside-top"><span>YOUR NEXT MOVE</span><span className="as-mark">✳</span></div><div className="next-ring"><div><strong>{nextTask ? nextTask.minutes : 0}</strong><small>MIN</small></div></div><small className="aside-note">{recommendedSubject?.short ?? "STUDY PLAN"} <span>·</span> {nextTask?.kind.toUpperCase() ?? "READY"}</small></div>
    </section>
    <div className="dashboard-columns">
      <section className="surface today-panel">
        <SectionHeading eyebrow="THE PLAN" title="Today's study plan" count={`${completedToday}/${todayTasks.length}`} action="View schedule" onAction={() => onGo("Today's Tasks")} />
        {todayTasks.length ? <div className="dash-task-list">{todayTasks.slice(0, 5).map((task) => <TaskLine key={task.id} task={task} onToggle={() => onComplete(task)} />)}</div> : <EmptyInline text="No sessions yet. Refresh your plan to get started." />}
        <div className="panel-foot"><span><span className="duration-dot" />{todayTasks.reduce((sum, task) => sum + task.minutes, 0)} min planned</span><button onClick={onPlan}><Zap size={13} /> Refresh plan</button></div>
      </section>
      <section className="surface subject-panel">
        <SectionHeading eyebrow="BIG PICTURE" title="Subject progress" action="Full syllabus" onAction={() => onGo("My Syllabus")} />
        <div className="subject-progress-list">{topSubjects.map((subject) => <div className="subject-progress" key={subject.id}><div className="subject-progress-title"><span className="subject-dot" style={{ background: subject.color }} /><span>{subject.name}</span><strong>{subject.progress}%</strong></div><Meter value={subject.progress} color={subject.color} /></div>)}</div>
        <div className="panel-foot"><span>{subjects.length} subjects · {allTopics.length} topics</span><span className="faint">Planning rank is not predicted marks</span></div>
      </section>
    </div>
    <div className="dashboard-columns lower-columns">
      <section className="surface insight-panel">
        <SectionHeading eyebrow="PERFORMANCE SNAPSHOT" title="Your momentum" action="Explore analytics" onAction={() => onGo("Analytics")} />
        <div className="momentum-chart"><ResponsiveContainer width="100%" height="100%"><ComposedChart data={weeklyStudyData(data)} margin={{ left: -18, right: 7, top: 10, bottom: 0 }}><CartesianGrid stroke="#eef0eb" vertical={false} /><XAxis dataKey="day" tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: "#999e97" }} /><YAxis tickLine={false} axisLine={false} tick={{ fontSize: 9, fill: "#a6aaa4" }} /><Tooltip contentStyle={{ borderRadius: 10, border: "1px solid #e8ebe5", fontSize: 11 }} /><Bar dataKey="hours" name="Study hours" fill="#9bb398" radius={[4, 4, 0, 0]} barSize={20} /><Line dataKey="target" name="Daily target" stroke="#d6b77c" strokeDasharray="4 4" dot={false} strokeWidth={1.5} /></ComposedChart></ResponsiveContainer></div>
        <div className="chart-legend"><span><i className="legend-green" />Study hours</span><span><i className="legend-gold" />Daily target</span></div>
      </section>
      <section className="surface right-panel">
        <SectionHeading eyebrow="NEXT UP" title="A few things to revisit" action="Revision planner" onAction={() => onGo("Revision Planner")} />
        {dueRevisions ? data.revisions.filter((item) => item.dueDate <= localDate()).slice(0, 3).map((revision) => {
          const topic = allTopics.find((item) => item.id === revision.topicId);
          const subject = subjects.find((item) => item.id === topic?.subjectId);
          return <div className="revision-mini" key={revision.topicId}><span className="rev-calendar">{dateLabel(revision.dueDate, { day: "numeric" })}</span><div><strong>{topic?.name}</strong><small>{subject?.short} · Review {revision.step + 1}</small></div><ChevronRight size={15} /></div>;
        }) : <EmptyInline text="No revisions due. Topics you complete will appear here." />}
        <div className="mock-spotlight"><div className="mock-spotlight-icon"><Trophy size={15} /></div><div><small>LATEST MOCK RESULT</small><strong>{mock ? `${mock.score}/${mock.total} · ${Math.round(mock.score / mock.total * 100)}%` : "Your first test is waiting"}</strong></div><button onClick={() => onGo("Mock Tests")} aria-label="View mock tests"><ChevronRight size={15} /></button></div>
      </section>
    </div>
    <div className="daily-review-bar"><div><span className="review-check"><Check size={15} /></span><div><strong>Wrap up your day</strong><small>{completedToday} sessions complete · {questionsDone} questions logged today · Daily score {performanceScore}/100</small></div></div><div><button className={`review-day-btn ${data.successfulDays.includes(localDate()) ? "marked" : ""}`} onClick={() => onDay(true)}><Sparkles size={14} />{data.successfulDays.includes(localDate()) ? "Day marked as a win" : "Mark day as successful"}</button><button className="review-text-btn" onClick={() => onDay(false)}>Still in progress</button></div></div>
  </div>;
}

function TodayPage({ tasks, today, goal, doneMinutes, questionsDone, questionGoal, onComplete, onEdit, onStartTimer, onAdd, onPlan, onDay }: {
  tasks: StudyTask[]; today: string; goal: number; doneMinutes: number; questionsDone: number; questionGoal: number;
  onComplete: (task: StudyTask) => void; onEdit: (task: StudyTask) => void; onStartTimer: (task: StudyTask) => void; onAdd: () => void; onPlan: () => void; onDay: (success: boolean) => void;
}) {
  const progress = goal ? Math.min(100, Math.round(doneMinutes / goal * 100)) : 0;
  return <div className="page-stack">
    <PageTitle eyebrow={dateLabel(today, { weekday: "long", month: "long", day: "numeric" }).toUpperCase()} title="Today's tasks" subtitle="A realistic plan, picked from your syllabus progress and recent results." action={<><button className="button-secondary" onClick={onPlan}><Zap size={14} /> Rebuild plan</button><button className="button-primary" onClick={onAdd}><Plus size={15} /> Add session</button></>} />
    <div className="today-overview surface"><div><span className="overline">STUDY TARGET</span><strong>{Math.floor(doneMinutes / 60)}h {doneMinutes % 60}m <small>/ {Math.floor(goal / 60)}h {goal % 60}m</small></strong><Meter value={progress} color="#779373" /><p>{progress}% of your time target completed</p></div><div className="overview-divider" /><div><span className="overline">QUESTION PRACTICE</span><strong>{questionsDone} <small>/ {questionGoal} questions</small></strong><Meter value={Math.min(100, questionsDone / questionGoal * 100)} color="#8f82b4" /><p>Log a PYQ set to update this counter.</p></div><div className="day-ring"><div><strong>{tasks.filter((task) => task.completed).length}<span>/{tasks.length}</span></strong><small>SESSIONS</small></div></div></div>
    <section className="surface schedule-surface"><SectionHeading eyebrow="YOUR SCHEDULE" title={`${tasks.length} focused sessions`} count={`${tasks.reduce((sum, task) => sum + task.minutes, 0)} min planned`} />
      {!tasks.length && <EmptyInline text="Your plan is ready to build. Use Rebuild plan to create today's study sessions." />}
      <div className="schedule-list">{tasks.map((task, index) => <ScheduleTask key={task.id} task={task} index={index} onComplete={() => onComplete(task)} onEdit={() => onEdit(task)} onStartTimer={() => onStartTimer(task)} />)}</div>
      <button className="add-session-line" onClick={onAdd}><Plus size={15} /> Add a custom study session</button>
    </section>
    <div className="daily-review-bar"><div><span className="review-check"><Check size={15} /></span><div><strong>Done for today?</strong><small>Keep it honest; consistency beats perfection.</small></div></div><div><button className="review-day-btn" onClick={() => onDay(true)}><Sparkles size={14} />Mark as a win</button><button className="review-text-btn" onClick={() => onDay(false)}>Mark incomplete</button></div></div>
  </div>;
}

function SyllabusPage({ data, subjectId, query, onSubject, onToggle, onNote }: {
  data: StudyData; subjectId: string; query: string; onSubject: (id: string) => void; onToggle: (topicId: string) => void; onNote: (topicId: string) => void;
}) {
  const selected = subjects.find((item) => item.id === subjectId) ?? subjects[0];
  const filtered = selected.topics.filter((topic) => `${topic.name} ${selected.name}`.toLowerCase().includes(query.toLowerCase()));
  const completed = selected.topics.filter((topic) => data.completedTopics.includes(topic.id)).length;
  return <div className="page-stack">
    <PageTitle eyebrow="THE COMPLETE CHECKLIST" title="My syllabus" subtitle="Track every topic. A completed topic automatically enters your spaced-revision cycle." action={<div className="syllabus-completion"><strong>{data.completedTopics.length}</strong><span> / {allTopics.length} topics · {Math.round(data.completedTopics.length / allTopics.length * 100)}%</span></div>} />
    <div className="syllabus-layout">
      <aside className="surface syllabus-subject-list"><span className="overline">11 SUBJECTS</span>{subjects.map((subject) => { const count = subject.topics.filter((topic) => data.completedTopics.includes(topic.id)).length; return <button key={subject.id} className={subject.id === selected.id ? "selected" : ""} onClick={() => onSubject(subject.id)}><i style={{ background: subject.color }} /><span>{subject.name}<small>{count}/{subject.topics.length} topics</small></span><ChevronRight size={14} /></button>; })}</aside>
      <section className="surface syllabus-topics"><div className="syllabus-topic-header"><div><span className="overline">SUBJECT {String(selected.rank).padStart(2, "0")} · PLANNING ORDER</span><h2>{selected.name}</h2><p>{completed} of {selected.topics.length} concepts marked done</p></div><div className="subject-progress-big"><strong>{Math.round(completed / selected.topics.length * 100)}%</strong><span>complete</span></div></div><Meter value={completed / selected.topics.length * 100} color={selected.color} /><div className="topic-list">{filtered.map((topic, index) => { const done = data.completedTopics.includes(topic.id); const accuracy = data.topicAccuracy[topic.id]; const revision = data.revisions.find((item) => item.topicId === topic.id); return <div className={`syllabus-topic ${done ? "done" : ""}`} key={topic.id}><button className={`topic-check ${done ? "checked" : ""}`} onClick={() => onToggle(topic.id)} aria-label={done ? `Mark ${topic.name} incomplete` : `Mark ${topic.name} complete`}>{done && <Check size={13} />}</button><span className="topic-number">{String(index + 1).padStart(2, "0")}</span><div className="topic-copy"><strong>{topic.name}</strong><div><span>{done ? "Completed" : "Not started"}</span>{accuracy !== undefined && <span>· {accuracy}% accuracy</span>}{revision && <span>· Review {dateLabel(revision.dueDate)}</span>}</div></div><button className="topic-notes" title={data.topicNotes[topic.id]?.trim() ? "Edit concept note" : "Add concept note"} aria-label={data.topicNotes[topic.id]?.trim() ? `Edit note for ${topic.name}` : `Add note for ${topic.name}`} onClick={() => onNote(topic.id)}><MoreHorizontal size={17} /></button></div>; })}{!filtered.length && <EmptyInline text="No topics match your search." />}</div><div className="syllabus-caveat"><ShieldCheck size={15} /> Topic list follows the syllabus breakdown in your project brief. Verify against the official GATE 2027 notification when published.</div></section>
    </div>
  </div>;
}

function ConceptNotesPage({ data, initialTopicId, onSave }: {
  data: StudyData; initialTopicId: string; onSave: (topicId: string, note: string) => void;
}) {
  const firstNotedTopic = allTopics.find((topic) => data.topicNotes[topic.id]?.trim());
  const [selectedTopicId, setSelectedTopicId] = useState(initialTopicId || firstNotedTopic?.id || allTopics[0]?.id || "");
  const [filter, setFilter] = useState("");
  const [draft, setDraft] = useState(data.topicNotes[selectedTopicId] ?? "");
  const selectedTopic = allTopics.find((topic) => topic.id === selectedTopicId);
  const selectedSubject = subjects.find((subject) => subject.id === selectedTopic?.subjectId);
  const savedNote = data.topicNotes[selectedTopicId] ?? "";
  const hasChanges = draft !== savedNote;
  const notedCount = allTopics.filter((topic) => data.topicNotes[topic.id]?.trim()).length;
  const visibleTopics = allTopics.filter((topic) => {
    const subject = subjects.find((item) => item.id === topic.subjectId);
    return `${topic.name} ${subject?.name ?? ""}`.toLowerCase().includes(filter.trim().toLowerCase());
  });

  useEffect(() => {
    if (!initialTopicId) return;
    setSelectedTopicId(initialTopicId);
    setDraft(data.topicNotes[initialTopicId] ?? "");
  }, [initialTopicId]);

  function saveNote() {
    if (!selectedTopicId || !hasChanges) return;
    onSave(selectedTopicId, draft);
  }

  function selectTopic(topicId: string) {
    if (selectedTopicId && hasChanges) onSave(selectedTopicId, draft);
    setSelectedTopicId(topicId);
    setDraft(data.topicNotes[topicId] ?? "");
  }

  return <div className="page-stack">
    <PageTitle eyebrow="REMEMBER WHAT YOU LEARN" title="Concept notes" subtitle="Save the definitions, formulas, shortcuts, and examples you want to recall later." action={<div className="syllabus-completion"><strong>{notedCount}</strong><span> / {allTopics.length} concepts noted</span></div>} />
    <div className="notes-layout">
      <aside className="surface notes-library">
        <label className="notes-search"><Search size={15} /><input aria-label="Search concepts" placeholder="Find a concept..." value={filter} onChange={(event) => setFilter(event.target.value)} /></label>
        <div className="notes-topic-list">
          {visibleTopics.map((topic) => {
            const subject = subjects.find((item) => item.id === topic.subjectId);
            const hasNote = Boolean(data.topicNotes[topic.id]?.trim());
            return <button key={topic.id} className={`notes-topic-item ${topic.id === selectedTopicId ? "selected" : ""}`} onClick={() => selectTopic(topic.id)}>
              <span className="notes-topic-icon"><StickyNote size={15} /></span>
              <span className="notes-topic-copy"><strong>{topic.name}</strong><small>{subject?.short ?? "GATE CSE"} · {hasNote ? "Note saved" : "Add a reminder"}</small></span>
              {hasNote && <span className="notes-saved-dot" aria-label="Has saved note" />}
            </button>;
          })}
          {!visibleTopics.length && <EmptyInline text="No concepts match your search." />}
        </div>
      </aside>
      <section className="surface notes-editor">
        {selectedTopic && <form onSubmit={(event) => { event.preventDefault(); saveNote(); }}>
          <div className="notes-editor-heading">
            <div><span className="overline">{selectedSubject?.name ?? "GATE CSE"}</span><h2>{selectedTopic.name}</h2><p>Keep the key idea short enough to review before practice.</p></div>
            <span className="notes-editor-icon"><StickyNote size={18} /></span>
          </div>
          <label className="notes-field-label" htmlFor="concept-note">Your reminder</label>
          <textarea id="concept-note" value={draft} onChange={(event) => setDraft(event.target.value)} onBlur={saveNote} placeholder="Capture a definition, formula, shortcut, or example you want to remember." />
          <div className="notes-editor-footer">
            <p className="notes-save-state" role="status">{hasChanges ? "Unsaved changes" : savedNote.trim() ? "Saved to your study space" : "Notes are saved with your study data"}</p>
            <div className="notes-editor-actions">
              {savedNote.trim() && <button type="button" className="button-secondary compact" onClick={() => { setDraft(""); onSave(selectedTopicId, ""); }}>Clear note</button>}
              <button className="button-primary" type="submit" disabled={!hasChanges}><Check size={14} /> Save note</button>
            </div>
          </div>
        </form>}
      </section>
    </div>
  </div>;
}

function PrioritiesPage({ data, onStart }: { data: StudyData; onStart: (topic: { id: string; name: string; subjectId: string }) => void }) {
  const rows = subjects.map((subject) => {
    const topics = subject.topics.map((topic) => ({ ...topic, score: priorityScore(data, subject, topic), accuracy: data.topicAccuracy[topic.id] }));
    const weakest = topics.filter((topic) => topic.accuracy !== undefined).sort((a, b) => (a.accuracy ?? 0) - (b.accuracy ?? 0))[0];
    return { ...subject, score: Math.round(topics.reduce((sum, topic) => sum + topic.score, 0) / topics.length), weakest, done: topics.filter((topic) => data.completedTopics.includes(topic.id)).length, topics };
  }).sort((a, b) => b.score - a.score);
  return <div className="page-stack"><PageTitle eyebrow="ADAPTIVE PLANNING" title="Subject priorities" subtitle="Priority blends your initial study order with syllabus progress, revision due dates, and your recorded accuracy." action={<span className="heuristic-tag"><ShieldCheck size={14} /> Study heuristic · not marks prediction</span>} /><div className="notice-banner"><Sparkles size={17} /><p><strong>How prioritization works</strong><br />Earlier subjects in your starting order get a small planning boost. Unstarted topics, low accuracy, and due revisions increase urgency. This is not a forecast of exam marks or a claim based on analyzed historical papers.</p></div><div className="priority-list">{rows.map((subject, index) => <section className="surface priority-row" key={subject.id}><div className="priority-rank">{String(index + 1).padStart(2, "0")}</div><span className="priority-subject-dot" style={{ background: subject.color }} /><div className="priority-main"><div className="priority-name"><strong>{subject.name}</strong><span className={`priority-chip ${priorityLabel(subject.score).toLowerCase().replace(" ", "-")}`}>{priorityLabel(subject.score)}</span></div><div className="priority-meta"><span>{subject.done}/{subject.topics.length} topics covered</span>{subject.weakest && <span>· Lowest accuracy: {subject.weakest.name} ({subject.weakest.accuracy}%)</span>}</div><Meter value={subject.done / subject.topics.length * 100} color={subject.color} /></div><div className="priority-score"><strong>{subject.score}</strong><small>focus score</small></div><button className="button-secondary compact" onClick={() => { const topic = subject.weakest ?? subject.topics.find((item) => !data.completedTopics.includes(item.id)) ?? subject.topics[0]; onStart({ ...topic, subjectId: subject.id }); }}><Plus size={14} /> Plan</button></section>)}</div></div>;
}

function PyqPage({ data, onAdd }: { data: StudyData; onAdd: () => void }) {
  const bySubject = subjects.map((subject) => {
    const logs = data.questions.filter((item) => item.subjectId === subject.id);
    const attempted = logs.reduce((sum, item) => sum + item.attempted, 0);
    const correct = logs.reduce((sum, item) => sum + item.correct, 0);
    return { ...subject, attempted, correct, accuracy: attempted ? Math.round(correct / attempted * 100) : 0, marked: logs.reduce((sum, item) => sum + item.marked, 0) };
  }).sort((a, b) => b.attempted - a.attempted);
  const accuracy = data.questions.reduce((sum, item) => sum + item.correct, 0) / Math.max(1, data.questions.reduce((sum, item) => sum + item.attempted, 0)) * 100;
  return <div className="page-stack"><PageTitle eyebrow="PRACTICE WITH PURPOSE" title="PYQ tracker" subtitle="Log question sets by exam year, subject, and topic. Your topic accuracy feeds the study recommender." action={<button className="button-primary" onClick={onAdd}><Plus size={15} /> Log question set</button>} /><div className="metric-grid pyq-metrics"><Metric icon={<Brain size={17} />} label="Questions attempted" value={data.questions.reduce((sum, item) => sum + item.attempted, 0)} foot="From your recorded sets" tone="sage" /><Metric icon={<Target size={17} />} label="Overall accuracy" value={`${Math.round(accuracy)}%`} foot="Correct ÷ attempted" tone="lilac" /><Metric icon={<Clock3 size={17} />} label="Time invested" value={`${Math.round(data.questions.reduce((sum, item) => sum + item.minutes, 0) / 60 * 10) / 10}h`} foot="Recorded practice time" tone="peach" /><Metric icon={<Circle size={17} />} label="Flagged for review" value={data.questions.reduce((sum, item) => sum + item.marked, 0)} foot="Questions to revisit" tone="blue" /></div><div className="two-panel"><section className="surface"><SectionHeading eyebrow="SUBJECT BREAKDOWN" title="Practice by subject" /><div className="pyq-subjects">{bySubject.map((subject) => <div className="pyq-subject-row" key={subject.id}><span className="subject-dot" style={{ background: subject.color }} /><div><strong>{subject.name}</strong><small>{subject.attempted} attempted · {subject.marked} flagged</small></div><div className="accuracy-pill" style={{ color: subject.accuracy < 60 && subject.attempted ? "#bf7664" : "#6e9070" }}>{subject.attempted ? `${subject.accuracy}%` : "—"}</div></div>)}</div></section><section className="surface"><SectionHeading eyebrow="RECENT SETS" title="Question log" /><div className="question-log">{[...data.questions].reverse().slice(0, 8).map((item) => { const topic = allTopics.find((it) => it.id === item.topicId); const subject = subjects.find((it) => it.id === item.subjectId); return <div className="question-log-row" key={item.id}><span className="log-year">{item.year}</span><div><strong>{topic?.name ?? "Practice set"}</strong><small>{subject?.short} · {dateLabel(item.date)}</small></div><span className="log-score">{item.correct}/{item.attempted}</span></div>; })}{!data.questions.length && <EmptyInline text="Your question sets will show up here." />}</div></section></div><div className="source-note"><ShieldCheck size={14} /> Log the GATE 2007–2026 questions you practice. The app does not bundle or estimate official historical subject weightage.</div></div>;
}

function RevisionPage({ data, onComplete }: { data: StudyData; onComplete: (topicId: string) => void }) {
  const revisions = [...data.revisions].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const due = revisions.filter((item) => item.dueDate <= localDate());
  return <div className="page-stack"><PageTitle eyebrow="SPACED REPETITION" title="Revision planner" subtitle="A topic you complete gets reminders at 1, 3, 7, 15, and 30 days. Finish a review to move it to the next interval." action={<span className="due-counter"><CalendarCheck size={15} />{due.length} due today</span>} /><div className="interval-strip">{reviewIntervals.map((days, index) => <div key={days} className={index === 0 ? "active" : ""}><span>REVIEW {index + 1}</span><strong>{days === 1 ? "1 day" : `${days} days`}</strong><i>{index < reviewIntervals.length - 1 && <ChevronRight size={14} />}</i></div>)}</div><section className="surface revision-board"><SectionHeading eyebrow="YOUR QUEUE" title="Upcoming revisions" count={`${revisions.length} topics`} /><div className="revision-table">{revisions.map((revision) => { const topic = allTopics.find((item) => item.id === revision.topicId); const subject = subjects.find((item) => item.id === topic?.subjectId); const isDue = revision.dueDate <= localDate(); return <div className={`revision-row ${isDue ? "is-due" : ""}`} key={revision.topicId}><span className="revision-date"><Calendar size={15} /><strong>{revision.dueDate < localDate() ? "Overdue" : revision.dueDate === localDate() ? "Today" : dateLabel(revision.dueDate)}</strong><small>{dateLabel(revision.dueDate, { weekday: "short" })}</small></span><div className="revision-topic"><span className="subject-dot" style={{ background: subject?.color }} /><div><strong>{topic?.name}</strong><small>{subject?.name} · Review {revision.step + 1} of {reviewIntervals.length}</small></div></div><div className="revision-step">{reviewIntervals.map((_, index) => <i key={index} className={index <= revision.step ? "filled" : ""} />)}</div><button className={isDue ? "button-primary compact" : "button-secondary compact"} onClick={() => onComplete(revision.topicId)}><Check size={14} /> Reviewed</button></div>; })}{!revisions.length && <EmptyState icon={<CalendarCheck size={22} />} title="Your recall schedule starts with a completed topic" text="Mark a syllabus topic done or finish a learning session. We'll schedule five follow-ups." />}</div></section></div>;
}

function MocksPage({ data, onAdd }: { data: StudyData; onAdd: () => void }) {
  const tests = [...data.mocks].sort((a, b) => a.date.localeCompare(b.date));
  return <div className="page-stack">
    <PageTitle eyebrow="TEST, LEARN, REPEAT" title="Mock tests" subtitle="Record scores, accuracy, time management, and mistakes. Weak topics are scheduled for follow-up practice." action={<button className="button-primary" onClick={onAdd}><Plus size={15} /> Add mock result</button>} />
    <div className="metric-grid">
      <Metric icon={<Trophy size={17} />} label="Tests recorded" value={tests.length} foot="Your practice history" tone="sage" />
      <Metric icon={<TrendingUp size={17} />} label="Latest score" value={tests.length ? `${tests[tests.length - 1].score}/${tests[tests.length - 1].total}` : "—"} foot="Most recent mock" tone="lilac" />
      <Metric icon={<Target size={17} />} label="Average accuracy" value={tests.length ? `${Math.round(tests.reduce((sum, item) => sum + item.accuracy, 0) / tests.length)}%` : "—"} foot="Across recorded mocks" tone="peach" />
      <Metric icon={<Clock3 size={17} />} label="Average duration" value={tests.length ? `${Math.round(tests.reduce((sum, item) => sum + item.minutes, 0) / tests.length / 60 * 10) / 10}h` : "—"} foot="Time per test" tone="blue" />
    </div>
    <section className="surface mock-chart-panel">
      <SectionHeading eyebrow="SCORE TREND" title="Performance over time" />
      {tests.length
        ? <div className="mock-chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={tests} margin={{ left: 0, right: 15, top: 14, bottom: 0 }}><CartesianGrid stroke="#eef0eb" vertical={false} /><XAxis dataKey="date" tickFormatter={(value) => dateLabel(value)} tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: "#999e97" }} /><YAxis domain={[0, "dataMax + 10"]} tickLine={false} axisLine={false} tick={{ fontSize: 9, fill: "#a6aaa4" }} /><Tooltip labelFormatter={(value) => dateLabel(String(value), { month: "long", day: "numeric", year: "numeric" })} contentStyle={{ borderRadius: 10, border: "1px solid #e8ebe5", fontSize: 11 }} /><Line type="monotone" dataKey="score" name="Score" stroke="#728f70" strokeWidth={3} dot={{ r: 4, fill: "#728f70", stroke: "white", strokeWidth: 2 }} /></LineChart></ResponsiveContainer></div>
        : <EmptyState icon={<Trophy size={22} />} title="Your first mock is a milestone" text="Add a result to see score trends and subject-level patterns." />}
    </section>
    <section className="surface">
      <SectionHeading eyebrow="TEST HISTORY" title="Your mock results" count={`${tests.length} tests`} />
      <div className="mock-history">
        {[...tests].reverse().map((test) => {
          const subjectScores = Object.entries(test.subjectScores).map(([id, value]) => `${subjects.find((subject) => subject.id === id)?.short ?? id}: ${value}`).join(" · ");
          return <div className="mock-history-row" key={test.id}>
            <span className="mock-badge"><Trophy size={16} /></span>
            <div className="mock-history-title">
              <strong>{test.name}</strong>
              <small>{dateLabel(test.date, { month: "long", day: "numeric", year: "numeric" })} · {test.minutes}/{test.timeTarget} min used · −{test.negative} negative</small>
              {subjectScores && <small>Subject scores: {subjectScores}</small>}
              {test.weakTopics.length > 0 && <small className="mistake-note">Review: {test.weakTopics.join(", ")}</small>}
            </div>
            <div className="mock-score"><strong>{test.score}<small>/{test.total}</small></strong><span>{test.accuracy}% accuracy</span></div>
          </div>;
        })}
        {!tests.length && <EmptyInline text="Your mock test results will appear here." />}
      </div>
    </section>
  </div>;
}

function AnalyticsPage({ data }: { data: StudyData }) {
  const subjectStats = subjects.map((subject) => {
    const topicIds = subject.topics.map((topic) => topic.id);
    const attempted = data.questions.filter((item) => item.subjectId === subject.id).reduce((sum, item) => sum + item.attempted, 0);
    const correct = data.questions.filter((item) => item.subjectId === subject.id).reduce((sum, item) => sum + item.correct, 0);
    return { subject: subject.short, accuracy: attempted ? Math.round(correct / attempted * 100) : 0, syllabus: Math.round(topicIds.filter((id) => data.completedTopics.includes(id)).length / topicIds.length * 100), questions: attempted, color: subject.color };
  });
  const week = weeklyStudyData(data);
  const totalPYQ = data.questions.reduce((sum, item) => sum + item.attempted, 0);
  const totalCorrect = data.questions.reduce((sum, item) => sum + item.correct, 0);
  const monthStart = shiftDate(localDate(), -29);
  const monthMinutes = data.studySessions.filter((item) => item.date >= monthStart && item.date <= localDate()).reduce((sum, item) => sum + item.minutes, 0);
  const strongest = [...subjectStats].filter((item) => item.accuracy > 0).sort((a, b) => b.accuracy - a.accuracy)[0];
  const weakest = [...subjectStats].filter((item) => item.accuracy > 0).sort((a, b) => a.accuracy - b.accuracy)[0];
  return <div className="page-stack"><PageTitle eyebrow="EVIDENCE, NOT GUESSWORK" title="Preparation analytics" subtitle="Your own study logs, practice accuracy, and mock performance in one view." action={<span className="heuristic-tag"><Activity size={14} /> Based on your recorded data</span>} /><div className="metric-grid"><Metric icon={<Clock3 size={17} />} label="Study hours · 30 days" value={`${Math.round(monthMinutes / 60 * 10) / 10}h`} foot="Last 30 calendar days" tone="sage" /><Metric icon={<Brain size={17} />} label="PYQs attempted" value={totalPYQ} foot={`${totalCorrect} correct · ${totalPYQ - totalCorrect} incorrect`} tone="lilac" /><Metric icon={<Target size={17} />} label="Overall accuracy" value={totalPYQ ? `${Math.round(totalCorrect / totalPYQ * 100)}%` : "—"} foot="Across logged sets" tone="peach" /><Metric icon={<Flame size={17} />} label="Study streak" value={`${streakCount(data)} days`} foot="Consecutive days with a session" tone="blue" /></div><div className="two-panel analytics-panels"><section className="surface"><SectionHeading eyebrow="CONSISTENCY" title="Study hours this week" /><div className="analytics-chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={week} margin={{ left: -20, right: 10, top: 15, bottom: 0 }}><CartesianGrid stroke="#eef0eb" vertical={false} /><XAxis dataKey="day" tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: "#999e97" }} /><YAxis tickLine={false} axisLine={false} tick={{ fontSize: 9, fill: "#a6aaa4" }} /><Tooltip contentStyle={{ borderRadius: 10, border: "1px solid #e8ebe5", fontSize: 11 }} /><Bar dataKey="hours" name="Hours studied" fill="#91ab8b" radius={[5, 5, 0, 0]} /></BarChart></ResponsiveContainer></div></section><section className="surface"><SectionHeading eyebrow="BALANCE" title="Subject radar" /><div className="analytics-chart"><ResponsiveContainer width="100%" height="100%"><RadarChart data={subjectStats.slice(0, 8)} outerRadius="70%"><PolarGrid stroke="#e9ece6" /><PolarAngleAxis dataKey="subject" tick={{ fontSize: 9, fill: "#848b82" }} /><Radar name="Syllabus" dataKey="syllabus" stroke="#839d7c" fill="#9eb796" fillOpacity={0.25} /><Radar name="Accuracy" dataKey="accuracy" stroke="#b8996c" fill="#d0b482" fillOpacity={0.18} /><Legend wrapperStyle={{ fontSize: 10 }} /><Tooltip /></RadarChart></ResponsiveContainer></div></section></div><section className="surface"><SectionHeading eyebrow="SUBJECT DETAILS" title="Progress and practice" /><div className="analytics-subject-table"><div className="analytics-table-head"><span>SUBJECT</span><span>SYLLABUS</span><span>PYQS</span><span>ACCURACY</span><span>COMPLETION</span></div>{subjectStats.map((item) => <div className="analytics-table-row" key={item.subject}><span><i style={{ background: item.color }} />{item.subject}</span><span>{item.syllabus}%</span><span>{item.questions}</span><span>{item.questions ? `${item.accuracy}%` : "—"}</span><span><Meter value={item.syllabus} color={item.color} /></span></div>)}</div></section><section className="surface"><SectionHeading eyebrow="PERFORMANCE" title="Mock score trend" />{data.mocks.length ? <div className="mock-chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={[...data.mocks].sort((a, b) => a.date.localeCompare(b.date))}><CartesianGrid stroke="#eef0eb" vertical={false} /><XAxis dataKey="date" tickFormatter={(value) => dateLabel(value)} tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: "#999e97" }} /><YAxis tickLine={false} axisLine={false} tick={{ fontSize: 9, fill: "#a6aaa4" }} /><Tooltip /><Line type="monotone" dataKey="score" stroke="#829b7c" strokeWidth={2.5} /></LineChart></ResponsiveContainer></div> : <EmptyInline text="Record a mock test to unlock your performance trend." />}<div className="strength-summary"><span><ArrowUpRight size={15} /> Strongest <b>{strongest?.subject ?? "Not enough data"}</b></span><span><ArrowDownRight size={15} /> Needs focus <b>{weakest?.subject ?? "Log some PYQs first"}</b></span></div></section></div>;
}

function SettingsPage({ data, section, onSection, onUpdate, onProficiency, onNotify, onSignOut, signedIn }: {
  data: StudyData; section: "study" | "appearance"; onSection: (section: "study" | "appearance") => void;
  onUpdate: (patch: Partial<StudyData["preferences"]>) => void; onProficiency: (subjectId: string, value: number) => void;
  onNotify: () => void; onSignOut: () => void; signedIn: boolean;
}) {
  const [hours, setHours] = useState(String(data.preferences.dailyHours));
  const [score, setScore] = useState(String(data.preferences.targetScore));
  const [exam, setExam] = useState(data.preferences.examDate);
  const [focusMinutes, setFocusMinutes] = useState(String(data.preferences.pomodoroMinutes));
  const [shortBreakMinutes, setShortBreakMinutes] = useState(String(data.preferences.breakMinutes));
  const [longBreakMinutes, setLongBreakMinutes] = useState(String(data.preferences.longBreakMinutes));
  const [timerSettingsMessage, setTimerSettingsMessage] = useState("");
  useEffect(() => {
    setFocusMinutes(String(data.preferences.pomodoroMinutes));
    setShortBreakMinutes(String(data.preferences.breakMinutes));
    setLongBreakMinutes(String(data.preferences.longBreakMinutes));
  }, [data.preferences.pomodoroMinutes, data.preferences.breakMinutes, data.preferences.longBreakMinutes]);
  function saveTimerSettings() {
    const values = [Number(focusMinutes), Number(shortBreakMinutes), Number(longBreakMinutes)];
    if (values.some((value) => !Number.isInteger(value) || value < 1 || value > 180)) {
      setTimerSettingsMessage("Enter a whole number from 1 to 180 minutes for each timer.");
      return;
    }
    onUpdate({ pomodoroMinutes: values[0], breakMinutes: values[1], longBreakMinutes: values[2] });
    setTimerSettingsMessage("Timer lengths saved.");
  }
  return <div className="page-stack">
    <PageTitle eyebrow="MAKE IT YOURS" title={section === "appearance" ? "Appearance" : "Study settings"} subtitle={section === "appearance" ? "Shape PrepOrbit into a comfortable study space." : "Set a sustainable pace. Your daily recommendations adapt to these preferences."} />
    <div className="settings-tabs" role="tablist" aria-label="Settings sections">
      <button role="tab" aria-selected={section === "study"} className={section === "study" ? "selected" : ""} onClick={() => onSection("study")}>Study settings</button>
      <button role="tab" aria-selected={section === "appearance"} className={section === "appearance" ? "selected" : ""} onClick={() => onSection("appearance")}>Appearance</button>
    </div>
    {section === "appearance"
      ? <AppearanceSettings data={data} onUpdate={onUpdate} />
      : <>
    <section className="surface settings-card">
      <SectionHeading eyebrow="YOUR TARGETS" title="Preparation goals" />
      <div className="settings-fields">
        <label><span>Daily study time</span><small>Hours you realistically have for study</small><div className="setting-input-wrap"><input type="number" min="1" max="16" step=".5" value={hours} onChange={(event) => setHours(event.target.value)} /><span>hours / day</span></div></label>
        <label><span>Target score</span><small>A personal target, not a score prediction</small><div className="setting-input-wrap"><input type="number" min="1" max="100" value={score} onChange={(event) => setScore(event.target.value)} /><span>marks</span></div></label>
        <label><span>Exam date</span><small>Countdown uses your chosen date</small><div className="setting-input-wrap"><input type="date" value={exam} onChange={(event) => setExam(event.target.value)} /></div></label>
      </div>
      <button className="button-primary save-settings" onClick={() => onUpdate({ dailyHours: Math.min(16, Math.max(1, Number(hours) || 5)), targetScore: Math.min(100, Math.max(1, Number(score) || 70)), examDate: exam })}>Save preparation goals <Check size={14} /></button>
    </section>
    <section className="surface settings-card">
      <SectionHeading eyebrow="YOUR SELF-ASSESSMENT" title="Subject confidence" />
      <p className="confidence-intro">Rate how confident you feel, from 1 (needs attention) to 5 (strong). Lower confidence raises that subject's planning priority.</p>
      <div className="confidence-grid">{subjects.map((subject) => <label key={subject.id}><span><i style={{ background: subject.color }} />{subject.name}</span><select value={data.subjectProficiency[subject.id] ?? 3} onChange={(event) => onProficiency(subject.id, Number(event.target.value))}><option value={1}>1 · Needs attention</option><option value={2}>2 · Building</option><option value={3}>3 · Developing</option><option value={4}>4 · Confident</option><option value={5}>5 · Strong</option></select></label>)}</div>
    </section>
    <section className="surface settings-card">
      <SectionHeading eyebrow="FOCUS TOOLS" title="Pomodoro preferences" />
      <p className="confidence-intro">Choose any whole-minute interval from 1 to 180. These values are saved with your study data.</p>
      <div className="settings-fields">
        <label><span>Focus interval</span><small>Length of one focused sprint</small><div className="setting-input-wrap"><input aria-label="Focus interval in minutes" type="number" min="1" max="180" step="1" value={focusMinutes} onChange={(event) => { setFocusMinutes(event.target.value); setTimerSettingsMessage(""); }} /><span>minutes</span></div></label>
        <label><span>Short break</span><small>Reset between focused sprints</small><div className="setting-input-wrap"><input aria-label="Short break in minutes" type="number" min="1" max="180" step="1" value={shortBreakMinutes} onChange={(event) => { setShortBreakMinutes(event.target.value); setTimerSettingsMessage(""); }} /><span>minutes</span></div></label>
        <label><span>Long break</span><small>After every four completed focus sessions</small><div className="setting-input-wrap"><input aria-label="Long break in minutes" type="number" min="1" max="180" step="1" value={longBreakMinutes} onChange={(event) => { setLongBreakMinutes(event.target.value); setTimerSettingsMessage(""); }} /><span>minutes</span></div></label>
      </div>
      {timerSettingsMessage && <p className="timer-settings-message" role="status">{timerSettingsMessage}</p>}
      <button className="button-primary save-settings" onClick={saveTimerSettings}>Save timer lengths <Check size={14} /></button>
    </section>
    <section className="surface settings-card">
      <SectionHeading eyebrow="YOUR SPACE" title="Reminders" />
      <div className="setting-option"><div><strong>Browser notifications</strong><small>Allow this browser to show reminders when supported</small></div><button className="button-secondary compact" onClick={onNotify}><Bell size={14} /> Enable</button></div>
    </section>
    <section className="surface settings-card account-settings"><div><span className="overline">ACCOUNT AND STORAGE</span><strong>{signedIn ? "Signed in · cloud sync enabled" : "Local study space"}</strong><small>{signedIn ? "Your data is scoped to your account using Supabase row-level security." : "Your study plan is saved in this browser. Add Supabase credentials to enable accounts and cloud sync."}</small></div>{signedIn && <button className="button-secondary" onClick={onSignOut}><LogOut size={14} /> Sign out</button>}</section>
    <p className="settings-disclaimer"><ShieldCheck size={14} /> Subject ordering is an editable study heuristic, not official marks weightage. Use the official GATE 2027 notice as the syllabus authority.</p>
    </>}
  </div>;
}

function ThemeToggle({ mode, onChange }: { mode: ThemeMode; onChange: (mode: ThemeMode) => void }) {
  const order: ThemeMode[] = ["light", "dark", "system"];
  const labels: Record<ThemeMode, string> = { light: "Light mode", dark: "Dark mode", system: "System default" };
  const icons: Record<ThemeMode, typeof Sun> = { light: Sun, dark: Moon, system: Monitor };
  const Icon = icons[mode];
  const nextMode = order[(order.indexOf(mode) + 1) % order.length];
  return <button className="theme-toggle" aria-label={`${labels[mode]}. Switch to ${labels[nextMode]}`} title={`${labels[mode]} · click for ${labels[nextMode]}`} onClick={() => onChange(nextMode)}>
    <AnimatePresence mode="wait" initial={false}>
      <motion.span key={mode} initial={{ opacity: 0, rotate: -25, scale: .72 }} animate={{ opacity: 1, rotate: 0, scale: 1 }} exit={{ opacity: 0, rotate: 25, scale: .72 }} transition={{ duration: .16 }}>
        <Icon size={16} />
      </motion.span>
    </AnimatePresence>
  </button>;
}

function AppearanceSettings({ data, onUpdate }: { data: StudyData; onUpdate: (patch: Partial<StudyData["preferences"]>) => void }) {
  const themes: { value: ThemeMode; title: string; description: string; icon: typeof Sun }[] = [
    { value: "light", title: "Light", description: "A bright, calm workspace", icon: Sun },
    { value: "dark", title: "Dark", description: "Easy on the eyes at night", icon: Moon },
    { value: "system", title: "System default", description: "Follow your device setting", icon: Monitor },
  ];
  const accents: { value: AccentColor; label: string; color: string }[] = [
    { value: "indigo", label: "Indigo", color: "#6366f1" },
    { value: "blue", label: "Blue", color: "#3b82f6" },
    { value: "violet", label: "Violet", color: "#8b5cf6" },
    { value: "emerald", label: "Emerald", color: "#10b981" },
    { value: "teal", label: "Teal", color: "#14b8a6" },
    { value: "rose", label: "Rose", color: "#f43f5e" },
    { value: "orange", label: "Orange", color: "#f97316" },
  ];
  const sizes: { value: FontSize; label: string }[] = [
    { value: "small", label: "Small" },
    { value: "medium", label: "Medium" },
    { value: "large", label: "Large" },
  ];
  const corners: { value: CornerStyle; label: string }[] = [
    { value: "subtle", label: "Subtle" },
    { value: "rounded", label: "Rounded" },
    { value: "extra-rounded", label: "Extra rounded" },
  ];
  const density: { value: LayoutDensity; label: string }[] = [
    { value: "comfortable", label: "Comfortable" },
    { value: "compact", label: "Compact" },
  ];
  return <div className="appearance-settings">
    <section className="surface settings-card">
      <SectionHeading eyebrow="COLOR MODE" title="Choose your theme" />
      <div className="theme-choice-grid">
        {themes.map(({ value, title, description, icon: Icon }) => <button key={value} className={`theme-choice ${data.preferences.theme === value ? "selected" : ""}`} aria-pressed={data.preferences.theme === value} onClick={() => onUpdate({ theme: value })}>
          <span className="theme-choice-icon"><Icon size={18} /></span><span><strong>{title}</strong><small>{description}</small></span>
        </button>)}
      </div>
    </section>
    <section className="surface settings-card">
      <SectionHeading eyebrow="PERSONAL COLOR" title="Primary accent" />
      <p className="confidence-intro">Choose a highlight color for buttons, navigation, and interactive states.</p>
      <div className="accent-options" role="group" aria-label="Accent color">
        {accents.map((accent) => <button key={accent.value} className={`accent-option ${data.preferences.accentColor === accent.value ? "selected" : ""}`} aria-label={`Select ${accent.label} accent color`} aria-pressed={data.preferences.accentColor === accent.value} onClick={() => onUpdate({ accentColor: accent.value })}>
          <span className="accent-swatch" style={{ backgroundColor: accent.color }}><Check size={13} /></span><small>{accent.label}</small>
        </button>)}
      </div>
    </section>
    <section className="surface settings-card">
      <SectionHeading eyebrow="LAYOUT" title="Make it comfortable" />
      <div className="appearance-control-row">
        <div><strong>Layout density</strong><small>Choose how much content fits on screen</small></div>
        <div className="appearance-segmented" role="group" aria-label="Layout density">
          {density.map((option) => <button key={option.value} className={data.preferences.layoutDensity === option.value ? "selected" : ""} aria-pressed={data.preferences.layoutDensity === option.value} onClick={() => onUpdate({ layoutDensity: option.value })}>{option.label}</button>)}
        </div>
      </div>
      <div className="appearance-control-row">
        <div><strong>Rounded corners</strong><small>Adjust the shape of cards and controls</small></div>
        <div className="appearance-segmented" role="group" aria-label="Rounded corners">
          {corners.map((option) => <button key={option.value} className={data.preferences.cornerStyle === option.value ? "selected" : ""} aria-pressed={data.preferences.cornerStyle === option.value} onClick={() => onUpdate({ cornerStyle: option.value })}>{option.label}</button>)}
        </div>
      </div>
      <div className="appearance-control-row">
        <div><strong>Sidebar</strong><small>Keep navigation expanded or use a compact rail</small></div>
        <button className={`toggle ${data.preferences.sidebarCollapsed ? "on" : ""}`} aria-label={data.preferences.sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"} aria-pressed={data.preferences.sidebarCollapsed} onClick={() => onUpdate({ sidebarCollapsed: !data.preferences.sidebarCollapsed })}><i /></button>
      </div>
    </section>
    <section className="surface settings-card">
      <SectionHeading eyebrow="READABILITY & MOTION" title="Accessibility" />
      <div className="appearance-control-row">
        <div><strong>Font size</strong><small>Scale the interface for comfortable reading</small></div>
        <div className="appearance-segmented" role="group" aria-label="Font size">
          {sizes.map((option) => <button key={option.value} className={data.preferences.fontSize === option.value ? "selected" : ""} aria-pressed={data.preferences.fontSize === option.value} onClick={() => onUpdate({ fontSize: option.value })}>{option.label}</button>)}
        </div>
      </div>
      <div className="appearance-control-row">
        <div><strong>Enable animations</strong><small>Use subtle transitions and interface motion</small></div>
        <button className={`toggle ${data.preferences.animationsEnabled ? "on" : ""}`} aria-label="Toggle animations" aria-pressed={data.preferences.animationsEnabled} onClick={() => onUpdate({ animationsEnabled: !data.preferences.animationsEnabled })}><i /></button>
      </div>
      <div className="appearance-control-row">
        <div><strong>Reduced motion</strong><small>Minimize movement, including when your device requests it</small></div>
        <button className={`toggle ${data.preferences.reducedMotion ? "on" : ""}`} aria-label="Toggle reduced motion" aria-pressed={data.preferences.reducedMotion} onClick={() => onUpdate({ reducedMotion: !data.preferences.reducedMotion })}><i /></button>
      </div>
    </section>
  </div>;
}

function TaskLine({ task, onToggle }: { task: StudyTask; onToggle: () => void }) {
  const subject = subjects.find((item) => item.id === task.subjectId);
  return <div className={`dash-task ${task.completed ? "completed" : ""}`}><button className={`task-checkbox ${task.completed ? "done" : ""}`} onClick={onToggle} aria-label={task.completed ? "Reopen session" : "Complete session"}>{task.completed && <Check size={12} />}</button><div className="dash-task-copy"><strong>{task.title}</strong><small><span className="subject-dot" style={{ background: subject?.color }} />{subject?.short ?? "Study"} <span>·</span> {task.kind} {task.carried && <em>rescheduled</em>}</small></div><span className="task-duration"><Clock3 size={12} />{task.minutes}m</span></div>;
}

function ScheduleTask({ task, index, onComplete, onEdit, onStartTimer }: { task: StudyTask; index: number; onComplete: () => void; onEdit: () => void; onStartTimer: () => void }) {
  const subject = subjects.find((item) => item.id === task.subjectId);
  const kindLabel: Record<TaskKind, string> = { learn: "Concept study", pyq: "Question practice", revision: "Spaced revision", aptitude: "Daily aptitude", review: "Review", break: "Short break" };
  return <motion.div className={`schedule-task ${task.completed ? "done" : ""}`} initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * .035 }}><div className="schedule-time"><span>{String(8 + Math.floor(index * 1.4)).padStart(2, "0")}:{index % 2 ? "30" : "00"}</span><i /></div><button className={`task-checkbox large ${task.completed ? "done" : ""}`} onClick={onComplete} aria-label={task.completed ? "Reopen study session" : "Complete study session"}>{task.completed && <Check size={13} />}</button><div className="schedule-task-main"><div className="schedule-task-title"><strong>{task.title}</strong>{task.carried && <span className="carry-tag">RESCHEDULED</span>}</div><p>{task.detail}</p><div className="schedule-meta"><span className="schedule-subject"><i style={{ background: subject?.color }} />{subject?.name}</span><span><Clock3 size={12} />{task.minutes} min</span>{task.questions > 0 && <span><Brain size={12} />{task.questions} questions</span>}<span className="kind-label">{kindLabel[task.kind]}</span></div></div><div className="schedule-priority"><span className={`priority-chip ${priorityLabel(task.priority).toLowerCase().replace(" ", "-")}`}>{priorityLabel(task.priority)}</span>{!task.completed && task.kind !== "break" && <button className="start-task-timer" onClick={onStartTimer} aria-label={`Start timer for ${task.title}`}><Play size={12} /> Timer</button>}<button className="edit-task" onClick={onEdit} aria-label={`Edit ${task.title}`}><MoreHorizontal size={17} /></button></div></motion.div>;
}

function TaskForm({ task, today, onSave, onDelete }: { task: StudyTask | null; today: string; onSave: (event: React.FormEvent<HTMLFormElement>) => void; onDelete?: () => void }) {
  const [subjectId, setSubjectId] = useState(task?.subjectId ?? subjects[0].id);
  const [topicId, setTopicId] = useState(task?.topicId ?? "");
  const topics = subjects.find((item) => item.id === subjectId)?.topics ?? subjects[0].topics;
  return <div className="form-dialog">
    <div className="dialog-heading"><div className="dialog-symbol"><BookOpen size={18} /></div><button type="button" className="icon-action" onClick={() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))} aria-label="Close"><X size={17} /></button></div>
    <span className="overline">MAKE THIS SESSION COUNT</span>
    <h2>{task?.id ? "Edit study session" : "Plan a study session"}</h2>
    <p>Keep it focused and fit your real available time.</p>
    <form onSubmit={onSave}>
      <label className="form-label">Session name<input className="form-input" name="title" defaultValue={task?.title ?? ""} placeholder="e.g. Trees · traversal patterns" required maxLength={100} /></label>
      <label className="form-label">Details<textarea className="form-input" name="detail" defaultValue={task?.detail ?? ""} placeholder="What will you focus on?" rows={2} /></label>
      <div className="form-grid">
        <label className="form-label">Subject<select className="form-input" name="subject" value={subjectId} onChange={(event) => { setSubjectId(event.target.value); setTopicId(""); }}><option value="">Select subject</option>{subjects.map((subject) => <option value={subject.id} key={subject.id}>{subject.name}</option>)}</select></label>
        <label className="form-label">Topic<select className="form-input" name="topic" value={topicId} onChange={(event) => setTopicId(event.target.value)}><option value="">General session</option>{topics.map((topic) => <option key={topic.id} value={topic.id}>{topic.name}</option>)}</select></label>
      </div>
      <div className="form-grid">
        <label className="form-label">Session type<select className="form-input" name="kind" defaultValue={task?.kind ?? "learn"}><option value="learn">Concept study</option><option value="pyq">PYQ practice</option><option value="revision">Revision</option><option value="aptitude">General aptitude</option></select></label>
        <label className="form-label">Duration (minutes)<input className="form-input" name="minutes" type="number" min="5" max="480" defaultValue={task?.minutes ?? 60} /></label>
      </div>
      <div className="form-grid">
        <label className="form-label">Scheduled date<input className="form-input" name="date" type="date" defaultValue={task?.date ?? today} /></label>
        <label className="form-label">Question target<input className="form-input" name="questions" type="number" min="0" max="200" defaultValue={task?.questions ?? 0} /></label>
      </div>
      <label className="form-label">Priority<select className="form-input" name="priority" defaultValue={task?.priority ?? 45}><option value={80}>Critical</option><option value={65}>Very High</option><option value={50}>High</option><option value={35}>Medium</option><option value={15}>Low</option></select></label>
      <div className="form-actions">{onDelete && <button type="button" className="button-text danger" onClick={onDelete}>Remove session</button>}<span /><button type="button" className="button-secondary" onClick={() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))}>Cancel</button><button className="button-primary" type="submit"><Check size={14} />{task?.id ? "Save session" : "Add session"}</button></div>
    </form>
  </div>;
}

function PyqForm({ onSave }: { onSave: (event: React.FormEvent<HTMLFormElement>) => void }) {
  const [subjectId, setSubjectId] = useState(subjects[0].id);
  const selected = subjects.find((item) => item.id === subjectId) ?? subjects[0];
  return <div className="form-dialog"><div className="dialog-heading"><div className="dialog-symbol lilac"><Brain size={18} /></div><button className="icon-action" onClick={() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))} aria-label="Close"><X size={17} /></button></div><span className="overline">PRACTICE DATA</span><h2>Log a PYQ set</h2><p>Track real attempts so priorities can follow your performance.</p><form onSubmit={onSave}><div className="form-grid"><label className="form-label">Subject<select className="form-input" name="subject" value={subjectId} onChange={(event) => setSubjectId(event.target.value)}>{subjects.map((subject) => <option value={subject.id} key={subject.id}>{subject.name}</option>)}</select></label><label className="form-label">Topic<select className="form-input" name="topic">{selected.topics.map((topic) => <option value={topic.id} key={topic.id}>{topic.name}</option>)}</select></label></div><div className="form-grid"><label className="form-label">GATE year<select className="form-input" name="year">{Array.from({ length: 20 }, (_, index) => 2026 - index).map((year) => <option value={year} key={year}>{year}</option>)}</select></label><label className="form-label">Time spent (minutes)<input className="form-input" name="minutes" type="number" min="1" defaultValue="30" /></label></div><div className="form-grid"><label className="form-label">Attempted<input className="form-input" name="attempted" type="number" min="1" defaultValue="10" required /></label><label className="form-label">Correct<input className="form-input" name="correct" type="number" min="0" defaultValue="7" required /></label></div><label className="form-label">Flagged to review<input className="form-input" name="marked" type="number" min="0" defaultValue="0" /></label><div className="form-actions"><span /><button type="button" className="button-secondary" onClick={() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))}>Cancel</button><button className="button-primary" type="submit"><Check size={14} />Save practice set</button></div></form></div>;
}

function MockForm({ onSave, today }: { onSave: (event: React.FormEvent<HTMLFormElement>) => void; today: string }) {
  return <div className="form-dialog mock-form-dialog"><div className="dialog-heading"><div className="dialog-symbol peach"><Trophy size={18} /></div><button type="button" className="icon-action" onClick={() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))} aria-label="Close"><X size={17} /></button></div><span className="overline">MOCK TEST REVIEW</span><h2>Record your result</h2><p>Enter what you know. Add comma-separated topic names for mistake follow-up tasks.</p><form onSubmit={onSave}><div className="form-grid"><label className="form-label">Test name<input className="form-input" name="name" placeholder="GATE full-length mock #1" required /></label><label className="form-label">Test date<input className="form-input" name="date" type="date" defaultValue={today} /></label></div><div className="form-grid"><label className="form-label">Marks obtained<input className="form-input" name="score" type="number" min="0" step=".01" required /></label><label className="form-label">Maximum marks<input className="form-input" name="total" type="number" min="1" defaultValue="100" required /></label></div><div className="form-grid"><label className="form-label">Accuracy (%)<input className="form-input" name="accuracy" type="number" min="0" max="100" placeholder="Calculated from score if blank" /></label><label className="form-label">Negative marks<input className="form-input" name="negative" type="number" min="0" step=".01" defaultValue="0" /></label></div><div className="form-grid"><label className="form-label">Time used (minutes)<input className="form-input" name="minutes" type="number" min="0" defaultValue="180" /></label><label className="form-label">Time allowed (minutes)<input className="form-input" name="timeTarget" type="number" min="0" defaultValue="180" /></label></div><label className="form-label">Subject scores (optional)<input className="form-input" name="subjectScores" placeholder="Maths: 8, Algorithms: 6, OS: 7" /><small>Use subject short names or full names, separated by commas.</small></label><label className="form-label">Topics to review after mistakes<input className="form-input" name="weakTopics" placeholder="e.g. Cache Memory, Bayes Theorem" /><small>Matching syllabus topic names creates practice for tomorrow.</small></label><div className="form-actions"><span /><button type="button" className="button-secondary" onClick={() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))}>Cancel</button><button className="button-primary" type="submit"><Check size={14} />Save result</button></div></form></div>;
}

function ModalFrame({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return <motion.div className="gate-overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><motion.div className="gate-modal" initial={{ opacity: 0, y: 14, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8, scale: .98 }}>{children}</motion.div></motion.div>;
}

function SearchModal({ value, inputRef, onChange, onClose, onNavigate }: { value: string; inputRef: React.RefObject<HTMLInputElement>; onChange: (value: string) => void; onClose: () => void; onNavigate: (page: Page, subject?: string) => void }) {
  const results = allTopics.filter((topic) => `${topic.name} ${subjects.find((item) => item.id === topic.subjectId)?.name}`.toLowerCase().includes(value.toLowerCase())).slice(0, 7);
  return <motion.div className="gate-overlay search-overlay-gate" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><motion.div className="command-box" initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}><div className="command-input"><Search size={18} /><input ref={inputRef} value={value} onChange={(event) => onChange(event.target.value)} placeholder="Search any subject or topic..." /><kbd>ESC</kbd><button className="icon-action" onClick={onClose} aria-label="Close search"><X size={16} /></button></div><span className="overline">SYLLABUS TOPICS</span><div className="command-results">{(value ? results : allTopics.slice(0, 5)).map((topic) => { const subject = subjects.find((item) => item.id === topic.subjectId)!; return <button key={topic.id} onClick={() => onNavigate("My Syllabus", subject.id)}><span className="subject-dot" style={{ background: subject.color }} /><span>{topic.name}<small>{subject.name}</small></span><ChevronRight size={15} /></button>; })}{value && results.length === 0 && <EmptyInline text="No topics match that search." />}</div><div className="command-bottom"><span>Search across all {allTopics.length} syllabus topics</span><span><kbd>↵</kbd> open topic</span></div></motion.div></motion.div>;
}

function FocusOverlay({ seconds, totalSeconds, mode, running, tasks, selectedTaskId, selectedTask, onTaskChange, onSelectMode, onSaveDuration, onToggle, onReset, onSkip, onExit, onComplete }: {
  seconds: number; totalSeconds: number; mode: TimerMode; running: boolean; tasks: StudyTask[]; selectedTaskId: string; selectedTask?: StudyTask;
  onTaskChange: (taskId: string) => void; onSelectMode: (mode: TimerMode) => void; onSaveDuration: (mode: TimerMode, minutes: number) => void;
  onToggle: () => void; onReset: () => void; onSkip: () => void; onExit: () => void; onComplete: () => void;
}) {
  const [editingDuration, setEditingDuration] = useState(false);
  const [durationDraft, setDurationDraft] = useState(String(Math.ceil(totalSeconds / 60)));
  const [durationError, setDurationError] = useState("");
  const minutes = String(Math.floor(seconds / 60)).padStart(2, "0");
  const remainder = String(seconds % 60).padStart(2, "0");
  const circumference = 2 * Math.PI * 106;
  const progress = Math.min(1, seconds / Math.max(1, totalSeconds));
  const isFocus = mode === "focus";
  const heading = mode === "focus" ? "Stay with the problem." : "Take a real break.";
  const phaseLabel = mode === "focus" ? "ONE THING AT A TIME" : mode === "short-break" ? "A MOMENT TO RESET" : "A LONGER RESET";
  const modeLabels: { mode: TimerMode; label: string }[] = [
    { mode: "focus", label: "Focus" },
    { mode: "short-break", label: "Short break" },
    { mode: "long-break", label: "Long break" },
  ];
  function saveDuration(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = Number(durationDraft);
    if (!Number.isInteger(value) || value < 1 || value > 180) {
      setDurationError("Choose a whole number from 1 to 180 minutes.");
      return;
    }
    onSaveDuration(mode, value);
    setEditingDuration(false);
    setDurationError("");
  }
  return <motion.div className="focus-screen" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
    <button className="focus-exit" onClick={onExit}><ChevronLeft size={17} /> Exit focus</button>
    <span className="focus-brand"><span className="brand-icon"><GraduationCap size={20} /></span> PREPORBIT FOCUS</span>
    <div className="timer-mode-tabs" role="tablist" aria-label="Timer mode">
      {modeLabels.map(({ mode: option, label }) => <button key={option} role="tab" aria-selected={mode === option} className={mode === option ? "active" : ""} onClick={() => { setEditingDuration(false); onSelectMode(option); }}>{label}</button>)}
    </div>
    {editingDuration
      ? <form className="timer-duration-editor" onSubmit={saveDuration}>
          <label htmlFor="timer-duration">Duration (minutes)</label>
          <input id="timer-duration" type="number" min="1" max="180" step="1" required value={durationDraft} onChange={(event) => { setDurationDraft(event.target.value); setDurationError(""); }} />
          <span>Saving pauses and resets this timer. Use 1–180 minutes.</span>
          {durationError && <small role="alert">{durationError}</small>}
          <div><button className="button-primary" type="submit">Save duration</button><button className="button-secondary" type="button" onClick={() => { setEditingDuration(false); setDurationError(""); }}>Cancel</button></div>
        </form>
      : <button className="timer-edit-duration" onClick={() => { setDurationDraft(String(Math.ceil(totalSeconds / 60))); setDurationError(""); setEditingDuration(true); }}><Pencil size={12} /> Edit {mode === "focus" ? "focus" : mode === "short-break" ? "short break" : "long break"} length</button>}
    <p className="overline">{phaseLabel}</p>
    <h1>{heading}</h1>
    <p className="focus-subtitle">{isFocus ? "A focused sprint is still progress." : "Stretch, hydrate, and rest your eyes."}</p>
    {isFocus && <label className="timer-task-select"><span>SESSION</span><select value={selectedTaskId} onChange={(event) => onTaskChange(event.target.value)}><option value="">No task selected</option>{tasks.map((task) => <option key={task.id} value={task.id}>{task.title}</option>)}</select></label>}
    <div className="timer-dial"><svg viewBox="0 0 240 240"><circle cx="120" cy="120" r="106" className="timer-track" /><circle cx="120" cy="120" r="106" className="timer-progress" style={{ strokeDasharray: circumference, strokeDashoffset: circumference * (1 - progress) }} /></svg><div className="timer-time"><strong>{minutes}:{remainder}</strong><span>{running ? (isFocus ? "FOCUS IN PROGRESS" : "BREAK IN PROGRESS") : "READY WHEN YOU ARE"}</span></div></div>
    <div className="focus-controls"><button className="button-primary" onClick={onToggle}>{running ? "Pause timer" : <><Play size={15} fill="currentColor" /> Start {isFocus ? "focus" : "break"}</>}</button><button className="button-secondary" onClick={onReset}>Reset</button><button className="button-secondary timer-skip" onClick={onSkip}><ChevronRight size={14} /> Skip</button></div>
    <p className="timer-shortcuts"><kbd>Space</kbd> Start/Pause <kbd>R</kbd> Reset <kbd>S</kbd> Skip</p>
    {isFocus && <button className="focus-done" onClick={onComplete} disabled={!selectedTask}><Check size={14} /> {selectedTask ? `Mark “${selectedTask.title}” complete` : "Select a session to mark it complete"}</button>}
    <p className="focus-quote">“It always seems impossible until it's done.” <span>— Nelson Mandela</span></p>
  </motion.div>;
}

function Metric({ icon, label, value, foot, tone }: { icon: React.ReactNode; label: string; value: string | number; foot: string; tone: string }) {
  return <div className="metric-card"><span className={`metric-icon ${tone}`}>{icon}</span><div className="metric-text"><span>{label}</span><strong>{value}</strong><small>{foot}</small></div><ArrowUpRight size={14} className="metric-trend" /></div>;
}

function NotificationCenter({ dueCount, nextTask, snoozed, onResume, onClose, onEnable, onSnooze }: {
  dueCount: number; nextTask?: StudyTask; snoozed: boolean; onResume: () => void; onClose: () => void; onEnable: () => void; onSnooze: () => void;
}) {
  return <div className="notification-panel">
    <div className="notification-panel-title"><div><strong>Study reminders</strong><small>{snoozed ? "Snoozed for a little while" : "Your plan, right now"}</small></div><button className="icon-action" onClick={onClose} aria-label="Close notifications"><X size={14} /></button></div>
    {snoozed
      ? <div className="notification-snoozed"><Clock3 size={18} /><strong>Reminders are snoozed</strong><small>They'll reappear after your 30-minute pause.</small><button onClick={onResume}>Resume reminders</button></div>
      : <>
        <div className="notification-item"><span className="notification-symbol"><CalendarCheck size={14} /></span><div><strong>{dueCount ? `${dueCount} revision${dueCount === 1 ? "" : "s"} due` : "Revision queue is clear"}</strong><small>{dueCount ? "A quick recall session can strengthen retention." : "Completed topics will appear here when due."}</small></div></div>
        <div className="notification-item"><span className="notification-symbol"><Sparkles size={14} /></span><div><strong>{nextTask ? "Your next study step is ready" : "Today's plan is complete"}</strong><small>{nextTask?.title ?? "Take a well-earned break or review tomorrow's plan."}</small></div></div>
        <div className="notification-actions"><button onClick={onEnable}><Bell size={13} /> Browser permission</button><button onClick={onSnooze}><Clock3 size={13} /> Snooze 30 min</button></div>
      </>}
  </div>;
}

function PageTitle({ eyebrow, title, subtitle, action }: { eyebrow: string; title: string; subtitle: string; action?: React.ReactNode }) {
  return <div className="page-title"><div><span className="overline">{eyebrow}</span><h1>{title}</h1><p>{subtitle}</p></div>{action && <div className="page-title-actions">{action}</div>}</div>;
}
function SectionHeading({ eyebrow, title, count, action, onAction }: { eyebrow: string; title: string; count?: string; action?: string; onAction?: () => void }) {
  return <div className="section-heading-gate"><div><span className="overline">{eyebrow}</span><h2>{title}{count && <small>{count}</small>}</h2></div>{action && <button className="text-link" onClick={onAction}>{action}<ChevronRight size={14} /></button>}</div>;
}
function Meter({ value, color }: { value: number; color: string }) {
  return <div className="meter-track"><span style={{ width: `${Math.min(100, Math.max(0, value))}%`, background: color }} /></div>;
}
function EmptyInline({ text }: { text: string }) { return <div className="empty-inline"><Circle size={16} />{text}</div>; }
function EmptyState({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) { return <div className="empty-state-gate"><span>{icon}</span><strong>{title}</strong><p>{text}</p></div>; }

function weeklyStudyData(data: StudyData) {
  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date();
    day.setDate(day.getDate() - (6 - index));
    const date = localDate(day);
    return { date, day: new Intl.DateTimeFormat("en", { weekday: "short" }).format(day), hours: Math.round(data.studySessions.filter((item) => item.date === date).reduce((sum, item) => sum + item.minutes, 0) / 60 * 10) / 10, target: data.preferences.dailyHours };
  });
}
function streakCount(data: StudyData) {
  const days = new Set([...data.studySessions.filter((item) => item.minutes > 0).map((item) => item.date), ...data.successfulDays]);
  let count = 0;
  let date = localDate();
  if (!days.has(date)) date = shiftDate(date, -1);
  while (days.has(date)) { count++; date = shiftDate(date, -1); }
  return count;
}

function LandingPage({ accountEnabled, themeMode, onThemeChange, onExplore, onSignIn, onSignUp }: {
  accountEnabled: boolean; themeMode: ThemeMode; onThemeChange: (theme: ThemeMode) => void;
  onExplore: () => void; onSignIn: () => void; onSignUp: () => void;
}) {
  const features = [
    { icon: <Target size={18} />, title: "Know your syllabus", text: "Track topic-by-topic progress across the GATE CSE syllabus and see exactly what is left." },
    { icon: <CalendarCheck size={18} />, title: "A plan that moves you", text: "Get a daily study plan shaped around your goals, revisions, and available study time." },
    { icon: <Brain size={18} />, title: "Practice with purpose", text: "Log PYQs and mock tests, follow your accuracy, and give extra attention to weaker areas." },
  ];
  return <main className="landing-page">
    <header className="landing-header">
      <a className="landing-brand" href="#" onClick={(event) => event.preventDefault()}><span className="landing-brand-mark"><GraduationCap size={20} /></span><span>PrepOrbit</span><small>GATE CSE</small></a>
      <nav className="landing-nav" aria-label="Main navigation">
        <a href="#features">What you can track</a>
        <a href="#progress-preview">Progress preview</a>
      </nav>
      <div className="landing-header-actions">
        <ThemeToggle mode={themeMode} onChange={onThemeChange} />
        {accountEnabled && <button className="landing-login" onClick={onSignIn}>Log in</button>}
        <button className="landing-header-cta" onClick={accountEnabled ? onSignUp : onExplore}>{accountEnabled ? "Create account" : "Open planner"}<ArrowRight size={14} /></button>
      </div>
    </header>
    <section className="landing-hero">
      <div className="landing-hero-copy">
        <span className="landing-eyebrow"><i /> YOUR GATE CSE PREP, IN ORBIT</span>
        <h1>Make progress<br />you can <em>see.</em></h1>
        <p className="landing-intro">PrepOrbit brings your syllabus, study plan, PYQs, and revision progress together—so you always know where you stand and what to focus on next.</p>
        <div className="landing-hero-actions">
          <button className="landing-primary" onClick={accountEnabled ? onSignUp : onExplore}>{accountEnabled ? "Start your free prep" : "Explore the planner"}<ArrowRight size={16} /></button>
          <a className="landing-watch-link" href="#progress-preview"><span><Play size={12} fill="currentColor" /></span> See your progress at a glance</a>
        </div>
        <div className="landing-social-proof"><div className="landing-proof-avatars"><i>G</i><i>C</i><i>+</i></div><span><strong>One focused session at a time.</strong><br />A calmer way to prepare for GATE.</span></div>
      </div>
      <div className="landing-visual" id="progress-preview">
        <div className="landing-orbit orbit-one" /><div className="landing-orbit orbit-two" />
        <div className="preview-card">
          <div className="preview-topline"><div><span className="preview-kicker">YOUR PREP OVERVIEW</span><strong>Progress, in focus</strong></div><span className="preview-live"><i /> PREVIEW</span></div>
          <div className="preview-stats">
            <div><span>SYLLABUS COVERED</span><strong>64<small>%</small></strong><div className="preview-progress"><i style={{ width: "64%" }} /></div><small>63 of 99 topics</small></div>
            <div className="preview-hours"><span>STUDY THIS WEEK</span><strong>18.5<small>h</small></strong><small><TrendingUp size={12} /> Building a steady rhythm</small></div>
          </div>
          <div className="preview-chart">
            <div className="preview-chart-heading"><div><span>WEEKLY MOMENTUM</span><strong>Your effort adds up</strong></div><span className="preview-chart-range">THIS WEEK⌄</span></div>
            <div className="preview-bars" aria-label="Illustrative weekly study activity">
              {[35, 57, 42, 75, 52, 88, 66].map((height, index) => <div key={index}><i style={{ height: `${height}%` }} className={index === 5 ? "highlight" : ""} /><small>{["M", "T", "W", "T", "F", "S", "S"][index]}</small></div>)}
            </div>
          </div>
          <div className="preview-next"><span className="preview-next-icon"><Zap size={15} /></span><div><small>UP NEXT · 45 MIN</small><strong>Discrete Mathematics</strong></div><ArrowUpRight size={16} /></div>
        </div>
      </div>
    </section>
    <section className="landing-trust-row">
      <span>ONE HOME FOR YOUR PREP</span>
      <div><span><Check size={13} /> Syllabus progress</span><span><Check size={13} /> Daily study plan</span><span><Check size={13} /> PYQ & mock tracking</span><span><Check size={13} /> Revision reminders</span></div>
    </section>
    <section className="landing-features" id="features">
      <div className="landing-section-heading"><span className="landing-eyebrow"><i /> PREP WITH A CLEAR PICTURE</span><h2>Less wondering.<br /><em>More forward.</em></h2><p>Everything you need to understand your preparation and keep your next step within reach.</p></div>
      <div className="landing-feature-grid">{features.map((feature, index) => <article className="landing-feature-card" key={feature.title}><span className={`landing-feature-icon feature-tone-${index}`}>{feature.icon}</span><small>0{index + 1} / PREPORBIT</small><h3>{feature.title}</h3><p>{feature.text}</p><span className="landing-feature-arrow"><ArrowUpRight size={16} /></span></article>)}</div>
    </section>
    <section className="landing-cta">
      <div><span className="landing-eyebrow"><i /> YOUR NEXT CHAPTER STARTS HERE</span><h2>Turn your effort into<br /><em>visible progress.</em></h2><p>Make your preparation feel manageable—one topic, one session, one day at a time.</p></div>
      <button className="landing-primary" onClick={accountEnabled ? onSignUp : onExplore}>{accountEnabled ? "Create your PrepOrbit account" : "Open the planner"}<ArrowRight size={16} /></button>
      <span className="landing-cta-orbit" />
    </section>
    <footer className="landing-footer"><a className="landing-brand" href="#" onClick={(event) => event.preventDefault()}><span className="landing-brand-mark"><GraduationCap size={17} /></span><span>PrepOrbit</span></a><span>Built for your GATE CSE preparation journey.</span><a href="#features">Explore features ↑</a></footer>
  </main>;
}

function AuthGate({ initialMode, onBack }: { initialMode: "sign-in" | "sign-up"; onBack: () => void }) {
  const [mode, setMode] = useState<"sign-in" | "sign-up">(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true); setMessage("");
      try {
        const activeMode = mode;
        const credentials = { email: email.trim().toLowerCase(), password };
        const result = activeMode === "sign-in"
          ? await supabase.auth.signInWithPassword(credentials)
          : await supabase.auth.signUp(credentials);
        if (result.error) {
          console.error("Supabase authentication failed:", result.error);
          setMessage(result.error.message);
        } else if (activeMode === "sign-up" && !result.data.session) {
          setMessage("Check your email to confirm your account, then sign in.");
        }
      } catch (error) {
        console.error("Supabase authentication request failed:", error);
        setMessage(error instanceof Error ? error.message : "Unable to connect. Please try again.");
      } finally {
        setBusy(false);
      }
  }
    return <main className="auth-page"><section className="auth-card"><button className="auth-back" onClick={onBack}><ChevronLeft size={15} /> Back to PrepOrbit</button><a className="gate-brand auth-logo" href="#"><span className="brand-icon"><GraduationCap size={20} /></span><span>Prep<span>Orbit</span></span><i>GATE</i></a><span className="overline">{mode === "sign-in" ? "WELCOME BACK" : "YOUR GATE PREP STARTS HERE"}</span><h1>{mode === "sign-in" ? "Pick up where you left off." : "Build your study rhythm."}</h1><p className="auth-description">Your syllabus, practice, and progress—together.</p><form onSubmit={submit}><label className="field-label" htmlFor="auth-email">Email address</label><input className="text-field auth-input" id="auth-email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" disabled={busy} /><label className="field-label" htmlFor="auth-password">Password</label><input className="text-field auth-input" id="auth-password" type="password" autoComplete={mode === "sign-in" ? "current-password" : "new-password"} minLength={6} required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 6 characters" disabled={busy} />{message && <p className="auth-message" role="status" aria-live="polite">{message}</p>}<button className="primary-button auth-submit" disabled={busy}>{busy ? "Please wait…" : mode === "sign-in" ? "Sign in" : "Create account"}</button></form><p className="auth-switch">{mode === "sign-in" ? "New here?" : "Already have an account?"} <button disabled={busy} onClick={() => { setMessage(""); setMode(mode === "sign-in" ? "sign-up" : "sign-in"); }}>{mode === "sign-in" ? "Create an account" : "Sign in"}</button></p></section></main>;
}

export default App;
