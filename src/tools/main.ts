import * as z from "zod";
import { tool } from "langchain/tools";
//lấy danh sách các hàm
// 1. thời tiết
import { getWeather } from "./weather";
import { scrapeOutageSchedule } from "./scrapeOutageTool";
import { getDanhMucHocPhan } from "./ctu/danhMucHocPhan";
import { getThoiKhoaBieu } from "./ctu/thoiKhoaBieu";

const weatherTool = tool(
  async (input) => {
    try {
      const data = await getWeather(input.city);
      return JSON.stringify(data);
    } catch (error) {
      const msg = error?.response?.data?.message || error?.message || 'unknown error';
      console.error('weatherTool ERROR:', msg);
      return `Không thể lấy thông tin thời tiết cho "${input.city}": ${msg}`;
    }
  },
  {
    name: "get_weather",
    description: "Lấy thông tin thời tiết. Được gọi mỗi khi có yêu cầu lấy thông tin liên quan về thời tiết, sức gió, nhiệt độ,...",
    schema: z.object({
      city: z.string().describe("Tên thành phố cần lấy thông tin thời tiết. Dùng tên thật của thành phố bằng tiếng Anh hoặc tiếng Việt không dấu. Ví dụ: 'Can Tho', 'Ho Chi Minh City', 'Ha Noi', 'An Giang',..."),
    }),
  }
);

const scrapeOutageTool = tool(
  (input) => scrapeOutageSchedule(input.slug),
  {
    name: "scrape_outage_schedule",
    description: "Lấy thông tin lịch cúp điện. Được gọi mỗi khi có yêu cầu liên quan đến lịch cúp điện, lịch sửa chữa điện,...",
    schema: z.object({
      slug: z.string().describe("Slug của địa điểm cần lấy thông tin, ví dụ: ninh-kieu-can-tho, thanh-pho-ho-chi-minh,... Hoặc tỉnh thành phố: ninh-kieu-can-tho, long-xuyen-an-giang,..."),
    }),
  }
);

const danhMucHocPhanTool = tool(
  async ({ namHoc, hocKy, maHocPhan }) => {
    try {
      const data = await getDanhMucHocPhan({ namHoc, hocKy, maHocPhan });
      return JSON.stringify(data);
    } catch (error) {
      console.error("RAW ERROR:", error);
    }
  },
  {
    name: "get_danh_muc_hoc_phan",
    description: "Lấy danh sách học phần theo năm học, học kỳ, và mã/từ khoá học phần. Được gọi mỗi khi có yêu cầu lấy thông tin liên quan đến học phần, môn học,...",
    schema: z.object({
      namHoc: z.string().describe("Năm học, ví dụ 2025-2026"),
      hocKy: z.number().describe("Học kỳ, ví dụ 1, 2, 3"),
      maHocPhan: z.string().describe("Mã hoặc từ khoá học phần, ví dụ 'CT295'"),
    }),
  }
);

const thoiKhoaBieuTool = tool(
  async ({ namHoc, hocKy }) => {
    try {
      const data = await getThoiKhoaBieu({ namHoc, hocKy });
      return JSON.stringify(data);
    } catch (error) {
      console.error("RAW ERROR:", error);
      throw new Error(`Error fetching thời khoá biểu: ${error.message}`);
    }
  },
  {
    name: "get_thoi_khoa_bieu",
    description: "Lấy thời khoá biểu và học phí theo năm học và học kỳ. Được gọi mỗi khi có yêu cầu lấy thông tin liên quan đến thời khoá biểu, lịch học, học phí,...",
    schema: z.object({
      namHoc: z.string().describe("Năm học, ví dụ 2025-2026"),
      hocKy: z.number().describe("Học kỳ, ví dụ 1, 2, 3"),
    }),
  }
);

export {
  weatherTool,
  scrapeOutageTool,
  danhMucHocPhanTool,
  thoiKhoaBieuTool
};