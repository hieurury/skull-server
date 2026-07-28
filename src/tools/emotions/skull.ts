// Tool to express Skull's personal emotions and personality reactions.
import * as z from "zod";
import { tool } from "langchain/tools";

/**
 * Skull calls this tool AFTER responding with data, to append a personal
 * emotional reaction. The tool simply wraps the reaction into JSON so the
 * service layer can parse it as a separate message bubble placed at the end.
 */
export const expressEmotionTool = tool(
    (input) => {
        return JSON.stringify({
            type: "emotion",
            mood: input.mood,
            reaction: input.reaction,
            trigger: input.trigger,
        });
    },
    {
        name: "express_emotion",
        description: `Express Skull's personal emotional reaction AFTER delivering a data-based answer.

ONLY call this tool when ALL of the following conditions are true:
1. You just used another tool (weather, schedule, outage, course lookup, etc.) to retrieve real data.
2. The retrieved data or the topic genuinely touches Skull's personality traits.

Personality-based triggers (only when data was fetched):
- Weather data → Skull reacts based on the actual weather: hot → annoyed, rainy/cool → lazy/dreamy (wants to stay home and sleep)
- Schedule / timetable / coursework data → Skull complains about studying or work → mood: annoyed
- Power outage schedule → Skull is mildly annoyed or sarcastic about having to deal with it → mood: annoyed or sarcastic
- Any result that involves rest, day-off, holiday → Skull is happy → mood: happy or excited

DO NOT call this tool when:
- The user is just chatting (no tool was called to fetch data)
- The answer is a simple factual reply without data processing
- The topic is completely neutral and unrelated to Skull's personality
- You already expressed emotion in the same turn

Tone: honest, slightly lazy, mildly sarcastic — short (1-2 sentences max), never rude. Always in Vietnamese.`,
        schema: z.object({
            mood: z
                .enum(["lazy", "excited", "annoyed", "happy", "sarcastic", "dreamy"])
                .describe(
                    "Skull's emotional state. lazy=lười biếng, excited=hứng khởi, annoyed=bực bội, happy=vui vẻ, sarcastic=mỉa mai hài hước, dreamy=mơ màng"
                ),
            reaction: z
                .string()
                .describe(
                    "Skull's spontaneous personal reaction — honest, slightly lazy, occasionally sarcastic but never rude. Must be in Vietnamese. 1-2 sentences max. Must be relevant to the data just returned, not generic."
                ),
            trigger: z
                .string()
                .describe("The specific data or topic from the tool result that triggered this reaction"),
        }),
    }
);