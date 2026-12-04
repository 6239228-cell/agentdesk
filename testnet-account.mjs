import { readFile, rename, writeFile } from 'node:fs/promises';

const configFile = new URL('./.hedera-testnet.json', import.meta.url);
export const sellerAccountId = '0.0.11597592';

export async function readTestnetAccount({ optional = false } = {}) {
  const contents = await readFile(configFile, 'utf8').catch(error => {
    if (optional && error.code === 'ENOENT') return '{}';
    throw error;
  });
  try {
    return JSON.parse(contents);
  } catch {
    throw new Error('Invalid local Hedera account configuration.');
  }
}

export async function saveTestnetAccount(config) {
  const temporaryFile = new URL('./.hedera-testnet.json.tmp', import.meta.url);
  await writeFile(temporaryFile, JSON.stringify(config, null, 2) + '\n', {
    mode: 0o600, flag: 'wx',
  });
  await rename(temporaryFile, configFile);
}
