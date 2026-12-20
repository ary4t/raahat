import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { cloud, type PublicDiscoverySnapshot } from '../cloud.ts'
import {
  PRESET_ORIGINS,
  buildProblemsRequiringAttention,
  computeDemandAccounting,
  computeOriginDistance,
  resolveManualOrigin,
  validateShiftCarryForwardConsistency,
  type CoordinatorAllocationPlan,
  type DestinationAvailabilityResult,
  type OriginSelection,
  type UnverifiedPhoneReportItem,
} from '@raahat/workflow'
import {
  createAwsPlatformService,
  type AllocationLegInput,
  type ExplainSupplyMatchingPayload,
  type LiveContributionDTO,
  type LiveRequirementDTO,
} from '../services/aws-platform.ts'
import { computeRemainingOpen } from './platform-invariants.ts'
import {
  COMMITMENT_TTL_MS,
  STORAGE_KEY,
  generateOtp,
  loadPlatformState,
  makeNotice,
  mapDtoToPlatformNotification,
  mapLiveDtoToPlatformRequirement,
  nowLabel,
  seedPlatformState,
} from './platform-seed.ts'
import {
  loadDatedPublicNeedsCache,
  loadPrivateNotificationsCache,
  mergeDeduplicatedNotifications,
  saveDatedPublicNeedsCache,
  savePrivateNotificationsCache,
  type DatedPublicNeedsCache,
} from './workspace-storage.ts'
import { useAuth } from './auth.tsx'
import {
  NEARBY_COLLECTION_CENTRES,
  SHELTER_SUMMARIES,
  type NeedCategory,
  type NeedUrgency,
} from './public-data.ts'
import type {
  LiveRequirementsState,
  PlatformCommitment,
  PlatformContextValue,
  PlatformDataMode,
  PlatformDelivery,
  PlatformHistoryRecord,
  PlatformIssue,
  PlatformNotification,
  PlatformRequirement,
  PlatformState,
} from '../types/platform.ts'

export * from '../types/platform.ts'

export const remainingOpenForRequirement = computeRemainingOpen

const PlatformContext = createContext<PlatformContextValue | null>(null)

