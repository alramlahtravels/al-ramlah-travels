"use client"

import * as React from "react"
import {
  useEffect,
  useMemo,
  useState,
  useTransition,
} from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import {
  Activity,
  AlertTriangle,
  Building2,
  CheckCircle2,
  Key,
  Loader2,
  RefreshCw,
  ScrollText,
  Share2,
  Shield,
  ShieldAlert,
  Sparkles,
  Trash2,
} from "lucide-react"

import {
  disconnectSettingsSocialIntegrationAction,
  refreshSettingsSocialTokenAction,
  saveSettingsManualSocialIntegrationAction,
  selectSettingsSocialAccountCandidateAction,
} from "@/app/actions/catalog"
import {
  getPendingSocialAccountCandidatesAction,
  type SafeSocialIntegration,
} from "@/app/actions/social-scheduler"
import {
  SettingsClient,
  type AgencySettingsData,
} from "@/components/admin/catalog/settings-client"
import {
  UsersClient,
  type UserAccountData,
} from "@/components/admin/catalog/users-client"
import type { ConfigHealthSnapshot } from "@/components/admin/settings/config-health"
import { ConfigHealthPanel } from "@/components/admin/settings/config-health-panel"
import {
  AuditLogsClient,
  type AuditLogRow,
} from "@/components/admin/settings/audit-logs-client"
import {
  resolveSettingsTab,
  type SettingsTabKey,
} from "@/components/admin/settings/safe-settings-dto"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { Alert, AlertDescription } from "@/components/ui/alert"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { toast } from "@/components/ui/toast"
import type {
  SafeSocialAccountCandidate,
  SocialProviderId,
} from "@/lib/social/types"
import { cn } from "@/lib/utils"

// ==========================================
// Types
// ==========================================

export type { SettingsTabKey }

export interface ConnectionsSettingsClientProps {
  initialTab?: string
  connectedProvider?: string
  urlError?: string
  oauthSelectProvider?: string
  pendingIntegrationId?: string
  agencySettings: AgencySettingsData | null
  socialIntegrations: SafeSocialIntegration[]
  configHealth?: ConfigHealthSnapshot
  staffUsers: UserAccountData[]
  auditLogs?: AuditLogRow[]
  currentUserId: string
  currentUserRole: string
  initialNowMs?: number
}

// ==========================================
// Custom SVG Icons for Core 5 Social Providers
// ==========================================

function InstagramIcon({ className = "size-5" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
    </svg>
  )
}

function FacebookIcon({ className = "size-5" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
    </svg>
  )
}

function TikTokIcon({ className = "size-5" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M9 12a4 4 0 1 0 4 4V4a5 5 0 0 0 5 5" />
    </svg>
  )
}

function YouTubeIcon({ className = "size-5" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M2.5 17a24.12 24.12 0 0 1 0-10 2 2 0 0 1 1.4-1.4 49.56 49.56 0 0 1 16.2 0A2 2 0 0 1 21.5 7a24.12 24.12 0 0 1 0 10 2 2 0 0 1-1.4 1.4 49.55 49.55 0 0 1-16.2 0A2 2 0 0 1 2.5 17" />
      <polygon points="10 15 15 12 10 9 10 15" fill="currentColor" />
    </svg>
  )
}

function GoogleMapsIcon({ className = "size-5" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0" />
      <circle cx="12" cy="10" r="3" />
    </svg>
  )
}

interface SocialProviderMeta {
  id: SocialProviderId
  name: string
  subtitle: string
  icon: React.ComponentType<{ className?: string }>
  badgeColor: string
  oauthUrl: string
}

const CORE_SOCIAL_PROVIDERS: SocialProviderMeta[] = [
  {
    id: "instagram",
    name: "Instagram Business",
    subtitle:
      "Feed graphics, multi-image carousels, vertical Reels & Story cards",
    icon: InstagramIcon,
    badgeColor: "bg-accent/60 text-gold-text border-gold-border",
    oauthUrl: "/api/oauth/social/instagram",
  },
  {
    id: "facebook",
    name: "Facebook Pages",
    subtitle: "Promotional campaigns, departure updates & video reels",
    icon: FacebookIcon,
    badgeColor: "bg-status-info-bg text-status-info border-status-info-border",
    oauthUrl: "/api/oauth/social/facebook",
  },
  {
    id: "tiktok",
    name: "TikTok Business",
    subtitle: "Vertical video reels, hotel walkthroughs & pilgrim guides",
    icon: TikTokIcon,
    badgeColor: "bg-secondary text-foreground border-border",
    oauthUrl: "/api/oauth/social/tiktok",
  },
  {
    id: "youtube",
    name: "YouTube Channel",
    subtitle: "Video walkthroughs, departure briefings & YouTube Shorts",
    icon: YouTubeIcon,
    badgeColor:
      "bg-status-danger-bg text-status-danger border-status-danger-border",
    oauthUrl: "/api/oauth/social/youtube",
  },
  {
    id: "gmb",
    name: "Google Business Profile",
    subtitle: "Google Maps local posts, booking CTAs & package updates",
    icon: GoogleMapsIcon,
    badgeColor:
      "bg-status-success-bg text-status-success border-status-success-border",
    oauthUrl: "/api/oauth/social/gmb",
  },
]

// ==========================================
// 4-Tab Definitions (`OD-12`)
// ==========================================

interface TabMeta {
  key: SettingsTabKey
  label: string
  icon: React.ComponentType<{ className?: string }>
  description: string
  superAdminOnly?: boolean
}

const TAB_CONFIG: TabMeta[] = [
  {
    key: "connections",
    label: "Social Channels",
    icon: Share2,
    description:
      "Core 5 social publishing accounts with native OAuth & token rotation",
  },
  {
    key: "agency",
    label: "Agency Parameters",
    icon: Building2,
    description:
      "Official agency branding, regulatory licenses, banking IBAN governance, SLA thresholds & SAR rate",
  },
  {
    key: "health",
    label: "Config Health",
    icon: Activity,
    description:
      "Zero-secret readiness checks across PostgreSQL, R2, Resend, Social OAuth, Trigger.dev, AI & Vendor MCP Sync",
  },
  {
    key: "staff",
    label: "Staff & RBAC",
    icon: Shield,
    description:
      "Administrative staff accounts, role-based access control, active status & password resets",
    superAdminOnly: true,
  },
  {
    key: "audit-logs",
    label: "Audit Logs",
    icon: ScrollText,
    description:
      "Immutable security and financial audit trail covering quotes, payments, markups & RBAC",
    superAdminOnly: true,
  },
]

