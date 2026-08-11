import { BaseAgent } from '../base/base.agent';
import { SkullAgent } from '../skull/skull.agent';
import { SpiritAgent } from '../spirit/spirit.agent';
import { KeeperAgent } from '../keeper/keeper.agent';
import { HandyAgent } from '../handy/handy.agent';

/**
 * Registry trung tâm cho tất cả agents trong hệ thống.
 * ADMINISTRATOR không được đăng ký ở đây — nó là singleton riêng.
 *
 * Để thêm agent mới:
 *   1. Tạo class extends BaseAgent trong thư mục agents/<tên>/
 *   2. Import và đăng ký một dòng trong `agents` map dưới đây.
 *   3. Không cần sửa gì thêm ở service hay controller.
 */
class AgentRegistry {
  private readonly agents: Map<string, BaseAgent>;

  constructor() {
    this.agents = new Map<string, BaseAgent>([
      // ── Đăng ký agents tại đây ──────────────────────────────────
      ['skull',  new SkullAgent()],
      ['spirit', new SpiritAgent()],
      ['keeper', new KeeperAgent()],
      ['handy',  new HandyAgent()],
      // ['fish',   new FishAgent()],
      // ['star',   new StarAgent()],
      // ────────────────────────────────────────────────────────────
    ]);
  }

  /**
   * Lấy agent theo tên.
   * @throws Error nếu không tìm thấy agent
   */
  get(name: string): BaseAgent {
    const agent = this.agents.get(name.toLowerCase());
    if (!agent) {
      const available = [...this.agents.keys()].join(', ');
      throw new Error(`Agent "${name}" không tồn tại. Các agent hiện có: ${available}`);
    }
    return agent;
  }

  /** Trả về danh sách tất cả agent đã đăng ký */
  getAll(): BaseAgent[] {
    return [...this.agents.values()];
  }

  /** Kiểm tra agent có tồn tại không */
  has(name: string): boolean {
    return this.agents.has(name.toLowerCase());
  }
}

/** Singleton instance — dùng chung toàn app */
export const agentRegistry = new AgentRegistry();
