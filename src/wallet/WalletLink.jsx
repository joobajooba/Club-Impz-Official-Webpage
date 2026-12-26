// Connect Wallet: RainbowKit's pop-up to pick a wallet, then one free signature proves ownership.
// Loaded only when a player opens it (see ProfileMenu), because the wallet code is large.
// The only thing ever asked of a wallet here is personal_sign on a plain text message:
// tests/wallet-rules-check.mjs fails if anything else (transactions, approvals, typed data) appears.
import { useEffect, useRef, useState } from 'react';
import { createConfig, custom, useAccount, useDisconnect, useSignMessage, WagmiProvider } from 'wagmi';
import { mainnet, robinhood } from 'wagmi/chains';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { connectorsForWallets, RainbowKitProvider, useConnectModal } from '@rainbow-me/rainbowkit';
import { metaMaskWallet, rabbyWallet, walletConnectWallet } from '@rainbow-me/rainbowkit/wallets';
import { toPrivyWallet } from '@privy-io/cross-app-connect/rainbow-kit';
import '@rainbow-me/rainbowkit/styles.css';
import Dialog from '../components/Dialog/Dialog.jsx';
import { useAuth } from '../lib/AuthContext.jsx';
import { shortAddress, walletRequest } from '../lib/wallet.js';
import glyphIcon from '../assets/logos/glyph-icon.png';
import '../pages/Home.css'; // the shared .button styles
import './wallet.css';

// Glyph's public app ID, as in the official @use-glyph/sdk-react package (checked on 26 December 2026).
const GLYPH_APP_ID = 'cly38x0w10ac945q9yg9sm71i';
// Free ID from https://dashboard.reown.com. Without one, WalletConnect stays out of the list.
const WC_PROJECT_ID = import.meta.env.VITE_WALLETCONNECT_PROJECT_ID;
// shortcut: RainbowKit refuses to start without an ID; this one only serves local testing of the other wallets.
const PROJECT_ID = WC_PROJECT_ID || 'local-testing-only';

const offline = custom({ async request() { throw new Error('This site does not read the blockchain in the browser.'); } });

const glyphWallet = toPrivyWallet({ id: GLYPH_APP_ID, name: 'Glyph', iconUrl: glyphIcon, iconBackground: '#ffffff' });

const config = createConfig({
  connectors: connectorsForWallets(
    [{ groupName: 'Popular', wallets: [metaMaskWallet, rabbyWallet, glyphWallet, ...(WC_PROJECT_ID ? [walletConnectWallet] : [])] }],
    { appName: 'Club Impz', projectId: PROJECT_ID },
  ),
  // Players on either chain aren't asked to switch. The proof itself always names Robinhood Chain.
  chains: [robinhood, mainnet],
  // The browser never reads the blockchain (the server checks everything), so name lookups and
  // balances are refused here instead of reaching outside addresses the security policy blocks.
  transports: { [robinhood.id]: offline, [mainnet.id]: offline },
  storage: null, // remember nothing between visits
  // multiInjectedProviderDiscovery stays on: without it, Rabby failed when MetaMask was also installed.
});
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

// What RainbowKit, WalletConnect and Glyph may leave in the browser.
const WALLET_KEYS = /^(wagmi|rk-|wc@|WCM|@w3m|@appkit|W3M|privy-caw|walletconnect|-walletlink|WALLETCONNECT)/i;
function forgetWallets() {
  for (const store of [localStorage, sessionStorage]) {
    Object.keys(store).filter(key => WALLET_KEYS.test(key)).forEach(key => store.removeItem(key));
  }
  indexedDB.deleteDatabase?.('WALLET_CONNECT_V2_INDEXED_DB');
}

const REJECTED = /reject|denied|cancel/i;

