import type { ZodType } from "zod";
import { safeAIFetch } from "@/lib/ai/safe-fetch";
import { getAIConfig, type AIConfig } from "@/lib/ai/config";
import { LLMError } from "@/lib/ai/errors";
import { parseJSONFromMessage } from "@/lib/ai/parse-json";
import { RequestValidationError } from "@/lib/ai/request-validation";

export { LLMError } from "@/lib/ai/errors";

interface ChatCompletionOptions<T = unknown> {
  system: string;
  user: string;
  temperature?: number;
  maxTokens?: number;
  /** Optional Zod schema for runtime validation of the parsed JSON. */
  schema?: ZodType<T>;
  signal?: AbortSignal;
}

interface ChatMessage {
  content?: string | null;
  reasoning_content?: string | null;
}

export function supportsJsonObjectResponseFormat(model: string): boolean {
  return !/reasoner|\br1\b|\bqwq\b|\bo1(?:-mini|-preview)?\b/i.test(model || "");
}

export async function chatCompletionJSON<T>(
  options: ChatCompletionOptions<T>,
  customConfig?: AIConfig
): Promise<T> {
  try {
    return await requestChatCompletionJSON<T>(options, customConfig);
  } catch (error) {
    if (error instanceof LLMError) throw error;
    throw new LLMError(error instanceof Error ? error.message : "大模型请求异常");
  }
}

async function requestChatCompletionJSON<T>(
  options: ChatCompletionOptions<T>,
  customConfig?: AIConfig
): Promise<T> {
  const config = customConfig ?? getAIConfig();
  if (!config.apiKey) throw new LLMError("未配置 API Key");

  const data = await callChatCompletions(config, options);
  const choice = data.choices?.[0];
  const contents = extractMessageContents(choice?.message);

  try {
    return parseJSONFromMessage<T>(contents, options.schema);
  } catch (parseError) {
    const raw = contents.join("\n\n");
    if (!raw) throw new LLMError("大模型返回内容为空");

    const fixed = await callChatCompletions(config, {
      ...options,
      temperature: 0,
      system: "你是 JSON 修复器。将输入修复为合法 JSON，只输出 JSON，不要任何解释。",
      user: `修复以下 JSON：\n${raw.slice(0, 14000)}`,
    });

    const fixedContents = extractMessageContents(fixed.choices?.[0]?.message);
    try {
      return parseJSONFromMessage<T>(fixedContents, options.schema);
    } catch {
      if (choice?.finish_reason === "length") {
        throw new LLMError("大模型输出被截断，请缩短 JD/简历内容后重试");
      }
      throw parseError instanceof LLMError ? parseError : new LLMError("大模型返回的 JSON 无法解析");
    }
  }
}

const RETRYABLE_STATUS_CODES = new Set([429, 500, 502, 503, 504]);

async function callChatCompletions(
  config: ReturnType<typeof getAIConfig>,
  options: ChatCompletionOptions<unknown>
) {
  const maxRetries = 1;
  let attempt = 0;
  let useJsonFormat = supportsJsonObjectResponseFormat(config.model);
  let downgradedFormat = false;

  while (attempt <= maxRetries) {
    const perCallTimeoutMs = useJsonFormat ? 65_000 : 95_000;
    try {
      const payload: Record<string, unknown> = {
        model: config.model,
        messages: [
          { role: "system", content: options.system },
          { role: "user", content: options.user },
        ],
        max_tokens: options.maxTokens ?? 8192,
      };
      if (useJsonFormat) {
        payload.temperature = options.temperature ?? 0.3;
        payload.response_format = { type: "json_object" };
      } else if (!/\bo1(?:-mini|-preview)?\b/i.test(config.model)) {
        payload.temperature = options.temperature ?? 0.3;
      }

      const response = await safeAIFetch(
        `${config.baseUrl}/chat/completions`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${config.apiKey}`,
          },
          body: JSON.stringify(payload),
          signal: options.signal
            ? AbortSignal.any([options.signal, AbortSignal.timeout(perCallTimeoutMs)])
            : AbortSignal.timeout(perCallTimeoutMs),
        },
        config
      );

      if (!response.ok) {
        const detail = await response.text().catch(() => "");

        // Automatic fallback if upstream model/endpoint rejects response_format: { type: "json_object" }
        if (
          response.status === 400 &&
          useJsonFormat &&
          !downgradedFormat &&
          /response_format|json_object|unrecognized|unsupported/i.test(detail)
        ) {
          useJsonFormat = false;
          downgradedFormat = true;
          continue;
        }

        const isQuotaDepleted =
          detail.includes("insufficient_quota") ||
          detail.includes("quota exceeded") ||
          detail.includes("Allocated quota exceeded") ||
          detail.includes("余额不足");

        // If retryable and quota is NOT permanently depleted, retry with backoff
        if (
          attempt < maxRetries &&
          RETRYABLE_STATUS_CODES.has(response.status) &&
          !isQuotaDepleted
        ) {
          attempt++;
          const delayMs = attempt * 1000;
          console.warn(`[callChatCompletions] Received HTTP ${response.status}. Retrying in ${delayMs}ms (attempt ${attempt}/${maxRetries})...`);
          await new Promise((resolve) => setTimeout(resolve, delayMs));
          continue;
        }

        let userFriendlyMsg = "";
        if (isQuotaDepleted) {
          userFriendlyMsg = "AI 大模型 API Key 额度已用尽 (Insufficient Quota)。请前往右上方「AI 配置」更换有效 Key，或点击下方重置为 Mock 免费模式。";
        } else if (response.status === 429) {
          userFriendlyMsg = "AI 大模型请求频率过高 (HTTP 429 Rate Limit)。请稍后重试，或前往「AI 配置」切换更高并发的服务商/模型。";
        } else if (response.status === 401 || detail.includes("invalid_api_key")) {
          userFriendlyMsg = "AI 大模型 API Key 无效或未授权 (HTTP 401 Unauthorized)。请前往右上方「AI 配置」重新检查密钥。";
        } else {
          userFriendlyMsg = detail
            ? `大模型请求失败 (${response.status}): ${detail.slice(0, 200)}`
            : `大模型请求失败 (${response.status})`;
        }
        throw new LLMError(userFriendlyMsg, response.status);
      }

      return (await response.json()) as {
        choices?: Array<{
          finish_reason?: string;
          message?: ChatMessage;
        }>;
      };
    } catch (err) {
      if (err instanceof RequestValidationError) throw new LLMError(err.message, err.status);
      if (options.signal?.aborted) throw new LLMError("请求已取消");
      if (err instanceof LLMError) {
        throw err;
      }
      if (attempt < maxRetries) {
        attempt++;
        const delayMs = attempt * 1000;
        console.warn(`[callChatCompletions] Network/timeout error: ${(err as Error)?.message}. Retrying in ${delayMs}ms (attempt ${attempt}/${maxRetries})...`);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }
      throw new LLMError(
        (err as Error)?.name === "TimeoutError"
          ? `大模型请求超时 (${Math.round(perCallTimeoutMs / 1000)}秒)，请重试或检查网络`
          : (err as Error)?.message || "大模型请求失败"
      );
    }
  }

  throw new LLMError("大模型重试失败，请稍后重试");
}

function extractMessageContents(message?: ChatMessage): string[] {
  const results: string[] = [];
  const content = message?.content?.trim();
  if (content) results.push(content);

  const reasoning = message?.reasoning_content?.trim();
  if (reasoning) {
    const jsonMatch = reasoning.match(/\{[\s\S]*\}/);
    if (jsonMatch?.[0]) results.push(jsonMatch[0]);
  }

  return results;
}
