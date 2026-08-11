/**
 * Shared tools — export tập trung để các agent tự chọn dùng.
 * Mỗi agent khai báo tool nào mình cần trong `sharedTools` getter.
 * Không còn registry theo rank.
 */
export {
  weatherTool,
  scrapeOutageTool,
} from '../main';

export {
  getCurrentTimeTool,
} from '../task-management.tools';
