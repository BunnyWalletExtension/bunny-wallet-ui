import Image from "next/image";
import Link from "next/link";
import { ArrowDown, ArrowRight, ArrowUpRight, ChartNoAxesCombined, Layers3, Rabbit, Wallet } from "lucide-react";
import { RiskPreview, YieldPreview } from "../components/landing-previews";
import { LandingMotion, LandingVaultStory } from "../components/landing-motion";
import "./landing.css";

const steps = [
  { id: "wallet", title: "Smart Wallet", detail: "Fund with USDC", icon: Wallet },
  { id: "vault", title: "Managed Vault", detail: "Choose your risk profile", icon: Layers3 },
  { id: "lending", title: "USDC lending", detail: "Plan where idle funds go", icon: ChartNoAxesCombined },
];

export default function Home() {
  return <div className="product-landing" id="top">
    <LandingMotion />
    <a className="skip-link" href="#main">Skip to content</a>
    <header className="landing-header landing-boundary">
      <Link className="wordmark" href="/" aria-label="BunnyWallet home">
        <span className="brand-mark"><Rabbit size={23} strokeWidth={1.8} aria-hidden="true" /></span>BunnyWallet
      </Link>
      <nav aria-label="Product navigation">
        <a href="#wallet">Smart Wallet</a>
        <a href="#vault">Vault</a>
        <a href="#lending">Lending</a>
      </nav>
      <Link className="landing-button light" href="/app">Open app <ArrowUpRight size={15} aria-hidden="true" /></Link>
    </header>

    <main id="main">
      <section className="landing-hero landing-boundary" aria-labelledby="landing-title">
        <div className="landing-hero-art" aria-hidden="true">
          <Image src="/bunny-vault-hero.webp" alt="" fill sizes="(max-width: 760px) 100vw, 760px" preload />
        </div>
        <div className="landing-hero-copy">
          <span className="landing-kicker"><i /> Built on Solana</span>
          <h1 id="landing-title">Prediction markets,<br /><em>managed.</em></h1>
          <p>Fund a Smart Wallet, plan your exposure by risk and see how much USDC is available for lending.</p>
          <div className="landing-actions">
            <Link className="landing-button light" href="/app">Open app <ArrowUpRight size={17} aria-hidden="true" /></Link>
            <a className="landing-button ghost" href="#how-it-works">How it works <ArrowDown size={16} aria-hidden="true" /></a>
          </div>
        </div>
      </section>

      <nav className="landing-steps landing-boundary" id="how-it-works" aria-label="How BunnyWallet works">
        {steps.map(({ id, title, detail, icon: Icon }) => <a href={`#${id}`} key={id}>
          <span className="step-icon"><Icon size={19} strokeWidth={1.7} aria-hidden="true" /></span>
          <span><strong>{title}</strong><small>{detail}</small></span>
          <ArrowUpRight className="step-arrow" size={15} aria-hidden="true" />
        </a>)}
      </nav>

      <div className="landing-features landing-boundary">
        <LandingVaultStory />
        <div className="landing-chapters">
          <section className="landing-feature" id="wallet" aria-labelledby="wallet-title">
            <div className="landing-feature-copy" data-landing-reveal>
              <div className="feature-meta"><Wallet size={16} aria-hidden="true" /> <span>Smart Wallet</span><span className="feature-status">Devnet</span></div>
              <h2 id="wallet-title">Start with your<br />Smart Wallet.</h2>
              <p>Connect a Solana wallet to create, fund or withdraw from your BunnyWallet Smart Wallet on Devnet.</p>
              <Link className="feature-link" href="/app#lending">Explore your wallet <ArrowUpRight size={16} aria-hidden="true" /></Link>
            </div>
            <div className="product-preview wallet-preview" aria-label="Smart Wallet funding flow" data-landing-reveal>
              <div className="wallet-preview-row"><span className="preview-icon"><Wallet size={21} aria-hidden="true" /></span>
                <div><strong>Connected Solana wallet</strong><small>Sign a USDC transfer</small></div>
              </div>
              <span className="wallet-preview-arrow" aria-hidden="true"><ArrowDown size={18} /></span>
              <div className="wallet-preview-row"><span className="preview-icon bunny"><Rabbit size={22} aria-hidden="true" /></span>
                <div><strong>BunnyWallet Smart Wallet</strong><small>Receive Devnet USDC</small></div>
              </div>
            </div>
          </section>

          <section className="landing-feature reverse" id="vault" aria-labelledby="vault-title">
            <div className="landing-feature-copy" data-landing-reveal>
              <div className="feature-meta"><Layers3 size={16} aria-hidden="true" /> <span>Managed Vault</span><span className="feature-status">Preview</span></div>
              <h2 id="vault-title">Choose the risk.<br />See the split.</h2>
              <p>Income, Balanced and Speculation set different exposure limits and tranche weights for prediction markets.</p>
              <Link className="feature-link" href="/app#vault">Open vault planner <ArrowUpRight size={16} aria-hidden="true" /></Link>
            </div>
            <RiskPreview />
          </section>

          <section className="landing-feature" id="lending" aria-labelledby="yield-title">
            <div className="landing-feature-copy" data-landing-reveal>
              <div className="feature-meta"><ChartNoAxesCombined size={16} aria-hidden="true" /> <span>USDC lending</span><span className="feature-status live">Live rates</span></div>
              <h2 id="yield-title">Lend idle USDC.</h2>
              <p>Compare Jupiter and Kamino. Auto lending routes USDC from your connected Mainnet wallet for you to sign.</p>
              <Link className="feature-link" href="/lending">Explore lending <ArrowUpRight size={16} aria-hidden="true" /></Link>
            </div>
            <YieldPreview />
          </section>
        </div>
      </div>

      <section className="landing-launch landing-boundary" id="portfolio" aria-labelledby="launch-title" data-landing-reveal>
        <h2 id="launch-title">Try BunnyWallet</h2>
        <p>Explore the dashboard, preview a vault allocation and compare lending rates.</p>
        <Link className="landing-button accent" href="/app">Open app <ArrowRight size={17} aria-hidden="true" /></Link>
      </section>
    </main>

    <footer className="landing-footer landing-boundary">
      <Link className="wordmark" href="/" aria-label="BunnyWallet home">
        <span className="brand-mark"><Rabbit size={21} strokeWidth={1.8} aria-hidden="true" /></span>BunnyWallet
      </Link>
      <a href="#top">Back to top <ArrowUpRight size={14} aria-hidden="true" /></a>
    </footer>
  </div>;
}
