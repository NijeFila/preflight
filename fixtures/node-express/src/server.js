import 'dotenv/config';
import http from 'node:http';
import express from 'express';
import session from 'express-session';
import { WebSocketServer } from 'ws';
import usersRouter from './routes/users.js';

const app = express();

app.use(express.json());
app.use(
  session({
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
  }),
);

app.get('/health', (req, res) => {
  res.json({ ok: true });
});
app.use('/api/users', usersRouter);

const server = http.createServer(app);

// Live order updates are pushed to every connected client.
const wss = new WebSocketServer({ server, path: '/live' });
wss.on('connection', (socket) => {
  socket.on('message', (data) => {
    for (const client of wss.clients) {
      if (client.readyState === 1) {
        client.send(data.toString());
      }
    }
  });
});

server.listen(process.env.PORT || 3000, () => {
  console.log('orders-api is up');
});
