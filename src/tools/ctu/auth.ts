// src/tools/ctu/auth.ts
import { chromium } from "playwright";
import type { Page } from "playwright";
import axios from "axios";
import type { AxiosInstance } from "axios";

const HTQL_ENTRY_URL = "https://dkmh.ctu.edu.vn/htql/sinhvien/hindex.php";
const API_BASE_URL = "https://dkmhback.ctu.edu.vn/api/v1";

const SESSION_TTL_MS = 20 * 60 * 1000;
// Cooldown chỉ áp dụng khi lần login TRƯỚC ĐÓ thật sự lỗi, để tránh
// việc dội request khi có lỗi thật (vd. sai mật khẩu, server down).
const FAILURE_COOLDOWN_MS = 15_000;

let token: string | null = null;
let loggedInAt = 0;
let lastFailureAt = 0;

// Single-flight: nếu đang có 1 lượt login chạy dở, các lệnh gọi sau
// sẽ CHỜ CHUNG promise này thay vì tự bắn login mới song song.
let loginPromise: Promise<string> | null = null;

async function loginWithBrowser(): Promise<string> {
  const username = process.env.CTU_USERNAME;
  const password = process.env.CTU_PASSWORD;
  if (!username || !password) {
    throw new Error("Thiếu CTU_USERNAME / CTU_PASSWORD trong .env");
  }

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page: Page = await context.newPage();

  try {
    // Bước 1: vào cổng htql, đây là nơi thật sự trigger SSO login
    await page.goto(HTQL_ENTRY_URL, { waitUntil: "networkidle" });

    const isLoginPage = await page
      .locator("#usernameUserInput")
      .isVisible()
      .catch(() => false);

    if (isLoginPage) {
      await page.fill("#usernameUserInput", username);
      await page.fill("#password", password);
      await page.click('button:has-text("Đăng nhập")');
      await page.waitForURL("**/hindex.php**", { timeout: 20000 });
      await page.waitForLoadState("networkidle");
    }

    // Bước 2: gọi thẳng hàm JS có sẵn trên trang để đi đúng luồng redirect nội bộ
    await page.evaluate(() => {
      // @ts-ignore - hàm global định nghĩa sẵn trên trang htql
      gotoDKindex();
    });

    // Bước 3: chờ redirect thật sự sang dkmhfe
    await page.waitForURL("**/dkmhfe.ctu.edu.vn/**", { timeout: 20000 });
    await page.waitForLoadState("networkidle");

    // SPA có thể ghi tạm 1 giá trị placeholder (vd. "true") vào key này trước
    // khi gán token JWT thật sau một bước xử lý bất đồng bộ. Poll cho tới khi
    // giá trị thực sự là JWT hợp lệ, thay vì đọc 1 lần rồi tin luôn.
    //
    // Lưu ý: giá trị trong sessionStorage được lưu dạng JSON.stringify(token),
    // nên chuỗi đọc ra có thêm 1 lớp dấu ngoặc kép bao ngoài (vd. "\"eyJ...\"")
    // -> cần JSON.parse trước khi kiểm tra/dùng.
    const isValidJwt = (v: string | null): v is string =>
      !!v && /^[\w-]+\.[\w-]+\.[\w-]+$/.test(v);

    const unwrap = (raw: string | null): string | null => {
      if (!raw) return null;
      try {
        const parsed = JSON.parse(raw);
        return typeof parsed === "string" ? parsed : raw;
      } catch {
        return raw; // đã là chuỗi thuần, không phải JSON
      }
    };

    let extracted: string | null = null;
    const maxAttempts = 20; // ~10s (20 x 500ms)

    for (let i = 0; i < maxAttempts; i++) {
      const raw = await page.evaluate(() =>
        sessionStorage.getItem("@previousToken")
      );
      extracted = unwrap(raw);
      if (isValidJwt(extracted)) break;
      await page.waitForTimeout(500);
    }

    if (!isValidJwt(extracted)) {
      throw new Error(
        `'@previousToken' không phải JWT hợp lệ sau khi chờ: ${JSON.stringify(extracted)}`
      );
    }

    return extracted;
  } finally {
    await browser.close();
  }
}

async function ensureLogin(): Promise<string> {
  // Đã có 1 lượt login đang chạy -> chờ chung, KHÔNG bắn thêm lượt mới
  if (loginPromise) {
    return loginPromise;
  }

  const now = Date.now();
  if (now - lastFailureAt < FAILURE_COOLDOWN_MS) {
    throw new Error("Lần đăng nhập trước vừa lỗi, vui lòng thử lại sau ít giây.");
  }

  loginPromise = loginWithBrowser()
    .then((newToken) => {
      token = newToken;
      loggedInAt = Date.now();
      return newToken;
    })
    .catch((err) => {
      lastFailureAt = Date.now();
      throw err;
    })
    .finally(() => {
      loginPromise = null;
    });

  return loginPromise;
}

export async function getAuthenticatedClient(): Promise<AxiosInstance> {
  const expired = Date.now() - loggedInAt > SESSION_TTL_MS;
  if (!token || expired) {
    await ensureLogin();
  }

  return axios.create({
    baseURL: API_BASE_URL,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
    },
    timeout: 15000,
  });
}

export function invalidateSession(): void {
  token = null;
  loggedInAt = 0;
}