import { useState, useEffect, useRef } from "react";
import { AvatarViewer } from "./components/AvatarViewer";
import {
  FAQItem,
  AIConfig,
  AIProvider,
  matchFAQ,
  getAIAnswer,
} from "./utils/aiBrain";
import { getOmnivoiceTTS, TTSConfig } from "./utils/tts";
import { onNativeEvent, safeInvoke } from "./utils/native";
import "./App.css";

interface LogMessage {
  id: string;
  sender: "user" | "ai" | "system";
  nickname?: string;
  text: string;
  gesture?: string;
}

// Cấu hình mặc định nhịp điệu của các tư thế tĩnh (Rhythm & Glancing Presets)
const defaultPresets = {
  idle_standard: {
    bobSpeed: 0.85,
    bobAmp: 0.014,
    swaySpeed: 0.72,
    swayAmp: 0.045,
    lookSpeed: 0.55,
    lookAmp: 0.12,
    nodSpeed: 0.8,
    nodAmp: 0.035,
    headPitch: 0.04,  // hơi cúi mặt xuống nhẹ
    headYaw: 0.0,
    headRoll: 0.03,
    naturalLook: 0.16, // liếc mắt tự nhiên
  },
  idle_happy: {
    bobSpeed: 2.4,
    bobAmp: 0.035,
    swaySpeed: 1.6,
    swayAmp: 0.085,
    lookSpeed: 1.4,
    lookAmp: 0.15,
    nodSpeed: 2.2,
    nodAmp: 0.06,
    headPitch: -0.02, // ngước mặt nhẹ vui vẻ
    headYaw: 0.0,
    headRoll: 0.09,
    naturalLook: 0.22,
  },
  idle_talk: {
    bobSpeed: 1.25,
    bobAmp: 0.022,
    swaySpeed: 1.05,
    swayAmp: 0.06,
    lookSpeed: 1.25,
    lookAmp: 0.16,
    nodSpeed: 2.1,
    nodAmp: 0.065,
    headPitch: 0.025,
    headYaw: 0.0,
    headRoll: 0.0,
    naturalLook: 0.18,
  },
  idle_welcome: {
    bobSpeed: 2.0,
    bobAmp: 0.035,
    swaySpeed: 1.35,
    swayAmp: 0.09,
    lookSpeed: 1.2,
    lookAmp: 0.18,
    nodSpeed: 1.8,
    nodAmp: 0.07,
    headPitch: 0.0,
    headYaw: 0.12,
    headRoll: 0.08,
    naturalLook: 0.22,
  },
  idle_point: {
    bobSpeed: 0.8,
    bobAmp: 0.012,
    swaySpeed: 0.8,
    swayAmp: 0.035,
    lookSpeed: 0.8,
    lookAmp: 0.42, // Nhìn sâu về một hướng (ví dụ giỏ hàng)
    nodSpeed: 1.0,
    nodAmp: 0.04,
    headPitch: 0.02,
    headYaw: -0.45, // nhìn lệch sang giỏ hàng
    headRoll: 0.0,
    naturalLook: 0.16,
  },
  idle_heart: {
    bobSpeed: 1.7,
    bobAmp: 0.03,
    swaySpeed: 1.25,
    swayAmp: 0.07,
    lookSpeed: 1.0,
    lookAmp: 0.12,
    nodSpeed: 2.0,
    nodAmp: 0.06,
    headPitch: 0.04,
    headYaw: 0.0,
    headRoll: 0.12,
    naturalLook: 0.18,
  },
  idle_curious: {
    bobSpeed: 0.9,
    bobAmp: 0.016,
    swaySpeed: 0.65,
    swayAmp: 0.04,
    lookSpeed: 1.8,
    lookAmp: 0.34,
    nodSpeed: 1.1,
    nodAmp: 0.045,
    headPitch: 0.14,
    headYaw: 0.22,
    headRoll: -0.14,
    naturalLook: 0.28,
  },
  idle_confident: {
    bobSpeed: 0.65,
    bobAmp: 0.01,
    swaySpeed: 0.55,
    swayAmp: 0.045,
    lookSpeed: 0.45,
    lookAmp: 0.08,
    nodSpeed: 0.55,
    nodAmp: 0.02,
    headPitch: -0.1,
    headYaw: 0.0,
    headRoll: 0.0,
    naturalLook: 0.09,
  },
  idle_shy: {
    bobSpeed: 0.75,
    bobAmp: 0.014,
    swaySpeed: 1.15,
    swayAmp: 0.05,
    lookSpeed: 1.6,
    lookAmp: 0.16,
    nodSpeed: 1.35,
    nodAmp: 0.03,
    headPitch: 0.22,
    headYaw: -0.25,
    headRoll: 0.13,
    naturalLook: 0.12,
  },
  idle_excited: {
    bobSpeed: 3.2,
    bobAmp: 0.05,
    swaySpeed: 2.2,
    swayAmp: 0.12,
    lookSpeed: 2.0,
    lookAmp: 0.22,
    nodSpeed: 3.2,
    nodAmp: 0.09,
    headPitch: -0.04,
    headYaw: 0.0,
    headRoll: 0.09,
    naturalLook: 0.24,
  },
  idle_sleepy: {
    bobSpeed: 0.42,
    bobAmp: 0.025,
    swaySpeed: 0.38,
    swayAmp: 0.035,
    lookSpeed: 0.32,
    lookAmp: 0.08,
    nodSpeed: 0.45,
    nodAmp: 0.045,
    headPitch: 0.25,
    headYaw: 0.0,
    headRoll: 0.025,
    naturalLook: 0.08,
  },
  idle_selling: {
    bobSpeed: 1.35,
    bobAmp: 0.026,
    swaySpeed: 1.1,
    swayAmp: 0.055,
    lookSpeed: 0.9,
    lookAmp: 0.36,
    nodSpeed: 1.7,
    nodAmp: 0.05,
    headPitch: 0.0,
    headYaw: -0.38,
    headRoll: 0.0,
    naturalLook: 0.18,
  }
};

const gesturePresetVersion = "natural-motion-v4";

const aiModelOptions: Record<AIProvider, { label: string; value: string; note?: string }[]> = {
  gemini: [
    { label: "Gemini 3.5 Flash", value: "gemini-3.5-flash", note: "stable, nên dùng" },
    { label: "Gemini 3.1 Pro Preview", value: "gemini-3.1-pro-preview", note: "mạnh hơn, preview" },
    { label: "Gemini 3 Flash Preview", value: "gemini-3-flash-preview", note: "preview" },
    { label: "Gemini 3.1 Flash-Lite", value: "gemini-3.1-flash-lite", note: "rẻ/nhanh" },
    { label: "Gemini 2.5 Flash", value: "gemini-2.5-flash", note: "ổn định cũ" },
    { label: "Gemini 2.5 Flash-Lite", value: "gemini-2.5-flash-lite", note: "rẻ nhất" },
  ],
  openai: [
    { label: "GPT-5.5", value: "gpt-5.5", note: "mạnh nhất" },
    { label: "GPT-5.4", value: "gpt-5.4", note: "cân bằng" },
    { label: "GPT-5.4 mini", value: "gpt-5.4-mini", note: "nhanh/rẻ" },
    { label: "GPT-5.4 nano", value: "gpt-5.4-nano", note: "rẻ nhất" },
    { label: "GPT-5.2", value: "gpt-5.2", note: "đời trước" },
    { label: "GPT-4.1 mini", value: "gpt-4.1-mini", note: "legacy nhanh" },
    { label: "GPT-4o mini", value: "gpt-4o-mini", note: "legacy rẻ" },
  ],
  groq: [
    { label: "Groq Compound", value: "compound-beta", note: "system/tooling" },
    { label: "OpenAI GPT-OSS 120B", value: "openai/gpt-oss-120b", note: "mạnh" },
    { label: "OpenAI GPT-OSS 20B", value: "openai/gpt-oss-20b", note: "nhanh" },
    { label: "Llama 3.3 70B Versatile", value: "llama-3.3-70b-versatile", note: "ổn định phổ biến" },
    { label: "Llama 3.1 8B Instant", value: "llama-3.1-8b-instant", note: "rất nhanh" },
    { label: "Qwen 3 32B", value: "qwen/qwen3-32b", note: "đa dụng" },
    { label: "DeepSeek R1 Distill Llama 70B", value: "deepseek-r1-distill-llama-70b", note: "có thể bị giới hạn/deprecated" },
  ],
  deepseek: [
    { label: "DeepSeek V4 Flash", value: "deepseek-v4-flash", note: "nên dùng" },
    { label: "DeepSeek V4 Pro", value: "deepseek-v4-pro", note: "mạnh hơn" },
    { label: "DeepSeek Chat", value: "deepseek-chat", note: "legacy, sẽ retire" },
    { label: "DeepSeek Reasoner", value: "deepseek-reasoner", note: "legacy, sẽ retire" },
  ],
  ollama: [
    { label: "Qwen 2.5 7B", value: "qwen2.5:7b", note: "nhẹ" },
    { label: "Qwen 2.5 14B", value: "qwen2.5:14b", note: "tốt hơn" },
    { label: "Qwen 3 8B", value: "qwen3:8b", note: "nếu đã pull" },
    { label: "Llama 3.1 8B", value: "llama3.1:8b", note: "phổ biến" },
    { label: "Llama 3.2 3B", value: "llama3.2:3b", note: "máy yếu" },
    { label: "Gemma 3 4B", value: "gemma3:4b", note: "nhẹ" },
    { label: "Mistral Nemo", value: "mistral-nemo:latest", note: "đa dụng" },
  ],
};

