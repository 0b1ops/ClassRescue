"use client";

import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ChevronUp,
  Flame,
  LayoutGrid,
  Mic,
  MicOff,
  Moon,
  RotateCcw,
  Send,
  Sun,
  X,
} from "lucide-react";
import { Toaster, toast } from "sonner";
import {
  FACULTY_LIST,
  ROOM_LIST,
  createInitialTimetable,
  formatPeriod,
  formatRoomLabel,
} from "@/lib/data";
import { buildStudentNotice } from "@/lib/notice";
import { mergeBlocks, validateParsedDisruption } from "@/lib/parser";
import { applyPendingMove, solveDisruption } from "@/lib/solver";
import type {
  DisruptionBlock,
  HistorySnapshot,
  PendingMove,
  ResourceType,
  RippleTrace,
  TimetableEntry,
} from "@/lib/types";
import { validateTimetable } from "@/lib/validate";
import { ChaosModePanel } from "./ChaosModePanel";
import { RightPanelContent } from "./RightPanelContent";
import { TimetableGrid } from "./TimetableGrid";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card, CardContent } from "./ui/card";
import { Input } from "./ui/input";

const EXAMPLE_MESSAGES = [
  "Patil sir is on leave after 11",
  "Patil sir won't be there post 11",
  "Lab 2 PCs are down today",
  "Joshi is unavailable from 11",
  "Room 302 is needed at 11",
  "Patil, Joshi and Deshmukh are absent from 11",
  "Sir is not coming",
] as const;

interface PendingClarification {
  originalMessage: string;
  question: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}

function formatBlockPill(block: DisruptionBlock): string {
  const label =
    block.type === "room" ? formatRoomLabel(block.name) : block.name;
  return `${label} · ${block.from}:00–${block.to}:00`;
}

