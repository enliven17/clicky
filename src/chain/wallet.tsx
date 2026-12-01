import { useMemo, type ReactNode } from "react";
import type { Transaction } from "@solana/web3.js";
import { ConnectionProvider, WalletProvider, useConnection, useWallet as useAdapter } from "@solana/wallet-adapter-react";
import { WalletModalProvider, useWalletModal } from "@solana/wallet-adapter-react-ui";
import "@solana/wallet-adapter-react-ui/styles.css";
import { RPC_URL } from "./config";

/** Phantom, Solflare, Backpack and other Wallet Standard wallets are detected automatically. */
export function SolanaProvider({ children }: { children: ReactNode }) {
  const wallets = useMemo(() => [], []);
  return (
    <ConnectionProvider endpoint={RPC_URL}>
      <WalletProvider wallets={wallets} autoConnect>
        <WalletModalProvider>{children}</WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}

export type SendTx = (tx: Transaction) => Promise<string>;

export function useWallet() {
  const { connection } = useConnection();
  const { publicKey, connecting, connected, disconnect, sendTransaction, wallet } = useAdapter();
  const { setVisible } = useWalletModal();

  /** Signs with the connected wallet, sends, and waits for confirmation. */
  const send: SendTx = async (tx) => {
    if (!publicKey) throw new Error("Connect a wallet first");
    const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash();
    tx.feePayer ??= publicKey;
    tx.recentBlockhash = blockhash;
    const signature = await sendTransaction(tx, connection);
    const res = await connection.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, "confirmed");
    if (res.value.err) throw new Error("Transaction failed on-chain");
    return signature;
  };

  return {
    address: connected && publicKey ? publicKey.toBase58() : null,
    publicKey: connected ? publicKey : null,
    walletName: wallet?.adapter.name ?? null,
    connecting,
    send,
    disconnect: () => void disconnect(),
    openWalletModal: () => setVisible(true),
  };
}
