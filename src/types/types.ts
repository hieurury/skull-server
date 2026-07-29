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
  /** Agent nào phát ra message này. Hữu ích khi có delegation chain. */
  agentName?: string;
};

/**
 * Response trả về từ API sau mỗi lượt hội thoại (non-streaming).
 */
export type AgentResponse = {
  agentName: string;
  messages: MessageItem[];
  time: number;
  tokens: number;
};

/**
 * Một sự kiện trong SSE streaming chain.
 * - 'chunk'   : một đoạn token text từ LLM
 * - 'emotion' : cảm xúc agent phát ra (sau khi gọi tool dữ liệu)
 * - 'done'    : agent hiện tại kết thúc lượt của mình
 * - 'end'     : toàn bộ chain kết thúc
 * - 'error'   : lỗi xảy ra trong quá trình stream
 */
export type StreamChunk = {
  agentName: string;
  type: 'chunk' | 'emotion' | 'done' | 'end' | 'error' | 'tokens';
  content: string;
  mood?: string;    // chỉ có khi type = 'emotion'
  tokens?: number;  // chỉ có khi type = 'tokens'
};



/**
 * Phân cấp rank của agent.
 * Số nhỏ hơn = quyền hạn cao hơn.
 * CEO (0) có toàn quyền; INTERN (3) có ít quyền nhất.
 */
export enum AgentRank {
  CEO = 0, // Skull — toàn quyền tuyệt đối
  MANAGER = 1, // Spirit — quản lý, nhiều quyền
  STAFF = 2, // Fish  — nhân viên thường
  INTERN = 3, // Star  — tập sự, ít quyền nhất
}

export type Agent = {
  name: string;
  rank: AgentRank;
  model: string;
}