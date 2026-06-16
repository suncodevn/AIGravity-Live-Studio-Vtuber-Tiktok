export interface FAQItem {
  pattern: string; // ví dụ: "giá|bao nhiêu|bao nhiu"
  response: string; // ví dụ: "Dạ sản phẩm này bên em đang có giá ưu đãi chỉ 99k thôi ạ!"
  gesture: string; // ví dụ: "point_to_cart"
}

export interface AIResponse {
  spoken_text: string;
  gesture: string;
  expression: string;
}

export type AIProvider = "gemini" | "openai" | "groq" | "deepseek" | "ollama";

export interface AIConfig {
  provider: AIProvider;
  apiKey: string;
  modelName: string;
  systemPrompt: string;
  faqList: FAQItem[];
  ollamaUrl?: string; // Mặc định http://localhost:11434
}

// System instructions to enforce JSON output format
const SYSTEM_JSON_INSTRUCTION = `
You are a virtual livestream sales host. Respond ONLY with a valid JSON object matching this schema:
{
  "spoken_text": "text that you will speak in Vietnamese",
  "gesture": "one of: idle_standard, idle_talk, idle_welcome, idle_point, idle_heart, idle_happy, idle_curious, idle_confident, idle_shy, idle_excited, idle_sleepy, idle_selling",
  "expression": "one of: happy, angry, sad, relaxed, surprised, default"
}
Do not return any other text, markdown formatting, or explain anything. Respond ONLY with raw JSON.
`;

/**
 * Tầng 1: Lọc câu hỏi thường gặp (FAQ) cục bộ
 */
export function matchFAQ(comment: string, faqList: FAQItem[]): AIResponse | null {
  const cleanComment = comment.toLowerCase().trim();

  for (const item of faqList) {
    try {
      const regex = new RegExp(item.pattern, "i");
      if (regex.test(cleanComment)) {
        return {
          spoken_text: item.response,
          gesture: item.gesture || "wave_hand",
          expression: "happy"
        };
      }
    } catch (e) {
      // Nếu regex lỗi, thử so khớp chuỗi con đơn giản
      if (cleanComment.includes(item.pattern.toLowerCase())) {
        return {
          spoken_text: item.response,
          gesture: item.gesture || "wave_hand",
          expression: "happy"
        };
      }
    }
  }

  return null;
}

/**
 * Tầng 2 & 3: Gọi các dịch vụ LLM Cloud hoặc Local
 */
export async function getAIAnswer(
  comment: string,
  nickname: string,
  config: AIConfig,
  history: { role: "user" | "model"; content: string }[] = []
): Promise<AIResponse> {
  const fullSystemPrompt = `${config.systemPrompt}\n${SYSTEM_JSON_INSTRUCTION}`;
  const userMessage = `User "${nickname}" commented: "${comment}"`;

  try {
    switch (config.provider) {
      case "gemini":
        return await callGemini(userMessage, fullSystemPrompt, config, history);
      case "openai":
        return await callOpenAI(userMessage, fullSystemPrompt, config, history);
      case "groq":
        return await callGroq(userMessage, fullSystemPrompt, config, history);
      case "deepseek":
        return await callDeepSeek(userMessage, fullSystemPrompt, config, history);
      case "ollama":
        return await callOllama(userMessage, fullSystemPrompt, config, history);
      default:
        throw new Error("Unsupported AI Provider");
    }
  } catch (error: any) {
    console.error(`Error calling ${config.provider}:`, error);
    return {
      spoken_text: `Dạ em xin lỗi cả nhà, kết nối của em với vũ trụ AI đang bị gián đoạn một chút ạ!`,
      gesture: "idle_welcome",
      expression: "sad"
    };
  }
}

// 1. Google Gemini API Call
async function callGemini(
  message: string,
  systemPrompt: string,
  config: AIConfig,
  history: any[]
): Promise<AIResponse> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${config.modelName || "gemini-3.5-flash"}:generateContent?key=${config.apiKey}`;
  
  const contents = [
    ...history.map(h => ({
      role: h.role === "user" ? "user" : "model",
      parts: [{ text: h.content }]
    })),
    {
      role: "user",
      parts: [{ text: message }]
    }
  ];

  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents,
      systemInstruction: { parts: [{ text: systemPrompt }] },
      generationConfig: {
        responseMimeType: "application/json",
        temperature: 0.7
      }
    })
  });

  const data = await response.json();
  const text = data.candidates[0].content.parts[0].text;
  return JSON.parse(text);
}

// 2. OpenAI API Call (ChatGPT)
async function callOpenAI(
  message: string,
  systemPrompt: string,
  config: AIConfig,
  history: any[]
): Promise<AIResponse> {
  const url = "https://api.openai.com/v1/chat/completions";
  
  const messages = [
    { role: "system", content: systemPrompt },
    ...history.map(h => ({
      role: h.role === "user" ? "user" : "assistant",
      content: h.content
    })),
    { role: "user", content: message }
  ];

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${config.apiKey}`
    },
    body: JSON.stringify({
      model: config.modelName || "gpt-5.4-mini",
      messages,
      response_format: { type: "json_object" },
      temperature: 0.7
    })
  });

  const data = await response.json();
  const text = data.choices[0].message.content;
  return JSON.parse(text);
}

// 3. Groq API Call
async function callGroq(
  message: string,
  systemPrompt: string,
  config: AIConfig,
  history: any[]
): Promise<AIResponse> {
  const url = "https://api.groq.com/openai/v1/chat/completions";
  
  const messages = [
    { role: "system", content: systemPrompt },
    ...history.map(h => ({
      role: h.role === "user" ? "user" : "assistant",
      content: h.content
    })),
    { role: "user", content: message }
  ];

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${config.apiKey}`
    },
    body: JSON.stringify({
      model: config.modelName || "openai/gpt-oss-120b",
      messages,
      response_format: { type: "json_object" },
      temperature: 0.7
    })
  });

  const data = await response.json();
  const text = data.choices[0].message.content;
  return JSON.parse(text);
}

// 4. DeepSeek API Call
async function callDeepSeek(
  message: string,
  systemPrompt: string,
  config: AIConfig,
  history: any[]
): Promise<AIResponse> {
  const url = "https://api.deepseek.com/v1/chat/completions";
  
  const messages = [
    { role: "system", content: systemPrompt },
    ...history.map(h => ({
      role: h.role === "user" ? "user" : "assistant",
      content: h.content
    })),
    { role: "user", content: message }
  ];

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${config.apiKey}`
    },
    body: JSON.stringify({
      model: config.modelName || "deepseek-v4-flash",
      messages,
      response_format: { type: "json_object" },
      temperature: 0.7
    })
  });

  const data = await response.json();
  const text = data.choices[0].message.content;
  return JSON.parse(text);
}

// 5. Local Ollama API Call
async function callOllama(
  message: string,
  systemPrompt: string,
  config: AIConfig,
  history: any[]
): Promise<AIResponse> {
  const baseUrl = config.ollamaUrl || "http://localhost:11434";
  const url = `${baseUrl}/api/chat`;
  
  const messages = [
    { role: "system", content: systemPrompt },
    ...history.map(h => ({
      role: h.role === "user" ? "user" : "assistant",
      content: h.content
    })),
    { role: "user", content: message }
  ];

  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: config.modelName || "qwen2.5:7b",
      messages,
      format: "json", // Yêu cầu trả về định dạng JSON
      stream: false
    })
  });

  const data = await response.json();
  const text = data.message.content;
  return JSON.parse(text);
}
