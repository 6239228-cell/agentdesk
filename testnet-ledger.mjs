import {
  AccountBalanceQuery, AccountCreateTransaction, Client, PrivateKey,
  TransactionId, TransactionReceiptQuery, TransferTransaction,
} from '@hiero-ledger/sdk';
import { isAccount } from './payment.mjs';
import { readTestnetAccount, saveTestnetAccount, sellerAccountId } from './testnet-account.mjs';

async function main() {
  const action = process.argv[2];
  if (!['probe', 'create-buyer', 'pay-cost'].includes(action)) {
    throw new Error('Use probe, create-buyer, or pay-cost.');
  }
  const config = await readTestnetAccount();
  if (config.operatorAccountId !== sellerAccountId) throw new Error('Unexpected testnet operator.');

  let operatorKey;
  try {
    operatorKey = PrivateKey.fromStringED25519(config.operatorPrivateKeyHex || config.operatorPrivateKeyDer);
  } catch {
    throw new Error('Invalid local ED25519 operator key.');
  }

  const ledger = Client.forTestnet().setOperator(sellerAccountId, operatorKey)
    .setMaxAttempts(1).setRequestTimeout(15_000);
  try {
    if (action === 'probe') {
      const balance = await new AccountBalanceQuery().setAccountId(sellerAccountId).execute(ledger);
      console.log(JSON.stringify({ sellerAccountId, balance: balance.hbars.toString() }));
      return;
    }

    const creating = action === 'create-buyer';
    const receiptField = creating ? 'buyerCreateTransactionId' : 'agentCostTransactionId';
    if (creating && isAccount(config.buyerAccountId)) {
      console.log(JSON.stringify({ buyerAccountId: config.buyerAccountId }));
      return;
    }
    if (!creating && (!isAccount(config.buyerAccountId) || config.buyerAccountId === sellerAccountId)) {
      throw new Error('Create the distinct testnet buyer before paying its cost.');
    }

    if (!config[receiptField]) {
      await new AccountBalanceQuery().setAccountId(sellerAccountId).execute(ledger);
      const transactionId = TransactionId.generate(sellerAccountId);
      const buyerKey = creating ? PrivateKey.generateED25519() : null;
      const transaction = creating
        ? new AccountCreateTransaction().setKey(buyerKey.publicKey).setInitialBalance(50)
        : new TransferTransaction().addHbarTransfer(sellerAccountId, -1)
          .addHbarTransfer(config.buyerAccountId, 1).setTransactionMemo('agent data cost');
      transaction.setTransactionId(transactionId).freezeWith(ledger);
      if (creating) config.buyerPrivateKeyHex = buyerKey.toStringRaw();
      config[receiptField] = transactionId.toString();
      await saveTestnetAccount(config);
      console.log(JSON.stringify({ preparedTransactionId: config[receiptField] }));
      await transaction.execute(ledger);
    }

    const receipt = await new TransactionReceiptQuery()
      .setTransactionId(TransactionId.fromString(config[receiptField])).execute(ledger);
    if (receipt.status.toString() !== 'SUCCESS') throw new Error('Testnet receipt did not report SUCCESS.');
    if (creating) {
      if (!receipt.accountId) throw new Error('Testnet receipt has no buyer account ID.');
      config.buyerAccountId = receipt.accountId.toString();
      await saveTestnetAccount(config);
    }
    console.log(JSON.stringify({
      status: receipt.status.toString(), transactionId: config[receiptField],
      buyerAccountId: config.buyerAccountId,
    }));
  } finally {
    ledger.close();
  }
}

main().catch(error => {
  const status = error.status?.toString();
  const safeStatus = /^[A-Z_]+$/.test(status ?? '') ? ` (${status})` : '';
  console.error(`Hedera testnet ledger operation failed${safeStatus}. Check any recorded transaction ID before retrying.`);
  process.exitCode = 1;
});
