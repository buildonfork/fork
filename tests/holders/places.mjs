// Loaded before chain/server.mjs by the stand: a browser whose user agent ends in "place/7" counts as a visitor from 10.0.0.7.
// So one Mac can test the rule of 3 seats per place. A header set by the page would not get past CORS.
import { subscribe } from 'node:diagnostics_channel';
subscribe('http.server.request.start', ({ request }) => { const m = /place\/(\d{1,3})$/.exec(request.headers['user-agent'] ?? ''); if (m) request.headers['x-real-ip'] = `10.0.0.${m[1]}`; });