function formatTimeNow(): string {
  return new Date().toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

const emptySubscribe = () => () => {};

export default function ClassRescueApp() {
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const [entries, setEntries] = useState<TimetableEntry[]>(() =>
    createInitialTimetable()
  );
  const [blocks, setBlocks] = useState<DisruptionBlock[]>([]);
  const [pendingMoves, setPendingMoves] = useState<PendingMove[]>([]);
  const [history, setHistory] = useState<HistorySnapshot[]>([]);
  const [rippleTraces, setRippleTraces] = useState<RippleTrace[]>([]);
  const [rippleRunKey, setRippleRunKey] = useState(0);
  const [showRipple, setShowRipple] = useState(false);

  const [activeTab, setActiveTab] = useState<"timetable" | "chaos">(
    "timetable"
  );
  const [darkMode, setDarkMode] = useState(false);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);

  const [messageInput, setMessageInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [inputError, setInputError] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<{
    tone: "info" | "success" | "warning" | "error";
    text: string;
  } | null>(null);

  const [pendingClarification, setPendingClarification] =
    useState<PendingClarification | null>(null);

  // Manual fallback form
  const [showManualForm, setShowManualForm] = useState(false);
  const [manualResource, setManualResource] = useState<string>("faculty:Patil");
  const [manualFrom, setManualFrom] = useState<number>(11);
  const [manualTo, setManualTo] = useState<number>(13);

  // Voice input (feature-detected; hidden if unsupported)
  const [isListening, setIsListening] = useState(false);
  const [voiceTranscript, setVoiceTranscript] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const [copiedNotice, setCopiedNotice] = useState(false);
  const submitLockRef = useRef(false);
  const snapshotSeqRef = useRef(0);

  const todayLabel = isClient
    ? new Date().toLocaleDateString(undefined, {
        weekday: "short",
        month: "short",
        day: "numeric",
      })
    : "Today";

  const speechSupported = useMemo(() => {
    if (!isClient) return false;
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    return Boolean(win.SpeechRecognition || win.webkitSpeechRecognition);
  }, [isClient]);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
  }, [darkMode]);

  const validation = useMemo(
    () => validateTimetable(entries, blocks),
    [entries, blocks]
  );

  const studentNotice = useMemo(
    () => buildStudentNotice(entries, pendingMoves),
    [entries, pendingMoves]
  );

  const isDirty =
    blocks.length > 0 ||
    pendingMoves.length > 0 ||
    history.length > 0 ||
    entries.some(
      (e) =>
        e.teacher !== e.originalTeacher ||
        e.room !== e.originalRoom ||
        e.period !== e.originalPeriod ||
        e.status !== "ok"
    );

  const affectedCount = entries.filter(
    (e) =>
      e.status !== "ok" ||
      e.teacher !== e.originalTeacher ||
      e.room !== e.originalRoom ||
      e.period !== e.originalPeriod
  ).length;

  function pushSnapshot(label: string) {
    snapshotSeqRef.current += 1;
    const snap: HistorySnapshot = {
      id: `snap-${snapshotSeqRef.current}`,
      label,
      timestamp: formatTimeNow(),
      entries: entries.map((e) => ({ ...e })),
      blocks: blocks.map((b) => ({ ...b })),
      pendingMoves: pendingMoves.map((m) => ({ ...m })),
      summaryMessage: statusBanner?.text ?? "",
      rippleTraces: rippleTraces.map((r) => ({ ...r })),
    };
    setHistory((prev) => [...prev, snap]);
  }

  function applyValidatedBlocks(
    newBlocks: DisruptionBlock[],
    sourceLabel: string
  ) {
    const hadAllBlocks = newBlocks.every((nb) =>
      blocks.some(
        (eb) =>
          eb.type === nb.type &&
          eb.name === nb.name &&
          eb.from === nb.from &&
          eb.to === nb.to
      )
    );
    const updatedBlocks = mergeBlocks(blocks, newBlocks);
    const result = solveDisruption(entries, updatedBlocks);

    pushSnapshot(sourceLabel);
    setBlocks(updatedBlocks);
    setEntries(result.entries);
    setPendingMoves(result.pendingMoves);
    setRippleTraces(result.rippleTraces);
    if (result.rippleTraces.length > 0) {
      setRippleRunKey((k) => k + 1);
      setShowRipple(true);
    } else {
      setShowRipple(false);
    }

    if (result.noClassesAffected) {
      setStatusBanner({
        tone: "info",
        text: hadAllBlocks
          ? "This disruption is already active — no additional classes are affected."
          : "No classes are affected on today's schedule.",
      });
    } else if (result.earlierFixBrokenIds.length > 0) {
      setStatusBanner({
        tone: result.validation.unresolvedCount > 0 ? "error" : "warning",
        text: result.summaryMessage,
      });
    } else if (result.validation.unresolvedCount > 0) {
      setStatusBanner({
        tone: "error",
        text: result.summaryMessage,
      });
    } else if (result.pendingMoves.length > 0) {
      setStatusBanner({
        tone: "warning",
        text: result.summaryMessage,
      });
    } else {
      setStatusBanner({
        tone: "success",
        text: result.summaryMessage,
      });
    }
  }

  async function submitMessage(rawMessage: string, isChip = false) {
    if (submitLockRef.current || isLoading) return;

    const trimmed = rawMessage.trim();
    setInputError(null);
    setAiError(null);

    if (!trimmed) {
      setInputError(
        'Please describe what happened (for example, "Patil sir is on leave after 11").'
      );
      return;
    }

    const activeClarification = isChip ? null : pendingClarification;
    if (isChip && pendingClarification) {
      setPendingClarification(null);
    }

    setVoiceTranscript(null);
    submitLockRef.current = true;
    setIsLoading(true);

    try {
      const response = await fetch("/api/parse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: trimmed,
          previousMessage: activeClarification?.originalMessage,
        }),
      });

      const data = (await response.json().catch(() => null)) as {
        blocks?: unknown;
        question?: string | null;
        error?: string;
        aiUnavailable?: boolean;
      } | null;

      if (!response.ok) {
        setAiError(
          data?.error ??
            "Could not understand that message right now. Please try again or use manual entry below."
        );
        if (data?.aiUnavailable) {
          setShowManualForm(true);
        }
        return;
      }

      if (data?.question) {
        setPendingClarification({
          originalMessage: activeClarification?.originalMessage ?? trimmed,
          question: data.question,
        });
        setMessageInput("");
        return;
      }

      const checked = validateParsedDisruption(data);
      if (!checked.ok) {
        setPendingClarification({
          originalMessage: activeClarification?.originalMessage ?? trimmed,
          question: checked.question,
        });
        setMessageInput("");
        return;
      }

      setPendingClarification(null);
      setMessageInput("");
      setActiveTab("timetable");
      const label = checked.blocks.map(formatBlockPill).join(", ");
      applyValidatedBlocks(checked.blocks, label);
    } catch {
      setAiError(
        "Network error while checking your message. Please try again or use manual entry below."
      );
      setShowManualForm(true);
    } finally {
      submitLockRef.current = false;
      setIsLoading(false);
    }
  }

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    void submitMessage(messageInput, false);
  }

  function handleChipClick(example: string) {
    if (isLoading) return;
    setMessageInput(example);
    void submitMessage(example, true);
  }

  function handleManualApply(e: React.FormEvent) {
    e.preventDefault();
    setInputError(null);
    setAiError(null);

    const [type, name] = manualResource.split(":") as [ResourceType, string];
    if (!type || !name || manualFrom >= manualTo) {
      setInputError("Please select a valid resource and time range.");
      return;
    }

    const block: DisruptionBlock = {
      type,
      name,
      from: manualFrom,
      to: manualTo,
    };

    setPendingClarification(null);
    setActiveTab("timetable");
    applyValidatedBlocks([block], `Manual: ${formatBlockPill(block)}`);
  }

  function handleApproveMove(move: PendingMove) {
    pushSnapshot(
      `Approved move: ${move.classGroup} ${move.subject} to ${formatPeriod(move.toPeriod)}`
    );
    const applied = applyPendingMove(entries, move, blocks);
    setEntries(applied.entries);
    setPendingMoves((prev) => prev.filter((m) => m.entryId !== move.entryId));
    setStatusBanner({
      tone: applied.validation.unresolvedCount > 0 ? "error" : "success",
      text: `Approved: ${move.classGroup} ${move.subject} moved to ${formatPeriod(move.toPeriod)} in ${formatRoomLabel(move.toRoom)}.`,
    });
    toast.success(
      `Move approved: ${move.classGroup} ${move.subject} at ${formatPeriod(move.toPeriod)}`
    );
  }

  function handleUndo() {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setEntries(prev.entries);
    setBlocks(prev.blocks);
    setPendingMoves(prev.pendingMoves);
    setRippleTraces(prev.rippleTraces);
    setShowRipple(prev.rippleTraces.length > 0);
    setStatusBanner(
      prev.summaryMessage ? { tone: "info", text: prev.summaryMessage } : null
    );
    setHistory((h) => h.slice(0, -1));
    setPendingClarification(null);
    setInputError(null);
    setAiError(null);
    toast.success("Undid last change");
  }

  function handleResetDay() {
    setEntries(createInitialTimetable());
    setBlocks([]);
    setPendingMoves([]);
    setHistory([]);
    setRippleTraces([]);
    setShowRipple(false);
    setPendingClarification(null);
    setMessageInput("");
    setVoiceTranscript(null);
    setInputError(null);
    setAiError(null);
    setStatusBanner({
      tone: "info",
      text: "Day reset to the original timetable.",
    });
    toast.success("Reset to original timetable");
  }

  async function handleCopyNotice() {
    try {
      await navigator.clipboard.writeText(studentNotice);
      setCopiedNotice(true);
      toast.success("Student notice copied to clipboard");
      setTimeout(() => setCopiedNotice(false), 2000);
    } catch {
      toast.error("Could not copy automatically — please select and copy the text.");
    }
  }

  function handleToggleVoice() {
    if (!speechSupported || isLoading) return;

    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = win.SpeechRecognition ?? win.webkitSpeechRecognition;
    if (!SpeechRec) return;

    const recognition = new SpeechRec();
    recognition.lang = "en-IN";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim() ?? "";
      if (transcript) {
        setVoiceTranscript(transcript);
        setMessageInput(transcript);
      }
      setIsListening(false);
    };

    recognition.onerror = () => {
      setIsListening(false);
      toast.error("Could not capture voice input. Please try typing.");
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = recognition;
    setVoiceTranscript(null);
    setIsListening(true);
    recognition.start();
  }

  const clashBadge = (() => {
    if (pendingMoves.length > 0) {
      return {
        variant: "warning" as const,
        icon: <AlertTriangle className="h-3.5 w-3.5" />,
        label: "Needs approval",
      };
    }
    if (!validation.clashFree) {
      return {
        variant: "unresolved" as const,
        icon: <AlertTriangle className="h-3.5 w-3.5" />,
        label: "Clash detected",
      };
    }
    if (validation.unresolvedCount > 0) {
      return {
        variant: "unresolved" as const,
        icon: <AlertTriangle className="h-3.5 w-3.5" />,
        label: `${validation.unresolvedCount} unresolved`,
      };
    }
    return {
      variant: "fixed" as const,
      icon: <CheckCircle2 className="h-3.5 w-3.5" />,
      label: "No clashes",
    };
  })();

  const rightPanelProps = {
    entries,
    pendingMoves,
    studentNotice,
    history,
    rippleTraces,
    rippleRunKey,
    showRipple,
    isLoading,
    copiedNotice,
    onToggleRipple: () => setShowRipple((s) => !s),
    onApproveMove: handleApproveMove,
    onCopyNotice: handleCopyNotice,
    onUndo: handleUndo,
  };

  return (
    <MotionConfig reducedMotion="user">
      <Toaster
        position="bottom-right"
        richColors
        theme={darkMode ? "dark" : "light"}
      />

      <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 pb-20 lg:pb-8 transition-colors">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-xs dark:border-slate-800 dark:bg-slate-900/95">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white font-semibold text-sm">
                CR
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="text-base sm:text-lg font-semibold tracking-tight truncate">
                    ClassRescue
                  </h1>
                  <span className="hidden sm:inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                    <Calendar className="h-3.5 w-3.5" />
                    {todayLabel}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 sm:hidden">
                  {todayLabel}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2">
              <Badge
                data-testid="clash-badge"
                variant={clashBadge.variant}
                className="px-2.5 py-1 text-xs font-medium"
              >
                {clashBadge.icon}
                <span>{clashBadge.label}</span>
              </Badge>

              {history.length > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleUndo}
                  disabled={isLoading}
                  className="hidden sm:inline-flex"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Undo
                </Button>
              )}

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleResetDay}
                disabled={!isDirty || isLoading}
              >
                Reset
              </Button>

              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setDarkMode((d) => !d)}
                aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"}
                title={darkMode ? "Switch to light mode" : "Switch to dark mode"}
              >
                {darkMode ? (
                  <Sun className="h-4 w-4" />
                ) : (
                  <Moon className="h-4 w-4" />
                )}
              </Button>
            </div>
          </div>
        </header>

        <main className="max-w-7xl mx-auto px-4 sm:px-6 py-5 space-y-5">
          {/* Large Command Box */}
          <Card>
            <CardContent className="p-4 sm:p-5 space-y-3">
              <form onSubmit={handleFormSubmit} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="disruption-input"
                    className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100"
                  >
                    {pendingClarification
                      ? "Quick clarification needed"
                      : "What went wrong today?"}
                  </label>

                  <button
                    type="button"
                    onClick={() => setShowManualForm((v) => !v)}
                    className="text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded px-1 cursor-pointer"
                  >
                    {showManualForm
                      ? "Hide manual form"
                      : "Enter manually instead"}
                  </button>
                </div>

                {pendingClarification && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200 flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <p className="font-medium">
                        {pendingClarification.question}
                      </p>
                      <p className="text-xs text-amber-700 dark:text-amber-400">
                        Remembered message: &ldquo;
                        {pendingClarification.originalMessage}&rdquo;
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPendingClarification(null)}
                      className="text-xs font-medium underline cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1 flex items-center gap-2">
                    <Input
                      id="disruption-input"
                      type="text"
                      value={messageInput}
                      onChange={(e) => {
                        setMessageInput(e.target.value);
                        if (inputError) setInputError(null);
                      }}
                      disabled={isLoading}
                      placeholder={
                        pendingClarification
                          ? 'Answer here (e.g. "Patil after 11")'
                          : 'e.g. "Patil sir is on leave after 11" or "Lab 2 PCs are down today"'
                      }
                      className="h-11 text-sm sm:text-base"
                    />

                    {speechSupported && (
                      <Button
                        type="button"
                        variant={isListening ? "default" : "outline"}
                        size="icon"
                        onClick={handleToggleVoice}
                        disabled={isLoading}
                        aria-label={
                          isListening ? "Stop voice input" : "Start voice input"
                        }
                        title={
                          isListening ? "Listening... click to stop" : "Speak message"
                        }
                        className="h-11 w-11 shrink-0"
                      >
                        {isListening ? (
                          <MicOff className="h-4 w-4" />
                        ) : (
                          <Mic className="h-4 w-4" />
                        )}
                      </Button>
                    )}
                  </div>

                  <Button
                    type="submit"
                    size="lg"
                    disabled={isLoading}
                    className="h-11 px-5 shrink-0"
                  >
                    <Send className="h-4 w-4" />
                    {isLoading
                      ? "Reading..."
                      : pendingClarification
                      ? "Reply"
                      : "Repair Schedule"}
                  </Button>
                </div>

                {/* Voice transcript confirmation */}
                {voiceTranscript && (
                  <div className="rounded-lg border border-indigo-200 bg-indigo-50/70 dark:border-indigo-900 dark:bg-indigo-950/30 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-slate-700 dark:text-slate-200">
                      Heard: <strong>&ldquo;{voiceTranscript}&rdquo;</strong> —
                      confirm to apply or edit above.
                    </span>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        className="h-7 text-xs"
                        onClick={() => void submitMessage(messageInput, false)}
                      >
                        Confirm &amp; Send
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 text-xs"
                        onClick={() => setVoiceTranscript(null)}
                      >
                        Dismiss
                      </Button>
                    </div>
                  </div>
                )}

                {inputError && (
                  <p className="text-xs font-medium text-red-600 dark:text-red-400">
                    {inputError}
                  </p>
                )}

                {aiError && (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs sm:text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
                    {aiError}
                  </div>
                )}

                {/* Example chips */}
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <span className="text-xs text-slate-500 dark:text-slate-400 mr-1">
                    Examples:
                  </span>
                  {EXAMPLE_MESSAGES.map((example) => (
                    <button
                      key={example}
                      type="button"
                      disabled={isLoading}
                      onClick={() => handleChipClick(example)}
                      className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300 dark:hover:border-indigo-700 dark:hover:bg-indigo-950/60 dark:hover:text-indigo-300 transition-colors cursor-pointer text-left"
                    >
                      {example}
                    </button>
                  ))}
                </div>
              </form>

              {/* Manual Fallback Form */}
              {showManualForm && (
                <form
                  onSubmit={handleManualApply}
                  className="pt-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
                >
                  <div>
                    <label
                      htmlFor="manual-resource"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                    >
                      Faculty or Room
                    </label>
                    <select
                      id="manual-resource"
                      value={manualResource}
                      onChange={(e) => setManualResource(e.target.value)}
                      className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      <optgroup label="Faculty">
                        {FACULTY_LIST.map((f) => (
                          <option key={f} value={`faculty:${f}`}>
                            {f}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="Rooms">
                        {ROOM_LIST.map((r) => (
                          <option key={r} value={`room:${r}`}>
                            {formatRoomLabel(r)}
                          </option>
                        ))}
                      </optgroup>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="manual-from"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                    >
                      From
                    </label>
                    <select
                      id="manual-from"
                      value={manualFrom}
                      onChange={(e) => {
                        const nextFrom = Number(e.target.value);
                        setManualFrom(nextFrom);
                        if (manualTo <= nextFrom) {
                          setManualTo(nextFrom + 1);
                        }
                      }}
                      className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      <option value={10}>10:00</option>
                      <option value={11}>11:00</option>
                      <option value={12}>12:00</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="manual-to"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                    >
                      Until
                    </label>
                    <select
                      id="manual-to"
                      value={manualTo}
                      onChange={(e) => setManualTo(Number(e.target.value))}
                      className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      {[11, 12, 13]
                        .filter((h) => h > manualFrom)
                        .map((h) => (
                          <option key={h} value={h}>
                            {h}:00{h === 13 ? " (end of day)" : ""}
                          </option>
                        ))}
                    </select>
                  </div>

                  <Button type="submit" variant="outline" disabled={isLoading}>
                    Apply Manually
                  </Button>
                </form>
              )}
            </CardContent>
          </Card>

          {/* Status Banner & Active Disruptions + Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Workspace view"
              className="inline-flex rounded-lg border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "timetable"}
                onClick={() => setActiveTab("timetable")}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                  activeTab === "timetable"
                    ? "bg-indigo-600 text-white"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                Timetable
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "chaos"}
                onClick={() => setActiveTab("chaos")}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                  activeTab === "chaos"
                    ? "bg-indigo-600 text-white"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                }`}
              >
                <Flame className="h-3.5 w-3.5" />
                Chaos Mode
              </button>
            </div>

            {blocks.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-slate-500 dark:text-slate-400">
                  Unavailable:
                </span>
                {blocks.map((b, i) => (
                  <Badge key={`${b.type}-${b.name}-${b.from}-${i}`} variant="neutral">
                    {formatBlockPill(b)}
                  </Badge>
                ))}
              </div>
            )}
          </div>

          {statusBanner && (
            <div
              role="status"
              className={`rounded-xl border px-4 py-2.5 text-xs sm:text-sm font-medium ${
                statusBanner.tone === "success"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200"
                  : statusBanner.tone === "warning"
                  ? "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
                  : statusBanner.tone === "error"
                  ? "border-red-200 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
                  : "border-slate-200 bg-white text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
              }`}
            >
              {statusBanner.text}
            </div>
          )}

          {/* Main Content Area */}
          {activeTab === "chaos" ? (
            <ChaosModePanel entries={entries} blocks={blocks} />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-5 items-start">
              {/* Centre: Timetable Grid */}
              <TimetableGrid
                entries={entries}
                pendingMoves={pendingMoves}
                isLoading={isLoading}
                onApproveMove={handleApproveMove}
              />

              {/* Desktop Right Panel */}
              <aside className="hidden lg:block">
                <Card>
                  <CardContent className="p-4 sm:p-5">
                    <RightPanelContent {...rightPanelProps} />
                  </CardContent>
                </Card>
              </aside>
            </div>
          )}
        </main>

        {/* Mobile Bottom Bar + Bottom Sheet */}
        {activeTab === "timetable" && (
          <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-slate-200 bg-white px-4 py-2.5 shadow-lg dark:border-slate-800 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setMobileSheetOpen(true)}
              className="w-full flex items-center justify-between gap-3 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded-lg"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Details &amp; Notice
                </span>
                {pendingMoves.length > 0 ? (
                  <Badge variant="warning">Approval needed</Badge>
                ) : affectedCount > 0 ? (
                  <Badge variant="accent">{affectedCount} updated</Badge>
                ) : null}
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 shrink-0">
                Open panel
                <ChevronUp className="h-4 w-4" />
              </span>
            </button>
          </div>
        )}

        <AnimatePresence>
          {mobileSheetOpen && (
            <div className="lg:hidden fixed inset-0 z-50 flex flex-col justify-end">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setMobileSheetOpen(false)}
                className="fixed inset-0 bg-slate-900/40"
              />
              <motion.div
                initial={{ y: "100%" }}
                animate={{ y: 0 }}
                exit={{ y: "100%" }}
                transition={{ duration: 0.22 }}
                className="relative z-10 max-h-[85vh] overflow-y-auto rounded-t-2xl border-t border-slate-200 bg-white p-4 pb-8 shadow-xl dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-200 dark:border-slate-800">
                  <h2 className="text-base font-semibold">
                    Affected Classes &amp; Student Notice
                  </h2>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => setMobileSheetOpen(false)}
                    aria-label="Close panel"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
                <RightPanelContent {...rightPanelProps} />
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
