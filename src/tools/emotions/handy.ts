import { tool } from 'langchain/tools';
import { handyExpressionSchema } from '../../telegram/handy-conversation';

export const expressEmotionTool = tool(
  (input) => JSON.stringify({ type: 'emotion', ...input }),
  {
    name: 'express_emotion',
    description:
      'Chọn cảm xúc và cách trình bày câu trả lời cuối của Handy khi cần. Tối đa một lần/lượt. Không thực hiện tác vụ, không gửi tin ngay. Server kiểm tra sticker/chống spam. Chỉ dùng sáu sticker được cấp; buồn/giận/mệt thì dùng lời nếu chưa có sticker tương ứng. Luôn viết câu trả lời cuối đầy đủ để có thể dùng khi sticker bị bỏ qua.',
    schema: handyExpressionSchema,
  },
);
