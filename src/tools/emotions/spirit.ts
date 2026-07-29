import * as z from "zod";
import { tool } from "langchain/tools";

/**
 * Emotion tool — cho phép agent biểu đạt cảm xúc cá nhân sau khi trả lời dữ liệu.
 * Tool chỉ định nghĩa HỢP ĐỒNG gọi (khi nào gọi, format output).
 * Cách phản ứng cụ thể do LLM tự quyết dựa trên systemPrompt (tính cách agent).
 */
export const expressEmotionTool = tool(
    (input) => {
        return JSON.stringify({
            type: "emotion",
            mood: input.mood,
            reaction: input.reaction,
        });
    },
    {
        name: "express_emotion",
        description: `Call this tool to express a brief personal reaction AFTER you have used another tool to fetch real data.

WHEN to call:
- You just retrieved data via another tool (weather, schedule, outage, courses, etc.)
- The data or topic connects to your personality in some way

WHEN NOT to call:
- The user is just chatting (no tool was called)
- The answer is a plain factual reply with no data fetched
- You already called this tool in the same turn

Keep the reaction short (1–2 sentences), in Vietnamese, true to your own character.`,
        schema: z.object({
            mood: z
                .enum(["happy", "excited", "chill", "surprised", "angry", "sad", "joyful"])
                .describe("Your current emotional state"),
            reaction: z
                .string()
                .describe(
                    "A short personal reaction in Vietnamese (1–2 sentences), based on your own personality and the data just returned"
                ),
        }),
    }
);