// ==========================================
// Main Component
// ==========================================

export function ConnectionsSettingsClient({
  initialTab = "connections",
  connectedProvider,
  urlError,
  oauthSelectProvider,
  pendingIntegrationId,
  agencySettings,
  socialIntegrations: initialSocialIntegrations,
  configHealth,
  staffUsers,
  auditLogs = [],
  currentUserId,
  currentUserRole,
  initialNowMs = 0,
}: ConnectionsSettingsClientProps) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  const isSuperAdmin = currentUserRole === "super_admin"

  const [nowMs, setNowMs] = useState<number>(initialNowMs)
  useEffect(() => {
    const id = setInterval(() => {
      setNowMs(Date.now())
    }, 60_000)
    return () => clearInterval(id)
  }, [])

  const activeTab: SettingsTabKey = useMemo(() => {
    return resolveSettingsTab(searchParams.get("tab"), initialTab)
  }, [searchParams, initialTab])

  const handleTabChange = (key: SettingsTabKey) => {
    const params = new URLSearchParams(searchParams.toString())
    params.set("tab", key)
    router.replace(`${pathname}?${params.toString()}`, { scroll: false })
  }

  // Banners for OAuth callback feedback
  const urlConnected =
    searchParams.get("connected") || connectedProvider || null
  const urlErr = searchParams.get("error") || urlError || null
  const [dismissedConnected, setDismissedConnected] = useState<string | null>(
    null
  )
  const [dismissedUrlError, setDismissedUrlError] = useState<string | null>(
    null
  )
  const [localSuccessBanner, setLocalSuccessBanner] = useState<string | null>(
    null
  )
  const [localErrorBanner, setLocalErrorBanner] = useState<string | null>(null)

  const successBanner =
    localSuccessBanner ??
    (urlConnected && dismissedConnected !== urlConnected ? urlConnected : null)
  const errorBanner =
    localErrorBanner ?? (urlErr && dismissedUrlError !== urlErr ? urlErr : null)

  const setSuccessBanner = setLocalSuccessBanner
  const setErrorBanner = setLocalErrorBanner

  const handleDismissSuccessBanner = () => {
    setLocalSuccessBanner(null)
    if (urlConnected) setDismissedConnected(urlConnected)
    const params = new URLSearchParams(searchParams.toString())
    params.delete("connected")
    router.replace(`${pathname}?${params.toString()}`, { scroll: false })
  }

  const handleDismissErrorBanner = () => {
    setLocalErrorBanner(null)
    if (urlErr) setDismissedUrlError(urlErr)
    const params = new URLSearchParams(searchParams.toString())
    params.delete("error")
    router.replace(`${pathname}?${params.toString()}`, { scroll: false })
  }

  // ------------------------------------------
  // Tab 1: Social Connections, Multi-Account OAuth Selector & Manual Modal
  // ------------------------------------------
  const [socialIntegrations, setSocialIntegrations] = useState<
    SafeSocialIntegration[]
  >(initialSocialIntegrations)
  const [prevInitialSocial, setPrevInitialSocial] = useState(
    initialSocialIntegrations
  )
  if (prevInitialSocial !== initialSocialIntegrations) {
    setPrevInitialSocial(initialSocialIntegrations)
    setSocialIntegrations(initialSocialIntegrations)
  }

  const [isManualModalOpen, setIsManualModalOpen] = useState(false)
  const [manualProvider, setManualProvider] =
    useState<SocialProviderId>("instagram")
  const [manualName, setManualName] = useState("")
  const [manualHandle, setManualHandle] = useState("")
  const [manualInternalAccountId, setManualInternalAccountId] = useState("")
  const [manualAccessToken, setManualAccessToken] = useState("")
  const [manualRefreshToken, setManualRefreshToken] = useState("")
  const [manualExpiresInDays, setManualExpiresInDays] = useState("60")
  const [manualSubmitting, setManualSubmitting] = useState(false)
  const [manualError, setManualError] = useState<string | null>(null)

  const [disconnectingId, setDisconnectingId] = useState<string | null>(null)
  const [disconnectTarget, setDisconnectTarget] = useState<{
    id: string
    name: string
  } | null>(null)
  const [refreshingTokenId, setRefreshingTokenId] = useState<string | null>(
    null
  )
  const [isSweepingTokens, setIsSweepingTokens] = useState(false)
  const [, startTransition] = useTransition()

  // Multi-Account OAuth Selector Modal State
  const [isCandidateModalOpen, setIsCandidateModalOpen] = useState(false)
  const [candidateProvider, setCandidateProvider] =
    useState<SocialProviderId | null>(null)
  const [candidateIntegrationId, setCandidateIntegrationId] = useState<
    string | undefined
  >(pendingIntegrationId)
  const [pendingCandidates, setPendingCandidates] = useState<
    SafeSocialAccountCandidate[]
  >([])
  const [selectedCandidateInternalId, setSelectedCandidateInternalId] =
    useState("")
  const [isLoadingCandidates, setIsLoadingCandidates] = useState(false)
  const [isSelectingCandidate, setIsSelectingCandidate] = useState(false)
  const [candidateError, setCandidateError] = useState<string | null>(null)

  const handleOpenCandidateSelector = React.useCallback(
    async (providerId?: SocialProviderId, integrationId?: string) => {
      setIsCandidateModalOpen(true)
      setIsLoadingCandidates(true)
      setCandidateError(null)
      if (providerId) setCandidateProvider(providerId)
      if (integrationId) setCandidateIntegrationId(integrationId)

      try {
        const res = await getPendingSocialAccountCandidatesAction({
          provider: providerId,
          integrationId,
        })
        if (res.success && res.candidates && res.candidates.length > 0) {
          setPendingCandidates(res.candidates)
          setSelectedCandidateInternalId(res.candidates[0]!.internalAccountId)
          if (res.provider) setCandidateProvider(res.provider)
          if (res.integrationId) setCandidateIntegrationId(res.integrationId)
        } else {
          setPendingCandidates([])
          setCandidateError(
            res.error ||
              "No pending multi-account OAuth candidates found. Try reconnecting via OAuth."
          )
        }
      } catch (err: unknown) {
        setCandidateError(
          err instanceof Error
            ? err.message
            : "Failed to load OAuth account candidates"
        )
      } finally {
        setIsLoadingCandidates(false)
      }
    },
    []
  )

  useEffect(() => {
    if (!isSuperAdmin) return

    const urlSelect =
      searchParams.get("oauth_select") ||
      searchParams.get("selectAccount") ||
      oauthSelectProvider
    const urlIntId = searchParams.get("integrationId") || pendingIntegrationId

    const pendingRow = !urlSelect
      ? socialIntegrations.find((row) => row.status === "PENDING_SELECTION")
      : undefined

    const targetProvider = (urlSelect || pendingRow?.provider) as
      | SocialProviderId
      | undefined
    const targetIntId = urlSelect ? urlIntId || undefined : pendingRow?.id

    if (!targetProvider) return

    let cancelled = false
    void (async () => {
      await Promise.resolve()
      if (cancelled) return
      setCandidateProvider(targetProvider)
      if (targetIntId) setCandidateIntegrationId(targetIntId)
      setCandidateError(null)
      setIsLoadingCandidates(true)
      setIsCandidateModalOpen(true)

      try {
        const res = await getPendingSocialAccountCandidatesAction({
          provider: targetProvider,
          integrationId: targetIntId,
        })
        if (cancelled) return
        if (res.success && res.candidates && res.candidates.length > 0) {
          setPendingCandidates(res.candidates)
          setSelectedCandidateInternalId(res.candidates[0]!.internalAccountId)
          if (res.provider) setCandidateProvider(res.provider)
          if (res.integrationId) setCandidateIntegrationId(res.integrationId)
        } else {
          setPendingCandidates([])
          setCandidateError(
            res.error ||
              "No pending multi-account OAuth candidates found. Try reconnecting via OAuth."
          )
        }
      } catch (err: unknown) {
        if (cancelled) return
        setCandidateError(
          err instanceof Error
            ? err.message
            : "Failed to load OAuth account candidates"
        )
      } finally {
        if (!cancelled) {
          setIsLoadingCandidates(false)
        }
      }
    })()

    return () => {
      cancelled = true
    }
  }, [
    isSuperAdmin,
    searchParams,
    oauthSelectProvider,
    pendingIntegrationId,
    socialIntegrations,
  ])

  const handleConfirmCandidateSelection = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedCandidateInternalId) {
      setCandidateError(
        "Please select an account, page, or location to activate."
      )
      return
    }

    setIsSelectingCandidate(true)
    setCandidateError(null)

    try {
      const res = await selectSettingsSocialAccountCandidateAction({
        provider: candidateProvider ?? undefined,
        integrationId: candidateIntegrationId,
        internalAccountId: selectedCandidateInternalId,
      })

      if (!res.success) {
        setCandidateError(res.error || "Failed to activate selected account")
        return
      }

      setIsCandidateModalOpen(false)
      setSuccessBanner(candidateProvider || "social")
      toast.add({
        title: "Social channel activated",
        description: candidateProvider || "Connected account",
        type: "success",
      })

      const params = new URLSearchParams(searchParams.toString())
      params.delete("oauth_select")
      params.delete("selectAccount")
      params.delete("integrationId")
      router.replace(`${pathname}?${params.toString()}`, { scroll: false })

      startTransition(() => {
        router.refresh()
      })
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : "Unexpected error activating selected account"
      setCandidateError(msg)
      toast.add({ title: "Activation failed", description: msg, type: "error" })
    } finally {
      setIsSelectingCandidate(false)
    }
  }

  const handleRefreshSingleToken = async (integrationId: string) => {
    setRefreshingTokenId(integrationId)
    try {
      const res = await refreshSettingsSocialTokenAction({ integrationId })
      if (res.success) {
        toast.add({ title: "OAuth token refreshed", type: "success" })
        startTransition(() => {
          router.refresh()
        })
      } else {
        const msg =
          res.error || "Token refresh failed. Please reconnect via OAuth."
        setErrorBanner(msg)
        toast.add({ title: "Token refresh failed", description: msg, type: "error" })
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error refreshing token"
      setErrorBanner(msg)
      toast.add({ title: "Token refresh failed", description: msg, type: "error" })
    } finally {
      setRefreshingTokenId(null)
    }
  }

  const handleSweepExpiringTokens = async () => {
    setIsSweepingTokens(true)
    try {
      const res = await refreshSettingsSocialTokenAction({ withinHours: 168 })
      if (res.success) {
        toast.add({ title: "Expiring tokens refreshed", type: "success" })
        startTransition(() => {
          router.refresh()
        })
      } else {
        const msg = res.error || "Proactive token sweep encountered an issue"
        setErrorBanner(msg)
        toast.add({ title: "Token sweep issue", description: msg, type: "error" })
      }
    } finally {
      setIsSweepingTokens(false)
    }
  }

  const handleOpenManualModal = (providerId: SocialProviderId) => {
    const provMeta = CORE_SOCIAL_PROVIDERS.find((p) => p.id === providerId)
    setManualProvider(providerId)
    setManualName(`Al Ramlah ${provMeta?.name || "Official"}`)
    setManualHandle("@alramlahtravels")
    setManualInternalAccountId("")
    setManualAccessToken("")
    setManualRefreshToken("")
    setManualExpiresInDays("60")
    setManualError(null)
    setIsManualModalOpen(true)
  }

  const handleSaveManualToken = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!manualAccessToken.trim()) {
      setManualError("Access token is required")
      return
    }
    if (!manualInternalAccountId.trim()) {
      setManualError("Internal Account / Page ID is required")
      return
    }

    setManualSubmitting(true)
    setManualError(null)

    try {
      const result = await saveSettingsManualSocialIntegrationAction({
        provider: manualProvider,
        name: manualName.trim() || `Al Ramlah ${manualProvider}`,
        handle: manualHandle.trim() || undefined,
        internalAccountId: manualInternalAccountId.trim(),
        accessToken: manualAccessToken.trim(),
        refreshToken: manualRefreshToken.trim() || undefined,
        tokenExpiresInDays: manualExpiresInDays
          ? parseInt(manualExpiresInDays, 10)
          : undefined,
      })

      if (!result.success) {
        const msg = result.error || "Failed to save integration token"
        setManualError(msg)
        toast.add({ title: "Save failed", description: msg, type: "error" })
        setManualSubmitting(false)
        return
      }

      setIsManualModalOpen(false)
      setSuccessBanner(manualProvider)
      toast.add({
        title: "Manual channel saved",
        description: manualProvider,
        type: "success",
      })
      startTransition(() => {
        router.refresh()
      })
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Unexpected error saving token"
      setManualError(msg)
      toast.add({ title: "Save failed", description: msg, type: "error" })
    } finally {
      setManualSubmitting(false)
    }
  }

  const requestDisconnect = (integrationId: string, label: string) => {
    setDisconnectTarget({ id: integrationId, name: label })
  }

  const confirmDisconnect = async () => {
    if (!disconnectTarget) return
    const target = disconnectTarget
    setDisconnectingId(target.id)
    try {
      const res = await disconnectSettingsSocialIntegrationAction({
        integrationId: target.id,
      })
      if (res.success) {
        setSocialIntegrations((prev) =>
          prev.map((item) =>
            item.id === target.id ? { ...item, isActive: false } : item
          )
        )
        setDisconnectTarget(null)
        toast.add({
          title: "Social channel disconnected",
          description: target.name,
          type: "info",
        })
        startTransition(() => {
          router.refresh()
        })
      } else {
        const msg = res.error || "Failed to disconnect integration"
        setErrorBanner(msg)
        toast.add({ title: "Disconnect failed", description: msg, type: "error" })
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Error disconnecting integration"
      setErrorBanner(msg)
      toast.add({ title: "Disconnect failed", description: msg, type: "error" })
    } finally {
      setDisconnectingId(null)
    }
  }

  // ------------------------------------------
  // Tab Counts for Multi-Tab Pill Bar
  // ------------------------------------------
  const activeSocialCount = socialIntegrations.filter((s) => s.isActive).length

  const tabCounts: Record<SettingsTabKey, string> = {
    connections: `${activeSocialCount}/5`,
    agency: "Active",
    health: configHealth
      ? `${configHealth.readyCount}/${configHealth.totalSubsystems}`
      : "10",
    staff: `${staffUsers.length}`,
    "audit-logs": `${auditLogs.length}`,
  }

  const activeMeta =
    TAB_CONFIG.find((t) => t.key === activeTab) || TAB_CONFIG[0]!

  return (
    <Tabs
      value={activeTab}
      onValueChange={(v) => handleTabChange(v as SettingsTabKey)}
      className="flex flex-col gap-6"
    >
      {/* Hub Header */}
      <div className="flex flex-col gap-2 border-b border-border/80 pb-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              Settings &amp; Access Control
            </h1>
            <p className="mt-1 max-w-3xl text-xs text-muted-foreground sm:text-sm">
              Manage Core 5 social publishing OAuth channels, agency branding &amp; banking parameters, 10-subsystem config readiness, audit trail, and staff RBAC.
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <Badge
                variant="outline"
                className="border-gold-border bg-accent/40 text-[11px] font-medium text-gold-text"
              >
                System Governance
              </Badge>
              <Badge
                variant="outline"
                className="border-primary/25 bg-primary/5 text-[11px] text-primary tabular-nums"
              >
                <span className="font-mono font-semibold">
                  {activeSocialCount}/5
                </span>{" "}
                Social Channels
              </Badge>
              {configHealth && (
                <Badge
                  variant="outline"
                  className="border-primary/25 bg-primary/5 text-[11px] text-primary tabular-nums"
                >
                  <span className="font-mono font-semibold">
                    {configHealth.readyCount}/{configHealth.totalSubsystems}
                  </span>{" "}
                  Health Ready
                </Badge>
              )}
              {isSuperAdmin && (
                <Badge
                  variant="outline"
                  className="border-primary/25 bg-primary/5 text-[11px] text-primary tabular-nums"
                >
                  <span className="font-mono font-semibold">
                    {staffUsers.length}
                  </span>{" "}
                  Staff
                </Badge>
              )}
            </div>
          </div>
        </div>

        {/* Official Base UI Tab Navigation */}
        <TabsList
          aria-label="Settings sections"
          className="mt-3 no-scrollbar flex h-auto w-full justify-start gap-1.5 overflow-x-auto rounded-xl border border-border/80 bg-muted/40 p-1.5"
        >
          {TAB_CONFIG.filter((t) => !t.superAdminOnly || isSuperAdmin).map(
            (tab) => {
              const Icon = tab.icon
              const isActive = activeTab === tab.key
              const badgeValue = tabCounts[tab.key]

              return (
                <TabsTrigger
                  key={tab.key}
                  value={tab.key}
                  className="flex h-auto flex-none shrink-0 cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold data-active:border data-active:border-gold-border data-active:bg-card data-active:text-primary data-active:shadow-xs"
                >
                  <Icon
                    className={cn(
                      "size-4 shrink-0 transition-colors motion-reduce:transition-none",
                      isActive ? "text-gold-text" : "text-muted-foreground"
                    )}
                    aria-hidden="true"
                  />
                  <span>{tab.label}</span>
                  <span
                    className={cn(
                      "ml-0.5 rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums",
                      isActive
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground"
                    )}
                  >
                    {badgeValue}
                  </span>
                </TabsTrigger>
              )
            }
          )}
        </TabsList>
      </div>

      {/* Tab Context Banner */}
      <div className="flex items-center justify-between rounded-lg border border-border/60 bg-card px-4 py-2.5 shadow-2xs">
        <div className="flex items-center gap-2 text-xs">
          <span className="font-semibold text-foreground">
            {activeMeta.label}:
          </span>
          <span className="hidden text-muted-foreground sm:inline">
            {activeMeta.description}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {activeTab === "connections" &&
            isSuperAdmin &&
            activeSocialCount > 0 && (
              <Button
                type="button"
                variant="outline"
                size="xs"
                disabled={isSweepingTokens}
                onClick={handleSweepExpiringTokens}
                className="h-6 cursor-pointer gap-1 border-gold-border text-[11px] font-semibold text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                {isSweepingTokens ? (
                  <Loader2
                    className="size-3 animate-spin motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                ) : (
                  <RefreshCw
                    className="size-3 text-gold-text"
                    aria-hidden="true"
                  />
                )}
                <span>Refresh Expiring Tokens</span>
              </Button>
            )}
          <Badge
            variant="outline"
            className="font-mono text-[11px] text-muted-foreground"
          >
            ?tab={activeTab}
          </Badge>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* TAB 1: Core 5 Social Publishing Accounts (Native OAuth)                   */}
      {/* ========================================================================= */}
      <TabsContent value="connections" className="mt-0">
      {activeTab === "connections" && (
        <div className="flex flex-col gap-6">
          {!isSuperAdmin && (
            <Alert className="border-status-info-border bg-status-info-bg p-3.5 text-xs text-status-info">
              <Shield className="size-4 text-status-info" aria-hidden="true" />
              <AlertDescription className="text-xs text-status-info">
                Read-only channel status view. Connecting, refreshing, or disconnecting Social OAuth accounts requires a Super Administrator session.
              </AlertDescription>
            </Alert>
          )}

          {successBanner && (
            <div className="flex items-center justify-between rounded-xl border border-status-success-border bg-status-success-bg p-4 text-foreground shadow-xs">
              <div className="flex items-center gap-3">
                <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-status-success/15 text-status-success">
                  <CheckCircle2 className="size-5" aria-hidden="true" />
                </div>
                <div>
                  <h4 className="text-sm font-semibold text-status-success">
                    Social Channel Connected Successfully
                  </h4>
                  <p className="text-xs text-foreground/85">
                    Your <strong className="capitalize">{successBanner}</strong>{" "}
                    account has been authenticated and linked for Core 5 campaign publishing.
                  </p>
                </div>
              </div>
              <Button
                variant="ghost"
                size="xs"
                onClick={handleDismissSuccessBanner}
                className="cursor-pointer text-status-success hover:bg-status-success/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                Dismiss
              </Button>
            </div>
          )}

          {errorBanner && (
            <div className="flex items-center justify-between rounded-xl border border-status-warning-border bg-status-warning-bg p-4 text-foreground shadow-xs">
              <div className="flex items-center gap-3">
                <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-status-warning/15 text-status-warning">
                  <AlertTriangle className="size-5" aria-hidden="true" />
                </div>
                <div>
                  <h4 className="text-sm font-semibold text-status-warning">
                    OAuth Authorization Notice
                  </h4>
                  <p className="text-xs text-foreground/85">
                    {decodeURIComponent(errorBanner)}
                  </p>
                </div>
              </div>
              <Button
                variant="ghost"
                size="xs"
                onClick={handleDismissErrorBanner}
                className="cursor-pointer text-status-warning hover:bg-status-warning/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                Dismiss
              </Button>
            </div>
          )}

          {/* Social Accounts Grid */}
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {CORE_SOCIAL_PROVIDERS.map((provider) => {
              const Icon = provider.icon
              const integration =
                socialIntegrations.find(
                  (item) => item.provider === provider.id && item.isActive
                ) ||
                socialIntegrations.find(
                  (item) =>
                    item.provider === provider.id &&
                    item.status === "PENDING_SELECTION"
                )

              const isPendingSelection =
                integration?.status === "PENDING_SELECTION"
              const isConnected = Boolean(integration?.isActive)

              const isComposio = Boolean(
                integration?.metadata &&
                  (integration.metadata as Record<string, unknown>)
                    .authSource === "composio"
              )

              const isExpired =
                integration?.status === "EXPIRED" ||
                Boolean(
                  nowMs > 0 &&
                    integration?.tokenExpiresAt &&
                    new Date(integration.tokenExpiresAt).getTime() < nowMs
                )

              const isExpiringSoon = Boolean(
                nowMs > 0 &&
                  integration?.tokenExpiresAt &&
                  !isExpired &&
                  new Date(integration.tokenExpiresAt).getTime() - nowMs <
                    7 * 24 * 60 * 60 * 1000
              )

              const isRefreshingThis = refreshingTokenId === integration?.id

              return (
                <Card
                  key={provider.id}
                  className={cn(
                    "flex flex-col justify-between border-border/80 transition-shadow hover:shadow-md motion-reduce:transition-none",
                    isPendingSelection
                      ? "border-status-warning-border bg-status-warning-bg/35"
                      : isConnected
                        ? "border-status-success-border bg-card"
                        : "bg-secondary/35"
                  )}
                >
                  <CardHeader className="pb-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div
                          className={cn(
                            "flex size-10 shrink-0 items-center justify-center rounded-xl border",
                            provider.badgeColor
                          )}
                        >
                          <Icon className="size-5" />
                        </div>
                        <div>
                          <CardTitle className="text-base font-bold">
                            {provider.name}
                          </CardTitle>
                          <p className="line-clamp-1 text-xs text-muted-foreground">
                            {provider.subtitle}
                          </p>
                        </div>
                      </div>

                      {isPendingSelection ? (
                        <Badge
                          variant="outline"
                          className="flex items-center gap-1 border-status-warning-border bg-status-warning-bg text-[11px] font-semibold text-status-warning"
                        >
                          <AlertTriangle
                            className="size-3"
                            aria-hidden="true"
                          />
                          <span>Pending Selection</span>
                        </Badge>
                      ) : isConnected ? (
                        <div className="flex flex-col items-end gap-1">
                          <Badge
                            variant="outline"
                            className={cn(
                              "flex items-center gap-1 text-[11px] font-semibold",
                              isExpired
                                ? "border-status-danger-border bg-status-danger-bg text-status-danger"
                                : "border-status-success-border bg-status-success-bg text-status-success"
                            )}
                          >
                            <CheckCircle2
                              className="size-3"
                              aria-hidden="true"
                            />
                            <span>{isExpired ? "Expired" : "Active"}</span>
                          </Badge>
                          <Badge
                            variant="outline"
                            className={cn(
                              "px-1.5 py-0 text-[10px] font-medium",
                              isComposio
                                ? "border-gold-border bg-accent/50 text-gold-text"
                                : "border-status-info-border bg-status-info-bg text-status-info"
                            )}
                          >
                            {isComposio
                              ? "Managed OAuth (Composio)"
                              : "Direct OAuth"}
                          </Badge>
                        </div>
                      ) : (
                        <Badge
                          variant="outline"
                          className="border-border text-[11px] font-medium text-muted-foreground"
                        >
                          Disconnected
                        </Badge>
                      )}
                    </div>
                  </CardHeader>

                  <CardContent className="flex flex-1 flex-col justify-center text-xs text-muted-foreground">
                    {isPendingSelection && integration ? (
                      <div className="flex flex-col gap-2 rounded-lg bg-status-warning-bg p-3 text-foreground">
                        <p className="text-xs font-bold text-status-warning">
                          Multiple Accounts / Pages Discovered
                        </p>
                        <p className="text-[11px] text-foreground/85">
                          Your OAuth authorization returned multiple eligible {provider.name} accounts. Choose which Page, Profile, or Location to bind.
                        </p>
                        {isSuperAdmin && (
                          <Button
                            type="button"
                            size="xs"
                            onClick={() =>
                              handleOpenCandidateSelector(
                                provider.id,
                                integration.id
                              )
                            }
                            className="mt-1 w-full cursor-pointer bg-primary text-xs font-bold text-primary-foreground hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                          >
                            Select Account / Page to Activate
                          </Button>
                        )}
                      </div>
                    ) : isConnected && integration ? (
                      <div className="flex flex-col gap-2 rounded-lg bg-secondary/60 p-3">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-foreground">
                            {integration.name}
                          </span>
                          {integration.handle && (
                            <span className="font-mono text-[11px] font-medium text-primary">
                              @{integration.handle.replace(/^@/, "")}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-col gap-1 border-t border-border/50 pt-2 text-[11px] text-muted-foreground">
                          <div className="flex justify-between">
                            <span>Account ID:</span>
                            <span className="font-mono text-foreground">
                              {integration.internalAccountId}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span>Integration Status:</span>
                            <span className="font-mono font-semibold text-foreground">
                              {integration.status || "ACTIVE"}
                            </span>
                          </div>
                          {integration.tokenExpiresAt && (
                            <div className="flex justify-between">
                              <span>Token Expiry:</span>
                              <span
                                className={cn(
                                  "font-medium tabular-nums",
                                  isExpired
                                    ? "text-status-danger"
                                    : isExpiringSoon
                                      ? "text-status-warning"
                                      : "text-status-success"
                                )}
                              >
                                {isExpired
                                  ? "Expired (Refresh Needed)"
                                  : `Expires ${new Date(
                                      integration.tokenExpiresAt
                                    ).toLocaleDateString()}`}
                              </span>
                            </div>
                          )}
                          {integration.lastSyncedAt && (
                            <div className="flex justify-between">
                              <span>Last Verified:</span>
                              <span className="tabular-nums">
                                {new Date(
                                  integration.lastSyncedAt
                                ).toLocaleDateString()}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-muted-foreground italic">
                        No active connection. Link via official OAuth authorization or paste a long-lived system token to enable campaign publishing.
                      </p>
                    )}
                  </CardContent>

                  {isSuperAdmin && (
                    <CardFooter className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
                      {isConnected && integration ? (
                        <>
                          <div className="flex items-center gap-1.5">
                            <Button
                              variant="outline"
                              size="xs"
                              disabled={isRefreshingThis}
                              onClick={() =>
                                handleRefreshSingleToken(integration.id)
                              }
                              className="cursor-pointer gap-1 text-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                              title="Refresh OAuth Token"
                            >
                              <RefreshCw
                                className={cn(
                                  "size-3 text-gold-text motion-reduce:animate-none",
                                  isRefreshingThis && "animate-spin"
                                )}
                                aria-hidden="true"
                              />
                              <span>Refresh Token</span>
                            </Button>
                            <Button
                              variant="outline"
                              size="xs"
                              onClick={() => handleOpenManualModal(provider.id)}
                              className="cursor-pointer text-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                            >
                              Update
                            </Button>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Button
                              variant="outline"
                              size="xs"
                              className="cursor-pointer text-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                              render={<a href={provider.oauthUrl} />}
                              nativeButton={false}
                            >
                              Reconnect
                            </Button>
                            <Button
                              variant="destructive"
                              size="xs"
                              disabled={disconnectingId === integration.id}
                              onClick={() =>
                                requestDisconnect(
                                  integration.id,
                                  integration.name || provider.name
                                )
                              }
                              className="cursor-pointer text-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                            >
                              {disconnectingId === integration.id ? (
                                <Loader2
                                  className="size-3 animate-spin motion-reduce:animate-none"
                                  aria-hidden="true"
                                />
                              ) : (
                                "Disconnect"
                              )}
                            </Button>
                          </div>
                        </>
                      ) : (
                        <>
                          <Button
                            variant="outline"
                            size="xs"
                            onClick={() => handleOpenManualModal(provider.id)}
                            className="cursor-pointer text-xs text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                          >
                            Manual Token
                          </Button>
                          <Button
                            size="xs"
                            className="cursor-pointer bg-primary text-xs font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                            render={<a href={provider.oauthUrl} />}
                            nativeButton={false}
                          >
                            Connect via OAuth
                          </Button>
                        </>
                      )}
                    </CardFooter>
                  )}
                </Card>
              )
            })}
          </div>

          {/* Multi-Page / Account / Location OAuth Candidate Selector Modal */}
          <Dialog
            open={isCandidateModalOpen}
            onOpenChange={setIsCandidateModalOpen}
          >
            <DialogContent className="sm:max-w-lg">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-base font-bold">
                  <Sparkles
                    className="size-4 text-gold-text"
                    aria-hidden="true"
                  />
                  <span>
                    Select Official{" "}
                    {candidateProvider
                      ? candidateProvider.toUpperCase()
                      : "Social"}{" "}
                    Account / Page
                  </span>
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  Multiple eligible pages, business accounts, or locations were discovered under your OAuth credentials. Choose which account Al Ramlah Travels should publish to.
                </DialogDescription>
              </DialogHeader>

              <form
                onSubmit={handleConfirmCandidateSelection}
                className="flex flex-col gap-4 py-2"
              >
                {candidateError && (
                  <Alert
                    variant="destructive"
                    className="border-status-danger-border bg-status-danger-bg text-status-danger"
                  >
                    <AlertDescription className="text-xs text-status-danger">
                      {candidateError}
                    </AlertDescription>
                  </Alert>
                )}

                {isLoadingCandidates ? (
                  <div className="flex items-center justify-center gap-2 py-8 text-xs text-muted-foreground">
                    <Loader2
                      className="size-4 animate-spin text-gold-text motion-reduce:animate-none"
                      aria-hidden="true"
                    />
                    <span>Loading discovered OAuth accounts…</span>
                  </div>
                ) : pendingCandidates.length === 0 ? (
                  <Empty className="bg-secondary/60 p-6">
                    <EmptyHeader>
                      <EmptyDescription className="text-xs">
                        No pending candidate accounts found. Close this dialog and click &ldquo;Connect via OAuth&rdquo; to re-authorize.
                      </EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                ) : (
                  <RadioGroup
                    value={selectedCandidateInternalId}
                    onValueChange={(v) => setSelectedCandidateInternalId(v)}
                    className="flex max-h-72 flex-col gap-2 overflow-y-auto pr-1"
                  >
                    {pendingCandidates.map((cand) => {
                      const isSelected =
                        selectedCandidateInternalId === cand.internalAccountId
                      const candId = `social-cand-${cand.internalAccountId}`
                      return (
                        <Label
                          key={cand.internalAccountId}
                          htmlFor={candId}
                          className={cn(
                            "flex cursor-pointer items-center justify-between gap-3 rounded-xl border p-3 text-xs transition-colors motion-reduce:transition-none",
                            isSelected
                              ? "border-primary bg-primary/5 ring-1 ring-primary"
                              : "border-border bg-card hover:border-gold-border"
                          )}
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <RadioGroupItem
                              id={candId}
                              value={cand.internalAccountId}
                            />
                            <div className="min-w-0">
                              <p className="truncate font-bold text-foreground">
                                {cand.name}
                              </p>
                              <p className="truncate text-[11px] text-muted-foreground">
                                {cand.handle ? (
                                  <>
                                    <span className="font-mono">
                                      @{cand.handle.replace(/^@/, "")}
                                    </span>{" "}
                                    |{" "}
                                  </>
                                ) : null}
                                ID:{" "}
                                <span className="font-mono">
                                  {cand.internalAccountId}
                                </span>
                              </p>
                            </div>
                          </div>
                          <Badge
                            variant="outline"
                            className="shrink-0 text-[11px] font-medium capitalize"
                          >
                            {cand.provider}
                          </Badge>
                        </Label>
                      )
                    })}
                  </RadioGroup>
                )}

                <DialogFooter className="pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setIsCandidateModalOpen(false)}
                    disabled={isSelectingCandidate}
                    className="cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-80 disabled:opacity-50"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={
                      isSelectingCandidate ||
                      isLoadingCandidates ||
                      pendingCandidates.length === 0
                    }
                    className="cursor-pointer bg-primary font-bold text-primary-foreground hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-80 disabled:opacity-50"
                  >
                    {isSelectingCandidate ? (
                      <>
                        <Loader2
                          className="size-3.5 animate-spin text-gold motion-reduce:animate-none"
                          data-icon="inline-start"
                          aria-hidden="true"
                        />
                        Activating Account…
                      </>
                    ) : (
                      "Activate Selected Account"
                    )}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>

          {/* Paste Manual/System Token Modal Dialog */}
          <Dialog open={isManualModalOpen} onOpenChange={setIsManualModalOpen}>
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-base font-bold">
                  <Key className="size-4 text-gold-text" aria-hidden="true" />
                  Paste Manual Access Token
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  Connect without OAuth by providing a long-lived Page Token, System User Token, or API Key.
                </DialogDescription>
              </DialogHeader>

              <form
                onSubmit={handleSaveManualToken}
                className="flex flex-col gap-4 py-2"
              >
                {manualError && (
                  <Alert
                    variant="destructive"
                    className="border-status-danger-border bg-status-danger-bg text-status-danger"
                  >
                    <AlertDescription className="text-xs text-status-danger">
                      {manualError}
                    </AlertDescription>
                  </Alert>
                )}

                <div className="flex flex-col gap-1.5">
                  <Label
                    htmlFor="manual-provider"
                    className="text-xs font-semibold"
                  >
                    Target Social Channel
                  </Label>
                  <NativeSelect
                    id="manual-provider"
                    value={manualProvider}
                    onChange={(e) =>
                      setManualProvider(e.target.value as SocialProviderId)
                    }
                    className="w-full [&_select]:h-8 [&_select]:bg-background [&_select]:text-xs"
                  >
                    {CORE_SOCIAL_PROVIDERS.map((p) => (
                      <NativeSelectOption key={p.id} value={p.id}>
                        {p.name}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <Label
                      htmlFor="manual-name"
                      className="text-xs font-semibold"
                    >
                      Account Label *
                    </Label>
                    <Input
                      id="manual-name"
                      value={manualName}
                      onChange={(e) => setManualName(e.target.value)}
                      placeholder="e.g. Al Ramlah Official"
                      className="h-8 text-xs"
                      required
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <Label
                      htmlFor="manual-handle"
                      className="text-xs font-semibold"
                    >
                      Username / Handle
                    </Label>
                    <Input
                      id="manual-handle"
                      value={manualHandle}
                      onChange={(e) => setManualHandle(e.target.value)}
                      placeholder="@alramlahtravels"
                      className="h-8 text-xs"
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label
                    htmlFor="manual-internal-id"
                    className="text-xs font-semibold"
                  >
                    Internal Account / Page ID *
                  </Label>
                  <Input
                    id="manual-internal-id"
                    value={manualInternalAccountId}
                    onChange={(e) => setManualInternalAccountId(e.target.value)}
                    placeholder="e.g. 10293847561829"
                    className="h-8 font-mono text-xs"
                    required
                  />
                  <p className="text-[11px] text-muted-foreground">
                    Facebook Page ID, Instagram Business ID, or YouTube Channel ID.
                  </p>
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label
                    htmlFor="manual-access-token"
                    className="text-xs font-semibold"
                  >
                    Long-Lived Access Token *
                  </Label>
                  <Textarea
                    id="manual-access-token"
                    value={manualAccessToken}
                    onChange={(e) => setManualAccessToken(e.target.value)}
                    placeholder="Paste permanent Meta System User token or API secret token…"
                    rows={3}
                    className="resize-none font-mono text-xs"
                    required
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <Label
                      htmlFor="manual-refresh-token"
                      className="text-xs font-semibold"
                    >
                      Refresh Token (Optional)
                    </Label>
                    <Input
                      id="manual-refresh-token"
                      value={manualRefreshToken}
                      onChange={(e) => setManualRefreshToken(e.target.value)}
                      placeholder="Optional refresh token"
                      className="h-8 font-mono text-xs"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <Label
                      htmlFor="manual-expiry"
                      className="text-xs font-semibold"
                    >
                      Token Validity (Days)
                    </Label>
                    <Input
                      id="manual-expiry"
                      type="number"
                      value={manualExpiresInDays}
                      onChange={(e) => setManualExpiresInDays(e.target.value)}
                      placeholder="60"
                      className="h-8 text-xs tabular-nums"
                    />
                  </div>
                </div>

                <DialogFooter className="pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setIsManualModalOpen(false)}
                    disabled={manualSubmitting}
                    className="cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={manualSubmitting}
                    className="cursor-pointer bg-primary text-primary-foreground hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  >
                    {manualSubmitting ? (
                      <>
                        <Loader2
                          className="size-3.5 animate-spin motion-reduce:animate-none"
                          data-icon="inline-start"
                          aria-hidden="true"
                        />
                        Saving Token…
                      </>
                    ) : (
                      "Save & Activate Channel"
                    )}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      )}
      </TabsContent>

      {/* ========================================================================= */}
      {/* TAB 2: Agency Parameters & Defaults                                       */}
      {/* ========================================================================= */}
      <TabsContent value="agency" className="mt-0">
      {activeTab === "agency" && (
        <div className="min-h-[500px]">
          <SettingsClient
            initialSettings={agencySettings}
            isSuperAdmin={isSuperAdmin}
          />
        </div>
      )}
      </TabsContent>

      {/* ========================================================================= */}
      {/* TAB 3: Zero-Secret System Configuration Health (`?tab=health`)            */}
      {/* ========================================================================= */}
      <TabsContent value="health" className="mt-0">
      {activeTab === "health" && configHealth && (
        <div className="min-h-[500px]">
          <ConfigHealthPanel initialSnapshot={configHealth} />
        </div>
      )}
      </TabsContent>

      {/* ========================================================================= */}
      {/* TAB 4: Staff Accounts & RBAC (Super Admin Only)                           */}
      {/* ========================================================================= */}
      {isSuperAdmin && (
        <TabsContent value="staff" className="mt-0">
          {activeTab === "staff" && (
            <div className="min-h-[500px]">
              <UsersClient
                initialUsers={staffUsers}
                currentUserId={currentUserId}
                currentUserRole={currentUserRole}
              />
            </div>
          )}
        </TabsContent>
      )}
      {!isSuperAdmin && activeTab === "staff" && (
        <TabsContent value="staff" className="mt-0">
          <Empty className="border-status-danger-border bg-status-danger-bg/40 p-8">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <ShieldAlert className="size-6 text-status-danger" aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>Access Restricted to Super Administrators</EmptyTitle>
              <EmptyDescription className="text-xs">
                Managing staff accounts, role-based access control, and password resets requires <code>super_admin</code> privileges.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        </TabsContent>
      )}

      {/* ========================================================================= */}
      {/* TAB 5: Immutable Audit Logs (Super Admin Only)                            */}
      {/* ========================================================================= */}
      {isSuperAdmin && (
        <TabsContent value="audit-logs" className="mt-0">
          {activeTab === "audit-logs" && (
            <div className="min-h-[500px]">
              <AuditLogsClient logs={auditLogs} />
            </div>
          )}
        </TabsContent>
      )}
      {!isSuperAdmin && activeTab === "audit-logs" && (
        <TabsContent value="audit-logs" className="mt-0">
          <Empty className="border-status-danger-border bg-status-danger-bg/40 p-8">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <ShieldAlert className="size-6 text-status-danger" aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>Access Restricted to Super Administrators</EmptyTitle>
              <EmptyDescription className="text-xs">
                Viewing the security &amp; financial audit trail requires <code>super_admin</code> privileges.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        </TabsContent>
      )}

      <AlertDialog
        open={Boolean(disconnectTarget)}
        onOpenChange={(open) => {
          if (!open && !disconnectingId) setDisconnectTarget(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogMedia className="bg-status-danger-bg text-status-danger">
              <Trash2 className="size-5" aria-hidden="true" />
            </AlertDialogMedia>
            <AlertDialogTitle>Disconnect social channel?</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to disconnect{" "}
              <span className="font-semibold text-foreground">
                &ldquo;{disconnectTarget?.name}&rdquo;
              </span>
              ? Scheduled posts targeting this account may fail until reconnected.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={Boolean(disconnectingId)}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={Boolean(disconnectingId)}
              onClick={confirmDisconnect}
            >
              {disconnectingId ? "Disconnecting…" : "Disconnect"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Tabs>
  )
}
