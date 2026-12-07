'use client';
import { StoreProvider } from '@/components/store/StoreProvider';
import { SpinGate } from '@/components/store/SpinGate';
import { Header, Footer, MobileBottomNav } from '@/components/chrome/Chrome';
import { Toasts } from '@/components/ui/Shared';
import { CookieConsent } from '@/components/ui/CookieConsent';
import { EloAI } from '@/components/lucy/EloAI';

import '@/styles/chrome.css';
import '@/styles/pages.css';
import '@/styles/shop.css';
import '@/styles/flows.css';
import '@/styles/affiliate.css';
import '@/styles/microstores.css';
import '@/styles/creator-programs.css';
import '@/styles/careers.css';
import '@/styles/videos.css';
import '@/styles/spin.css';
import '@/styles/channels.css';
import '@/styles/about.css';
import '@/styles/accents.css';
import '@/styles/lucy.css';

function SiteChrome({ children }) {
  return (
    <>
      <Header />
      <main className="app-main">{children}</main>
      <Footer />
      <MobileBottomNav />
      <EloAI />
      <SpinGate />
      <CookieConsent />
      <Toasts />
    </>
  );
}

export default function SiteLayout({ children }) {
  return (
    <StoreProvider>
      <SiteChrome>{children}</SiteChrome>
    </StoreProvider>
  );
}
