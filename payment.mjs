export const endpoint = 'http://127.0.0.1:4021/scout/btc';
export const facilitator = 'https://api.testnet.blocky402.com';
export const network = 'hedera:testnet';
export const feePayer = '0.0.7162784';
export const asset = '0.0.0';
export const amount = '100000';
export const timeoutSeconds = 120;

export const isAccount = value => typeof value === 'string' && /^0\.0\.[1-9]\d*$/.test(value);
export const encode = value => Buffer.from(JSON.stringify(value)).toString('base64');
export const decode = value => JSON.parse(Buffer.from(value, 'base64').toString('utf8'));

export function matchesQuote(quote, payTo, feePayer) {
  return quote?.scheme === 'exact' && quote.network === network &&
    quote.asset === asset && quote.amount === amount &&
    quote.payTo === payTo && quote.maxTimeoutSeconds === timeoutSeconds &&
    isAccount(feePayer) && Object.keys(quote.extra ?? {}).length === 1 &&
    quote.extra.feePayer === feePayer;
}
