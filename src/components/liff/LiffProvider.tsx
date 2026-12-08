"use client";

import React, { createContext, useContext, useEffect, useState } from "react";

export interface LiffProfile {
  userId: string;
  displayName: string;
  pictureUrl?: string;
}

interface LiffContextValue {
  ready: boolean;
  isDemoMode: boolean;
  isInClient: boolean;
  profile: LiffProfile;
  setDemoProfile: (profile: LiffProfile) => void;
}

const DEFAULT_DEMO_PROFILE: LiffProfile = {
  userId: "U_DEMO_PATIENT_001",
  displayName: "สมหญิง ใจงาม (Demo)",
};

const LiffContext = createContext<LiffContextValue>({
  ready: false,
  isDemoMode: true,
  isInClient: false,
  profile: DEFAULT_DEMO_PROFILE,
  setDemoProfile: () => {},
});

export function useLiff() {
  return useContext(LiffContext);
}

export function LiffProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [isDemoMode, setIsDemoMode] = useState(true);
  const [isInClient, setIsInClient] = useState(false);
  const [profile, setProfile] = useState<LiffProfile>(DEFAULT_DEMO_PROFILE);

  useEffect(() => {
    let active = true;
    const liffId = process.env.NEXT_PUBLIC_LIFF_ID;

    async function init() {
      if (!liffId) {
        if (active) {
          setIsDemoMode(true);
          setReady(true);
        }
        return;
      }

      try {
        const liff = (await import("@line/liff")).default;
        await liff.init({ liffId });
        if (!liff.isLoggedIn()) {
          liff.login();
          return;
        }
        const p = await liff.getProfile();
        if (active) {
          setProfile({
            userId: p.userId,
            displayName: p.displayName,
            pictureUrl: p.pictureUrl,
          });
          setIsInClient(liff.isInClient());
          setIsDemoMode(false);
          setReady(true);
        }
      } catch (err) {
        console.warn("LIFF init fallback to Demo Mode:", err);
        if (active) {
          setIsDemoMode(true);
          setReady(true);
        }
      }
    }

    init();
    return () => {
      active = false;
    };
  }, []);

  return (
    <LiffContext.Provider
      value={{
        ready,
        isDemoMode,
        isInClient,
        profile,
        setDemoProfile: setProfile,
      }}
    >
      {children}
    </LiffContext.Provider>
  );
}
