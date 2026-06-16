type NativeInvoke = <T>(command: string, args?: Record<string, unknown>) => Promise<T>;
type NativeUnsubscribe = () => void;

declare global {
  interface Window {
    electronAPI?: {
      invoke: NativeInvoke;
      on: <T>(channel: string, callback: (payload: T) => void) => NativeUnsubscribe;
    };
  }
}

export const isNativeRuntime = () => {
  return typeof window !== "undefined" && typeof window.electronAPI?.invoke === "function";
};

export async function safeInvoke<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  if (!isNativeRuntime()) {
    throw new Error("Tính năng native chỉ chạy trong Electron. Hãy mở app bằng npm run electron, không phải browser/Vite thường.");
  }

  return window.electronAPI!.invoke<T>(command, args);
}

export function onNativeEvent<T>(channel: string, callback: (payload: T) => void): NativeUnsubscribe {
  if (typeof window === "undefined" || typeof window.electronAPI?.on !== "function") {
    return () => {};
  }

  return window.electronAPI.on<T>(channel, callback);
}
