/** Environment override stays Gemini-only; fall back to existing agent configuration. */
export function geminiModel(
  fallback: any,
  router = false,
  explicit = false,
): any {
  if (explicit) return fallback;
  const value =
    (router ? process.env.GEMINI_ROUTER_MODEL : undefined) ||
    process.env.GEMINI_MODEL;
  if (!value) return fallback;
  const model = value.replace(/^google-genai:/, '').trim();
  if (!/^gemini-[A-Za-z0-9._-]+$/.test(model))
    throw new Error('Invalid Gemini model configuration');
  return `google-genai:${model}`;
}
