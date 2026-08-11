import * as z from "zod";
import { tool } from "langchain/tools";
//lấy danh sách các hàm
// 1. thời tiết
import { getWeather } from "./weather";
import { scrapeOutageSchedule } from "./scrapeOutageTool";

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


export {
  weatherTool,
  scrapeOutageTool
};