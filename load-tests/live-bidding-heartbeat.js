import { check, sleep } from 'k6';
import ws from 'k6/ws';
import { Counter, Trend } from 'k6/metrics';

const socketErrors = new Counter('live_bidding_socket_errors');
const heartbeatLatency = new Trend('live_bidding_heartbeat_latency_ms', true);

const baseUrl = (__ENV.LIVE_BIDDING_URL || 'ws://localhost:4000').replace(/\/$/, '');
const socketUrl = `${baseUrl}/socket.io/?EIO=4&transport=websocket`;
const authToken = __ENV.LIVE_BIDDING_TOKEN || '';

export const options = {
  scenarios: {
    heartbeat: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '30s', target: 10 },
        { duration: '1m', target: 25 },
        { duration: '30s', target: 0 },
      ],
      gracefulRampDown: '10s',
    },
  },
  thresholds: {
    checks: ['rate>0.99'],
    live_bidding_socket_errors: ['count==0'],
    live_bidding_heartbeat_latency_ms: ['p(95)<500'],
  },
};

export default function runHeartbeatScenario() {
  const startedAt = Date.now();
  const response = ws.connect(
    socketUrl,
    { headers: { Origin: __ENV.LIVE_BIDDING_ORIGIN || 'http://localhost:3000' } },
    (socket) => {
      let namespaceConnected = false;

      socket.on('message', (message) => {
        if (message.startsWith('0')) {
          const authPayload = authToken ? JSON.stringify({ token: authToken }) : '';
          socket.send(`40/live-bidding,${authPayload}`);
          return;
        }

        if (message === '2') {
          socket.send('3');
          return;
        }

        if (message.startsWith('40/live-bidding')) {
          namespaceConnected = true;
          socket.send(`42/live-bidding,0["heartbeat",{"clientSentAt":${Date.now()}}]`);
          return;
        }

        if (message.startsWith('43/live-bidding,0')) {
          heartbeatLatency.add(Date.now() - startedAt);
          check(message, { 'heartbeat acknowledgement received': () => namespaceConnected });
          socket.close();
        }
      });

      socket.on('error', () => socketErrors.add(1));
      socket.setTimeout(() => {
        socketErrors.add(1);
        socket.close();
      }, 6000);
    },
  );

  check(response, { 'websocket handshake succeeded': (result) => result && result.status === 101 });
  sleep(1);
}
