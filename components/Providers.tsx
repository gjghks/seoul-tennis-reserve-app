'use client';

import { ReactNode, useEffect } from 'react';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { syncPushSubscription } from '@/lib/pushSubscriptionSync';
import { ModeProvider } from '@/contexts/ModeContext';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { SeasonalProvider } from '@/contexts/SeasonalContext';
import { TennisDataProvider } from '@/contexts/TennisDataContext';
import ClearMemberData from '@/contexts/ClearMemberData';
import { ToastProvider } from '@/contexts/ToastContext';
import { PWAInstallProvider } from '@/contexts/PWAInstallContext';
import Toast from '@/components/ui/Toast';
import ScrollToTop from '@/components/ui/ScrollToTop';
import UpdatePrompt from '@/components/pwa/UpdatePrompt';
import SakuraOverlay from '@/components/seasonal/SakuraOverlay';
import TennisBallOverlay from '@/components/seasonal/TennisBallOverlay';
import SummerDropletOverlay from '@/components/seasonal/SummerDropletOverlay';
import SnowOverlay from '@/components/seasonal/SnowOverlay';

function useServiceWorkerRegistration() {
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

    if (process.env.NODE_ENV === 'production') {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    } else {
      navigator.serviceWorker.getRegistrations().then((registrations) => {
        for (const registration of registrations) {
          registration.unregister();
        }
      });
    }
  }, []);
}

function PushSubscriptionSync() {
  const { user } = useAuth();
  const userId = user?.id;

  useEffect(() => {
    if (userId) void syncPushSubscription(userId);
  }, [userId]);

  return null;
}

interface ProvidersProps {
  children: ReactNode;
}

export default function Providers({ children }: ProvidersProps) {
  useServiceWorkerRegistration();

  return (
    <AuthProvider>
      <PushSubscriptionSync />
      <ModeProvider>
      <ThemeProvider>
        <SeasonalProvider>
          <ToastProvider>
            <PWAInstallProvider>
              <TennisDataProvider>
                <ClearMemberData />
                {children}
              </TennisDataProvider>
              <Toast />
              <UpdatePrompt />
              <ScrollToTop />
              <SakuraOverlay />
              <TennisBallOverlay />
              <SummerDropletOverlay />
              <SnowOverlay />
            </PWAInstallProvider>
          </ToastProvider>
        </SeasonalProvider>
      </ThemeProvider>
      </ModeProvider>
    </AuthProvider>
  );
}
