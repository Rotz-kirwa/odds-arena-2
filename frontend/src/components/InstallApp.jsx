import { createContext, useContext, useEffect, useState } from "react";
import { Share, X, WifiOff } from "lucide-react";

const InstallContext = createContext(null);
const installedKey = "oa:installed";
const dismissedKey = "oa:install-dismissed";

function hasInstalled() {
  try { return localStorage.getItem(installedKey) === "1"; } catch { return false; }
}

function hasDismissed() {
  try { return sessionStorage.getItem(dismissedKey) === "1"; } catch { return false; }
}

export function AppInstallProvider({ children }) {
  const [prompt, setPrompt] = useState(null);
  const [installed, setInstalled] = useState(hasInstalled);
  const [dismissed, setDismissed] = useState(hasDismissed);
  const [online, setOnline] = useState(navigator.onLine);

  useEffect(() => {
    const display = window.matchMedia("(display-mode: standalone)");
    function ready(event) {
      event.preventDefault();
      if (window.navigator.standalone || display.matches) return;
      // A new browser prompt means installation is available again after uninstalling.
      try { localStorage.removeItem(installedKey); } catch { /* Storage is optional. */ }
      setInstalled(false);
      setPrompt(event);
    }
    function complete() {
      try { localStorage.setItem(installedKey, "1"); } catch { /* Use memory only. */ }
      setPrompt(null);
      setInstalled(true);
    }
    const updateConnection = () => setOnline(navigator.onLine);
    const updateDisplay = () => { if (display.matches || window.navigator.standalone) complete(); };
    updateDisplay();
    display.addEventListener("change", updateDisplay);
    window.addEventListener("beforeinstallprompt", ready);
    window.addEventListener("appinstalled", complete);
    window.addEventListener("online", updateConnection);
    window.addEventListener("offline", updateConnection);
    return () => {
      display.removeEventListener("change", updateDisplay);
      window.removeEventListener("beforeinstallprompt", ready);
      window.removeEventListener("appinstalled", complete);
      window.removeEventListener("online", updateConnection);
      window.removeEventListener("offline", updateConnection);
    };
  }, []);

  function dismiss() {
    setDismissed(true);
    try { sessionStorage.setItem(dismissedKey, "1"); } catch { /* Use memory only. */ }
  }

  async function install() {
    setPrompt(null);
    await prompt.prompt();
    dismiss();
  }

  return <InstallContext.Provider value={{ online, visible: online && !installed && !dismissed, dismiss, install: prompt ? install : null }}>
    {children}
  </InstallContext.Provider>;
}

function Instructions() {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (window.self !== window.top || !window.isSecureContext) {
    return <p>Open Odds Arena directly in your browser over HTTPS to install it.</p>;
  }
  if (ios) return <ol className="list-decimal pl-5 space-y-1.5">
    <li>Open this page in Safari and tap <Share className="inline align-text-bottom" size={16} /> <b>Share</b>.</li>
    <li>Choose <b>Add to Home Screen</b>.</li>
    <li>Enable <b>Open as Web App</b> if shown, then tap <b>Add</b>.</li>
  </ol>;
  return <p>Choose <b>Install Odds Arena</b> or <b>Add to Home screen</b> in your browser menu. If neither appears, try Chrome or Edge outside private browsing.</p>;
}

export function InstallNotice() {
  const { visible, dismiss, install } = useContext(InstallContext);
  const [ready, setReady] = useState(false);
  const [showSteps, setShowSteps] = useState(false);
  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(() => setReady(true), 1600);
    return () => clearTimeout(timer);
  }, [visible]);

  if (!ready || !visible) return null;
  async function onInstall() {
    if (!install) { setShowSteps(true); return; }
    try { await install(); } catch { setShowSteps(true); }
  }

  return <aside aria-label="App installation" data-testid="install-notice"
    className="fixed z-40 inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] md:bottom-6 md:left-auto md:right-6 mx-auto md:mx-0 max-w-sm rounded-2xl bg-[#0c1711] border border-[var(--green)]/30 shadow-[0_10px_36px_rgba(0,0,0,0.55)] p-4 max-h-[65svh] overflow-y-auto motion-safe:animate-in motion-safe:slide-in-from-bottom-3 motion-safe:fade-in duration-300">
    <button className="absolute top-1 right-1 p-3 text-zinc-300 hover:text-white" aria-label="Dismiss app invitation" onClick={dismiss}><X size={18}/></button>
    <div role="status" className="flex items-center gap-3 pr-6">
      <img src="/icons/app-192.png" width="46" height="46" alt="" className="rounded-xl border border-white/10" />
      <div>
        <h2 className="font-display text-base font-extrabold leading-tight">Get the Odds <span className="text-green">Arena</span> app</h2>
        <p className="text-zinc-300 text-[13px] leading-snug mt-1">Open picks and results in one tap.</p>
      </div>
    </div>
    {showSteps && !install && <div role="status" className="mt-3 text-sm text-zinc-200"><Instructions /></div>}
    <div className="flex items-center gap-2 mt-3 text-sm font-bold">
      {showSteps && !install ? <button className="btn-green flex-1 min-h-10 rounded-lg" onClick={dismiss}>Got it</button> : <>
        <button className="btn-green flex-1 min-h-10 rounded-lg" onClick={onInstall}>Install now</button>
        <button className="min-h-10 px-4 text-zinc-300 hover:text-white" onClick={dismiss}>Not now</button>
      </>}
    </div>
  </aside>;
}

export function ConnectionStatus() {
  const { online } = useContext(InstallContext);
  return !online && <p role="status" className="flex items-center justify-center gap-2 px-3 py-2 text-xs text-gold bg-[#211d0c]">
    <WifiOff size={16}/> Offline · Match data may be out of date
  </p>;
}
