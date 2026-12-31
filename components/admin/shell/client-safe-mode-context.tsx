"use client"

import * as React from "react"

export const CLIENT_SAFE_MODE_STORAGE_KEY = "alramlah_client_safe_mode"
const CLIENT_SAFE_MODE_EVENT = "alramlah-client-safe-mode-change"

export interface ClientSafeModeContextValue {
  readonly isSuperAdmin: boolean
  readonly clientSafeMode: boolean
  readonly showWholesale: boolean
  readonly setClientSafeMode: (next: boolean) => void
  readonly toggleClientSafeMode: () => void
}

const DEFAULT_CONTEXT_VALUE: ClientSafeModeContextValue = {
  isSuperAdmin: false,
  clientSafeMode: false,
  showWholesale: false,
  setClientSafeMode: () => {},
  toggleClientSafeMode: () => {},
}

const ClientSafeModeContext = React.createContext<ClientSafeModeContextValue>(
  DEFAULT_CONTEXT_VALUE
)

function readStoredClientSafeMode(): boolean {
  if (typeof window === "undefined") return false
  try {
    return window.sessionStorage.getItem(CLIENT_SAFE_MODE_STORAGE_KEY) === "true"
  } catch {
    return false
  }
}

function writeStoredClientSafeMode(next: boolean): void {
  if (typeof window === "undefined") return
  try {
    if (next) {
      window.sessionStorage.setItem(CLIENT_SAFE_MODE_STORAGE_KEY, "true")
    } else {
      window.sessionStorage.removeItem(CLIENT_SAFE_MODE_STORAGE_KEY)
    }
  } catch {
    // Ignore storage access errors in restricted browsing contexts
  }
  window.dispatchEvent(new CustomEvent(CLIENT_SAFE_MODE_EVENT))
}

function subscribeClientSafeMode(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {}
  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === CLIENT_SAFE_MODE_STORAGE_KEY) {
      onStoreChange()
    }
  }
  const handleCustom = () => {
    onStoreChange()
  }
  window.addEventListener("storage", handleStorage)
  window.addEventListener(CLIENT_SAFE_MODE_EVENT, handleCustom)
  return () => {
    window.removeEventListener("storage", handleStorage)
    window.removeEventListener(CLIENT_SAFE_MODE_EVENT, handleCustom)
  }
}

function getServerSnapshot(): boolean {
  return false
}

export function ClientSafeModeProvider({
  isSuperAdmin,
  children,
}: {
  isSuperAdmin: boolean
  children: React.ReactNode
}) {
  const storedClientSafeMode = React.useSyncExternalStore(
    subscribeClientSafeMode,
    readStoredClientSafeMode,
    getServerSnapshot
  )

  const clientSafeMode = isSuperAdmin ? storedClientSafeMode : false
  const showWholesale = isSuperAdmin && !clientSafeMode

  const setClientSafeMode = React.useCallback(
    (next: boolean) => {
      if (!isSuperAdmin) return
      writeStoredClientSafeMode(next)
    },
    [isSuperAdmin]
  )

  const toggleClientSafeMode = React.useCallback(() => {
    if (!isSuperAdmin) return
    writeStoredClientSafeMode(!readStoredClientSafeMode())
  }, [isSuperAdmin])

  const value = React.useMemo<ClientSafeModeContextValue>(
    () => ({
      isSuperAdmin,
      clientSafeMode,
      showWholesale,
      setClientSafeMode,
      toggleClientSafeMode,
    }),
    [
      isSuperAdmin,
      clientSafeMode,
      showWholesale,
      setClientSafeMode,
      toggleClientSafeMode,
    ]
  )

  return (
    <ClientSafeModeContext.Provider value={value}>
      {children}
    </ClientSafeModeContext.Provider>
  )
}

export function useClientSafeMode(): ClientSafeModeContextValue {
  return React.useContext(ClientSafeModeContext)
}
