import * as z from "zod";
import { tool } from "langchain/tools";
//lấy danh sách các hàm
// 1. thời tiết
import { getWeather } from "./weather";
import { scrapeOutageSchedule } from "./scrapeOutageTool";
import { getDanhMucHocPhan } from "./ctu/danhMucHocPhan";
import { getThoiKhoaBieu } from "./ctu/thoiKhoaBieu";

const weatherTool = tool(
  (input) => getWeather(input.city),
  {
    name: "get_weather",
    description: "Get the weather for a given city",
    schema: z.object({
      city: z.string().describe("The city to get the weather for"),
    }),
  }
);

const scrapeOutageTool = tool(
  (input) => scrapeOutageSchedule(input.slug),
  {
    name: "scrape_outage_schedule",
    description: "Scrape the outage schedule for a given slug",
    schema: z.object({
      slug: z.string().describe("The slug for the location to scrape"),
    }),
  }
);

const danhMucHocPhanTool = tool(
  async ({ namHoc, hocKy, maHocPhan }) => {
    try {
      const data = await getDanhMucHocPhan({ namHoc, hocKy, maHocPhan });
      return JSON.stringify(data);
    } catch (error) {
      console.error("RAW ERROR:", error); // thêm dòng này
    }
  },
  {
    name: "get_danh_muc_hoc_phan",
    description: "Lấy danh sách học phần theo năm học, học kỳ, và mã/từ khoá học phần.",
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
    description: "Lấy thời khoá biểu và học phí theo năm học và học kỳ.",
    schema: z.object({
      namHoc: z.string().describe("Năm học, ví dụ 2025-2026"),
      hocKy: z.number().describe("Học kỳ, ví dụ 1, 2, 3"),
    }),
  }
);

export { weatherTool, scrapeOutageTool, danhMucHocPhanTool, thoiKhoaBieuTool };