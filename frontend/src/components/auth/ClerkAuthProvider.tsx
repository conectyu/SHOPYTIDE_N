import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { ClerkProvider, useAuth } from "@clerk/react";
import { dark } from "@clerk/ui/themes";
import { useQueryClient } from "@tanstack/react-query";
import { apiGet, setTokenGetter } from "@/lib/api";
import { useShop } from "@/lib/store";
import type { Me } from "@/lib/types";

const AuthStatusContext = createContext(false);

export const useAuthEnabled = () => useContext(AuthStatusContext);

const appearance = {
  theme: dark,
  variables: {
    colorPrimary: "#D4AF37",
    colorPrimaryForeground: "#111111",
    colorBackground: "#171717",
    fontFamily: "'Plus Jakarta Sans Variable', sans-serif",
    borderRadius: "2px",
  },
  captcha: { theme: "dark" as const },
};

interface ClerkConfig {
  enabled: boolean;
  publishable_key: string;
  proxy_url: string;
}

/** Wires Clerk's token into the fetch layer and loads the customer profile. */
function AuthBridge({ children }: { children: ReactNode }) {
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const { setMe } = useShop();
  const qc = useQueryClient();

  useEffect(() => {
    if (!isLoaded) return;

    if (isSignedIn) {
      setTokenGetter(() => getToken());
      apiGet<Me>("/me").then(setMe).catch(() => setMe(null));
    } else {
      setTokenGetter(null);
      setMe(null);
      qc.removeQueries({ queryKey: ["me"] });
      qc.removeQueries({ queryKey: ["admin"] });
    }
  }, [isLoaded, isSignedIn, getToken, setMe, qc]);

  return <>{children}</>;
}

export default function ClerkAuthProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const { setMe } = useShop();
  const [config, setConfig] = useState<ClerkConfig | null>(null);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const load = async (attempt = 0) => {
      try {
        const response = await fetch("/api/clerk/config");
        if (!response.ok) throw new Error("Unable to load authentication config");

        const cfg = (await response.json()) as ClerkConfig;

        if (cancelled) return;

        if (cfg.enabled && cfg.publishable_key) {
          setConfig(cfg);
        } else {
          setTokenGetter(null);
          setMe(null);
        }

        setChecked(true);
        return;
      } catch {
        // Retry temporary network or backend errors.
      }

      if (cancelled) return;

      if (attempt >= 20) {
        setTokenGetter(null);
        setMe(null);
        setChecked(true);
        return;
      }

      setTimeout(() => load(attempt + 1), 1500);
    };

    load();

    return () => {
      cancelled = true;
    };
  }, [setMe]);

  if (!checked) {
    return <div className="min-h-screen bg-[#0D0D0D]" />;
  }

  return (
    <AuthStatusContext.Provider value={!!config}>
      {config ? (
        <ClerkProvider
          publishableKey={config.publishable_key}
          proxyUrl={config.proxy_url || undefined}
          appearance={appearance}
          routerPush={(to: string) => navigate(to)}
          routerReplace={(to: string) => navigate(to, { replace: true })}
          signInUrl="/sign-in"
          signUpUrl="/sign-up"
          signInFallbackRedirectUrl="/"
          signUpFallbackRedirectUrl="/"
          afterSignOutUrl="/"
        >
          <AuthBridge>{children}</AuthBridge>
        </ClerkProvider>
      ) : (
        children
      )}
    </AuthStatusContext.Provider>
  );
}