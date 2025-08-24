// server.js
const WebSocket = require("ws");

const wss = new WebSocket.Server({ port: 8080 });
let clients = [];

wss.on("connection", (ws) => {
  clients.push(ws);
  console.log("New client connected");

  ws.on("message", (message) => {
    // Relay message to other clients
    const RealMessage = JSON.parse(message);
    clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        if (ws != client) client.send(message.toString());
        else if (RealMessage.type == "ice-candidate" && ws == client) {
          client.send(message.toString());
        }
      }
    });
  });

  ws.on("close", () => {
    clients = clients.filter((c) => c !== ws);
    console.log("Client disconnected");
  });
});

console.log("Signaling server running at ws://localhost:8080");