function Flow({ onClose }) {
  const { openConnectModal, connectModalOpen } = useConnectModal();
  const { address } = useAccount();
  const { disconnectAsync } = useDisconnect();
  const { signMessageAsync } = useSignMessage();
  const { profile, reloadProfile } = useAuth();
  const [step, setStep] = useState('connect'); // connect | confirm | signing | done | error
  const [error, setError] = useState('');
  const chosen = useRef(null);   // the wallet the player connected
  const modalSeen = useRef(false);
  const ending = useRef(false);    // we are disconnecting on purpose: not a wallet switch
  const switched = useRef(false);  // the player changed wallet part way through
  const stepNow = useRef(step);
  stepNow.current = step;

  const endConnection = async () => {
    ending.current = true;
    await disconnectAsync().catch(() => {});
    forgetWallets();
  };
  const close = async () => { await endConnection(); onClose(); };
  const fail = async text => { await endConnection(); setError(text); setStep('error'); };
  const restart = () => { chosen.current = null; modalSeen.current = false; ending.current = false; switched.current = false; setError(''); setStep('connect'); };

  // Open RainbowKit's pop-up (again after Try again).
  useEffect(() => {
    if (step === 'connect' && !address && openConnectModal) openConnectModal();
  }, [step, address, openConnectModal]);

  // Closed RainbowKit's pop-up without connecting: nothing to do.
  useEffect(() => {
    if (connectModalOpen) modalSeen.current = true;
    else if (modalSeen.current && step === 'connect' && !address) close();
  }, [connectModalOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (step === 'connect' && address) {
      chosen.current = address.toLowerCase();
      setStep('confirm');
    } else if (chosen.current && !ending.current && ['confirm', 'signing'].includes(step) && address?.toLowerCase() !== chosen.current) {
      switched.current = true; // stops sign() before it sends anything to the server
      fail('You switched or disconnected your wallet part way through. Nothing was linked. Please start again.');
    }
  }, [address, step]); // eslint-disable-line react-hooks/exhaustive-deps

  const sign = async () => {
    const wallet = chosen.current;
    setStep('signing');
    const start = await walletRequest('start', { address: wallet });
    if (switched.current) return;
    if (start.error) return fail(start.error);
    let signature;
    try {
      signature = await signMessageAsync({ account: address, message: start.message }); // personal_sign
    } catch (err) {
      return fail(REJECTED.test(`${err?.name} ${err?.shortMessage} ${err?.message}`)
        ? 'You cancelled the signature. Nothing was linked.'
        : 'Your wallet could not sign the message. Please try again.');
    }
    if (switched.current) return; // switched wallet while signing: never send it, the error is already shown
    const done = await walletRequest('finish', { request_id: start.request_id, signature });
    if (done.error) return fail(done.error);
    await endConnection();
    await reloadProfile();
    setStep('done');
  };

  const short = chosen.current && shortAddress(chosen.current);
  return (
    <Dialog open={step !== 'connect'} onClose={() => { if (stepNow.current !== 'connect') close(); }} labelledBy="wallet-title" className="wallet-dialog">
      {step === 'confirm' && (
        <>
          <h2 id="wallet-title" className="dialog__title">Link this wallet?</h2>
          <p className="wallet-dialog__address">{short}</p>
          <p>Your wallet will ask you to sign a message. <strong>Signing is free: no transaction and no gas fee.</strong></p>
          <p>
            {profile?.age_group === '18_plus'
              ? <>The shortened address ({short}) will be shown next to your username on the Members page.</>
              : <>You are under 18, so your address will not be shown on the Members page.</>}
          </p>
          <p className="wallet-dialog__small">Club Impz will never ask for your recovery phrase or private key.</p>
          <div className="wallet-dialog__buttons">
            <button type="button" className="wallet-dialog__cancel" onClick={close}>Cancel</button>
            <button type="button" className="button button--brand rounded-corners" onClick={sign}>Sign free message</button>
          </div>
        </>
      )}
      {step === 'signing' && (
        <>
          <h2 id="wallet-title" className="dialog__title">Check your wallet</h2>
          <p role="status">Sign the message in your wallet to finish. It is free.</p>
          <div className="wallet-dialog__buttons">
            <button type="button" className="wallet-dialog__cancel" onClick={close}>Cancel</button>
          </div>
        </>
      )}
      {step === 'done' && (
        <>
          <h2 id="wallet-title" className="dialog__title">Wallet linked</h2>
          <p role="status">{short} is now linked to your account. You can disconnect it on My Profile.</p>
          <div className="wallet-dialog__buttons">
            <button type="button" className="button button--brand rounded-corners" onClick={onClose}>Done</button>
          </div>
        </>
      )}
      {step === 'error' && (
        <>
          <h2 id="wallet-title" className="dialog__title">Wallet not linked</h2>
          <p role="alert" className="wallet-dialog__error">{error}</p>
          <div className="wallet-dialog__buttons">
            <button type="button" className="wallet-dialog__cancel" onClick={onClose}>Close</button>
            <button type="button" className="button button--brand rounded-corners" onClick={restart}>Try again</button>
          </div>
        </>
      )}
    </Dialog>
  );
}

export default function WalletLink({ onClose }) {
  return (
    <WagmiProvider config={config} reconnectOnMount={false}>
      <QueryClientProvider client={queryClient}>
        {/* theme={null}: RainbowKit's dark theme is copied into wallet.css (its inline theme style would break the security policy). */}
        <RainbowKitProvider theme={null} modalSize="wide" initialChain={robinhood} showRecentTransactions={false} appInfo={{ appName: 'Club Impz' }}>
          <Flow onClose={onClose} />
        </RainbowKitProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
