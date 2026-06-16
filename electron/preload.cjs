const { contextBridge, ipcRenderer } = require("electron");

const invokeCommands = new Set([
  "start_streaming",
  "stop_streaming",
  "omnivoice_synthesize",
  "omnivoice_model_status",
  "omnivoice_download_model",
]);

const eventChannels = new Set([
  "omnivoice:download-progress",
]);

contextBridge.exposeInMainWorld("electronAPI", {
  invoke(command, args) {
    if (!invokeCommands.has(command)) {
      return Promise.reject(new Error(`Unsupported native command: ${command}`));
    }
    return ipcRenderer.invoke(command, args);
  },
  on(channel, callback) {
    if (!eventChannels.has(channel)) {
      return () => {};
    }

    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
  },
});
