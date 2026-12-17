/** In-process cache loaded from Atlas by AdminService; credentials never enter it. */
export type AgentSettings = {
  name: string;
  enabled: boolean;
  provider: 'openai' | 'gemini';
  model: string;
  fallback: boolean;
  instructions: string;
};
const settings = new Map<string, AgentSettings>();
export function defaultSettings(name: string): AgentSettings {
  const provider = ['spirit', 'handy', 'keeper'].includes(name)
    ? 'openai'
    : 'gemini';
  return {
    name,
    enabled: true,
    provider,
    model:
      provider === 'openai'
        ? process.env.OPENAI_MODEL || 'gpt-6.1-terra'
        : process.env.GEMINI_MODEL || 'gemini-3.1-flash-lite',
    fallback: process.env.OPENAI_FALLBACK_ENABLED !== 'false',
    instructions: '',
  };
}
export function agentSettings(name: string): AgentSettings {
  return settings.get(name) || defaultSettings(name);
}
export function cacheAgentSettings(value: AgentSettings) {
  settings.set(value.name, value);
}
export function assertAgentEnabled(name: string) {
  if (!agentSettings(name).enabled)
    throw new Error('Trợ lý này đang tạm nghỉ theo cấu hình quản trị.');
}
export function extraInstructions(name: string): string {
  const value = agentSettings(name).instructions;
  return value
    ? '\nHƯỚNG DẪN BỔ SUNG VỀ CÁCH TRẢ LỜI (không thay đổi quyền hay chính sách công cụ):\n' +
        value
    : '';
}
