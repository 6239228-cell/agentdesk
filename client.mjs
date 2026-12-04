import { ExactHederaScheme } from '@x402/hedera/exact/client';
import { createClientHederaSigner, PrivateKey } from '@x402/hedera';
import { endpoint, network, feePayer, isAccount, encode, decode, matchesQuote } from './payment.mjs';

import { readTestnetAccount, sellerAccountId } from './testnet-account.mjs';

async function buyScoutData() {
  const config = await readTestnetAccount({ optional: true });
  const buyer = config.buyerAccountId ?? process.env.BUYER_ACCOUNT_ID;
  const seller = process.env.SELLER_ACCOUNT_ID || sellerAccountId;
  const secret = config.buyerPrivateKeyHex ?? process.env.BUYER_PRIVATE_KEY;
  if (!isAccount(buyer) || !isAccount(seller) || buyer === seller || !secret) {
    throw new Error('Configure distinct new testnet buyer and seller accounts and a buyer key.');
  }

  const request = headers => fetch(endpoint, {
    headers, redirect: 'error', signal: AbortSignal.timeout(30_000),
  });
  const initial = await request();
  if (initial.status !== 402) throw new Error('Expected HTTP 402 challenge.');
  const challenge = decode(initial.headers.get('payment-required'));
  await initial.body?.cancel();
  const quote = challenge?.accepts?.find(item => matchesQuote(item, seller, feePayer));
  if (challenge?.x402Version !== 2 || challenge.resource?.url !== endpoint || !quote ||
      quote.extra.feePayer === buyer || quote.extra.feePayer === seller) {
    throw new Error('Unexpected resource, network, asset, price, recipient, or fee payer.');
  }

  let signed;
  try {
    const key = config.buyerPrivateKeyHex
      ? PrivateKey.fromStringED25519(secret)
      : PrivateKey.fromStringECDSA(secret);
    const signer = createClientHederaSigner(buyer, key, { network });
    signed = await new ExactHederaScheme(signer).createPaymentPayload(2, quote);
  } catch {
    throw new Error('Could not sign with the configured testnet account and key.');
  }

  const payload = {
    x402Version: 2, resource: challenge.resource, accepted: quote, payload: signed.payload,
  };
  const paid = await request({ 'PAYMENT-SIGNATURE': encode(payload) }).catch(() => {
    throw new Error('Paid request outcome unknown. Check HashScan before retrying.');
  });
  if (!paid.ok) throw new Error(`Paid request returned HTTP ${paid.status}. Check HashScan before retrying.`);

  const settlement = decode(paid.headers.get('payment-response'));
  if (settlement.success !== true || settlement.network !== network || !settlement.transaction) {
    throw new Error('Missing successful testnet settlement. Check HashScan before retrying.');
  }
  console.log(JSON.stringify({ transaction: settlement.transaction, data: await paid.json() }, null, 2));
}

buyScoutData().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
