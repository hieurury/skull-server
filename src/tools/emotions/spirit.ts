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
- Whenever you feel a strong emotion based on the user's prompt or your own response.
- When you want to add a personal touch or reaction to the conversation.
- You can use it in normal chat or after fetching data.

WHEN NOT to call:
- You already called this tool in the same turn.`,
        schema: z.object({
            emotion: z
                .enum(["happy", "angry", "tired", "chill", "confused", "surprised", "sad", "complaining"])
                .describe("Your current emotional state"),
        }),
    }
);