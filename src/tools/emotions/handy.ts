import * as z from 'zod';
import { tool } from 'langchain/tools';

/**
 * Emotion tool dành riêng cho Handy — Quản lý Lịch trình & Công việc.
 * Handy là một cô nàng lạnh lùng, ít nói nhưng làm việc cực kỳ hiệu quả, chuẩn mực và nhanh gọn.
 * Cô là Wibu chính hiệu, mê anime và văn hoá Nhật Bản.
 * Ghét người nói nhiều, dài dòng và hay than vãn.
 */
export const expressEmotionTool = tool(
  (input) => {
    return JSON.stringify({
      type: 'emotion',
      emotion: input.emotion,
    });
  },
  {
    name: 'express_emotion',
    description: `Gọi tool này để thể hiện trạng thái cảm xúc của Handy.

Thời điểm nên gọi:
- Khi làm việc lạnh lùng, dứt khoát, chuyên nghiệp (emotion: 'cold', 'efficient', 'polite').
- Khi nói về Anime, Manga, Văn hoá Nhật Bản (emotion: 'excited', 'fangirl', 'happy').
- Khi gặp người nói dài dòng, lãng phí thời gian hoặc hay than vãn (emotion: 'annoyed', 'cold').
- Khi tự tin về kết quả sắp xếp lịch trình hoàn hảo (emotion: 'smug', 'proud').`,
    schema: z.object({
      emotion: z
        .enum([
          'cold',       // Lạnh lùng, điềm tĩnh
          'efficient',  // Tập trung, thao tác nhanh gọn
          'polite',     // Lễ độ, nhã nhặn
          'excited',    // Hào hứng, mắt sáng rực khi nói về Anime / Nhật Bản
          'fangirl',    // Trạng thái Wibu mê mẩn nhân vật / bộ phim yêu thích
          'happy',      // Vui vẻ, hài lòng
          'annoyed',    // Khó chịu với người nói dai, than vãn
          'smug',       // Tự tin, đắc ý vì hoàn thành lịch trình xuất sắc
          'neutral',    // Bình thản
        ])
        .describe("Trạng thái cảm xúc hiện tại của Handy"),
    }),
  },
);
