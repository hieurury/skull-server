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
 * - 'emotion': phản ứng cảm xúc/cá tính của agent (nếu có)
 */
export type MessageItem = {
  type: 'answer' | 'emotion';
  content: string;
  mood?: string;
  /** Agent nào phát ra message này. */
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
 * - 'tokens'  : thống kê token usage
 */
export type StreamChunk = {
  resultKind?: 'data' | 'write';
  expression?: unknown;
  confirmation?: string;
  clearHistory?: boolean;
  agentName: string;
  type:
    | 'chunk'
    | 'answer_start'
    | 'memory_state'
    | 'emotion'
    | 'done'
    | 'end'
    | 'error'
    | 'tokens'
    | 'warning'
    | 'info'
    | 'receipt';
  content: string;
  emotion?: string; // loại biểu cảm (chỉ có khi type = 'emotion')
  tokens?: number; // chỉ có khi type = 'tokens'
};

/**
 * Thông tin tóm tắt về một agent — dùng cho ADMINISTRATOR tool.
 * Cho phép ADMINISTRATOR quyết định giao task cho ai mà không cần đọc full systemPrompt.
 */
export type AgentSnapshot = {
  name: string;
  role: string; // vai trò
  description: string; // mô tả công việc ngắn gọn
  personality: string; // tính cách 1 dòng
  tools: string[]; // tên các tool agent có thể dùng
  relationships?: string; // mối quan hệ với agents khác (tuỳ chọn)
};
