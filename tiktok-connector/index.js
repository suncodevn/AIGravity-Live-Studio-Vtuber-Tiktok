import { WebSocketServer } from 'ws';
import { WebcastPushConnection } from 'tiktok-live-connector';

const PORT = 8081;
const wss = new WebSocketServer({ port: PORT });
console.log(`TikTok Connector WebSocket Server started on ws://localhost:${PORT}`);

let currentConnection = null;
let currentUsername = null;

wss.on('connection', (ws) => {
  console.log('Client connected to WebSocket');

  // Gửi trạng thái hiện tại cho client vừa kết nối
  ws.send(JSON.stringify({
    type: 'status',
    connected: currentConnection ? true : false,
    username: currentUsername
  }));

  ws.on('message', async (message) => {
    try {
      const command = JSON.parse(message.toString());
      console.log('Received command:', command);

      if (command.type === 'connect') {
        const { username } = command;
        if (!username) {
          ws.send(JSON.stringify({ type: 'error', message: 'Username is required' }));
          return;
        }

        // Ngắt kết nối cũ nếu có
        if (currentConnection) {
          try {
            currentConnection.disconnect();
          } catch (e) {}
          currentConnection = null;
        }

        currentUsername = username;
        ws.send(JSON.stringify({ type: 'connecting', username }));

        try {
          const connection = new WebcastPushConnection(username, {
            processInitialData: false,
            enableExtendedGiftInfo: true,
            requestHeaders: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
            }
          });

          connection.connect().then((state) => {
            console.log(`Connected to TikTok Live: ${username}`);
            currentConnection = connection;
            ws.send(JSON.stringify({ type: 'connected', username }));

            // Đăng ký các sự kiện để đẩy về client
            connection.on('chat', (data) => {
              ws.send(JSON.stringify({
                type: 'event',
                event: 'chat',
                data: {
                  userId: data.userId,
                  uniqueId: data.uniqueId,
                  nickname: data.nickname,
                  comment: data.comment,
                  createTime: data.createTime
                }
              }));
            });

            connection.on('gift', (data) => {
              ws.send(JSON.stringify({
                type: 'event',
                event: 'gift',
                data: {
                  userId: data.userId,
                  uniqueId: data.uniqueId,
                  nickname: data.nickname,
                  giftName: data.giftName,
                  repeatCount: data.repeatCount,
                  describe: data.describe
                }
              }));
            });

            connection.on('follow', (data) => {
              ws.send(JSON.stringify({
                type: 'event',
                event: 'follow',
                data: {
                  userId: data.userId,
                  uniqueId: data.uniqueId,
                  nickname: data.nickname
                }
              }));
            });

            connection.on('share', (data) => {
              ws.send(JSON.stringify({
                type: 'event',
                event: 'share',
                data: {
                  userId: data.userId,
                  uniqueId: data.uniqueId,
                  nickname: data.nickname
                }
              }));
            });

            connection.on('disconnected', () => {
              console.log('TikTok Live connection disconnected');
              currentConnection = null;
              currentUsername = null;
              ws.send(JSON.stringify({ type: 'disconnected' }));
            });

          }).catch((err) => {
            console.error('Failed to connect to TikTok Live:', err.message);
            currentConnection = null;
            currentUsername = null;
            ws.send(JSON.stringify({ type: 'error', message: `Failed to connect: ${err.message}` }));
          });

        } catch (e) {
          console.error('Error initializing connection:', e.message);
          ws.send(JSON.stringify({ type: 'error', message: e.message }));
        }
      }

      if (command.type === 'disconnect') {
        if (currentConnection) {
          currentConnection.disconnect();
          currentConnection = null;
          currentUsername = null;
        }
        ws.send(JSON.stringify({ type: 'disconnected' }));
        console.log('Manually disconnected from TikTok Live');
      }

    } catch (err) {
      console.error('Invalid message format:', err.message);
    }
  });

  ws.on('close', () => {
    console.log('Client disconnected from WebSocket');
  });
});
