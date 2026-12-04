import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import {
  endpoint, facilitator, network, asset, amount, timeoutSeconds, feePayer,
  isAccount, encode, decode, matchesQuote,
} from './payment.mjs';

import { sellerAccountId } from './testnet-account.mjs';

const payTo = process.env.SELLER_ACCOUNT_ID || sellerAccountId;
if (!isAccount(payTo)) throw new Error('Configure a new Hedera testnet SELLER_ACCOUNT_ID.');

async function callFacilitator(path, payment) {
  const response = await fetch(facilitator + path, {
    redirect: 'error',
    signal: AbortSignal.timeout(12_000),
    ...(payment && {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payment),
    }),
  });
  if (!response.ok) throw new Error(`Blocky402 ${path} returned HTTP ${response.status}`);
  return response.json();
}

const supported = await callFacilitator('/supported');
const kind = supported.kinds?.find(item =>
  item.network === network && item.scheme === 'exact' && item.x402Version === 2);
const advertisedFeePayer = kind?.extra?.feePayer ?? supported.signers?.['hedera:*']?.[0];
if (advertisedFeePayer !== feePayer) {
  throw new Error('Blocky402 did not advertise an exact v2 Hedera testnet fee payer.');
}

const resource = { url: endpoint, description: 'BTC scout signal summary', mimeType: 'application/json' };
const quote = { scheme: 'exact', network, asset, amount, payTo,
  maxTimeoutSeconds: timeoutSeconds, extra: { feePayer } };
const challenge = { x402Version: 2, resource, accepts: [quote] };

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers });
  res.end(JSON.stringify(body));
}

function requirePayment(res, error) {
  send(res, 402, { error }, { 'PAYMENT-REQUIRED': encode({ ...challenge, error }) });
}

createServer(async (req, res) => {
  if (req.method !== 'GET' || req.url !== '/scout/btc') {
    return send(res, 404, { error: 'Unknown resource' });
  }
  const signature = req.headers['payment-signature'];
  if (!signature) return requirePayment(res, 'Payment required');

  let payload;
  try {
    payload = decode(signature);
  } catch {
    return requirePayment(res, 'Malformed payment signature');
  }
  if (payload?.x402Version !== 2 || payload.resource?.url !== endpoint ||
      !matchesQuote(payload.accepted, payTo, feePayer) ||
      typeof payload.payload?.transaction !== 'string') {
    return requirePayment(res, 'Invalid payment payload');
  }

  let data;
  try {
    data = JSON.parse(await readFile(process.env.SCOUT_DATA_FILE ?? 'sample-scout.json', 'utf8'));
  } catch {
    return send(res, 503, { error: 'Scout data unavailable. Payment was not submitted.' });
  }

  const payment = { x402Version: 2, paymentPayload: payload, paymentRequirements: quote };
  try {
    const verification = await callFacilitator('/verify', payment);
    if (verification.isValid !== true) return requirePayment(res, 'Authorization rejected');
  } catch {
    return send(res, 502, { error: 'Verification unavailable. Payment was not submitted.' });
  }

  try {
    const settlement = await callFacilitator('/settle', payment);
    if (settlement.success !== true || settlement.network !== network ||
        typeof settlement.transaction !== 'string' || !settlement.transaction) {
      return send(res, 502, { error: 'Settlement not confirmed. Check HashScan before retrying.' },
        { 'PAYMENT-RESPONSE': encode(settlement) });
    }
    return send(res, 200, data, { 'PAYMENT-RESPONSE': encode(settlement) });
  } catch {
    return send(res, 502, { error: 'Settlement status unknown. Check HashScan before retrying.' });
  }
}).listen(4021, '127.0.0.1', () => console.log(`Listening at ${endpoint}; testnet fee payer ${feePayer}`));
