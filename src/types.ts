/**
 * Một tin nhắn trong lịch sử hội thoại.
 * Dùng để gửi từ frontend lên server khi gọi API.
 * Format tương thích với LangChain message array.
 */
export type ChatMessage = {
  role: 'user' | 'assistant';
  content: string;
};

/**
 * Một phản hồi đơn lẻ từ agent.
 * - 'answer': câu trả lời thông tin chính
 * - 'emotion': phản ứng cảm xúc/cá tính của Skull (nếu có)
 */
export type MessageItem = {
  type: 'answer' | 'emotion';
  content: string;
  mood?: string;
};

/**
 * Response trả về từ API sau mỗi lượt hội thoại.
 */
export type AgentResponse = {
  messages: MessageItem[];
  time: number;
  tokens: number;
};