const defaultModelByProvider: Record<AIProvider, string> = {
  gemini: "gemini-3.5-flash",
  openai: "gpt-5.4-mini",
  groq: "openai/gpt-oss-120b",
  deepseek: "deepseek-v4-flash",
  ollama: "qwen2.5:7b",
};

const getOmnivoiceStatusText = (status: string) => {
  const normalized = status.trim().toUpperCase();
  if (normalized === "INSTALLED") return "Đã cài model Omnivoice.";
  if (normalized === "MISSING") return "Chưa cài model Omnivoice.";
  return status.trim() || "Chưa cài model Omnivoice.";
};

function App() {
  const [activeTab, setActiveTab] = useState<"studio" | "ai" | "tuner">("studio");
  
  // TikTok Connection States
  const [tiktokUsername, setTiktokUsername] = useState(() => localStorage.getItem("tiktokUsername") || "");
  const [wsConnected, setWsConnected] = useState(false);
  const [tiktokStatus, setTiktokStatus] = useState<"disconnected" | "connecting" | "connected">("disconnected");

  // FFMPEG Live Stream States
  const [rtmpUrl, setRtmpUrl] = useState(() => localStorage.getItem("rtmpUrl") || "rtmp://localhost:1935/live");
  const [streamKey, setStreamKey] = useState(() => localStorage.getItem("streamKey") || "");
  const [windowTitle, setWindowTitle] = useState(() => localStorage.getItem("windowTitle") || "AIGravity Live Studio");
  const [isStreaming, setIsStreaming] = useState(false);

  // Avatar Viewer States
  const [vrmFile, setVrmFile] = useState<File | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [currentGesture, setCurrentGesture] = useState<string | null>(null);
  const [currentExpression, setCurrentExpression] = useState<string>("default");
  const [isGreenScreen, setIsGreenScreen] = useState(() => localStorage.getItem("isGreenScreen") === "true");
  const [cameraY, setCameraY] = useState(() => {
    const val = localStorage.getItem("cameraY");
    return val ? parseFloat(val) : 1.35;
  });
  const [cameraZ, setCameraZ] = useState(() => {
    const val = localStorage.getItem("cameraZ");
    return val ? parseFloat(val) : 1.3;
  });
  const [cameraLookAtY, setCameraLookAtY] = useState(() => {
    const val = localStorage.getItem("cameraLookAtY");
    return val ? parseFloat(val) : 1.0;
  });
  const [cameraMotionEnabled, setCameraMotionEnabled] = useState(() => localStorage.getItem("cameraMotionEnabled") === "true");
  const [cameraMotionMode, setCameraMotionMode] = useState(() => localStorage.getItem("cameraMotionMode") || "float");
  const [cameraMotionStrength, setCameraMotionStrength] = useState(() => {
    const val = localStorage.getItem("cameraMotionStrength");
    return val ? parseFloat(val) : 0.6;
  });
  const [cameraMotionSpeed, setCameraMotionSpeed] = useState(() => {
    const val = localStorage.getItem("cameraMotionSpeed");
    return val ? parseFloat(val) : 1.0;
  });
  const [testText, setTestText] = useState("Chào cả nhà nha, mình là nhân vật ảo livestream tự động bán hàng đây ạ!");
  const [isTestingVoice, setIsTestingVoice] = useState(false);
  const [testVoiceStatus, setTestVoiceStatus] = useState("");

  const [gesturePresets, setGesturePresets] = useState(() => {
    const val = localStorage.getItem("gesturePresets");
    const savedVersion = localStorage.getItem("gesturePresetVersion");
    if (val && savedVersion === gesturePresetVersion) {
      try {
        const parsed = JSON.parse(val);
        let updated = false;

        // Phát hiện cấu hình tay cũ (có trường upperArmX) và reset hoàn toàn
        const sampleKey = Object.keys(parsed)[0];
        if (sampleKey && parsed[sampleKey] && "upperArmX" in parsed[sampleKey]) {
          localStorage.setItem("gesturePresets", JSON.stringify(defaultPresets));
          return defaultPresets;
        }

        // Xóa các cử chỉ cũ
        const obsoleteKeys = ["wave_hand", "point_to_cart", "heart_hands", "dance_happy", "dance_disco"];
        obsoleteKeys.forEach(k => {
          if (k in parsed) {
            delete parsed[k];
            updated = true;
          }
        });

        // Đảm bảo đầy đủ các tư thế tĩnh mới và các thuộc tính mới
        const keys = Object.keys(defaultPresets) as Array<keyof typeof defaultPresets>;
        keys.forEach(k => {
          if (!parsed[k]) {
            parsed[k] = defaultPresets[k];
            updated = true;
          } else {
            const defaultPreset = defaultPresets[k];
            Object.keys(defaultPreset).forEach(prop => {
              if (parsed[k][prop] === undefined) {
                parsed[k][prop] = defaultPreset[prop as keyof typeof defaultPreset];
                updated = true;
              }
            });
          }
        });

        if (updated) {
          localStorage.setItem("gesturePresets", JSON.stringify(parsed));
          localStorage.setItem("gesturePresetVersion", gesturePresetVersion);
        }
        return parsed;
      } catch (e) {
        console.warn("Error parsing gesturePresets:", e);
      }
    }
    localStorage.setItem("gesturePresetVersion", gesturePresetVersion);
    localStorage.setItem("gesturePresets", JSON.stringify(defaultPresets));
    return defaultPresets;
  });
  const [selectedTuneGesture, setSelectedTuneGesture] = useState<string>("idle_standard");

  // AI & TTS Configuration States
  const [provider, setProvider] = useState<AIProvider>(() => (localStorage.getItem("provider") as AIProvider) || "gemini");
  const [apiKey, setApiKey] = useState(() => localStorage.getItem("apiKey") || "");
  const [modelName, setModelName] = useState(() => localStorage.getItem("modelName") || defaultModelByProvider.gemini);
  const [systemPrompt, setSystemPrompt] = useState(() => localStorage.getItem("systemPrompt") || "Bạn là một bạn nữ bán hàng nhiệt tình, đáng yêu, nói chuyện tự nhiên bằng tiếng Việt.");
  const [faqList, setFaqList] = useState<FAQItem[]>(() => {
    const val = localStorage.getItem("faqList");
    let list: FAQItem[] = [];
    if (val) {
      try {
        list = JSON.parse(val);
      } catch (e) {
        console.warn("Error parsing faqList:", e);
      }
    } else {
      list = [
        { pattern: "giá|bao nhiêu|nhiêu tiền", response: "Dạ sản phẩm son dưỡng này đang sale chỉ 99k thôi ạ, mua ngay trong giỏ hàng nha!", gesture: "idle_point" },
        { pattern: "hello|chào|hi", response: "Em chào anh chị ghé thăm phiên live nha! Mọi người thả tim giúp em nhé!", gesture: "idle_welcome" },
      ];
    }

    // Tự động nâng cấp các tên cử chỉ cũ trong FAQ sang tư thế tĩnh tương ứng
    let updated = false;
    list = list.map(item => {
      let newGesture = item.gesture;
      if (item.gesture === "wave_hand") { newGesture = "idle_welcome"; updated = true; }
      else if (item.gesture === "point_to_cart") { newGesture = "idle_point"; updated = true; }
      else if (item.gesture === "heart_hands") { newGesture = "idle_heart"; updated = true; }
      else if (item.gesture === "dance_happy" || item.gesture === "dance_disco") { newGesture = "idle_talk"; updated = true; }
      return { ...item, gesture: newGesture };
    });

    if (updated) {
      localStorage.setItem("faqList", JSON.stringify(list));
    }
    return list;
  });
  const [voiceId, setVoiceId] = useState(() => localStorage.getItem("voiceId") || "vi_female_premium");
  const [omnivoiceModel, setOmnivoiceModel] = useState(() => localStorage.getItem("omnivoiceModel") || "k2-fsa/OmniVoice");
  const [omnivoiceModelStatus, setOmnivoiceModelStatus] = useState("Đang tự động kiểm tra model...");
  const [omnivoiceDownloading, setOmnivoiceDownloading] = useState(false);

  // FAQ Editor state
  const [newPattern, setNewPattern] = useState("");
  const [newResponse, setNewResponse] = useState("");
  const [newGesture, setNewGesture] = useState("idle_welcome");

  // Queue and Logs
  const [logs, setLogs] = useState<LogMessage[]>([]);
  const queueRef = useRef<{ nickname: string; comment: string }[]>([]);
  const isBusyRef = useRef<boolean>(false);
  const historyRef = useRef<{ role: "user" | "model"; content: string }[]>([]);
  const wsRef = useRef<WebSocket | null>(null);

  // Sync settings to localStorage
  useEffect(() => { localStorage.setItem("tiktokUsername", tiktokUsername); }, [tiktokUsername]);
  useEffect(() => { localStorage.setItem("rtmpUrl", rtmpUrl); }, [rtmpUrl]);
  useEffect(() => { localStorage.setItem("streamKey", streamKey); }, [streamKey]);
  useEffect(() => { localStorage.setItem("windowTitle", windowTitle); }, [windowTitle]);
  useEffect(() => { localStorage.setItem("isGreenScreen", String(isGreenScreen)); }, [isGreenScreen]);
  useEffect(() => { localStorage.setItem("cameraY", String(cameraY)); }, [cameraY]);
  useEffect(() => { localStorage.setItem("cameraZ", String(cameraZ)); }, [cameraZ]);
  useEffect(() => { localStorage.setItem("cameraLookAtY", String(cameraLookAtY)); }, [cameraLookAtY]);
  useEffect(() => { localStorage.setItem("cameraMotionEnabled", String(cameraMotionEnabled)); }, [cameraMotionEnabled]);
  useEffect(() => { localStorage.setItem("cameraMotionMode", cameraMotionMode); }, [cameraMotionMode]);
  useEffect(() => { localStorage.setItem("cameraMotionStrength", String(cameraMotionStrength)); }, [cameraMotionStrength]);
  useEffect(() => { localStorage.setItem("cameraMotionSpeed", String(cameraMotionSpeed)); }, [cameraMotionSpeed]);
  useEffect(() => { localStorage.setItem("provider", provider); }, [provider]);
  useEffect(() => { localStorage.setItem("apiKey", apiKey); }, [apiKey]);
  useEffect(() => { localStorage.setItem("modelName", modelName); }, [modelName]);
  useEffect(() => { localStorage.setItem("systemPrompt", systemPrompt); }, [systemPrompt]);
  useEffect(() => { localStorage.setItem("faqList", JSON.stringify(faqList)); }, [faqList]);
  useEffect(() => { localStorage.setItem("voiceId", voiceId); }, [voiceId]);
  useEffect(() => { localStorage.setItem("omnivoiceModel", omnivoiceModel); }, [omnivoiceModel]);
  useEffect(() => { localStorage.setItem("omnivoiceModelStatus", omnivoiceModelStatus); }, [omnivoiceModelStatus]);
  useEffect(() => { localStorage.setItem("gesturePresets", JSON.stringify(gesturePresets)); }, [gesturePresets]);

  useEffect(() => {
    return onNativeEvent<string>("omnivoice:download-progress", (line) => {
      setOmnivoiceModelStatus((current) => {
        const next = `${current}\n${line}`.trim();
        return next.split("\n").slice(-30).join("\n");
      });
    });
  }, []);

  const handleProviderChange = (nextProvider: AIProvider) => {
    setProvider(nextProvider);
    const nextOptions = aiModelOptions[nextProvider];
    const currentModelStillValid = nextOptions.some((item) => item.value === modelName);
    if (!currentModelStillValid) {
      setModelName(defaultModelByProvider[nextProvider]);
    }
  };

  const handleCheckOmnivoiceModel = async (silent = false) => {
    try {
      setOmnivoiceModelStatus("Đang kiểm tra model Omnivoice...");
      const res = await safeInvoke<string>("omnivoice_model_status", {
        model: omnivoiceModel,
      });
      const message = getOmnivoiceStatusText(res);
      setOmnivoiceModelStatus(message);
      if (!silent) addLog("system", message);
    } catch (err: any) {
      const msg = String(err).trim() || "Chưa cài model Omnivoice.";
      const message = msg.includes("Electron") ? msg : "Chưa cài model Omnivoice.";
      setOmnivoiceModelStatus(message);
      if (!silent) addLog("system", message);
    }
  };

  useEffect(() => {
    if (!omnivoiceModel.trim()) {
      setOmnivoiceModelStatus("Chưa nhập model Omnivoice.");
      return;
    }

    const timer = window.setTimeout(() => {
      void handleCheckOmnivoiceModel(true);
    }, 450);

    return () => window.clearTimeout(timer);
  }, [omnivoiceModel]);

  const handleDownloadOmnivoiceModel = async () => {
    try {
      setOmnivoiceDownloading(true);
      setOmnivoiceModelStatus("Đang tải Omnivoice model... Có thể mất khá lâu ở lần đầu.");
      addLog("system", `Bắt đầu tải Omnivoice model: ${omnivoiceModel}`);
      const res = await safeInvoke<string>("omnivoice_download_model", {
        model: omnivoiceModel,
      });
      const message = getOmnivoiceStatusText(res);
      setOmnivoiceModelStatus(message);
      addLog("system", message);
    } catch (err: any) {
      const msg = String(err).trim() || "Không tải được model.";
      setOmnivoiceModelStatus(msg);
      addLog("system", `Lỗi tải Omnivoice model: ${msg}`);
    } finally {
      setOmnivoiceDownloading(false);
    }
  };

  // Initialize Local WebSocket to Node.js TikTok Connector
  useEffect(() => {
    connectWebSocket();
    return () => {
      if (wsRef.current) wsRef.current.close();
    };
  }, []);

  const connectWebSocket = () => {
    const ws = new WebSocket("ws://localhost:8081");
    wsRef.current = ws;

    ws.onopen = () => {
      setWsConnected(true);
      addLog("system", "Đã kết nối thành công tới TikTok Connector local (Port 8081)");
    };

    ws.onmessage = (event) => {
      const msg = JSON.parse(event.data);
      console.log("WebSocket event:", msg);

      switch (msg.type) {
        case "status":
          setTiktokStatus(msg.connected ? "connected" : "disconnected");
          if (msg.connected) setTiktokUsername(msg.username);
          break;
        case "connecting":
          setTiktokStatus("connecting");
          addLog("system", `Đang kết nối tới TikTok Live: ${msg.username}...`);
          break;
        case "connected":
          setTiktokStatus("connected");
          addLog("system", `Đã kết nối thành công tới TikTok Live: ${msg.username}`);
          break;
        case "disconnected":
          setTiktokStatus("disconnected");
          addLog("system", "Đã ngắt kết nối khỏi TikTok Live");
          break;
        case "error":
          setTiktokStatus("disconnected");
          addLog("system", `Lỗi từ Connector: ${msg.message}`);
          break;
        case "event":
          if (msg.event === "chat") {
            const { nickname, comment } = msg.data;
            handleNewComment(nickname, comment);
          }
          break;
      }
    };

    ws.onclose = () => {
      setWsConnected(false);
      setTiktokStatus("disconnected");
      addLog("system", "Mất kết nối với TikTok Connector. Đang thử kết nối lại sau 3 giây...");
      setTimeout(connectWebSocket, 3000);
    };
  };

  // Trigger connect to TikTok Live via WebSocket command
  const handleConnectTikTok = () => {
    if (!tiktokUsername) return;
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({
        type: "connect",
        username: tiktokUsername
      }));
    }
  };

  // Trigger disconnect from TikTok Live
  const handleDisconnectTikTok = () => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({
        type: "disconnect"
      }));
    }
  };

  // Start FFMPEG Live Stream
  const handleStartStream = async () => {
    if (!streamKey) {
      addLog("system", "Vui lòng nhập Stream Key để đẩy luồng.");
      return;
    }
    try {
      addLog("system", "Đang khởi động FFMPEG...");
      const res = await safeInvoke("start_streaming", {
        rtmpUrl,
        streamKey,
        windowTitle
      });
      setIsStreaming(true);
      addLog("system", `Đã kích hoạt FFMPEG: ${res}`);
    } catch (err: any) {
      addLog("system", `Lỗi khởi chạy FFMPEG: ${err}`);
    }
  };

  // Stop FFMPEG Live Stream
  const handleStopStream = async () => {
    try {
      const res = await safeInvoke("stop_streaming");
      setIsStreaming(false);
      addLog("system", `Đã dừng FFMPEG: ${res}`);
    } catch (err: any) {
      addLog("system", `Lỗi dừng FFMPEG: ${err}`);
    }
  };

  const getExpressionForGesture = (gestureName: string) => {
    if (gestureName === "idle_sleepy" || gestureName === "idle_shy") return "sad";
    if (gestureName === "idle_curious") return "surprised";
    if (gestureName === "idle_confident" || gestureName === "idle_selling") return "relaxed";
    if (gestureName === "idle_happy" || gestureName === "idle_excited" || gestureName === "idle_heart" || gestureName === "idle_welcome") return "happy";
    return "default";
  };

  // Trigger test gestures manually
  const triggerTestGesture = (gestureName: string) => {
    addLog("system", `Chạy thử cử chỉ: ${gestureName}`);
    setCurrentGesture(gestureName);
    setCurrentExpression(getExpressionForGesture(gestureName));
    // Keep manual tests long enough to compare motion states.
    setTimeout(() => {
      setCurrentGesture(null);
      setCurrentExpression("default");
    }, 6000);
  };

  // Test Speak via bundled Omnivoice Plugin
  const handleTestSpeak = async () => {
    if (!testText) return;
    try {
      setIsTestingVoice(true);
      setTestVoiceStatus("Đang tạo giọng Omnivoice...");
      addLog("system", `Đang tạo giọng nói thử bằng Omnivoice Plugin...`);
      const finalAudioUrl = await getOmnivoiceTTS(testText, { voiceId, model: omnivoiceModel });

      addLog("ai", testText, "Nhân vật (Omnivoice test)", "idle_talk");
      setCurrentGesture("idle_talk");
      setCurrentExpression("happy");
      setAudioUrl(finalAudioUrl);
      setTestVoiceStatus("Đang phát audio test...");
    } catch (e: any) {
      setTestVoiceStatus(`Lỗi test voice: ${e.message}`);
      addLog("system", `Lỗi gọi Omnivoice Plugin TTS: ${e.message}`);
    } finally {
      setIsTestingVoice(false);
    }
  };

  const addLog = (sender: "user" | "ai" | "system", text: string, nickname?: string, gesture?: string) => {
    setLogs((prev) => [
      {
        id: Math.random().toString(36).substr(2, 9),
        sender,
        nickname,
        text,
        gesture
      },
      ...prev.slice(0, 49) // Giới hạn tối đa 50 logs hiển thị
    ]);
  };

  // Handle new incoming comment and push to the execution queue
  const handleNewComment = (nickname: string, comment: string) => {
    addLog("user", comment, nickname);
    queueRef.current.push({ nickname, comment });
    
    if (!isBusyRef.current) {
      processNextComment();
    }
  };

  // Sequential processing queue
  const processNextComment = async () => {
    if (queueRef.current.length === 0) {
      isBusyRef.current = false;
      return;
    }

    isBusyRef.current = true;
    const { nickname, comment } = queueRef.current.shift()!;

    const aiConfig: AIConfig = {
      provider,
      apiKey,
      modelName,
      systemPrompt,
      faqList,
    };

    const ttsConfig: TTSConfig = {
      voiceId,
      model: omnivoiceModel,
    };

    try {
      // Tầng 1: Lọc FAQ cứng
      const faqResult = matchFAQ(comment, faqList);

      if (faqResult) {
        addLog("ai", faqResult.spoken_text, "Nhân vật (FAQ)", faqResult.gesture);
        
        // Gọi Omnivoice Plugin TTS
        const localAudioUrl = await getOmnivoiceTTS(faqResult.spoken_text, ttsConfig);
        setCurrentGesture(faqResult.gesture);
        setCurrentExpression(faqResult.expression || getExpressionForGesture(faqResult.gesture));
        setAudioUrl(localAudioUrl);
        return; // Dừng lại đợi sự kiện kết thúc phát audio
      }

      // Tầng 2 & 3: Gọi AI Brain (LLM)
      addLog("system", `AI đang phân tích câu hỏi của ${nickname}...`);
      const aiResponse = await getAIAnswer(comment, nickname, aiConfig, historyRef.current);
      
      addLog("ai", aiResponse.spoken_text, "Nhân vật (AI)", aiResponse.gesture);

      // Cập nhật lịch sử
      historyRef.current.push({ role: "user", content: comment });
      historyRef.current.push({ role: "model", content: aiResponse.spoken_text });
      if (historyRef.current.length > 20) {
        historyRef.current = historyRef.current.slice(2); // Giữ tối đa 10 cặp hội thoại
      }

      // Gọi Omnivoice Plugin TTS
      const localAudioUrl = await getOmnivoiceTTS(aiResponse.spoken_text, ttsConfig);
      setCurrentGesture(aiResponse.gesture);
      setCurrentExpression(aiResponse.expression || getExpressionForGesture(aiResponse.gesture));
      setAudioUrl(localAudioUrl);

    } catch (e: any) {
      console.error("Failed to process comment:", e);
      addLog("system", `Không thể trả lời bình luận: ${e.message}`);
      // Nếu có lỗi, giải phóng và chuyển sang câu tiếp theo
      setTimeout(processNextComment, 1000);
    }
  };

  // Callback when audio finishes playing
  const handleAudioEnded = () => {
    setAudioUrl(null);
    setCurrentGesture(null);
    setCurrentExpression("default");
    setTestVoiceStatus("");
    // Chờ 1 giây nghỉ ngơi rồi chuyển sang xử lý comment tiếp theo trong hàng đợi
    setTimeout(processNextComment, 1000);
  };

  // Add new FAQ
  const handleAddFaq = () => {
    if (!newPattern || !newResponse) return;
    const newItem: FAQItem = {
      pattern: newPattern,
      response: newResponse,
      gesture: newGesture,
    };
    setFaqList([...faqList, newItem]);
    setNewPattern("");
    setNewResponse("");
  };

  // Delete FAQ
  const handleDeleteFaq = (index: number) => {
    setFaqList(faqList.filter((_, i) => i !== index));
  };

  // Handle local model load
  const handleVrmChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      setVrmFile(e.target.files[0]);
      addLog("system", `Đã tải lên nhân vật: ${e.target.files[0].name}`);
    }
  };

  return (
    <div className="app-container">
      {/* Top Header Bar */}
      <header className="app-header">
        <div className="app-brand">
          <span className="brand-logo">🌌</span>
          <h1>AIGravity Live Studio</h1>
          <span className="brand-badge">Beta</span>
        </div>

        <div className="tab-navigation">
          <button
            className={`tab-btn ${activeTab === "studio" ? "active" : ""}`}
            onClick={() => setActiveTab("studio")}
          >
            📺 Bàn Live (Studio)
          </button>
          <button
            className={`tab-btn ${activeTab === "ai" ? "active" : ""}`}
            onClick={() => setActiveTab("ai")}
          >
            ⚙️ AI & Giọng Nói
          </button>
          <button
            className={`tab-btn ${activeTab === "tuner" ? "active" : ""}`}
            onClick={() => setActiveTab("tuner")}
          >
            💃 Cử Chỉ & Khớp Xương
          </button>
        </div>

        <div className="header-status">
          <div className="status-badge">
            <span className={`status-dot ${wsConnected ? "connected" : "disconnected"}`} />
            <span>TikTok Connector</span>
          </div>
          <div className="status-badge">
            <span className={`status-dot ${isStreaming ? "connected" : "disconnected"}`} />
            <span>RTMP Live Stream</span>
          </div>
        </div>
      </header>

      {/* Grid Container */}
      <div className="workspace-grid">
        {/* ================= LEFT COLUMN ================= */}
        {activeTab === "studio" && (
          <div className="panel">
            <div className="panel-header">
              <h2>
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 21a9.004 9.004 0 0 0 8.716-6.747M12 21a9.004 9.004 0 0 1-8.716-6.747M12 21c2.485 0 4.5-4.03 4.5-9S14.485 3 12 3m0 18c-2.485 0-4.5-4.03-4.5-9S9.515 3 12 3m0 0a8.997 8.997 0 0 1 7.843 4.582M12 3a8.997 8.997 0 0 0-7.843 4.582m15.686 0A11.953 11.953 0 0 1 12 10.5c-2.998 0-5.74-1.1-7.843-2.918m15.686 0A8.959 8.959 0 0 1 21 12c0 .778-.099 1.533-.284 2.253m0 0A17.919 17.919 0 0 1 12 16.5c-3.162 0-6.133-.815-8.716-2.247m0 0A9.015 9.015 0 0 1 3 12c0-.778.099-1.533.284-2.253" />
                </svg>
                Trạng thái Kết nối & Luồng
              </h2>
            </div>
            <div className="panel-body" style={{ gap: "16px" }}>
              {/* Kết nối TikTok */}
              <div className="form-group" style={{ background: "rgba(99, 102, 241, 0.04)", padding: "14px", borderRadius: "12px", border: "1px solid rgba(99, 102, 241, 0.15)" }}>
                <label>Tài khoản TikTok Live</label>
                <div style={{ display: "flex", gap: "8px", marginTop: "6px" }}>
                  <input
                    type="text"
                    placeholder="@username..."
                    value={tiktokUsername}
                    disabled={tiktokStatus !== "disconnected"}
                    onChange={(e) => setTiktokUsername(e.target.value)}
                  />
                  {tiktokStatus === "disconnected" ? (
                    <button className="btn" onClick={handleConnectTikTok}>Kết nối</button>
                  ) : (
                    <button className="btn btn-danger" onClick={handleDisconnectTikTok}>
                      {tiktokStatus === "connecting" ? "Hủy" : "Ngắt"}
                    </button>
                  )}
                </div>
                <div style={{ marginTop: "10px", display: "flex", alignItems: "center", gap: "6px", fontSize: "12.5px" }}>
                  Trạng thái Live:
                  <span className={`status-dot ${tiktokStatus}`} />
                  <span style={{ fontWeight: "600", color: tiktokStatus === "connected" ? "#10b981" : tiktokStatus === "connecting" ? "#fbbf24" : "#94a3b8" }}>
                    {tiktokStatus === "connected" && "Đang Live"}
                    {tiktokStatus === "connecting" && "Đang kết nối..."}
                    {tiktokStatus === "disconnected" && "Chưa kết nối"}
                  </span>
                </div>
              </div>

              {/* Đẩy luồng Livestream (FFMPEG) */}
              <div className="form-group" style={{ background: "rgba(255, 255, 255, 0.02)", padding: "14px", borderRadius: "12px", border: "1px solid rgba(255, 255, 255, 0.05)" }}>
                <label>Đẩy luồng Stream (FFMPEG)</label>
                <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "6px" }}>
                  <div className="form-group">
                    <span style={{ fontSize: "11px", color: "rgba(255,255,255,0.5)" }}>RTMP Server URL</span>
                    <input
                      type="text"
                      placeholder="RTMP URL..."
                      value={rtmpUrl}
                      disabled={isStreaming}
                      onChange={(e) => setRtmpUrl(e.target.value)}
                      style={{ fontSize: "12px" }}
                    />
                  </div>
                  <div className="form-group">
                    <span style={{ fontSize: "11px", color: "rgba(255,255,255,0.5)" }}>Stream Key</span>
                    <input
                      type="password"
                      placeholder="Stream Key..."
                      value={streamKey}
                      disabled={isStreaming}
                      onChange={(e) => setStreamKey(e.target.value)}
                      style={{ fontSize: "12px" }}
                    />
                  </div>
                  <div className="form-group">
                    <span style={{ fontSize: "11px", color: "rgba(255,255,255,0.5)" }}>Window Capture Title</span>
                    <input
                      type="text"
                      placeholder="Tên cửa sổ app..."
                      value={windowTitle}
                      disabled={isStreaming}
                      onChange={(e) => setWindowTitle(e.target.value)}
                      style={{ fontSize: "12px" }}
                    />
                  </div>
                  
                  {!isStreaming ? (
                    <button className="btn" onClick={handleStartStream} style={{ background: "linear-gradient(135deg, #10b981, #059669)", boxShadow: "0 4px 12px rgba(16, 185, 129, 0.3)" }}>
                      Bắt đầu đẩy luồng
                    </button>
                  ) : (
                    <button className="btn btn-danger" onClick={handleStopStream}>
                      Dừng đẩy luồng
                    </button>
                  )}
                </div>
                <div style={{ marginTop: "10px", display: "flex", alignItems: "center", gap: "6px", fontSize: "12.5px" }}>
                  Đẩy luồng:
                  <span className={`status-dot ${isStreaming ? "connected" : "disconnected"}`} />
                  <span style={{ fontWeight: "600", color: isStreaming ? "#10b981" : "#94a3b8" }}>
                    {isStreaming ? "Đang phát Live (RTMP)" : "Chưa đẩy luồng"}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === "ai" && (
          <div className="panel">
            <div className="panel-header">
              <h2>
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.324.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 0 1 1.37.49l1.296 2.247a1.125 1.125 0 0 1-.26 1.43l-1.003.828c-.293.241-.438.613-.43.992a7.723 7.723 0 0 1 0 .255c-.008.378.137.75.43.991l1.004.827c.424.35.534.954.26 1.43l-1.298 2.247a1.125 1.125 0 0 1-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.47 6.47 0 0 1-.22.128c-.331.183-.581.495-.644.869l-.213 1.281c-.09.543-.56.94-1.11.94h-2.594c-.55 0-1.019-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 0 1-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 0 1-1.369-.49l-1.297-2.247a1.125 1.125 0 0 1 .26-1.43l1.004-.827c.292-.24.437-.613.43-.991a6.932 6.932 0 0 1 0-.255c.007-.38-.138-.751-.43-.992l-1.004-.827a1.125 1.125 0 0 1-.26-1.43l1.297-2.247a1.125 1.125 0 0 1 1.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.086.22-.128.332-.183.582-.495.645-.869L9.59 3.94Z" />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
                </svg>
                Cấu hình AI & Giọng nói
              </h2>
            </div>
            <div className="panel-body">
              <div className="form-group">
                <label>Nhà cung cấp AI</label>
                <select value={provider} onChange={(e) => handleProviderChange(e.target.value as AIProvider)}>
                  <option value="gemini">Google Gemini</option>
                  <option value="openai">OpenAI</option>
                  <option value="openrouter">OpenRouter</option>
                  <option value="custom">Custom endpoint</option>
                </select>
              </div>

              <div className="form-group">
                <label>API Key</label>
                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="Nhập API key"
                />
              </div>

              <div className="form-group">
                <label>Model</label>
                <select value={modelName} onChange={(e) => setModelName(e.target.value)}>
                  {aiModelOptions[provider].map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label} - {item.value}{item.note ? ` (${item.note})` : ""}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={modelName}
                  placeholder="ví dụ: gemini-1.5-flash, gpt-4o-mini"
                  onChange={(e) => setModelName(e.target.value)}
                  style={{ marginTop: "8px" }}
                />
                <span style={{ fontSize: "11px", color: "rgba(255,255,255,0.45)" }}>
                  Chọn model có sẵn hoặc nhập model ID khác nếu provider đã hỗ trợ.
                </span>
              </div>

              <div className="form-group">
                <label>Cá tính nhân vật (System Prompt)</label>
                <textarea
                  rows={4}
                  value={systemPrompt}
                  onChange={(e) => setSystemPrompt(e.target.value)}
                />
              </div>

              <div style={{ borderTop: "1px solid rgba(99, 102, 241, 0.15)", paddingTop: "15px", marginTop: "5px" }}>
                <h3 style={{ fontSize: "13px", fontWeight: "600", marginBottom: "12px", color: "#ffffff" }}>Omnivoice Plugin</h3>

                <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "12px", color: "#10b981", marginBottom: "12px" }}>
                  <span className="status-dot connected" />
                  Đã dùng plugin đóng gói, không cần server ngoài.
                </div>

                <div className="form-group" style={{ marginBottom: "12px" }}>
                  <label>Model Omnivoice</label>
                  <input
                    type="text"
                    value={omnivoiceModel}
                    onChange={(e) => setOmnivoiceModel(e.target.value)}
                    placeholder="k2-fsa/OmniVoice"
                  />
                </div>

                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "10px" }}>
                  <button
                    className="btn btn-secondary"
                    onClick={() => handleCheckOmnivoiceModel()}
                    disabled={omnivoiceDownloading}
                    style={{ padding: "8px 12px", fontSize: "12px" }}
                  >
                    Kiểm tra model
                  </button>
                  <button
                    className="btn"
                    onClick={handleDownloadOmnivoiceModel}
                    disabled={omnivoiceDownloading || !omnivoiceModel.trim()}
                    style={{ padding: "8px 12px", fontSize: "12px" }}
                  >
                    {omnivoiceDownloading ? "Đang tải..." : "Tải model"}
                  </button>
                </div>

                <div style={{ fontSize: "11px", color: omnivoiceDownloading ? "#fbbf24" : "#94a3b8", lineHeight: 1.45, marginBottom: "12px", whiteSpace: "pre-wrap" }}>
                  {omnivoiceModelStatus}
                </div>

                <div className="form-group">
                  <label>ID giọng đọc</label>
                  <input
                    type="text"
                    value={voiceId}
                    onChange={(e) => setVoiceId(e.target.value)}
                    placeholder="vi_female_premium"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === "tuner" && (
          <div className="panel">
            <div className="panel-header">
              <h2>
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15.59 14.37a6 6 0 0 1-5.84 7.38v-4.8m5.84-2.58a14.98 14.98 0 0 0 6.16-12.12A14.98 14.98 0 0 0 9.63 8.41a14.98 14.98 0 0 0-6.16 12.12c2.47-.02 4.88-.74 6.94-2.07m5.84-2.58A14.98 14.98 0 0 0 9.63 8.41m0 0A14.98 14.98 0 0 0 3.47 20.53m12.12-6.16c-2.47.02-4.88.74-6.94 2.07" />
                </svg>
                Bảng Thử Nghiệm Cử Chỉ
              </h2>
            </div>
            <div className="panel-body" style={{ gap: "16px" }}>
              <div className="form-group" style={{ background: "rgba(255, 255, 255, 0.02)", padding: "14px", borderRadius: "12px", border: "1px solid rgba(255, 255, 255, 0.04)" }}>
                <span style={{ fontSize: "11px", fontWeight: "600", color: "#94a3b8", textTransform: "uppercase" }}>Góc nhìn Camera</span>
                <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginTop: "8px" }}>
                  <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                    <label style={{ fontSize: "11px", color: "rgba(255,255,255,0.6)" }}>Độ cao Camera (Y): {cameraY.toFixed(2)}m</label>
                    <input
                      type="range"
                      min="0.1"
                      max="2.4"
                      step="0.01"
                      value={cameraY}
                      onChange={(e) => setCameraY(parseFloat(e.target.value))}
                      style={{ cursor: "pointer", accentColor: "#6366f1" }}
                    />
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                    <label style={{ fontSize: "11px", color: "rgba(255,255,255,0.6)" }}>Khoảng cách Zoom (Z): {cameraZ.toFixed(2)}m</label>
                    <input
                      type="range"
                      min="0.15"
                      max="4.0"
                      step="0.01"
                      value={cameraZ}
                      onChange={(e) => setCameraZ(parseFloat(e.target.value))}
                      style={{ cursor: "pointer", accentColor: "#6366f1" }}
                    />
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                    <label style={{ fontSize: "11px", color: "rgba(255,255,255,0.6)" }}>Độ cao tiêu điểm (LookAt Y): {cameraLookAtY.toFixed(2)}m</label>
                    <input
                      type="range"
                      min="-0.2"
                      max="2.2"
                      step="0.01"
                      value={cameraLookAtY}
                      onChange={(e) => setCameraLookAtY(parseFloat(e.target.value))}
                      style={{ cursor: "pointer", accentColor: "#6366f1" }}
                    />
                  </div>
                  <label className="toggle-row" style={{ justifyContent: "space-between", marginTop: "6px" }}>
                    <span style={{ fontSize: "11px", color: "rgba(255,255,255,0.6)" }}>Camera Motion khi live</span>
                    <span className="switch">
                      <input
                        type="checkbox"
                        checked={cameraMotionEnabled}
                        onChange={(e) => setCameraMotionEnabled(e.target.checked)}
                      />
                      <span className="slider" />
                    </span>
                  </label>
                  <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                    <label style={{ fontSize: "11px", color: "rgba(255,255,255,0.6)" }}>Kiểu chuyển động camera</label>
                    <select value={cameraMotionMode} onChange={(e) => setCameraMotionMode(e.target.value)} disabled={!cameraMotionEnabled}>
                      <option value="float">Float - trôi nhẹ</option>
                      <option value="push_in">Push In - zoom vào/ra chậm</option>
                      <option value="orbit">Orbit - lia ngang quanh nhân vật</option>
                      <option value="handheld">Handheld - rung tay quay nhẹ</option>
                      <option value="showcase">Showcase - mix cinematic</option>
                    </select>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                    <label style={{ fontSize: "11px", color: "rgba(255,255,255,0.6)" }}>Cường độ Motion: {cameraMotionStrength.toFixed(2)}</label>
                    <input
                      type="range"
                      min="0.0"
                      max="2.0"
                      step="0.05"
                      value={cameraMotionStrength}
                      disabled={!cameraMotionEnabled}
                      onChange={(e) => setCameraMotionStrength(parseFloat(e.target.value))}
                      style={{ cursor: "pointer", accentColor: "#6366f1" }}
                    />
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                    <label style={{ fontSize: "11px", color: "rgba(255,255,255,0.6)" }}>Tốc độ Motion: {cameraMotionSpeed.toFixed(2)}x</label>
                    <input
                      type="range"
                      min="0.2"
                      max="3.0"
                      step="0.05"
                      value={cameraMotionSpeed}
                      disabled={!cameraMotionEnabled}
                      onChange={(e) => setCameraMotionSpeed(parseFloat(e.target.value))}
                      style={{ cursor: "pointer", accentColor: "#6366f1" }}
                    />
                  </div>
                </div>
              </div>

              <div className="form-group" style={{ background: "rgba(255, 255, 255, 0.02)", padding: "14px", borderRadius: "12px", border: "1px solid rgba(255, 255, 255, 0.04)" }}>
                <span style={{ fontSize: "11px", fontWeight: "600", color: "#94a3b8", textTransform: "uppercase" }}>Kích Hoạt Cử Chỉ Nhanh</span>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginTop: "8px" }}>
                  <button className="btn btn-secondary" onClick={() => triggerTestGesture("idle_welcome")} style={{ padding: "8px 12px", fontSize: "12.5px", flex: "1 1 30%" }}>👋 Chào đón</button>
                  <button className="btn btn-secondary" onClick={() => triggerTestGesture("idle_point")} style={{ padding: "8px 12px", fontSize: "12.5px", flex: "1 1 30%" }}>🛒 Chỉ giỏ</button>
                  <button className="btn btn-secondary" onClick={() => triggerTestGesture("idle_heart")} style={{ padding: "8px 12px", fontSize: "12.5px", flex: "1 1 30%" }}>❤️ Thả tim</button>
                  <button className="btn btn-secondary" onClick={() => triggerTestGesture("idle_talk")} style={{ padding: "8px 12px", fontSize: "12.5px", flex: "1 1 45%" }}>💬 Nói chuyện</button>
                  <button className="btn btn-secondary" onClick={() => triggerTestGesture("idle_standard")} style={{ padding: "8px 12px", fontSize: "12.5px", flex: "1 1 45%" }}>🧍 Đứng nghỉ</button>
                  <button className="btn btn-secondary" onClick={() => triggerTestGesture("idle_curious")} style={{ padding: "8px 12px", fontSize: "12.5px", flex: "1 1 30%" }}>❓ Tò mò</button>
                  <button className="btn btn-secondary" onClick={() => triggerTestGesture("idle_confident")} style={{ padding: "8px 12px", fontSize: "12.5px", flex: "1 1 30%" }}>✨ Tự tin</button>
                  <button className="btn btn-secondary" onClick={() => triggerTestGesture("idle_shy")} style={{ padding: "8px 12px", fontSize: "12.5px", flex: "1 1 30%" }}>🌸 Ngại</button>
                  <button className="btn btn-secondary" onClick={() => triggerTestGesture("idle_excited")} style={{ padding: "8px 12px", fontSize: "12.5px", flex: "1 1 30%" }}>⚡ Hào hứng</button>
                  <button className="btn btn-secondary" onClick={() => triggerTestGesture("idle_sleepy")} style={{ padding: "8px 12px", fontSize: "12.5px", flex: "1 1 30%" }}>💤 Buồn ngủ</button>
                  <button className="btn btn-secondary" onClick={() => triggerTestGesture("idle_selling")} style={{ padding: "8px 12px", fontSize: "12.5px", flex: "1 1 30%" }}>🏷️ Chốt đơn</button>
                </div>
              </div>

              <div className="form-group" style={{ background: "rgba(255, 255, 255, 0.02)", padding: "14px", borderRadius: "12px", border: "1px solid rgba(255, 255, 255, 0.04)" }}>
                <span style={{ fontSize: "11px", fontWeight: "600", color: "#94a3b8", textTransform: "uppercase" }}>Test Omnivoice TTS & Lip-sync</span>
                <div style={{ display: "flex", gap: "8px", marginTop: "8px" }}>
                  <input
                    type="text"
                    placeholder="Nhập nội dung để test Omnivoice..."
                    value={testText}
                    onChange={(e) => setTestText(e.target.value)}
                    style={{ fontSize: "13px", padding: "8px 12px" }}
                  />
                  <button className="btn" onClick={handleTestSpeak} disabled={isTestingVoice || !testText.trim()} style={{ padding: "8px 16px", fontSize: "13px", minWidth: "148px" }}>
                    {isTestingVoice ? "Đang tạo voice..." : "Test Omnivoice"}
                  </button>
                </div>
                <div style={{ minHeight: "18px", marginTop: "8px", fontSize: "11px", color: isTestingVoice ? "#fbbf24" : "rgba(255,255,255,0.58)" }}>
                  {testVoiceStatus}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================= MIDDLE COLUMN (AVATAR VIEWER) ================= */}
        <div className="viewer-panel">
          <div className="viewer-header">
            <div className="status-badge">
              <span className={`status-dot ${wsConnected ? "connected" : "disconnected"}`} />
              Connector: {wsConnected ? "Sẵn sàng" : "Mất kết nối"}
            </div>

            <div className="viewer-actions">
              <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "13px", cursor: "pointer" }}>
                <span>Nền Xanh (OBS Chroma)</span>
                <span className="switch">
                  <input
                    type="checkbox"
                    checked={isGreenScreen}
                    onChange={(e) => setIsGreenScreen(e.target.checked)}
                  />
                  <span className="slider" />
                </span>
              </label>

              <button className="btn btn-secondary vrm-uploader" style={{ padding: "6px 12px", fontSize: "12px" }}>
                Chọn File VRM (.vrm)
                <input type="file" accept=".vrm" onChange={handleVrmChange} />
              </button>
            </div>
          </div>

          <div style={{ flex: "1 0 450px", minHeight: "450px", position: "relative" }}>
            <AvatarViewer
              vrmFile={vrmFile}
              audioUrl={audioUrl}
              currentGesture={currentGesture}
              currentExpression={currentExpression}
              isGreenScreen={isGreenScreen}
              onAudioEnded={handleAudioEnded}
              cameraY={cameraY}
              cameraZ={cameraZ}
              cameraLookAtY={cameraLookAtY}
              cameraMotionEnabled={cameraMotionEnabled}
              cameraMotionMode={cameraMotionMode}
              cameraMotionStrength={cameraMotionStrength}
              cameraMotionSpeed={cameraMotionSpeed}
              gesturePresets={gesturePresets}
              isTuningMode={activeTab === "tuner"}
              selectedTuneGesture={selectedTuneGesture}
            />
          </div>
        </div>

        {/* ================= RIGHT COLUMN ================= */}
        {activeTab === "studio" && (
          <div className="panel">
            <div className="panel-header">
              <h2>
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 20.25c4.97 0 9-3.694 9-8.25s-4.03-8.25-9-8.25S3 7.444 3 12c0 2.104.859 4.023 2.273 5.48.432.447.74 1.04.586 1.641a4.483 4.483 0 0 1-.923 1.785A5.969 5.969 0 0 0 6 21c1.282 0 2.47-.402 3.445-1.087.81.22 1.668.337 2.555.337Z" />
                </svg>
                Nhật ký tương tác (Chat log)
              </h2>
            </div>
            <div className="panel-body" style={{ padding: "16px", display: "flex", flexDirection: "column", height: "100%", overflow: "hidden" }}>
              <div className="chat-log" style={{ flex: 1 }}>
                {logs.length === 0 ? (
                  <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "center", height: "100%", color: "rgba(255,255,255,0.25)", fontSize: "13px", fontStyle: "italic" }}>
                    Chưa có hoạt động nào được ghi nhận...
                  </div>
                ) : (
                  logs.map((log) => (
                    <div key={log.id} className={`chat-message ${log.sender}`}>
                      {log.sender === "user" && (
                        <>
                          <div className="user">💬 {log.nickname || "Khách"}</div>
                          <p>{log.text}</p>
                        </>
                      )}
                      {log.sender === "ai" && (
                        <>
                          <div className="user">🤖 {log.nickname || "AI"}</div>
                          <p>{log.text}</p>
                          {log.gesture && (
                            <span className="action-tag">Cử chỉ: {log.gesture}</span>
                          )}
                        </>
                      )}
                      {log.sender === "system" && (
                        <p style={{ color: "rgba(255, 255, 255, 0.4)", fontStyle: "italic", fontSize: "12px" }}>
                          ⚙️ {log.text}
                        </p>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {activeTab === "ai" && (
          <div className="panel">
            <div className="panel-header">
              <h2>FAQ Trả lời nhanh</h2>
            </div>
            <div className="panel-body" style={{ gap: "14px" }}>
              <div className="form-group">
                <label>Từ khóa / Regex</label>
                <input
                  type="text"
                  value={newPattern}
                  onChange={(e) => setNewPattern(e.target.value)}
                  placeholder="hello|chao|gia"
                />
              </div>

              <div className="form-group">
                <label>Câu trả lời</label>
                <textarea
                  rows={3}
                  value={newResponse}
                  onChange={(e) => setNewResponse(e.target.value)}
                  placeholder="Nhập câu nhân vật sẽ nói"
                />
              </div>

              <div className="form-group">
                <label>State / Gesture</label>
                <select value={newGesture} onChange={(e) => setNewGesture(e.target.value)}>
                  {Object.keys(gesturePresets).map((gesture) => (
                    <option key={gesture} value={gesture}>{gesture}</option>
                  ))}
                </select>
              </div>

              <button className="btn" onClick={handleAddFaq} style={{ padding: "8px 12px", fontSize: "12px" }}>
                Thêm FAQ
              </button>

              <div style={{ display: "flex", flexDirection: "column", gap: "10px", maxHeight: "420px", overflowY: "auto" }}>
                {faqList.map((item, index) => (
                  <div key={`${item.pattern}-${index}`} style={{ border: "1px solid rgba(255,255,255,0.08)", borderRadius: "8px", padding: "10px", background: "rgba(255,255,255,0.03)" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: "8px", alignItems: "center" }}>
                      <strong style={{ fontSize: "12px", color: "#e5e7eb" }}>{item.pattern}</strong>
                      <button className="btn btn-danger" onClick={() => handleDeleteFaq(index)} style={{ padding: "5px 8px", fontSize: "11px" }}>
                        Xóa
                      </button>
                    </div>
                    <p style={{ margin: "8px 0 6px", fontSize: "12px", color: "rgba(255,255,255,0.72)", lineHeight: 1.45 }}>{item.response}</p>
                    <span style={{ fontSize: "11px", color: "#94a3b8" }}>{item.gesture}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === "tuner" && (
          <div className="panel">
            <div className="panel-header">
              <h2>
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M10.53 3.75a2.25 2.25 0 0 1 3.593 0l6.007 7.5a2.25 2.25 0 0 1-1.796 3.688H15.75v5.25a1.5 1.5 0 0 1-1.5 1.5h-4.5a1.5 1.5 0 0 1-1.5-1.5v-5.25H4.25a2.25 2.25 0 0 1-1.796-3.687l6.007-7.5Z" />
                </svg>
                Bộ tinh chỉnh nhịp điệu & nhìn ngó (Rhythm Tuner)
              </h2>
            </div>
            <div className="panel-body">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px" }}>
                <label style={{ fontSize: "12px", fontWeight: "600", color: "#94a3b8" }}>Chọn tư thế sửa:</label>
                <select
                  value={selectedTuneGesture}
                  onChange={(e) => setSelectedTuneGesture(e.target.value)}
                  style={{ flex: 1, padding: "6px 10px", fontSize: "12.5px" }}
                >
                  <option value="idle_standard">Đứng nghỉ mặc định (idle_standard)</option>
                  <option value="idle_welcome">Chào đón (idle_welcome)</option>
                  <option value="idle_point">Chỉ giỏ hàng (idle_point)</option>
                  <option value="idle_heart">Bắn tim (idle_heart)</option>
                  <option value="idle_talk">Nói chuyện (idle_talk)</option>
                  <option value="idle_happy">Vui vẻ (idle_happy)</option>
                  <option value="idle_curious">Tò mò (idle_curious)</option>
                  <option value="idle_confident">Tự tin (idle_confident)</option>
                  <option value="idle_shy">Ngại ngùng (idle_shy)</option>
                  <option value="idle_excited">Hào hứng (idle_excited)</option>
                  <option value="idle_sleepy">Buồn ngủ (idle_sleepy)</option>
                  <option value="idle_selling">Chốt đơn (idle_selling)</option>
                </select>
                <button
                  className="btn btn-secondary"
                  onClick={() => setGesturePresets({ ...gesturePresets, [selectedTuneGesture]: defaultPresets[selectedTuneGesture as keyof typeof defaultPresets] })}
                  style={{ padding: "6px 12px", fontSize: "11.5px" }}
                >
                  Reset
                </button>
              </div>

              {/* Sliders for current preset */}
              {(() => {
                const preset = gesturePresets[selectedTuneGesture as keyof typeof gesturePresets];
                if (!preset) return null;

                const updateAngle = (key: keyof typeof preset, val: number) => {
                  setGesturePresets({
                    ...gesturePresets,
                    [selectedTuneGesture]: {
                      ...preset,
                      [key]: val,
                    }
                  });
                };

                return (
                  <div style={{ display: "flex", flexDirection: "column", gap: "14px", borderTop: "1px solid rgba(255,255,255,0.05)", paddingTop: "14px" }}>
                    {/* Nhún nhảy (Bobbing) */}
                    <div className="tuner-section-title">Nhịp Nhún Lên/Xuống (Vertical Bobbing)</div>
                    <div className="tuner-slider-row">
                      <div className="tuner-slider-info">
                        <span>Tốc độ nhún (Bob Speed)</span>
                        <span className="value">{preset.bobSpeed.toFixed(1)}</span>
                      </div>
                      <input type="range" min="0.0" max="10.0" step="0.2" value={preset.bobSpeed} onChange={(e) => updateAngle("bobSpeed", parseFloat(e.target.value))} style={{ cursor: "pointer" }} />
                    </div>
                    <div className="tuner-slider-row">
                      <div className="tuner-slider-info">
                        <span>Biên độ nhún (Bob Amplitude)</span>
                        <span className="value">{preset.bobAmp.toFixed(3)}m</span>
                      </div>
                      <input type="range" min="0.00" max="0.15" step="0.005" value={preset.bobAmp} onChange={(e) => updateAngle("bobAmp", parseFloat(e.target.value))} style={{ cursor: "pointer" }} />
                    </div>

                    {/* Lắc hông (Swaying) */}
                    <div className="tuner-section-title">Nhịp Lắc Hông/Thân Trái/Phải (Swaying)</div>
                    <div className="tuner-slider-row">
                      <div className="tuner-slider-info">
                        <span>Tốc độ lắc (Sway Speed)</span>
                        <span className="value">{preset.swaySpeed.toFixed(1)}</span>
                      </div>
                      <input type="range" min="0.0" max="6.0" step="0.2" value={preset.swaySpeed} onChange={(e) => updateAngle("swaySpeed", parseFloat(e.target.value))} style={{ cursor: "pointer" }} />
                    </div>
                    <div className="tuner-slider-row">
                      <div className="tuner-slider-info">
                        <span>Biên độ lắc (Sway Amplitude)</span>
                        <span className="value">{preset.swayAmp.toFixed(3)} rad</span>
                      </div>
                      <input type="range" min="0.00" max="0.20" step="0.005" value={preset.swayAmp} onChange={(e) => updateAngle("swayAmp", parseFloat(e.target.value))} style={{ cursor: "pointer" }} />
                    </div>

                    {/* Nhìn ngó (Looking around) */}
                    <div className="tuner-section-title">Nhịp Nhìn Ngó Trái/Phải (Glancing)</div>
                    <div className="tuner-slider-row">
                      <div className="tuner-slider-info">
                        <span>Tốc độ nhìn (Look Speed)</span>
                        <span className="value">{preset.lookSpeed.toFixed(1)}</span>
                      </div>
                      <input type="range" min="0.0" max="5.0" step="0.1" value={preset.lookSpeed} onChange={(e) => updateAngle("lookSpeed", parseFloat(e.target.value))} style={{ cursor: "pointer" }} />
                    </div>
                    <div className="tuner-slider-row">
                      <div className="tuner-slider-info">
                        <span>Biên độ nhìn (Look Amplitude)</span>
                        <span className="value">{preset.lookAmp.toFixed(3)} rad</span>
                      </div>
                      <input type="range" min="0.00" max="0.50" step="0.01" value={preset.lookAmp} onChange={(e) => updateAngle("lookAmp", parseFloat(e.target.value))} style={{ cursor: "pointer" }} />
                    </div>

                    {/* Gật gù (Nodding) */}
                    <div className="tuner-section-title">Nhịp Gật Gù Đầu Lên/Xuống (Nodding)</div>
                    <div className="tuner-slider-row">
                      <div className="tuner-slider-info">
                        <span>Tốc độ gật (Nod Speed)</span>
                        <span className="value">{preset.nodSpeed.toFixed(1)}</span>
                      </div>
                      <input type="range" min="0.0" max="8.0" step="0.2" value={preset.nodSpeed} onChange={(e) => updateAngle("nodSpeed", parseFloat(e.target.value))} style={{ cursor: "pointer" }} />
                    </div>
                    <div className="tuner-slider-row">
                      <div className="tuner-slider-info">
                        <span>Biên độ gật (Nod Amplitude)</span>
                        <span className="value">{preset.nodAmp.toFixed(3)} rad</span>
                      </div>
                      <input type="range" min="0.00" max="0.15" step="0.005" value={preset.nodAmp} onChange={(e) => updateAngle("nodAmp", parseFloat(e.target.value))} style={{ cursor: "pointer" }} />
                    </div>

                    {/* Góc quay đầu cố định (Static Gaze) */}
                    <div className="tuner-section-title">Góc Quay Đầu Cố Định (Static Head Offset)</div>
                    <div className="tuner-slider-row">
                      <div className="tuner-slider-info">
                        <span>Cúi đầu Lên/Xuống (Head Pitch)</span>
                        <span className="value">{(preset.headPitch ?? 0.0).toFixed(2)} rad</span>
                      </div>
                      <input type="range" min="-0.40" max="0.40" step="0.01" value={preset.headPitch ?? 0.0} onChange={(e) => updateAngle("headPitch", parseFloat(e.target.value))} style={{ cursor: "pointer" }} />
                    </div>
                    <div className="tuner-slider-row">
                      <div className="tuner-slider-info">
                        <span>Xoay đầu Trái/Phải (Head Yaw)</span>
                        <span className="value">{(preset.headYaw ?? 0.0).toFixed(2)} rad</span>
                      </div>
                      <input type="range" min="-0.60" max="0.60" step="0.01" value={preset.headYaw ?? 0.0} onChange={(e) => updateAngle("headYaw", parseFloat(e.target.value))} style={{ cursor: "pointer" }} />
                    </div>
                    <div className="tuner-slider-row">
                      <div className="tuner-slider-info">
                        <span>Nghiêng đầu Trái/Phải (Head Roll)</span>
                        <span className="value">{(preset.headRoll ?? 0.0).toFixed(2)} rad</span>
                      </div>
                      <input type="range" min="-0.30" max="0.30" step="0.01" value={preset.headRoll ?? 0.0} onChange={(e) => updateAngle("headRoll", parseFloat(e.target.value))} style={{ cursor: "pointer" }} />
                    </div>

                    {/* Nhìn ngó tự nhiên (Natural Glance / Saccades) */}
                    <div className="tuner-section-title">Nhìn Ngó Tự Nhiên (Natural Gaze / Saccades)</div>
                    <div className="tuner-slider-row">
                      <div className="tuner-slider-info">
                        <span>Tần suất & Biên độ liếc (Gaze Amplitude)</span>
                        <span className="value">{(preset.naturalLook ?? 0.08).toFixed(3)} rad</span>
                      </div>
                      <input type="range" min="0.00" max="0.25" step="0.005" value={preset.naturalLook ?? 0.08} onChange={(e) => updateAngle("naturalLook", parseFloat(e.target.value))} style={{ cursor: "pointer" }} />
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default App;
