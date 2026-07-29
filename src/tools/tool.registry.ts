import { AgentRank } from '../types/types';
import {
  weatherTool,
  scrapeOutageTool,
  danhMucHocPhanTool,
  thoiKhoaBieuTool,
} from './main';
import { listAgentsTool } from './listAgents';
import { getAgentInfoTool } from './getAgentInfo';

/**
 * Một tool đã được đăng ký kèm ngưỡng rank tối đa cho phép.
 * Agent có rank <= maxRank mới được sử dụng tool này.
 * (Số nhỏ hơn = rank cao hơn, nên CEO=0 luôn pass mọi tool)
 */
export type RegisteredTool = {
  tool: any;
  maxRank: AgentRank;
};

/**
 * Danh sách tất cả shared tools trong hệ thống.
 * Emotion tools KHÔNG đăng ký ở đây — chúng được gắn riêng từng agent
 * thông qua `extraTools` trong class agent tương ứng.
 */
export const TOOL_REGISTRY: RegisteredTool[] = [
  { tool: listAgentsTool,     maxRank: AgentRank.INTERN  }, // Tất cả dùng được
  { tool: getAgentInfoTool,   maxRank: AgentRank.INTERN  }, // Tất cả dùng được
  { tool: weatherTool,        maxRank: AgentRank.INTERN  }, // Tất cả dùng được
  { tool: scrapeOutageTool,   maxRank: AgentRank.INTERN  }, // Tất cả dùng được
  { tool: danhMucHocPhanTool, maxRank: AgentRank.STAFF   }, // CEO, MANAGER, STAFF
  { tool: thoiKhoaBieuTool,   maxRank: AgentRank.STAFF   }, // CEO, MANAGER, STAFF
];

/**
 * Lọc tools từ registry theo rank của agent.
 * Agent có rank <= maxRank của tool → được dùng tool đó.
 */
export function getToolsForRank(agentRank: AgentRank): any[] {
  return TOOL_REGISTRY
    .filter((entry) => agentRank <= entry.maxRank)
    .map((entry) => entry.tool);
}
