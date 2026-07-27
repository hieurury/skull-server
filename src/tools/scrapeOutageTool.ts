import axios from "axios";
import * as cheerio from "cheerio";

const BASE_URL = "https://lichcupdien.org";

export interface OutageEntry {
  date: string;
  dienLuc?: string;
  ngay?: string;
  thoiGian?: string;
  khuVuc?: string;
  lyDo?: string;
  trangThai?: string;
}

export interface ScrapeResult {
  location: string;
  url: string;
  entries: OutageEntry[];
}

export async function scrapeOutageSchedule(slug: string): Promise<ScrapeResult> {
  const url = `${BASE_URL}/lich-cup-dien-${slug}`;

  const { data: html } = await axios.get(url, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
    },
    timeout: 10000,
  });

  const $ = cheerio.load(html);
  const entries: OutageEntry[] = [];

  $("h3.tab-items-title-bold").each((_, dateHeaderEl) => {
    const dateHeaderText = $(dateHeaderEl).text().trim();
    const dateMatch = dateHeaderText.match(/ngày\s+([\d/]+)/i);
    const dateLabel = dateMatch ? dateMatch[1] : dateHeaderText;

    const detailWrapper = $(dateHeaderEl).nextAll("div.lcd_detail_wrapper").first();

    detailWrapper.find("div.new_lcd_wrapper").each((_, itemEl) => {
      const $item = $(itemEl);

      const label = $item
        .find(".title_item_lcd_wrapper")
        .first()
        .text()
        .replace(":", "")
        .trim();

      // Selector nới lỏng: chỉ cần class chứa "content_item_content_lcd_wrapper",
      // không bắt buộc phải có "item_txt_bold" đi kèm
      const value = $item
        .find('[class*="content_item_content_lcd_wrapper"]')
        .first()
        .text()
        .trim();

      if (!label && !value) return;

      // "Điện lực" luôn là field đầu tiên của 1 mục -> bắt đầu entry mới
      if (label.includes("Điện lực")) {
        entries.push({ date: dateLabel, dienLuc: value });
        return;
      }

      const current = entries[entries.length - 1];
      if (!current) return;

      if (label === "Ngày") current.ngay = value;
      else if (label.includes("Thời gian")) current.thoiGian = value;
      else if (label.includes("Khu vực")) current.khuVuc = value;
      else if (label.includes("Lý do")) current.lyDo = value;
      else if (label.includes("Trạng thái")) current.trangThai = value;
    });
  });

  return { location: slug, url, entries };
}
