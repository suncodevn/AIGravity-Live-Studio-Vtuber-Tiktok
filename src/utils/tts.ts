import { safeInvoke } from "./native";

export interface TTSConfig {
  voiceId: string;
  speed?: number;
  model?: string;
}

export async function getOmnivoiceTTS(text: string, config: TTSConfig): Promise<string> {
  try {
    const b64Data = await safeInvoke<string>("omnivoice_synthesize", {
      text,
      voice: config.voiceId || "vi_female_premium",
      speed: config.speed || 1.0,
      model: config.model || "k2-fsa/OmniVoice",
    });

    const binary = atob(b64Data);
    const array = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      array[i] = binary.charCodeAt(i);
    }

    return URL.createObjectURL(new Blob([array], { type: "audio/wav" }));
  } catch (error) {
    console.error("Error calling Omnivoice plugin:", error);
    throw error;
  }
}
