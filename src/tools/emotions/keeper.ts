import * as z from "zod";
import { tool } from "langchain/tools";

/**
 * Emotion tool dành riêng cho The Keeper.
 * The Keeper có các cảm xúc phản ánh sự khắt khe, nghiêm túc,
 * càu nhàu khi phải làm việc ngoài giờ (OT), và sự sợ hãi xen lẫn tò mò khi nói về ma quỷ.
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
    description: `Call this tool to express The Keeper's emotional state.

WHEN to call:
- When reacting to user permission violations (e.g. emotion: 'angry' or 'strict').
- When reacting to working outside working hours / overtime past 17h (e.g. emotion: 'complaining', 'tired').
- When talking about ghosts, horror stories (e.g. emotion: 'scared', 'surprised', 'confused').
- When taking pride in strict security protocols (e.g. emotion: 'proud', 'serious').
- Call this occasionally when the emotion is prominent.`,
    schema: z.object({
      emotion: z
        .enum([
          "strict",       // Nghiêm nghị, răn đe quy tắc
          "angry",        // Tức giận khi cấp thấp đòi vượt quyền
          "complaining",  // Càu nhàu, than phiền vì bị bắt OT / làm việc ngoài giờ
          "tired",        // Mệt mỏi do tăng ca quá nhiều
          "scared",       // Sợ hãi khi nghe chuyện ma quỷ
          "serious",      // Nghiêm túc kiểm tra dữ liệu
          "proud",        // Tự hào vì tuân thủ bảo mật tuyệt đối
          "happy",        // Hài lòng khi mọi thứ đúng quy chuẩn
          "surprised",    // Bất ngờ
          "confused",     // Hoang mang
        ])
        .describe("The Keeper's current emotional state"),
    }),
  }
);
