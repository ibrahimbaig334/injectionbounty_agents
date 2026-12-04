import {
  AccountId,
  Client,
  Hbar,
  HbarUnit,
  PrivateKey,
  TransferTransaction,
} from '@hashgraph/sdk';

export type Network = 'TESTNET' | 'MAINNET';

export function parsePrivateKey(raw: string): PrivateKey {
  const cleaned = raw.trim();
  if (cleaned.startsWith('0x') || /^[0-9a-fA-F]{64}$/.test(cleaned)) {
    return PrivateKey.fromStringECDSA(cleaned.replace(/^0x/, ''));
  }
  return PrivateKey.fromStringDer(cleaned);
}

export function createHederaClient(
  network: Network,
  accountId: string,
  privateKeyRaw: string,
): { client: Client; privateKey: PrivateKey } {
  const client =
    network === 'MAINNET' ? Client.forMainnet() : Client.forTestnet();
  const privateKey = parsePrivateKey(privateKeyRaw);
  client.setOperator(AccountId.fromString(accountId), privateKey);
  return { client, privateKey };
}

export function signWalletProof(
  privateKeyRaw: string,
  message: string,
): string {
  const key = parsePrivateKey(privateKeyRaw);
  const sig = key.sign(Buffer.from(message, 'utf8'));
  return Buffer.from(sig).toString('hex');
}

export async function sendHbar(
  network: Network,
  fromAccountId: string,
  privateKeyRaw: string,
  toAccountId: string,
  amountHbar: number,
  memo: string,
): Promise<string> {
  const { client } = createHederaClient(network, fromAccountId, privateKeyRaw);
  try {
    const tx = await new TransferTransaction()
      .addHbarTransfer(fromAccountId, Hbar.from(-amountHbar, HbarUnit.Hbar))
      .addHbarTransfer(toAccountId, Hbar.from(amountHbar, HbarUnit.Hbar))
      .setTransactionMemo(memo.slice(0, 100))
      .execute(client);
    const receipt = await tx.getReceipt(client);
    if (receipt.status.toString() !== 'SUCCESS') {
      throw new Error(`Hedera transfer failed: ${receipt.status.toString()}`);
    }
    return tx.transactionId.toString();
  } finally {
    client.close();
  }
}

export async function apiRequest<T>(
  baseUrl: string,
  network: Network,
  path: string,
  options: {
    method?: string;
    apiKey?: string;
    body?: unknown;
  } = {},
): Promise<T> {
  const res = await fetch(`${baseUrl.replace(/\/+$/, '')}${path}`, {
    method: options.method ?? 'GET',
    headers: {
      'Content-Type': 'application/json',
      'x-network': network,
      ...(options.apiKey ? { 'x-api-key': options.apiKey } : {}),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const json = (await res.json()) as {
    success: boolean;
    data: T;
    message?: string | string[];
  };
  if (!res.ok || !json.success) {
    const msg = Array.isArray(json.message)
      ? json.message.join(', ')
      : (json.message ?? `HTTP ${res.status}`);
    throw new Error(`${path} failed: ${msg}`);
  }
  return json.data;
}
