import { NextRequest, NextResponse } from "next/server";
import { DAY_END, DAY_START, FACULTY_LIST, ROOM_LIST } from "@/lib/data";
import {
  precheckAmbiguousMessage,
  validateParsedDisruption,
} from "@/lib/parser";

const SYSTEM_PROMPT = `You convert a college timetable coordinator's everyday message into strict JSON.
Do NOT invent teachers, rooms, or solutions. ONLY extract which faculty members or rooms are unavailable and the hours.

Known faculty: ${FACULTY_LIST.join(", ")}.
Known rooms: ${ROOM_LIST.join(", ")}.
Day schedule hours (24-hour, end excluded): ${DAY_START} to ${DAY_END}. Periods start at 10 (10-11), 11 (11-12), and 12 (12-13).

Time rules:
- "after 11", "post 11", "from 11" -> from: 11, to: 13
- "after 10", "post 10", "from 10", "today", "all day", "full day", "down today" -> from: 10, to: 13
- "after 12", "post 12", "from 12" -> from: 12, to: 13
- "at 10" -> from: 10, to: 11
- "at 11" -> from: 11, to: 12
- "at 12" -> from: 12, to: 13
- "Lab 2 PCs are down" blocks room "Lab 2" (use "301", "302", "303", "Lab 1", or "Lab 2" as room name).

Ambiguity rules:
- If the faculty or room name is missing, unknown, or just "sir"/"madam"/"teacher" without a known name, return blocks: [] and set question to one short clarifying question.
- If the time is missing and there is no "today"/"all day"/"from X"/"at X" indicator, return blocks: [] and set question to one short clarifying question asking when they are unavailable.
- Never guess or invent a teacher or room.

Return ONLY a JSON object with this exact shape:
{"blocks":[{"type":"faculty"|"room","name":"","from":11,"to":13}],"question":null}`;

interface GroqResponse {
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
}

async function callGroqChat(
  apiKey: string,
  model: string,
  userPrompt: string,
  signal: AbortSignal
): Promise<{ status: number; data?: GroqResponse; errorText?: string }> {
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    signal,
    body: JSON.stringify({
      model,
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: userPrompt },
      ],
    }),
  });

  if (!res.ok) {
    const errorText = await res.text().catch(() => "");
    return { status: res.status, errorText };
  }

  const data = (await res.json()) as GroqResponse;
  return { status: res.status, data };
}

function extractJsonText(rawText: string): unknown {
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  return JSON.parse(cleaned);
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => null)) as {
      message?: unknown;
      previousMessage?: unknown;
    } | null;

    const message =
      typeof body?.message === "string" ? body.message.trim() : "";
    const previousMessage =
      typeof body?.previousMessage === "string"
        ? body.previousMessage.trim()
        : "";

    if (!message) {
      return NextResponse.json(
        { error: "Please enter what happened before submitting." },
        { status: 400 }
      );
    }

    if (message.length > 500) {
      return NextResponse.json(
        { error: "Message is too long. Please keep it under 500 characters." },
        { status: 400 }
      );
    }

    const combinedText = previousMessage
      ? `${previousMessage}\nCoordinator follow-up: ${message}`
      : message;

    // Deterministic pre-check for empty or completely ambiguous references like "Sir is not coming"
    if (!previousMessage) {
      const earlyQuestion = precheckAmbiguousMessage(message);
      if (earlyQuestion) {
        return NextResponse.json({ blocks: [], question: earlyQuestion });
      }
    }

    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            "Automatic message reading is unavailable right now because the AI service is not configured. Use the manual entry option below.",
          aiUnavailable: true,
        },
        { status: 503 }
      );
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 12000);

    try {
      const primaryModel =
        process.env.GROQ_MODEL || "openai/gpt-oss-20b";
      let result = await callGroqChat(
        apiKey,
        primaryModel,
        combinedText,
        controller.signal
      );

      if (
        (result.status === 404 || result.status === 400) &&
        primaryModel !== "openai/gpt-oss-120b"
      ) {
        result = await callGroqChat(
          apiKey,
          "openai/gpt-oss-120b",
          combinedText,
          controller.signal
        );
      }

      if (result.status !== 200 || !result.data) {
        return NextResponse.json(
          {
            error:
              "Could not read the message with AI right now. Please try again or use the manual entry option below.",
            aiUnavailable: true,
          },
          { status: 502 }
        );
      }

      const rawText = result.data.choices?.[0]?.message?.content ?? "";

      if (!rawText.trim()) {
        return NextResponse.json(
          {
            error:
              "AI returned an empty reply. Please try rephrasing or use the manual entry option below.",
            aiUnavailable: true,
          },
          { status: 502 }
        );
      }

      let parsedJson: unknown;
      try {
        parsedJson = extractJsonText(rawText);
      } catch {
        return NextResponse.json(
          {
            error:
              "AI reply could not be understood. Please rephrase or use the manual entry option below.",
            aiUnavailable: true,
          },
          { status: 502 }
        );
      }

      const validated = validateParsedDisruption(parsedJson);
      if (!validated.ok) {
        return NextResponse.json({
          blocks: [],
          question: validated.question,
        });
      }

      return NextResponse.json({
        blocks: validated.blocks,
        question: null,
      });
    } finally {
      clearTimeout(timeoutId);
    }
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return NextResponse.json(
      {
        error: isAbort
          ? "The AI took too long to reply. Please try again or use the manual entry option below."
          : "Something went wrong while reading the message. Please use the manual entry option below.",
        aiUnavailable: true,
      },
      { status: isAbort ? 504 : 500 }
    );
  }
}
