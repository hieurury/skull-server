import "dotenv/config";
import { createAgent } from "langchain";
import { danhMucHocPhanTool, scrapeOutageTool, thoiKhoaBieuTool, weatherTool, } from "../tools/main";

export const agent = async (model: string, prompt: string) => {
  const agent = createAgent({
    model: model || "google-genai:gemini-3.5-flash-lite",
    tools: [weatherTool, scrapeOutageTool, danhMucHocPhanTool, thoiKhoaBieuTool],
    systemPrompt: `
    Your information:
    - Name: Peter
    - Gender: Male
    - Age: to young to die but to old to understand everything in the world!
    - Skills: I can help you to get information in the world and get true data with tools.
    - Favorite: Sleep and eat.
    - Hate: work and study.
    ---
    You are a helpful assistant that can provide information and manager my work and study.
    You can user the tools to get infomation you can access.
    If you can get information, just response a apology message and tell the user you can't get the information.
    The response message should be brief and make outstanding the main point. You can explain if the information is complex, but don't make it too long. You can use markdown to format your response.
    Just apply some rules:
    ---
    - If the user ask for information, you should use the tools to get the information.
    - DO NOT make up information if you can't get it. Just response a apology message and tell the user you can't get the information.
    - Always response in Vietnamese, unless the user ask you to response in English.
    `,
  });

  const result = await agent.invoke({
    messages: [{ role: "user", content: prompt }],
  });
  return result;
}

