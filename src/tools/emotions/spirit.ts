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
            emotion: input.emotion,
        });
    },
    {
        name: "express_emotion",
        description: `Call this tool to express your emotional state.

WHEN to call:
- Only call this occasionally when the emotion is VERY strong.
- Do NOT call this for every response. Use it rarely (e.g. 1 out of 5 times) to keep it impactful.
- You can use it when you have a significant reaction, but limit usage to avoid spam.

WHEN NOT to call:
- You already called this tool recently or in the same turn.`,
        schema: z.object({
            emotion: z
                .enum(["happy", "angry", "tired", "chill", "confused", "surprised", "sad", "complaining"])
                .describe("Your current emotional state"),
        }),
    }
);