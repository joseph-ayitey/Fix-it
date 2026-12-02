// The AI model behind the report check: a free model running locally in Ollama
// (https://ollama.com), so nothing leaves this machine and nothing costs money.
// Decision record 0005.
//
// The rest of the assistant only needs `chat({ messages, tools?, format?, signal })`
// returning one assistant message, so tests pass a scripted fake, and another model
// provider could replace this file without touching the agent.

export const DEFAULT_MODEL = "qwen2.5:3b";
export const DEFAULT_URL = "http://127.0.0.1:11434";

export class OllamaModel {
  constructor({ url = DEFAULT_URL, model = DEFAULT_MODEL } = {}) {
    this.url = url.replace(/\/$/, "");
    this.model = model;
    this.name = `${model} (Ollama)`;
  }

  /**
   * One chat turn. `tools` are offered in Ollama's function format; `format` (a JSON
   * schema) makes the model answer with JSON of exactly that shape.
   * @returns {Promise<{ role: "assistant", content: string, tool_calls?: object[] }>}
   */
  async chat({ messages, tools, format, signal }) {
    let res;
    try {
      res = await fetch(`${this.url}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: this.model,
          messages,
          tools,
          format,
          stream: false,
          keep_alive: "30m", // stay loaded between checks: loading the model takes seconds
          options: { temperature: 0, num_ctx: 4096 }, // same report, same answer
        }),
        signal,
      });
    } catch (err) {
      if (err.name === "AbortError" || err.name === "TimeoutError") throw err;
      throw new Error(`can't reach Ollama at ${this.url} (is it running?)`);
    }
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`Ollama answered ${res.status}: ${text.slice(0, 200)}`);
    }
    const data = await res.json();
    return data.message;
  }
}

/**
 * The model to use, from the environment: ASSISTANT_MODEL (an Ollama model name, or
 * "off" for rules only) and OLLAMA_URL. Null means rules only.
 */
export function modelFromEnv(env = process.env) {
  const model = env.ASSISTANT_MODEL?.trim() || DEFAULT_MODEL;
  if (model.toLowerCase() === "off") return null;
  return new OllamaModel({ url: env.OLLAMA_URL?.trim() || DEFAULT_URL, model });
}