export function PlatformProvider({ children }: { children: ReactNode }) {
  const { status: authStatus, user: authUser } = useAuth()
  const activeUserId = authStatus === 'authenticated' && authUser?.userId ? authUser.userId : null
  const activeUserIdRef = useRef<string | null>(activeUserId)
  activeUserIdRef.current = activeUserId

  const cloudConfigured = Boolean(cloud)
  const [state, setState] = useState<PlatformState>(() => loadPlatformState())
  const [userNotifications, setUserNotifications] = useState<PlatformNotification[]>(() =>
    activeUserId ? loadPrivateNotificationsCache<PlatformNotification>(activeUserId) : [],
  )
  const [notificationsSyncStatus, setNotificationsSyncStatus] = useState<'idle' | 'loading' | 'ready' | 'offline'>('idle')
  const [dataMode, setDataMode] = useState<PlatformDataMode>(() => (cloud ? 'live' : 'practice'))
  const [simulateOutage, setSimulateOutageState] = useState(false)
  const outageRef = useRef(false)
  const awsService = useMemo(
    () => createAwsPlatformService(() => cloud, { isOutageSimulated: () => outageRef.current }),
    [],
  )
  const [liveRequirementsState, setLiveRequirementsState] = useState<LiveRequirementsState>(() => ({
    status: cloud ? 'loading' : 'idle',
    items: [],
    error: '',
  }))
  const [datedCachedPublicNeeds, setDatedCachedPublicNeeds] = useState<DatedPublicNeedsCache<PlatformRequirement> | null>(
    () => loadDatedPublicNeedsCache<PlatformRequirement>(),
  )
  const [myLiveContributions, setMyLiveContributions] = useState<LiveContributionDTO[]>([])
  const [cloudDiscovery, setCloudDiscovery] = useState<PublicDiscoverySnapshot | null>(null)
  const [origin, setOrigin] = useState<OriginSelection | null>(null)
  const [originLookupError, setOriginLookupError] = useState('')
  const [originLoadingGps, setOriginLoadingGps] = useState(false)

  const applyManualOrigin = useCallback((rawQuery: string): boolean => {
    const trimmed = rawQuery.trim()
    if (!trimmed) {
      setOrigin(null)
      setOriginLookupError('')
      return true
    }
    const resolved = resolveManualOrigin(trimmed)
    if (!resolved) {
      setOrigin(null)
      setOriginLookupError(
        `Could not locate "${trimmed}" in known cities or PIN codes — distances stay hidden instead of guessing.`,
      )
      return false
    }
    setOrigin(resolved)
    setOriginLookupError('')
    return true
  }, [])

  const selectPresetOrigin = useCallback((id: string) => {
    const preset = PRESET_ORIGINS.find(entry => entry.id === id) ?? null
    setOrigin(preset)
    setOriginLookupError('')
  }, [])

  const clearOrigin = useCallback(() => {
    setOrigin(null)
    setOriginLookupError('')
  }, [])

  const requestGpsOrigin = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setOriginLookupError(
        'Browser location is unavailable here — enter a city, neighbourhood, or PIN code instead.',
      )
      return
    }
    setOriginLoadingGps(true)
    setOriginLookupError('')
    await new Promise<void>(resolve => {
      navigator.geolocation.getCurrentPosition(
        position => {
          setOrigin({
            id: 'origin-gps-session',
            label: `Current location (${position.coords.latitude.toFixed(2)}, ${position.coords.longitude.toFixed(2)})`,
            regionLabel: 'GPS session',
            coords: { lat: position.coords.latitude, lng: position.coords.longitude },
            source: 'gps',
          })
          setOriginLookupError('')
          setOriginLoadingGps(false)
          resolve()
        },
        () => {
          setOriginLookupError(
            'Location permission was denied — type a city, neighbourhood, or PIN code (such as Hamirpur or Delhi) instead.',
          )
          setOriginLoadingGps(false)
          resolve()
        },
        { timeout: 8000, maximumAge: 60000 },
      )
    })
  }, [])

  const refreshLiveRequirements = useCallback(async () => {
    if (!cloudConfigured) {
      setLiveRequirementsState({
        status: 'unavailable',
        items: [],
        error: 'AWS Amplify configuration is not connected in this environment.',
      })
      return
    }
    setLiveRequirementsState(prev => ({ ...prev, status: 'loading', error: '' }))
    const res = await awsService.listApprovedRequirements()
    if (res.ok) {
      const mapped = res.data.map(mapLiveDtoToPlatformRequirement)
      setLiveRequirementsState({
        status: 'ready',
        items: mapped,
        error: '',
      })
      const cachedAtIso = new Date().toISOString()
      saveDatedPublicNeedsCache(mapped, cachedAtIso)
      setDatedCachedPublicNeeds({ cachedAtIso, items: mapped })
      return
    }
    // Critical M17 rule: NEVER replace a failed live response with sample/practice records.
    setLiveRequirementsState({
      status: 'unavailable',
      items: [],
      error: res.message,
    })
  }, [cloudConfigured, awsService])

  const setSimulateOutage = useCallback(
    (enabled: boolean) => {
      outageRef.current = enabled
      setSimulateOutageState(enabled)
      if (dataMode === 'live') {
        void refreshLiveRequirements()
      }
    },
    [dataMode, refreshLiveRequirements],
  )

  const publishLiveRequirement: PlatformContextValue['publishLiveRequirement'] = useCallback(
    async payload => {
      const res = await awsService.publishApprovedRequirement(payload)
      if (!res.ok) return res
      const mapped = mapLiveDtoToPlatformRequirement(res.data)
      setLiveRequirementsState(prev => {
        const deduped = prev.items.filter(item => item.id !== mapped.id)
        return { status: 'ready', items: [mapped, ...deduped], error: '' }
      })
      return { ok: true, data: mapped, message: res.message }
    },
    [awsService],
  )

  const upsertLiveRequirement = useCallback((dto: LiveRequirementDTO): PlatformRequirement => {
    const mapped = mapLiveDtoToPlatformRequirement(dto)
    setLiveRequirementsState(prev => {
      const exists = prev.items.some(item => item.id === mapped.id)
      const nextItems = exists
        ? prev.items.map(item => (item.id === mapped.id ? mapped : item))
        : [mapped, ...prev.items]
      return { status: 'ready', items: nextItems, error: '' }
    })
    return mapped
  }, [])

  const refreshMyLiveContributions = useCallback(async () => {
    if (!cloudConfigured) {
      setMyLiveContributions([])
      return
    }
    const res = await awsService.listMyContributions()
    if (res.ok) {
      setMyLiveContributions(res.data)
    }
  }, [cloudConfigured, awsService])

  const submitLiveContribution: PlatformContextValue['submitLiveContribution'] = useCallback(
    async payload => {
      const res = await awsService.submitLiveContribution(payload)
      if (!res.ok) {
        if (res.kind === 'conflict') {
          void refreshLiveRequirements()
        }
        return res
      }
      const mappedReq = upsertLiveRequirement(res.data.requirement)
      setMyLiveContributions(prev => [
        res.data.contribution,
        ...prev.filter(item => item.id !== res.data.contribution.id),
      ])
      return {
        ok: true,
        data: { contribution: res.data.contribution, requirement: mappedReq },
        message: res.message,
      }
    },
    [awsService, refreshLiveRequirements, upsertLiveRequirement],
  )

  const listIncomingLiveContributions = useCallback(
    (destinationId: string) => awsService.listIncomingContributions(destinationId),
    [awsService],
  )

  const recordLiveContributionIntake: PlatformContextValue['recordLiveContributionIntake'] = useCallback(
    async payload => {
      const res = await awsService.recordContributionIntake(payload)
      if (!res.ok) return res
      const mappedReq = upsertLiveRequirement(res.data.requirement)
      return {
        ok: true,
        data: {
          batch: res.data.batch,
          requirement: mappedReq,
          contribution: res.data.contribution,
        },
        message: res.message,
      }
    },
    [awsService, upsertLiveRequirement],
  )

  const listLiveOrgBatches = useCallback(
    (orgId: string) => awsService.listOrgInventoryBatches(orgId),
    [awsService],
  )

  const deliverLiveBatch: PlatformContextValue['deliverLiveBatch'] = useCallback(
    async payload => {
      const res = await awsService.deliverAllocatedBatch(payload)
      if (!res.ok) return res
      const mappedReq = upsertLiveRequirement(res.data.requirement)
      return {
        ok: true,
        data: {
          batch: res.data.batch,
          requirement: mappedReq,
          contribution: res.data.contribution,
        },
        message: res.message,
      }
    },
    [awsService, upsertLiveRequirement],
  )

  const getLiveSlotAvailability = useCallback(
    (destinationId: string, dayCount = 4) => awsService.getSlotAvailability(destinationId, dayCount),
    [awsService],
  )

  const updateLiveContribution: PlatformContextValue['updateLiveContribution'] = useCallback(
    async payload => {
      const res = await awsService.updateLiveContribution(payload)
      if (!res.ok) return res
      const mappedReq = res.data.requirement ? upsertLiveRequirement(res.data.requirement) : null
      setMyLiveContributions(prev =>
        prev.map(item => (item.id === res.data.contribution.id ? res.data.contribution : item)),
      )
      return {
        ok: true,
        data: { contribution: res.data.contribution, requirement: mappedReq },
        message: res.message,
      }
    },
    [awsService, upsertLiveRequirement],
  )

  const assignLiveHubStock: PlatformContextValue['assignLiveHubStock'] = useCallback(
    async payload => {
      const res = await awsService.assignHubStockToRequirement(payload)
      if (!res.ok) {
        if (res.kind === 'conflict') void refreshLiveRequirements()
        return res
      }
      const mappedReq = upsertLiveRequirement(res.data.requirement)
      return { ok: true, data: { batch: res.data.batch, requirement: mappedReq }, message: res.message }
    },
    [awsService, refreshLiveRequirements, upsertLiveRequirement],
  )

  const resolveLiveBatchDispute: PlatformContextValue['resolveLiveBatchDispute'] = useCallback(
    async payload => {
      const res = await awsService.resolveBatchDispute(payload)
      if (!res.ok) {
        if (res.kind === 'conflict') void refreshLiveRequirements()
        return res
      }
      const mappedReq = upsertLiveRequirement(res.data.requirement)
      if (res.data.contribution) {
        setMyLiveContributions(prev =>
          prev.map(item => (item.id === res.data.contribution!.id ? res.data.contribution! : item)),
        )
      }
      return {
        ok: true,
        data: { batch: res.data.batch, requirement: mappedReq, contribution: res.data.contribution },
        message: res.message,
      }
    },
    [awsService, refreshLiveRequirements, upsertLiveRequirement],
  )

  const reviseLiveRequirementDemand: PlatformContextValue['reviseLiveRequirementDemand'] = useCallback(
    async payload => {
      const res = await awsService.reviseRequirementDemand(payload)
      if (!res.ok) {
        if (res.kind === 'conflict') void refreshLiveRequirements()
        return res
      }
      const mappedReq = upsertLiveRequirement(res.data)
      return { ok: true, data: mappedReq, message: res.message }
    },
    [awsService, refreshLiveRequirements, upsertLiveRequirement],
  )

  const rerouteLiveBatch: PlatformContextValue['rerouteLiveBatch'] = useCallback(
    async payload => {
      const res = await awsService.rerouteBatchToRequirement(payload)
      if (!res.ok) {
        if (res.kind === 'conflict') void refreshLiveRequirements()
        return res
      }
      const mappedReq = upsertLiveRequirement(res.data.requirement)
      void refreshLiveRequirements()
      return { ok: true, data: { batch: res.data.batch, requirement: mappedReq }, message: res.message }
    },
    [awsService, refreshLiveRequirements, upsertLiveRequirement],
  )

  const listLiveShelterRequirements: PlatformContextValue['listLiveShelterRequirements'] = useCallback(
    async shelterId => {
      const res = await awsService.listShelterRequirements(shelterId)
      if (!res.ok) return res
      const mapped = res.data.map(mapLiveDtoToPlatformRequirement)
      setLiveRequirementsState(prev => {
        const byId = new Map(prev.items.map(item => [item.id, item]))
        for (const item of mapped) byId.set(item.id, item)
        return {
          status: prev.status === 'idle' ? 'ready' : prev.status,
          items: Array.from(byId.values()),
          error: prev.error,
        }
      })
      return { ok: true, data: mapped, message: res.message }
    },
    [awsService],
  )

  const recordLiveExternalDonation: PlatformContextValue['recordLiveExternalDonation'] = useCallback(
    async payload => {
      const res = await awsService.recordExternalDonation(payload)
      if (!res.ok) {
        if (res.kind === 'conflict') void refreshLiveRequirements()
        return res
      }
      const mappedReq = upsertLiveRequirement(res.data.requirement)
      return { ok: true, data: { donation: res.data.donation, requirement: mappedReq }, message: res.message }
    },
    [awsService, refreshLiveRequirements, upsertLiveRequirement],
  )

  const listLiveExternalDonations = useCallback(
    (shelterId: string) => awsService.listShelterExternalDonations(shelterId),
    [awsService],
  )

  const issueLiveHandoverCredential: PlatformContextValue['issueLiveHandoverCredential'] = useCallback(
    payload => awsService.issueHandoverCredential(payload),
    [awsService],
  )

  const inspectLiveHandoverCredential: PlatformContextValue['inspectLiveHandoverCredential'] = useCallback(
    (code, expectedRecipientId) => awsService.inspectHandoverCredential(code, expectedRecipientId),
    [awsService],
  )

  const commitLiveVerifiedHandover: PlatformContextValue['commitLiveVerifiedHandover'] = useCallback(
    async payload => {
      const res = await awsService.commitVerifiedHandover(payload)
      if (!res.ok) {
        if (res.kind === 'conflict') void refreshLiveRequirements()
        return res
      }
      const mappedReq = upsertLiveRequirement(res.data.requirement)
      if (res.data.contribution) {
        setMyLiveContributions(prev =>
          prev.map(item => (item.id === res.data.contribution!.id ? res.data.contribution! : item)),
        )
      }
      return {
        ok: true,
        data: {
          batch: res.data.batch,
          requirement: mappedReq,
          contribution: res.data.contribution,
          audit: res.data.audit,
        },
        message: res.message,
      }
    },
    [awsService, refreshLiveRequirements, upsertLiveRequirement],
  )

  const getLiveContributionTracking: PlatformContextValue['getLiveContributionTracking'] = useCallback(
    async contributionId => {
      const res = await awsService.getContributionTracking(contributionId)
      if (!res.ok) return res
      const mappedReq = res.data.requirement ? upsertLiveRequirement(res.data.requirement) : null
      return {
        ok: true,
        data: { contribution: res.data.contribution, requirement: mappedReq },
        message: res.message,
      }
    },
    [awsService, upsertLiveRequirement],
  )

  const explainLiveSupplyMatching = useCallback(
    (payload: ExplainSupplyMatchingPayload) => awsService.explainSupplyMatching(payload),
    [awsService],
  )

  const commitLiveExplainableAllocation: PlatformContextValue['commitLiveExplainableAllocation'] = useCallback(
    async payload => {
      const res = await awsService.commitExplainableAllocation(payload)
      if (!res.ok) {
        if (res.kind === 'conflict') void refreshLiveRequirements()
        return res
      }
      const mapped = res.data.requirements.map(upsertLiveRequirement)
      return { ok: true, data: { batches: res.data.batches, requirements: mapped }, message: res.message }
    },
    [awsService, refreshLiveRequirements, upsertLiveRequirement],
  )

  const previewLiveMidRouteReplan = useCallback(
    (input: {
      batchId: string
      condition?: 'new_sealed' | 'gently_used_clean'
      itemSize?: string
      transportMode?: 'vehicle' | 'foot_only'
    }) => awsService.previewMidRouteReplan(input),
    [awsService],
  )

  const commitLiveMidRouteReplan: PlatformContextValue['commitLiveMidRouteReplan'] = useCallback(
    async payload => {
      const res = await awsService.commitMidRouteReplan(payload)
      if (!res.ok) {
        if (res.kind === 'conflict') void refreshLiveRequirements()
        return res
      }
      const mapped = res.data.requirements.map(upsertLiveRequirement)
      if (res.data.contribution) {
        setMyLiveContributions(prev =>
          prev.map(item => (item.id === res.data.contribution!.id ? res.data.contribution! : item)),
        )
      }
      return {
        ok: true,
        data: { batches: res.data.batches, requirements: mapped, contribution: res.data.contribution },
        message: res.message,
      }
    },
    [awsService, refreshLiveRequirements, upsertLiveRequirement],
  )

  const getLiveOpsReliabilitySummary = useCallback(
    (orgId?: string) => awsService.getOpsReliabilitySummary(orgId),
    [awsService],
  )

  const commitState = useCallback((updater: (prev: PlatformState) => PlatformState) => {
    setState(prev => {
      const next = updater(prev)
      if (next.notifications.length > 0 && activeUserIdRef.current) {
        const uid = activeUserIdRef.current
        const stamped = next.notifications.map(item => ({
          ...item,
          recipientSub: item.recipientSub ?? uid,
          createdAtIso: item.createdAtIso ?? new Date().toISOString(),
        }))
        setUserNotifications(curr => {
          const merged = mergeDeduplicatedNotifications(curr, stamped)
          savePrivateNotificationsCache(uid, merged)
          return merged
        })
      }
      const sanitizedNext: PlatformState = { ...next, notifications: [] }
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitizedNext))
      } catch {
        // Ignore storage errors.
      }
      return sanitizedNext
    })
  }, [])

  const refreshLiveNotifications = useCallback(async () => {
    const uid = activeUserIdRef.current
    if (!uid) {
      setUserNotifications([])
      setNotificationsSyncStatus('idle')
      return
    }
    if (!cloudConfigured || dataMode !== 'live') {
      setUserNotifications(loadPrivateNotificationsCache<PlatformNotification>(uid))
      setNotificationsSyncStatus('ready')
      return
    }
    setNotificationsSyncStatus('loading')
    const res = await awsService.listMyNotifications(40)
    if (activeUserIdRef.current !== uid) return
    if (res.ok) {
      const incoming = res.data.items.map(mapDtoToPlatformNotification)
      setUserNotifications(prev => {
        const merged = mergeDeduplicatedNotifications(
          prev.filter(item => !item.recipientSub || item.recipientSub === uid || item.recipientSub.startsWith('ORG_')),
          incoming,
        )
        savePrivateNotificationsCache(uid, merged)
        return merged
      })
      setNotificationsSyncStatus('ready')
    } else {
      setNotificationsSyncStatus('offline')
    }
  }, [cloudConfigured, dataMode, awsService])

  // Clear private notifications immediately on sign-out and isolate state on account switch.
  useEffect(() => {
    if (!activeUserId) {
      setUserNotifications([])
      setMyLiveContributions([])
      setNotificationsSyncStatus('idle')
      return
    }
    setUserNotifications(loadPrivateNotificationsCache<PlatformNotification>(activeUserId))
    void refreshLiveNotifications()

    if (!cloudConfigured || dataMode !== 'live') return

    const sub = awsService.subscribePrivateNotifications(activeUserId, dto => {
      const mapped = mapDtoToPlatformNotification(dto)
      if (activeUserIdRef.current !== activeUserId) return
      setUserNotifications(prev => {
        const merged = mergeDeduplicatedNotifications(prev, [mapped])
        savePrivateNotificationsCache(activeUserId, merged)
        return merged
      })
    })

    const handleReconnect = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      void refreshLiveNotifications()
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleReconnect)
      window.addEventListener('focus', handleReconnect)
    }

    return () => {
      sub.unsubscribe()
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleReconnect)
        window.removeEventListener('focus', handleReconnect)
      }
    }
  }, [activeUserId, cloudConfigured, dataMode, awsService, refreshLiveNotifications])

  useEffect(() => {
    if (!cloudConfigured || dataMode !== 'live') return
    void refreshLiveRequirements()
  }, [cloudConfigured, dataMode, refreshLiveRequirements])

  useEffect(() => {
    if (!cloud) return
    let active = true
    void cloud.readPublicDiscovery().then(data => {
      if (active && data) setCloudDiscovery(data)
    })
    return () => {
      active = false
    }
  }, [])

  // Auto-release expired promised commitments
  useEffect(() => {
    const nowIso = new Date().toISOString()
    const hasExpired = state.commitments.some(
      c => c.status === 'promised' && Date.parse(c.expiresAt) <= Date.parse(nowIso),
    )
    if (!hasExpired) return

    commitState(prev => {
      const expiredIds = new Set<string>()
      const needAdjust = new Map<string, number>()
      const addedNotices: PlatformNotification[] = []
      for (const c of prev.commitments) {
        if (c.status === 'promised' && Date.parse(c.expiresAt) <= Date.parse(nowIso)) {
          expiredIds.add(c.id)
          if (!c.isGeneralNgoDonation) {
            needAdjust.set(c.needId, (needAdjust.get(c.needId) ?? 0) + c.quantity)
          }
          addedNotices.push(
            makeNotice(
              'cancelled',
              'Commitment window expired',
              `${c.referenceNumber} (${c.quantity} × ${c.itemTitle}) expired and units returned to open need.`,
              '/dashboard/volunteer',
            ),
          )
        }
      }
      if (expiredIds.size === 0) return prev
      return {
        ...prev,
        version: prev.version + 1,
        commitments: prev.commitments.map(c =>
          expiredIds.has(c.id) ? { ...c, status: 'expired', updatedAt: nowIso } : c,
        ),
        requirements: prev.requirements.map(r => {
          const delta = needAdjust.get(r.id) ?? 0
          return delta > 0 ? { ...r, promised: Math.max(0, r.promised - delta), version: r.version + 1 } : r
        }),
        notifications: [...addedNotices, ...prev.notifications].slice(0, 30),
      }
    })
  }, [state.commitments, commitState])

  const publicRequirements = useMemo(() => {
    const active =
      dataMode === 'live'
        ? liveRequirementsState.items.filter(
            r => r.status === 'active' && r.verified && r.verificationStatus === 'verified',
          )
        : state.requirements.filter(
            r => r.status === 'active' && r.verified && (r.verificationStatus ?? 'verified') === 'verified' && r.deadlineHours > 0,
          )

    return active.map(req => {
      const shelter = SHELTER_SUMMARIES[req.shelterId]
      const addressPrivacy = req.addressPrivacy ?? shelter?.addressPrivacy ?? 'public'
      const coords =
        addressPrivacy === 'protected'
          ? null
          : (req.publicCoordinates ?? shelter?.publicCoordinates ?? null)
      const { distanceKm, distanceKind } = computeOriginDistance(origin?.coords, coords, addressPrivacy)
      const acceptsUsed =
        req.acceptsUsed ??
        shelter?.acceptsUsedItems ??
        !/sealed only|commercially sealed|new only/i.test(req.conditionAccepted)
      return {
        ...req,
        addressPrivacy,
        publicCoordinates: coords,
        distanceKm,
        distanceKind,
        acceptsUsed,
      }
    })
  }, [dataMode, liveRequirementsState.items, state.requirements, origin])

  const exposedNotifications = useMemo(
    () => (activeUserId ? userNotifications : []),
    [activeUserId, userNotifications],
  )

  const exposedState = useMemo<PlatformState>(
    () => ({ ...state, notifications: exposedNotifications }),
    [state, exposedNotifications],
  )

  const unreadNotificationCount = useMemo(
    () => exposedNotifications.filter(n => !n.read).length,
    [exposedNotifications],
  )

  const markNotificationRead = useCallback(
    (id: string) => {
      const uid = activeUserIdRef.current
      if (!uid) return
      const nowIso = new Date().toISOString()
      setUserNotifications(prev => {
        const next = prev.map(n => (n.id === id ? { ...n, read: true, readAtIso: n.readAtIso ?? nowIso } : n))
        savePrivateNotificationsCache(uid, next)
        return next
      })
      if (cloudConfigured && dataMode === 'live') {
        void awsService.markNotificationRead(id)
      }
    },
    [cloudConfigured, dataMode, awsService],
  )

  const markAllNotificationsRead = useCallback(() => {
    const uid = activeUserIdRef.current
    if (!uid) return
    const nowIso = new Date().toISOString()
    setUserNotifications(prev => {
      const next = prev.map(n => (n.read ? n : { ...n, read: true, readAtIso: nowIso }))
      savePrivateNotificationsCache(uid, next)
      return next
    })
    if (cloudConfigured && dataMode === 'live') {
      void awsService.markAllNotificationsRead()
    }
  }, [cloudConfigured, dataMode, awsService])

  const createCommitment: PlatformContextValue['createCommitment'] = useCallback(
    input => {
      if (!Number.isSafeInteger(input.quantity) || input.quantity <= 0) {
        return { ok: false, code: 'INVALID_INPUT', message: 'Enter a positive whole quantity.' }
      }

      const targetNeed = input.isGeneralNgoDonation
        ? undefined
        : state.requirements.find(r => r.id === input.needId)

      if (!input.isGeneralNgoDonation) {
        if (!targetNeed || targetNeed.status !== 'active') {
          return {
            ok: false,
            code: 'CONFLICT',
            message: 'This shelter requirement was paused or closed while you were reviewing it.',
          }
        }
        if (input.expectedVersion !== undefined && targetNeed.version !== input.expectedVersion) {
          return {
            ok: false,
            code: 'CONFLICT',
            message: 'This requirement changed while you were reviewing it. Check the updated open count.',
          }
        }
        const open = remainingOpenForRequirement(targetNeed)
        if (input.quantity > open) {
          return {
            ok: false,
            code: 'CONFLICT',
            message: `Only ${open} units remain open on this requirement. Adjust your quantity.`,
          }
        }
      }

      const ngo = NEARBY_COLLECTION_CENTRES.find(n => n.id === input.destinationId) ?? NEARBY_COLLECTION_CENTRES[0]
      const shelter = targetNeed ? SHELTER_SUMMARIES[targetNeed.shelterId] : undefined
      const now = Date.now()
      const nowIso = new Date(now).toISOString()
      const referenceNumber = `RHT-${Math.floor(100000 + Math.random() * 900000)}`
      const created: PlatformCommitment = {
        id: crypto.randomUUID ? crypto.randomUUID() : `cmt-${now}`,
        referenceNumber,
        handoffOtp: generateOtp(),
        otpConsumed: false,
        userId: input.userId,
        donorName: input.donorName,
        needId: input.isGeneralNgoDonation ? `general-${ngo.id}` : input.needId,
        shelterId: input.isGeneralNgoDonation ? 'general-ngo' : targetNeed!.shelterId,
        shelterName: input.isGeneralNgoDonation ? `${ngo.name} (General Inventory)` : targetNeed!.shelterName,
        isGeneralNgoDonation: input.isGeneralNgoDonation,
        category: input.category,
        itemTitle: input.itemTitle,
        quantity: input.quantity,
        condition: input.condition,
        method: input.method,
        destinationId: input.method === 'direct' && shelter ? shelter.id : ngo.id,
        destinationName: input.method === 'direct' && shelter ? shelter.name : ngo.name,
        destinationArea: input.method === 'direct' && shelter ? shelter.area : ngo.area,
        directions:
          input.method === 'direct' && shelter
            ? shelter.publicAddressApproved
              ? shelter.directionsText
              : `General area: ${shelter.area}. Present reference at security check-in (${shelter.directDeliveryHours}).`
            : `${ngo.dropOffAddress}. Drop off during ${ngo.hours}.`,
        slotDate: input.slotDate,
        slotTime: input.slotTime,
        status: 'promised',
        timeline: [
          {
            id: `tl-${now}`,
            label: `Contribution confirmed (${input.quantity} × ${input.itemTitle})`,
            actorOrg: `Raahat · ${input.donorName}`,
            at: nowLabel(),
            note: `Single-use handoff OTP issued (${referenceNumber}).`,
          },
        ],
        expiresAt: new Date(now + COMMITMENT_TTL_MS).toISOString(),
        createdAt: nowIso,
        updatedAt: nowIso,
      }

      const notice1 = makeNotice(
        'contribution_confirmed',
        `Contribution confirmed · ${referenceNumber}`,
        `${input.quantity} × ${input.itemTitle} scheduled for ${created.destinationName} (${input.slotDate}).`,
        '/dashboard/volunteer',
      )
      const notice2 = makeNotice(
        'upcoming_dropoff',
        'Upcoming drop-off scheduled',
        `${input.donorName} is bringing ${input.quantity} × ${input.itemTitle} during ${input.slotTime}.`,
        input.method === 'direct' ? '/dashboard/shelter' : '/dashboard/coordinator',
      )

      commitState(prev => ({
        ...prev,
        version: prev.version + 1,
        commitments: [created, ...prev.commitments],
        requirements: prev.requirements.map(r =>
          !input.isGeneralNgoDonation && r.id === input.needId
            ? { ...r, promised: r.promised + input.quantity, version: r.version + 1 }
            : r,
        ),
        notifications: [notice1, notice2, ...prev.notifications].slice(0, 30),
      }))

      return { ok: true, data: created }
    },
    [state.requirements, commitState],
  )

  const modifyCommitmentQuantity: PlatformContextValue['modifyCommitmentQuantity'] = useCallback(
    (id, userId, newQuantity) => {
      const target = state.commitments.find(c => c.id === id && c.userId === userId)
      if (!target || target.status !== 'promised') {
        return { ok: false, code: 'CONFLICT', message: 'Only active promised commitments can be modified.' }
      }
      if (!Number.isSafeInteger(newQuantity) || newQuantity < 1) {
        return { ok: false, code: 'INVALID_INPUT', message: 'Quantity must be at least 1.' }
      }
      const delta = newQuantity - target.quantity
      if (!target.isGeneralNgoDonation && delta > 0) {
        const req = state.requirements.find(r => r.id === target.needId)
        const open = req ? remainingOpenForRequirement(req) : 0
        if (delta > open) {
          return { ok: false, code: 'CONFLICT', message: `Only ${open} additional units remain open.` }
        }
      }

      commitState(prev => ({
        ...prev,
        version: prev.version + 1,
        commitments: prev.commitments.map(c =>
          c.id === id
            ? {
                ...c,
                quantity: newQuantity,
                updatedAt: new Date().toISOString(),
                timeline: [
                  ...c.timeline,
                  {
                    id: `tl-${Date.now()}`,
                    label: `Quantity updated from ${c.quantity} to ${newQuantity}`,
                    actorOrg: c.donorName,
                    at: nowLabel(),
                  },
                ],
              }
            : c,
        ),
        requirements: prev.requirements.map(r =>
          !target.isGeneralNgoDonation && r.id === target.needId
            ? { ...r, promised: Math.max(0, r.promised + delta), version: r.version + 1 }
            : r,
        ),
      }))
      return { ok: true, data: undefined }
    },
    [state.commitments, state.requirements, commitState],
  )

  const cancelUserCommitment: PlatformContextValue['cancelUserCommitment'] = useCallback(
    (id, userId) => {
      const target = state.commitments.find(c => c.id === id && c.userId === userId)
      if (!target || target.status !== 'promised') {
        return { ok: false, code: 'CONFLICT', message: 'Only promised commitments can be cancelled.' }
      }
      const notice = makeNotice(
        'cancelled',
        `Commitment cancelled · ${target.referenceNumber}`,
        `${target.quantity} × ${target.itemTitle} returned to open shelter need.`,
        '/explore',
      )
      commitState(prev => ({
        ...prev,
        version: prev.version + 1,
        commitments: prev.commitments.map(c =>
          c.id === id
            ? {
                ...c,
                status: 'cancelled',
                updatedAt: new Date().toISOString(),
                timeline: [
                  ...c.timeline,
                  { id: `tl-${Date.now()}`, label: 'Cancelled by donor before drop-off', actorOrg: c.donorName, at: nowLabel() },
                ],
              }
            : c,
        ),
        requirements: prev.requirements.map(r =>
          !target.isGeneralNgoDonation && r.id === target.needId
            ? { ...r, promised: Math.max(0, r.promised - target.quantity), version: r.version + 1 }
            : r,
        ),
        notifications: [notice, ...prev.notifications].slice(0, 30),
      }))
      return { ok: true, data: undefined }
    },
    [state.commitments, commitState],
  )

  const expireCommitment: PlatformContextValue['expireCommitment'] = useCallback(
    id => {
      const target = state.commitments.find(c => c.id === id)
      if (!target || target.status !== 'promised') {
        return { ok: false, code: 'CONFLICT', message: 'Only pending promised commitments can expire.' }
      }
      const notice = makeNotice(
        'cancelled',
        `Commitment expired · ${target.referenceNumber}`,
        `${target.quantity} × ${target.itemTitle} released back to open need.`,
        '/explore',
      )
      commitState(prev => ({
        ...prev,
        version: prev.version + 1,
        commitments: prev.commitments.map(c =>
          c.id === id ? { ...c, status: 'expired', updatedAt: new Date().toISOString() } : c,
        ),
        requirements: prev.requirements.map(r =>
          !target.isGeneralNgoDonation && r.id === target.needId
            ? { ...r, promised: Math.max(0, r.promised - target.quantity), version: r.version + 1 }
            : r,
        ),
        notifications: [notice, ...prev.notifications].slice(0, 30),
      }))
      return { ok: true, data: undefined }
    },
    [state.commitments, commitState],
  )

  const publishRequirement: PlatformContextValue['publishRequirement'] = useCallback(
    input => {
      const shelter = SHELTER_SUMMARIES[input.shelterId] ?? SHELTER_SUMMARIES['shelter-basera']
      if (!input.itemTitle.trim() || !Number.isSafeInteger(input.quantity) || input.quantity < 1) {
        return { ok: false, code: 'INVALID_INPUT', message: 'Enter an item name and positive quantity.' }
      }
      const created: PlatformRequirement = {
        id: `need-${Date.now()}`,
        version: 1,
        shelterId: shelter.id,
        shelterName: shelter.name,
        area: shelter.area,
        distanceKm: shelter.distanceKm,
        verified: shelter.verified,
        verificationStatus: shelter.verificationStatus ?? (shelter.verified ? 'verified' : 'pending_verification'),
        category: input.category,
        itemTitle: input.itemTitle.trim(),
        conditionAccepted: input.conditionAccepted.trim() || 'Clean & usable',
        requested: input.quantity,
        promised: 0,
        reserved: 0,
        inTransit: 0,
        received: 0,
        deadlineLabel: input.deadlineLabel.trim() || 'Needed this week',
        deadlineHours: input.urgency === 'critical' ? 24 : input.urgency === 'urgent' ? 72 : 120,
        urgency: input.urgency,
        addedDaysAgo: 0,
        imageUrl: shelter.coverImageUrl,
        imageAlt: `${input.itemTitle.trim()} for ${shelter.name}`,
        mapPosition: { x: 52, y: 26 },
        description: input.description?.trim() || undefined,
        unit: input.unit?.trim() || 'units',
        directDeliveryAllowed: input.directDeliveryAllowed ?? true,
        instructions: input.instructions?.trim() || undefined,
        status: 'active',
      }
      const notice = makeNotice(
        'requirement_changed',
        `New requirement published · ${shelter.name}`,
        `${created.requested} × ${created.itemTitle} is now open on Explore Needs.`,
        `/shelters/${shelter.id}`,
      )
      commitState(prev => ({
        ...prev,
        version: prev.version + 1,
        requirements: [created, ...prev.requirements],
        notifications: [notice, ...prev.notifications].slice(0, 30),
      }))
      return { ok: true, data: created }
    },
    [commitState],
  )

  const reviseRequirement: PlatformContextValue['reviseRequirement'] = useCallback(
    (needId, patch) => {
      const current = state.requirements.find(r => r.id === needId)
      if (!current) return { ok: false, code: 'INVALID_INPUT', message: 'Requirement not found.' }
      if (patch.requested !== undefined && patch.requested < current.received) {
        return {
          ok: false,
          code: 'INVALID_INPUT',
          message: `Requested total cannot be lower than ${current.received} confirmed received units.`,
        }
      }
      const notice = makeNotice(
        'requirement_changed',
        `Requirement updated · ${current.shelterName}`,
        `${patch.itemTitle ?? current.itemTitle}: ${patch.status ? `status ${patch.status}` : `requested ${patch.requested ?? current.requested}`}.`,
        `/shelters/${current.shelterId}`,
      )
      commitState(prev => ({
        ...prev,
        version: prev.version + 1,
        requirements: prev.requirements.map(r =>
          r.id === needId ? { ...r, ...patch, version: r.version + 1 } : r,
        ),
        notifications: [notice, ...prev.notifications].slice(0, 30),
      }))
      return { ok: true, data: undefined }
    },
    [state.requirements, commitState],
  )

  const recordOffPlatformDonation: PlatformContextValue['recordOffPlatformDonation'] = useCallback(
    (shelterId, needId, sourceLabel, quantity) => {
      if (quantity < 1) return { ok: false, code: 'INVALID_INPUT', message: 'Enter a positive quantity.' }
      const req = state.requirements.find(r => r.id === needId && r.shelterId === shelterId)
      if (!req) return { ok: false, code: 'INVALID_INPUT', message: 'Requirement not found.' }

      const updatedReceived = req.received + quantity
      const acct = computeDemandAccounting({
        requested: req.requested,
        received: updatedReceived,
        promised: req.promised,
        reserved: req.reserved,
        inTransit: req.inTransit,
        disputed: req.disputed,
      })

      const entry: PlatformHistoryRecord = {
        id: `hist-${Date.now()}`,
        shelterId,
        sourceLabel: sourceLabel.trim() || 'Walk-in donor',
        sourceType: 'outside_raahat',
        itemTitle: req.itemTitle,
        usableQuantity: quantity,
        damagedQuantity: 0,
        recordedAt: 'Just now',
        note:
          acct.surplusCoverage > 0
            ? `Logged by shelter staff (outside Raahat). Reassess ${acct.surplusCoverage} surplus covered units.`
            : 'Logged by shelter staff (outside Raahat).',
      }
      const excessNotice =
        acct.surplusCoverage > 0
          ? [
              makeNotice(
                'issue_reported',
                `Reassess ${acct.surplusCoverage} surplus units · ${req.shelterName}`,
                `External donation from ${entry.sourceLabel} left ${acct.surplusCoverage} excess covered units on ${req.itemTitle}.`,
                '/dashboard/coordinator',
              ),
            ]
          : []
      commitState(prev => ({
        ...prev,
        version: prev.version + 1,
        requirements: prev.requirements.map(r =>
          r.id === needId
            ? { ...r, received: updatedReceived, surplus: acct.surplusCoverage, version: r.version + 1 }
            : r,
        ),
        history: [entry, ...prev.history],
        notifications: excessNotice,
      }))
      return { ok: true, data: undefined }
    },
    [state.requirements, commitState],
  )

  const confirmDirectCommitmentReceipt: PlatformContextValue['confirmDirectCommitmentReceipt'] = useCallback(
    (commitmentId, usable, damaged, note, enteredOtp) => {
      const cmt = state.commitments.find(c => c.id === commitmentId)
      if (!cmt || cmt.status !== 'promised') {
        return { ok: false, code: 'CONFLICT', message: 'This commitment was already processed.' }
      }
      if (cmt.otpConsumed) {
        return { ok: false, code: 'CONFLICT', message: 'Single-use handoff OTP was already redeemed.' }
      }
      if (enteredOtp !== undefined && enteredOtp.trim() !== cmt.handoffOtp) {
        return { ok: false, code: 'INVALID_INPUT', message: 'Invalid single-use OTP code. Check the donor reference.' }
      }

      const ack = `Thank you from ${cmt.shelterName}: ${usable} × ${cmt.itemTitle} physically verified and received.`
      const entry: PlatformHistoryRecord = {
        id: `hist-${Date.now()}`,
        shelterId: cmt.shelterId,
        sourceLabel: `${cmt.donorName} (${cmt.referenceNumber})`,
        sourceType: 'raahat',
        itemTitle: cmt.itemTitle,
        usableQuantity: usable,
        damagedQuantity: damaged,
        recordedAt: 'Just now',
        note: note?.trim() || 'OTP verified · Direct shelter receipt confirmed.',
        actorUserId: cmt.userId,
      }
      const notice = makeNotice(
        'receipt_confirmed',
        `Final receipt acknowledgement · ${cmt.shelterName}`,
        ack,
        '/dashboard/volunteer',
      )

      commitState(prev => ({
        ...prev,
        version: prev.version + 1,
        commitments: prev.commitments.map(c =>
          c.id === commitmentId
            ? {
                ...c,
                status: 'received',
                otpConsumed: true,
                finalAcknowledgement: ack,
                updatedAt: new Date().toISOString(),
                timeline: [
                  ...c.timeline,
                  {
                    id: `tl-${Date.now()}`,
                    label: `Physically received (${usable} usable${damaged > 0 ? `, ${damaged} damaged` : ''})`,
                    actorOrg: cmt.shelterName,
                    at: nowLabel(),
                    note: 'Single-use OTP verified · Final donor acknowledgement sent.',
                  },
                ],
              }
            : c,
        ),
        requirements: prev.requirements.map(r =>
          r.id === cmt.needId
            ? {
                ...r,
                promised: Math.max(0, r.promised - cmt.quantity),
                received: r.received + usable,
                version: r.version + 1,
              }
            : r,
        ),
        history: [entry, ...prev.history],
        notifications: [notice, ...prev.notifications].slice(0, 30),
      }))
      return { ok: true, data: undefined }
    },
    [state.commitments, commitState],
  )

  const acceptNgoDropOff: PlatformContextValue['acceptNgoDropOff'] = useCallback(
    (commitmentId, acceptedUsable, rejectedDamaged, note, enteredOtp) => {
      const cmt = state.commitments.find(c => c.id === commitmentId)
      if (!cmt || cmt.status !== 'promised') {
        return { ok: false, code: 'CONFLICT', message: 'Drop-off already inspected.' }
      }
      if (cmt.otpConsumed) {
        return { ok: false, code: 'CONFLICT', message: 'Single-use handoff OTP already consumed.' }
      }
      if (enteredOtp !== undefined && enteredOtp.trim() !== cmt.handoffOtp) {
        return { ok: false, code: 'INVALID_INPUT', message: 'Invalid single-use OTP code. Ask donor to show their QR/OTP.' }
      }

      const notice = makeNotice(
        'receipt_confirmed',
        `Dropped off at ${cmt.destinationName}`,
        `${acceptedUsable} × ${cmt.itemTitle} accepted into NGO inventory (${cmt.referenceNumber}).`,
        '/dashboard/volunteer',
      )

      commitState(prev => ({
        ...prev,
        version: prev.version + 1,
        commitments: prev.commitments.map(c =>
          c.id === commitmentId
            ? {
                ...c,
                status: 'received_by_ngo',
                otpConsumed: true,
                updatedAt: new Date().toISOString(),
                timeline: [
                  ...c.timeline,
                  {
                    id: `tl-${Date.now()}`,
                    label: `Dropped off & accepted (${acceptedUsable} usable${rejectedDamaged > 0 ? `, ${rejectedDamaged} rejected` : ''})`,
                    actorOrg: cmt.destinationName,
                    at: nowLabel(),
                    note: note?.trim() || 'Single-use OTP verified at hub intake.',
                  },
                ],
              }
            : c,
        ),
        inventory: prev.inventory.map(inv =>
          inv.category === cmt.category
            ? {
                ...inv,
                available: inv.available + acceptedUsable,
                damaged: inv.damaged + rejectedDamaged,
                sourceReferences: Array.from(new Set([...(inv.sourceReferences ?? []), cmt.referenceNumber])),
                history: [
                  `+${acceptedUsable} accepted from ${cmt.referenceNumber}${rejectedDamaged > 0 ? ` (${rejectedDamaged} rejected/damaged)` : ''} · ${nowLabel()}`,
                  ...(inv.history ?? []),
                ].slice(0, 12),
              }
            : inv,
        ),
        requirements: prev.requirements.map(r =>
          !cmt.isGeneralNgoDonation && r.id === cmt.needId
            ? {
                ...r,
                promised: Math.max(0, r.promised - cmt.quantity),
                version: r.version + 1,
              }
            : r,
        ),
        notifications: [notice, ...prev.notifications].slice(0, 30),
      }))
      return { ok: true, data: undefined }
    },
    [state.commitments, commitState],
  )

  const registerHubStock = useCallback(
    (category: NeedCategory, quantity: number) => {
      if (quantity < 1) return
      commitState(prev => ({
        ...prev,
        version: prev.version + 1,
        inventory: prev.inventory.map(inv =>
          inv.category === category ? { ...inv, available: inv.available + quantity } : inv,
        ),
      }))
    },
    [commitState],
  )

  const allocateHubStockToShelter: PlatformContextValue['allocateHubStockToShelter'] = useCallback(
    ({ needId, ngoId, quantity, mode }) => {
      const req = state.requirements.find(r => r.id === needId && r.status === 'active')
      if (!req) return { ok: false, code: 'CONFLICT', message: 'Requirement is unavailable or closed.' }
      const inv = state.inventory.find(i => i.category === req.category)
      if (!inv || inv.available < quantity) {
        return { ok: false, code: 'CONFLICT', message: 'Insufficient available hub inventory.' }
      }
      const open = remainingOpenForRequirement(req)
      if (quantity < 1 || quantity > open) {
        return { ok: false, code: 'CONFLICT', message: `Allocation must be between 1 and ${open} remaining units.` }
      }

      const ngo = NEARBY_COLLECTION_CENTRES.find(n => n.id === ngoId) ?? NEARBY_COLLECTION_CENTRES[0]
      const shelter = SHELTER_SUMMARIES[req.shelterId]
      const isDirectNgo = mode === 'ngo_direct'
      const otp = generateOtp()

      const created: PlatformDelivery = {
        id: `del-${Date.now()}`,
        handoffOtp: otp,
        otpConsumed: false,
        needId: req.id,
        ngoId: ngo.id,
        ngoName: ngo.name,
        pickupLocation: ngo.dropOffAddress,
        pickupInstructions: `Collect ${quantity} × ${req.itemTitle} from reception desk.`,
        shelterId: req.shelterId,
        shelterName: req.shelterName,
        shelterArea: req.area,
        distanceKm: req.distanceKm ?? 3.5,
        category: req.category,
        itemTitle: req.itemTitle,
        quantity,
        mode,
        vehicleRequirement: quantity <= 8 ? 'Two-wheeler or Car' : 'Hatchback / Van recommended',
        noVehicleFriendly: quantity <= 6 && (req.distanceKm ?? 5) <= 3.5,
        expectedWindow: 'Today · Next available window',
        reimbursementInfo: 'Unpaid community transport · fuel reimbursement available with receipt',
        durationEstimate: `Approx. ${Math.max(15, Math.round((req.distanceKm ?? 3.5) * 6))} min`,
        volumeEstimate: `${Math.max(1, Math.ceil(quantity / 5))} standard bundle${Math.ceil(quantity / 5) === 1 ? '' : 's'}`,
        isUnpaidOpportunity: true,
        handoverInstructions: `${shelter?.directionsText ?? 'Deliver to reception.'} Use single-use OTP ${otp} on handover.`,
        status: isDirectNgo ? 'picked_up' : 'pending_assignment',
        assignedVolunteerName: isDirectNgo ? `${ngo.name} Van` : undefined,
        sourceReferences: [...(inv.sourceReferences ?? [])],
        timeline: [
          {
            id: `dtl-${Date.now()}`,
            label: isDirectNgo
              ? `${quantity} × ${req.itemTitle} dispatched via NGO vehicle`
              : `${quantity} × ${req.itemTitle} allocated for volunteer transport`,
            actorOrg: ngo.name,
            at: nowLabel(),
          },
        ],
        updatedAt: 'Just now',
      }

      commitState(prev => ({
        ...prev,
        version: prev.version + 1,
        inventory: prev.inventory.map(item =>
          item.category === req.category
            ? {
                ...item,
                available: item.available - quantity,
                reserved: isDirectNgo ? item.reserved : item.reserved + quantity,
                inTransit: isDirectNgo ? item.inTransit + quantity : item.inTransit,
                history: [
                  `-${quantity} allocated to ${req.shelterName} (${created.id})${inv.sourceReferences?.length ? ` · refs ${inv.sourceReferences.join(', ')}` : ''} · ${nowLabel()}`,
                  ...(item.history ?? []),
                ].slice(0, 12),
              }
            : item,
        ),
        requirements: prev.requirements.map(r =>
          r.id === req.id
            ? {
                ...r,
                reserved: isDirectNgo ? r.reserved : r.reserved + quantity,
                inTransit: isDirectNgo ? r.inTransit + quantity : r.inTransit,
                version: r.version + 1,
              }
            : r,
        ),
        deliveries: [created, ...prev.deliveries],
      }))

      return { ok: true, data: created }
    },
    [state.requirements, state.inventory, commitState],
  )

  const acceptDeliveryOpportunity: PlatformContextValue['acceptDeliveryOpportunity'] = useCallback(
    (deliveryId, volunteerId, volunteerName) => {
      const target = state.deliveries.find(d => d.id === deliveryId)
      if (!target || target.status !== 'pending_assignment') {
        return {
          ok: false,
          code: 'CONFLICT',
          message: 'This delivery was already claimed by another volunteer.',
        }
      }
      const notice = makeNotice(
        'delivery_accepted',
        `Delivery assigned · ${target.shelterName}`,
        `${volunteerName} accepted ${target.quantity} × ${target.itemTitle} from ${target.ngoName}.`,
        '/dashboard/coordinator',
      )
      commitState(prev => ({
        ...prev,
        version: prev.version + 1,
        deliveries: prev.deliveries.map(d =>
          d.id === deliveryId
            ? {
                ...d,
                status: 'accepted',
                assignedVolunteerId: volunteerId,
                assignedVolunteerName: volunteerName,
                reservationExpiresAt: new Date(Date.now() + COMMITMENT_TTL_MS).toISOString(),
                timeline: [
                  ...d.timeline,
                  {
                    id: `dtl-${Date.now()}`,
                    label: `Transport responsibility accepted by ${volunteerName}`,
                    actorOrg: volunteerName,
                    at: nowLabel(),
                  },
                ],
                updatedAt: 'Accepted just now',
              }
            : d,
        ),
        notifications: [notice, ...prev.notifications].slice(0, 30),
      }))
      return { ok: true, data: undefined }
    },
    [state.deliveries, commitState],
  )

  const confirmDeliveryPickup: PlatformContextValue['confirmDeliveryPickup'] = useCallback(
    (deliveryId, volunteerId) => {
      const target = state.deliveries.find(d => d.id === deliveryId)
      if (!target || (target.status !== 'accepted' && target.status !== 'pending_assignment')) {
        return { ok: false, code: 'CONFLICT', message: 'Pickup cannot be confirmed for this trip.' }
      }
      if (target.assignedVolunteerId && target.assignedVolunteerId !== volunteerId && volunteerId !== 'coord-dispatch') {
        return { ok: false, code: 'CONFLICT', message: 'This trip is reserved by a different volunteer.' }
      }
      if (target.reservationExpiresAt && Date.parse(target.reservationExpiresAt) <= Date.now()) {
        return { ok: false, code: 'EXPIRED', message: 'Trip reservation hold expired before pickup. Please reserve again.' }
      }
      const notice = makeNotice(
        'pickup_confirmed',
        `Pickup confirmed · In transit`,
        `${target.quantity} × ${target.itemTitle} left ${target.ngoName} toward ${target.shelterName}.`,
        '/dashboard/shelter',
      )
      commitState(prev => ({
        ...prev,
        version: prev.version + 1,
        deliveries: prev.deliveries.map(d =>
          d.id === deliveryId
            ? {
                ...d,
                status: 'picked_up',
                assignedVolunteerId: d.assignedVolunteerId ?? volunteerId,
                timeline: [
                  ...d.timeline,
                  {
                    id: `dtl-${Date.now()}`,
                    label: `Picked up from ${target.ngoName} · In transit`,
                    actorOrg: d.assignedVolunteerName ?? 'Volunteer',
                    at: nowLabel(),
                  },
                ],
                updatedAt: 'Picked up just now',
              }
            : d,
        ),
        inventory: prev.inventory.map(item =>
          item.category === target.category
            ? {
                ...item,
                reserved: Math.max(0, item.reserved - target.quantity),
                inTransit: item.inTransit + target.quantity,
              }
            : item,
        ),
        requirements: prev.requirements.map(r =>
          r.id === target.needId
            ? {
                ...r,
                reserved: Math.max(0, r.reserved - target.quantity),
                inTransit: r.inTransit + target.quantity,
                version: r.version + 1,
              }
            : r,
        ),
        notifications: [notice, ...prev.notifications].slice(0, 30),
      }))
      return { ok: true, data: undefined }
    },
    [state.deliveries, commitState],
  )

  const confirmShelterDeliveryReceipt: PlatformContextValue['confirmShelterDeliveryReceipt'] = useCallback(
    (deliveryId, usable, damaged, note, enteredOtp) => {
      const target = state.deliveries.find(d => d.id === deliveryId)
      if (!target || target.status !== 'picked_up') {
        return { ok: false, code: 'CONFLICT', message: 'Confirm pickup before recording receipt.' }
      }
      if (target.otpConsumed) {
        return { ok: false, code: 'CONFLICT', message: 'Single-use handoff OTP already redeemed.' }
      }
      if (enteredOtp !== undefined && enteredOtp.trim() !== target.handoffOtp) {
        return { ok: false, code: 'INVALID_INPUT', message: 'Invalid single-use OTP code. Check with the volunteer.' }
      }

      const historyEntry: PlatformHistoryRecord = {
        id: `hist-${Date.now()}`,
        shelterId: target.shelterId,
        sourceLabel: `${target.assignedVolunteerName ?? target.ngoName} (via ${target.ngoName})`,
        sourceType: 'delivery',
        itemTitle: target.itemTitle,
        usableQuantity: usable,
        damagedQuantity: damaged,
        recordedAt: 'Just now',
        note: note?.trim() || 'OTP verified · Physical shelter receipt confirmed.',
        actorUserId: target.assignedVolunteerId,
      }

      const notice = makeNotice(
        'receipt_confirmed',
        `Receipt confirmed · ${target.shelterName}`,
        `${usable} × ${target.itemTitle} received${damaged > 0 ? ` (${damaged} damaged)` : ''}. Final acknowledgement sent.`,
        '/dashboard/volunteer',
      )

      commitState(prev => ({
        ...prev,
        version: prev.version + 1,
        deliveries: prev.deliveries.map(d =>
          d.id === deliveryId
            ? {
                ...d,
                status: 'delivered',
                otpConsumed: true,
                actualReceived: usable,
                damagedQuantity: damaged,
                timeline: [
                  ...d.timeline,
                  {
                    id: `dtl-${Date.now()}`,
                    label: `Delivered & OTP verified (${usable} usable${damaged > 0 ? `, ${damaged} damaged` : ''})`,
                    actorOrg: target.shelterName,
                    at: nowLabel(),
                    note: note?.trim() || undefined,
                  },
                ],
                updatedAt: 'Delivered just now',
              }
            : d,
        ),
        inventory: prev.inventory.map(item =>
          item.category === target.category
            ? {
                ...item,
                inTransit: Math.max(0, item.inTransit - target.quantity),
                distributed: item.distributed + usable,
                damaged: item.damaged + damaged,
              }
            : item,
        ),
        requirements: prev.requirements.map(r =>
          r.id === target.needId
            ? {
                ...r,
                inTransit: Math.max(0, r.inTransit - target.quantity),
                received: r.received + usable,
                version: r.version + 1,
              }
            : r,
        ),
        history: [historyEntry, ...prev.history],
        notifications: [notice, ...prev.notifications].slice(0, 30),
      }))
      return { ok: true, data: undefined }
    },
    [state.deliveries, commitState],
  )

  const reportDeliveryFailure: PlatformContextValue['reportDeliveryFailure'] = useCallback(
    (deliveryId, reason) => {
      const target = state.deliveries.find(d => d.id === deliveryId)
      if (!target || target.status !== 'picked_up') {
        return { ok: false, code: 'CONFLICT', message: 'Only in-transit deliveries can report a failed handoff.' }
      }
      const cleanReason = reason.trim() || 'Shelter unavailable'
      const notice = makeNotice(
        'issue_reported',
        `Failed handoff · ${target.shelterName}`,
        `${target.quantity} × ${target.itemTitle} entered return-pending (${cleanReason}).`,
        '/dashboard/coordinator',
      )
      const issueRecord: PlatformIssue = {
        id: `iss-${Date.now()}`,
        category: 'failed_delivery',
        targetName: target.shelterName,
        referenceId: target.id,
        description: cleanReason,
        reportedBy: target.assignedVolunteerName ?? 'Participant',
        createdAt: nowLabel(),
        status: 'open',
      }
      commitState(prev => ({
        ...prev,
        version: prev.version + 1,
        deliveries: prev.deliveries.map(d =>
          d.id === deliveryId
            ? {
                ...d,
                status: 'return_pending',
                issueNote: cleanReason,
                timeline: [
                  ...d.timeline,
                  {
                    id: `dtl-${Date.now()}`,
                    label: `Failed handoff reported (${cleanReason}) · Custody retained for return`,
                    actorOrg: d.assignedVolunteerName ?? 'Volunteer',
                    at: nowLabel(),
                  },
                ],
                updatedAt: 'Return pending',
              }
            : d,
        ),
        inventory: prev.inventory.map(item =>
          item.category === target.category
            ? {
                ...item,
                inTransit: Math.max(0, item.inTransit - target.quantity),
                returnedPending: (item.returnedPending ?? 0) + target.quantity,
                history: [
                  `${target.quantity} returned pending inspection (${cleanReason}) · ${nowLabel()}`,
                  ...(item.history ?? []),
                ].slice(0, 12),
              }
            : item,
        ),
        requirements: prev.requirements.map(r =>
          r.id === target.needId
            ? {
                ...r,
                inTransit: Math.max(0, r.inTransit - target.quantity),
                version: r.version + 1,
              }
            : r,
        ),
        issues: [issueRecord, ...prev.issues],
        notifications: [notice, ...prev.notifications].slice(0, 30),
      }))
      return { ok: true, data: undefined }
    },
    [state.deliveries, commitState],
  )

  const reportDeliveryDelay = useCallback(
    (deliveryId: string, delayNote: string) => {
      commitState(prev => ({
        ...prev,
        deliveries: prev.deliveries.map(d =>
          d.id === deliveryId ? { ...d, delayNote: delayNote.trim(), updatedAt: 'Delay noted' } : d,
        ),
      }))
    },
    [commitState],
  )

  const cancelVolunteerTrip: PlatformContextValue['cancelVolunteerTrip'] = useCallback(
    (deliveryId, volunteerId) => {
      const target = state.deliveries.find(d => d.id === deliveryId)
      if (!target || target.status !== 'accepted' || target.assignedVolunteerId !== volunteerId) {
        return { ok: false, code: 'CONFLICT', message: 'Only uncollected accepted trips can be released.' }
      }
      const notice = makeNotice(
        'cancelled',
        `Volunteer released trip · ${target.ngoName}`,
        `${target.quantity} × ${target.itemTitle} for ${target.shelterName} is open for pickup again.`,
        '/dashboard/coordinator',
      )
      commitState(prev => ({
        ...prev,
        version: prev.version + 1,
        deliveries: prev.deliveries.map(d =>
          d.id === deliveryId
            ? {
                ...d,
                status: 'pending_assignment',
                assignedVolunteerId: undefined,
                assignedVolunteerName: undefined,
                delayNote: undefined,
                updatedAt: 'Returned to open list',
              }
            : d,
        ),
        notifications: [notice, ...prev.notifications].slice(0, 30),
      }))
      return { ok: true, data: undefined }
    },
    [state.deliveries, commitState],
  )

  const verifyHubReturn: PlatformContextValue['verifyHubReturn'] = useCallback(
    (deliveryId, usable, damaged) => {
      const target = state.deliveries.find(d => d.id === deliveryId)
      if (!target || (target.status !== 'return_pending' && target.status !== 'picked_up')) {
        return { ok: false, code: 'CONFLICT', message: 'Only pending returns or active trips can be checked back in.' }
      }
      const wasInTransit = target.status === 'picked_up'
      commitState(prev => ({
        ...prev,
        version: prev.version + 1,
        deliveries: prev.deliveries.map(d =>
          d.id === deliveryId
            ? {
                ...d,
                status: 'returned',
                actualReceived: usable,
                damagedQuantity: damaged,
                timeline: [
                  ...d.timeline,
                  {
                    id: `dtl-${Date.now()}`,
                    label: `Return verified (${usable} usable restored, ${damaged} damaged)`,
                    actorOrg: target.ngoName,
                    at: nowLabel(),
                  },
                ],
                updatedAt: 'Return verified at hub',
              }
            : d,
        ),
        inventory: prev.inventory.map(item =>
          item.category === target.category
            ? {
                ...item,
                inTransit: wasInTransit ? Math.max(0, item.inTransit - target.quantity) : item.inTransit,
                returnedPending: !wasInTransit
                  ? Math.max(0, (item.returnedPending ?? 0) - target.quantity)
                  : item.returnedPending ?? 0,
                available: item.available + usable,
                damaged: item.damaged + damaged,
                history: [
                  `Return checked: +${usable} usable, ${damaged} damaged · ${nowLabel()}`,
                  ...(item.history ?? []),
                ].slice(0, 12),
              }
            : item,
        ),
        requirements: wasInTransit
          ? prev.requirements.map(r =>
              r.id === target.needId
                ? { ...r, inTransit: Math.max(0, r.inTransit - target.quantity), version: r.version + 1 }
                : r,
            )
          : prev.requirements,
      }))
      return { ok: true, data: undefined }
    },
    [state.deliveries, commitState],
  )

  const rerouteDeliveryToShelter: PlatformContextValue['rerouteDeliveryToShelter'] = useCallback(
    (deliveryId, destinationNeedId) => {
      const target = state.deliveries.find(d => d.id === deliveryId)
      const destReq = state.requirements.find(r => r.id === destinationNeedId && r.status === 'active')
      if (!target || !destReq || destReq.category !== target.category) {
        return { ok: false, code: 'INVALID_INPUT', message: 'Choose an active shelter need in the same category.' }
      }
      if (remainingOpenForRequirement(destReq) < target.quantity) {
        return { ok: false, code: 'CONFLICT', message: 'Destination shelter does not have enough remaining need.' }
      }

      commitState(prev => ({
        ...prev,
        version: prev.version + 1,
        deliveries: prev.deliveries.map(d =>
          d.id === deliveryId
            ? {
                ...d,
                needId: destReq.id,
                shelterId: destReq.shelterId,
                shelterName: destReq.shelterName,
                shelterArea: destReq.area,
                distanceKm: destReq.distanceKm ?? d.distanceKm,
                status: 'picked_up',
                issueNote: `Rerouted to ${destReq.shelterName}`,
                timeline: [
                  ...d.timeline,
                  {
                    id: `dtl-${Date.now()}`,
                    label: `Rerouted ${target.quantity} × ${target.itemTitle} to ${destReq.shelterName}`,
                    actorOrg: target.ngoName,
                    at: nowLabel(),
                  },
                ],
                updatedAt: 'Rerouted just now',
              }
            : d,
        ),
        requirements: prev.requirements.map(r => {
          if (r.id === target.needId && target.status === 'picked_up') {
            return { ...r, inTransit: Math.max(0, r.inTransit - target.quantity), version: r.version + 1 }
          }
          if (r.id === destReq.id) {
            return { ...r, inTransit: r.inTransit + target.quantity, version: r.version + 1 }
          }
          return r
        }),
      }))
      return { ok: true, data: undefined }
    },
    [state.deliveries, state.requirements, commitState],
  )

  const reportPlatformIssue: PlatformContextValue['reportPlatformIssue'] = useCallback(
    input => {
      const issue: PlatformIssue = {
        id: `iss-${Date.now()}`,
        category: input.category,
        targetName: input.targetName,
        referenceId: input.referenceId,
        description: input.description.trim(),
        reportedBy: input.reportedBy,
        createdAt: nowLabel(),
        status: 'open',
      }
      const notice = makeNotice(
        'issue_reported',
        `Issue reported · ${input.targetName}`,
        `${input.category.replace(/_/g, ' ')}: ${issue.description}`,
        '/dashboard/coordinator',
      )
      commitState(prev => ({
        ...prev,
        issues: [issue, ...prev.issues],
        notifications: [notice, ...prev.notifications].slice(0, 30),
      }))
      return issue
    },
    [commitState],
  )

  const resolvePlatformIssue = useCallback(
    (issueId: string) => {
      commitState(prev => ({
        ...prev,
        issues: prev.issues.map(i => (i.id === issueId ? { ...i, status: 'resolved' } : i)),
      }))
    },
    [commitState],
  )

  const recordUnverifiedPhoneReport: PlatformContextValue['recordUnverifiedPhoneReport'] = useCallback(
    input => {
      const report: UnverifiedPhoneReportItem = {
        id: `phr-${Date.now()}`,
        targetName: input.targetName.trim() || 'Field call',
        ...(input.referenceId?.trim() ? { referenceId: input.referenceId.trim() } : {}),
        reportedBy: input.reportedBy.trim() || 'Caller',
        summary: input.summary.trim(),
        createdAt: nowLabel(),
        status: 'unverified_phone_report',
      }
      const notice = makeNotice(
        'issue_reported',
        `Unverified phone report · ${report.targetName}`,
        `${report.summary} (Stock and counts remain unchanged until verified.)`,
        '/dashboard/coordinator',
      )
      commitState(prev => ({
        ...prev,
        phoneReports: [report, ...(prev.phoneReports ?? [])],
        notifications: [notice],
      }))
      return report
    },
    [commitState],
  )

  const confirmPhoneReport = useCallback(
    (reportId: string) => {
      commitState(prev => ({
        ...prev,
        phoneReports: (prev.phoneReports ?? []).map(p =>
          p.id === reportId ? { ...p, status: 'confirmed' } : p,
        ),
      }))
    },
    [commitState],
  )

  const dismissPhoneReport = useCallback(
    (reportId: string) => {
      commitState(prev => ({
        ...prev,
        phoneReports: (prev.phoneReports ?? []).map(p =>
          p.id === reportId ? { ...p, status: 'dismissed' } : p,
        ),
      }))
    },
    [commitState],
  )

  const problemsRequiringAttention = useMemo(
    () =>
      buildProblemsRequiringAttention({
        returnPendingDeliveries: state.deliveries.filter(d => d.status === 'return_pending'),
        openIssues: state.issues.filter(i => i.status === 'open'),
        disputedBatches: [],
        excessRequirements: state.requirements
          .filter(r => (r.surplus ?? 0) > 0)
          .map(r => ({
            id: r.id,
            itemTitle: r.itemTitle,
            shelterName: r.shelterName,
            surplusUnits: r.surplus ?? 0,
            deadlineLabel: r.deadlineLabel,
          })),
        phoneReports: state.phoneReports ?? [],
      }),
    [state.deliveries, state.issues, state.requirements, state.phoneReports],
  )

  const shiftCarryForwardSummary = useMemo(
    () =>
      validateShiftCarryForwardConsistency({
        deliveries: state.deliveries,
        problems: problemsRequiringAttention,
      }),
    [state.deliveries, problemsRequiringAttention],
  )

  const resetPlatformDemo = useCallback(() => {
    const fresh = seedPlatformState()
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh))
    } catch {
      // Ignore storage errors.
    }
    setState(fresh)
  }, [])

  const publishShiftHandover: PlatformContextValue['publishShiftHandover'] = useCallback(
    coordinatorName => {
      const remainingAvailable = state.inventory.reduce((sum, e) => sum + e.available, 0)
      const unresolvedIssuesCount = problemsRequiringAttention.length
      const activeDeliveryRefs = state.deliveries
        .filter(d => d.status === 'pending_assignment' || d.status === 'accepted' || d.status === 'picked_up' || d.status === 'return_pending')
        .map(d => `${d.id} (${d.quantity} × ${d.itemTitle})`)

      commitState(prev => ({
        ...prev,
        version: prev.version + 1,
        shiftHandover: {
          id: `sh-${Date.now()}`,
          fromCoordinator: coordinatorName || 'Outgoing coordinator',
          createdAt: nowLabel(),
          remainingAvailable,
          unresolvedIssuesCount,
          activeDeliveryRefs,
          status: 'pending_acceptance',
        },
      }))
    },
    [state.inventory, problemsRequiringAttention.length, state.deliveries, commitState],
  )

  const acceptShiftHandover: PlatformContextValue['acceptShiftHandover'] = useCallback(
    incomingCoordinatorName => {
      if (!state.shiftHandover || state.shiftHandover.status === 'accepted') {
        return { ok: false, code: 'CONFLICT', message: 'No pending shift handover to accept.' }
      }
      commitState(prev => ({
        ...prev,
        version: prev.version + 1,
        shiftHandover: prev.shiftHandover
          ? {
              ...prev.shiftHandover,
              status: 'accepted',
              acceptedBy: incomingCoordinatorName || 'Incoming coordinator',
              acceptedAt: nowLabel(),
            }
          : null,
      }))
      return { ok: true, data: undefined }
    },
    [state.shiftHandover, commitState],
  )

  const value = useMemo<PlatformContextValue>(
    () => ({
      state: exposedState,
      notifications: exposedNotifications,
      notificationsSyncStatus,
      refreshLiveNotifications,
      cloudConfigured,
      dataMode,
      setDataMode,
      simulateOutage,
      setSimulateOutage,
      liveRequirementsState,
      refreshLiveRequirements,
      publishLiveRequirement,
      myLiveContributions,
      refreshMyLiveContributions,
      submitLiveContribution,
      listIncomingLiveContributions,
      recordLiveContributionIntake,
      listLiveOrgBatches,
      deliverLiveBatch,
      getLiveSlotAvailability,
      updateLiveContribution,
      assignLiveHubStock,
      resolveLiveBatchDispute,
      reviseLiveRequirementDemand,
      rerouteLiveBatch,
      listLiveShelterRequirements,
      recordLiveExternalDonation,
      listLiveExternalDonations,
      issueLiveHandoverCredential,
      inspectLiveHandoverCredential,
      commitLiveVerifiedHandover,
      getLiveContributionTracking,
      explainLiveSupplyMatching,
      commitLiveExplainableAllocation,
      previewLiveMidRouteReplan,
      commitLiveMidRouteReplan,
      datedCachedPublicNeeds,
      getLiveOpsReliabilitySummary,
      cloudDiscovery,
      publicRequirements,
      origin,
      originLookupError,
      originLoadingGps,
      applyManualOrigin,
      selectPresetOrigin,
      requestGpsOrigin,
      clearOrigin,
      unreadNotificationCount,
      markNotificationRead,
      markAllNotificationsRead,
      createCommitment,
      modifyCommitmentQuantity,
      cancelUserCommitment,
      expireCommitment,
      publishRequirement,
      reviseRequirement,
      recordOffPlatformDonation,
      confirmDirectCommitmentReceipt,
      acceptNgoDropOff,
      registerHubStock,
      allocateHubStockToShelter,
      acceptDeliveryOpportunity,
      confirmDeliveryPickup,
      confirmShelterDeliveryReceipt,
      reportDeliveryFailure,
      reportDeliveryDelay,
      cancelVolunteerTrip,
      verifyHubReturn,
      rerouteDeliveryToShelter,
      reportPlatformIssue,
      resolvePlatformIssue,
      problemsRequiringAttention,
      shiftCarryForwardSummary,
      recordUnverifiedPhoneReport,
      confirmPhoneReport,
      dismissPhoneReport,
      publishShiftHandover,
      acceptShiftHandover,
      resetPlatformDemo,
    }),
    [
      exposedState,
      exposedNotifications,
      notificationsSyncStatus,
      refreshLiveNotifications,
      cloudConfigured,
      dataMode,
      simulateOutage,
      setSimulateOutage,
      liveRequirementsState,
      refreshLiveRequirements,
      publishLiveRequirement,
      myLiveContributions,
      refreshMyLiveContributions,
      submitLiveContribution,
      listIncomingLiveContributions,
      recordLiveContributionIntake,
      listLiveOrgBatches,
      deliverLiveBatch,
      getLiveSlotAvailability,
      updateLiveContribution,
      assignLiveHubStock,
      resolveLiveBatchDispute,
      reviseLiveRequirementDemand,
      rerouteLiveBatch,
      listLiveShelterRequirements,
      recordLiveExternalDonation,
      listLiveExternalDonations,
      issueLiveHandoverCredential,
      inspectLiveHandoverCredential,
      commitLiveVerifiedHandover,
      getLiveContributionTracking,
      explainLiveSupplyMatching,
      commitLiveExplainableAllocation,
      previewLiveMidRouteReplan,
      commitLiveMidRouteReplan,
      datedCachedPublicNeeds,
      getLiveOpsReliabilitySummary,
      cloudDiscovery,
      publicRequirements,
      origin,
      originLookupError,
      originLoadingGps,
      applyManualOrigin,
      selectPresetOrigin,
      requestGpsOrigin,
      clearOrigin,
      unreadNotificationCount,
      markNotificationRead,
      markAllNotificationsRead,
      createCommitment,
      modifyCommitmentQuantity,
      cancelUserCommitment,
      expireCommitment,
      publishRequirement,
      reviseRequirement,
      recordOffPlatformDonation,
      confirmDirectCommitmentReceipt,
      acceptNgoDropOff,
      registerHubStock,
      allocateHubStockToShelter,
      acceptDeliveryOpportunity,
      confirmDeliveryPickup,
      confirmShelterDeliveryReceipt,
      reportDeliveryFailure,
      reportDeliveryDelay,
      cancelVolunteerTrip,
      verifyHubReturn,
      rerouteDeliveryToShelter,
      reportPlatformIssue,
      resolvePlatformIssue,
      problemsRequiringAttention,
      shiftCarryForwardSummary,
      recordUnverifiedPhoneReport,
      confirmPhoneReport,
      dismissPhoneReport,
      publishShiftHandover,
      acceptShiftHandover,
      resetPlatformDemo,
    ],
  )

  return <PlatformContext.Provider value={value}>{children}</PlatformContext.Provider>
}

export function usePlatform(): PlatformContextValue {
  const ctx = useContext(PlatformContext)
  if (!ctx) throw new Error('usePlatform must be used inside PlatformProvider')
  return ctx
}
