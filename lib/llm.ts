type LlmInput = {
  system: string;
  user: string;
};

function resolveLlmConfig() {
  const openAiApiKey = process.env.OPENAI_API_KEY?.trim();
  const openAiBaseUrl =
    process.env.OPENAI_BASE_URL?.trim() || "https://api.openai.com/v1";
  const openAiModel = process.env.OPENAI_MODEL?.trim() || "gpt-4.1-mini";

  if (openAiApiKey) {
    return {
      baseUrl: openAiBaseUrl,
      apiKey: openAiApiKey,
      model: openAiModel,
    };
  }

  const baseUrl = process.env.LLM_BASE_URL?.trim();
  const apiKey = process.env.LLM_API_KEY?.trim();
  const model = process.env.LLM_MODEL?.trim();

  if (!baseUrl || !apiKey || !model) {
    return null;
  }

  return { baseUrl, apiKey, model };
}

export async function generateText(input: LlmInput): Promise<string | null> {
  const config = resolveLlmConfig();
  if (!config) {
    return null;
  }

  const response = await fetch(
    config.baseUrl.replace(/\/$/, "") + "/chat/completions",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        messages: [
          { role: "system", content: input.system },
          { role: "user", content: input.user },
        ],
        temperature: 0.2,
        max_tokens: 900,
      }),
    },
  );

  if (!response.ok) {
    return null;
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };

  return data.choices?.[0]?.message?.content?.trim() || null;
}
