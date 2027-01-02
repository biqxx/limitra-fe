'use client';
import dynamic from 'next/dynamic';
import { StoreProvider } from '@/components/store/StoreProvider';
import { Header, Footer, MobileBottomNav } from '@/components/chrome/Chrome';
import { Toasts } from '@/components/ui/Shared';

import '@/styles/chrome.css';
import '@/styles/pages.css';
import '@/styles/shop.css';
import '@/styles/flows.css';
import '@/styles/microstores.css';
import '@/styles/videos.css';
import '@/styles/accents.css';

const EloAI = dynamic(() => import('@/components/lucy/EloAI').then((m) => m.EloAI), { ssr: false });
const SpinGate = dynamic(() => import('@/components/store/SpinGate').then((m) => m.SpinGate), { ssr: false });
const StoreOwnerPhoneGate = dynamic(() => import('@/components/store/StoreOwnerPhoneGate').then((m) => m.StoreOwnerPhoneGate), { ssr: false });
const CookieConsent = dynamic(() => import('@/components/ui/CookieConsent').then((m) => m.CookieConsent), { ssr: false });

function SiteChrome({ children }) {
  return (
    <>
      <Header />
      <main className="app-main">{children}</main>
      <Footer />
      <MobileBottomNav />
      <EloAI />
      <SpinGate />
      <StoreOwnerPhoneGate />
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
