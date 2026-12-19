export const DEFAULT_DESTINATION_TIMEZONE = 'Asia/Kolkata'
export const DEFAULT_LEAD_TIME_MINUTES = 30
export const DEFAULT_SLOT_CAPACITY = 5

export interface AppointmentSlotTemplate {
  id: 'morning' | 'afternoon' | 'evening'
  label: string
  startMinutes: number
  endMinutes: number
}

export const APPOINTMENT_SLOTS: readonly AppointmentSlotTemplate[] = [
  { id: 'morning', label: 'Morning · 10:00 AM – 1:00 PM', startMinutes: 10 * 60, endMinutes: 13 * 60 },
  { id: 'afternoon', label: 'Afternoon · 2:00 PM – 5:00 PM', startMinutes: 14 * 60, endMinutes: 17 * 60 },
  { id: 'evening', label: 'Evening · 5:30 PM – 8:00 PM', startMinutes: 17 * 60 + 30, endMinutes: 20 * 60 },
] as const

export interface DestinationScheduleConfig {
  id: string
  timeZone: string
  openMinutes: number
  closeMinutes: number
  closedWeekdays: number[] // 0 = Sun ... 6 = Sat
  closedDates?: string[]
  temporarilyClosed?: boolean
  leadTimeMinutes: number
  maxPerSlot: number
}

export const DESTINATION_SCHEDULES: Record<string, DestinationScheduleConfig> = {
  'ngo-saanjh': {
    id: 'ngo-saanjh',
    timeZone: DEFAULT_DESTINATION_TIMEZONE,
    openMinutes: 9 * 60,
    closeMinutes: 20 * 60,
    closedWeekdays: [],
    leadTimeMinutes: DEFAULT_LEAD_TIME_MINUTES,
    maxPerSlot: 6,
  },
  'ngo-asha-kiran': {
    id: 'ngo-asha-kiran',
    timeZone: DEFAULT_DESTINATION_TIMEZONE,
    openMinutes: 10 * 60,
    closeMinutes: 19 * 60,
    closedWeekdays: [0], // Closed Sundays
    leadTimeMinutes: DEFAULT_LEAD_TIME_MINUTES,
    maxPerSlot: 5,
  },
  'ngo-hamdard': {
    id: 'ngo-hamdard',
    timeZone: DEFAULT_DESTINATION_TIMEZONE,
    openMinutes: 8 * 60 + 30,
    closeMinutes: 19 * 60 + 30,
    closedWeekdays: [],
    leadTimeMinutes: DEFAULT_LEAD_TIME_MINUTES,
    maxPerSlot: 5,
  },
  'shelter-basera': {
    id: 'shelter-basera',
    timeZone: DEFAULT_DESTINATION_TIMEZONE,
    openMinutes: 9 * 60,
    closeMinutes: 21 * 60,
    closedWeekdays: [],
    leadTimeMinutes: DEFAULT_LEAD_TIME_MINUTES,
    maxPerSlot: 5,
  },
  'shelter-umeed': {
    id: 'shelter-umeed',
    timeZone: DEFAULT_DESTINATION_TIMEZONE,
    openMinutes: 9 * 60,
    closeMinutes: 20 * 60,
    closedWeekdays: [],
    leadTimeMinutes: DEFAULT_LEAD_TIME_MINUTES,
    maxPerSlot: 5,
  },
  'shelter-seva-kunj': {
    id: 'shelter-seva-kunj',
    timeZone: DEFAULT_DESTINATION_TIMEZONE,
    openMinutes: 9 * 60,
    closeMinutes: 19 * 60,
    closedWeekdays: [],
    leadTimeMinutes: DEFAULT_LEAD_TIME_MINUTES,
    maxPerSlot: 5,
  },
  'shelter-navjyoti': {
    id: 'shelter-navjyoti',
    timeZone: DEFAULT_DESTINATION_TIMEZONE,
    openMinutes: 9 * 60 + 30,
    closeMinutes: 18 * 60 + 30,
    closedWeekdays: [],
    leadTimeMinutes: DEFAULT_LEAD_TIME_MINUTES,
    maxPerSlot: 4,
  },
  'shelter-nirmal': {
    id: 'shelter-nirmal',
    timeZone: DEFAULT_DESTINATION_TIMEZONE,
    openMinutes: 16 * 60,
    closeMinutes: 21 * 60 + 30,
    closedWeekdays: [],
    leadTimeMinutes: DEFAULT_LEAD_TIME_MINUTES,
    maxPerSlot: 4,
  },
}

const WEEKDAY_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
}

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export function getDestinationClockParts(nowIso: string, timeZone = DEFAULT_DESTINATION_TIMEZONE): {
  year: number
  month: number
  day: number
  dateIso: string
  weekday: number
  minutesOfDay: number
} {
  const d = new Date(nowIso)
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d)

  const readPart = (type: string) => parts.find(p => p.type === type)?.value ?? ''
  const year = Number(readPart('year'))
  const month = Number(readPart('month'))
  const day = Number(readPart('day'))
  const hour = Number(readPart('hour')) % 24
  const minute = Number(readPart('minute'))
  const weekday = WEEKDAY_INDEX[readPart('weekday')] ?? 0
  const dateIso = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  return {
    year,
    month,
    day,
    dateIso,
    weekday,
    minutesOfDay: hour * 60 + minute,
  }
}

export function getDestinationSchedule(destinationId: string): DestinationScheduleConfig {
  return (
    DESTINATION_SCHEDULES[destinationId] ?? {
      id: destinationId,
      timeZone: DEFAULT_DESTINATION_TIMEZONE,
      openMinutes: 9 * 60,
      closeMinutes: 20 * 60,
      closedWeekdays: [],
      leadTimeMinutes: DEFAULT_LEAD_TIME_MINUTES,
      maxPerSlot: DEFAULT_SLOT_CAPACITY,
    }
  )
}

export function slotIdFromLabel(slotLabel: string): AppointmentSlotTemplate['id'] | null {
  const matched = APPOINTMENT_SLOTS.find(s => s.id === slotLabel || s.label === slotLabel)
  if (matched) return matched.id
  const lower = slotLabel.toLowerCase()
  if (lower.includes('morning')) return 'morning'
  if (lower.includes('afternoon')) return 'afternoon'
  if (lower.includes('evening')) return 'evening'
  return null
}

export function slotKey(dateIso: string, slotId: AppointmentSlotTemplate['id']): string {
  return `${dateIso}#${slotId}`
}

export type SlotUnavailableReason = 'closed' | 'outside_hours' | 'past_cutoff' | 'full' | 'past_date'

export interface EvaluatedSlot {
  dateIso: string
  slotId: AppointmentSlotTemplate['id']
  label: string
  available: boolean
  reason?: SlotUnavailableReason
  booked: number
  maxCapacity: number
  remainingCapacity: number
}

export interface EvaluatedDaySchedule {
  dateIso: string
  label: string
  closed: boolean
  slots: EvaluatedSlot[]
}

export interface DestinationAvailabilityResult {
  timeZone: string
  nowDateIso: string
  nowMinutes: number
  days: EvaluatedDaySchedule[]
  earliestFeasible: { dateIso: string; dateLabel: string; slotId: AppointmentSlotTemplate['id']; slotLabel: string } | null
}

export function evaluateDestinationSchedule(input: {
  destinationId: string
  nowIso: string
  dayCount?: number
  bookedBySlotKey?: Record<string, number>
  overrideConfig?: Partial<DestinationScheduleConfig>
}): DestinationAvailabilityResult {
  const base = getDestinationSchedule(input.destinationId)
  const cfg: DestinationScheduleConfig = { ...base, ...input.overrideConfig }
  const clock = getDestinationClockParts(input.nowIso, cfg.timeZone)
  const count = Math.max(1, Math.min(7, input.dayCount ?? 4))
  const bookedMap = input.bookedBySlotKey ?? {}

  const days: EvaluatedDaySchedule[] = []
  let earliestFeasible: DestinationAvailabilityResult['earliestFeasible'] = null

  for (let i = 0; i < count; i += 1) {
    const utcDay = new Date(Date.UTC(clock.year, clock.month - 1, clock.day + i))
    const y = utcDay.getUTCFullYear()
    const m = utcDay.getUTCMonth() + 1
    const d = utcDay.getUTCDate()
    const weekday = utcDay.getUTCDay()
    const dateIso = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    const shortDate = `${d} ${MONTHS_SHORT[m - 1]}`
    const dayLabel =
      i === 0 ? `Today (${shortDate})` : i === 1 ? `Tomorrow (${shortDate})` : `${WEEKDAYS_SHORT[weekday]}, ${shortDate}`

    const dayClosed =
      Boolean(cfg.temporarilyClosed) ||
      cfg.closedWeekdays.includes(weekday) ||
      Boolean(cfg.closedDates?.includes(dateIso))

    const slots: EvaluatedSlot[] = APPOINTMENT_SLOTS.map(slot => {
      const booked = Math.max(0, bookedMap[slotKey(dateIso, slot.id)] ?? 0)
      const maxCapacity = Math.max(1, cfg.maxPerSlot)
      const remainingCapacity = Math.max(0, maxCapacity - booked)

      if (dayClosed) {
        return { dateIso, slotId: slot.id, label: slot.label, available: false, reason: 'closed', booked, maxCapacity, remainingCapacity: 0 }
      }
      if (slot.startMinutes < cfg.openMinutes || slot.endMinutes > cfg.closeMinutes) {
        return { dateIso, slotId: slot.id, label: slot.label, available: false, reason: 'outside_hours', booked, maxCapacity, remainingCapacity: 0 }
      }
      if (i === 0 && clock.minutesOfDay + cfg.leadTimeMinutes >= slot.endMinutes) {
        return { dateIso, slotId: slot.id, label: slot.label, available: false, reason: 'past_cutoff', booked, maxCapacity, remainingCapacity: 0 }
      }
      if (remainingCapacity <= 0) {
        return { dateIso, slotId: slot.id, label: slot.label, available: false, reason: 'full', booked, maxCapacity, remainingCapacity: 0 }
      }
      const res: EvaluatedSlot = {
        dateIso,
        slotId: slot.id,
        label: slot.label,
        available: true,
        booked,
        maxCapacity,
        remainingCapacity,
      }
      if (!earliestFeasible) {
        earliestFeasible = {
          dateIso,
          dateLabel: dayLabel,
          slotId: slot.id,
          slotLabel: slot.label,
        }
      }
      return res
    })

    days.push({
      dateIso,
      label: dayClosed ? `${dayLabel} · Closed` : dayLabel,
      closed: dayClosed,
      slots,
    })
  }

  return {
    timeZone: cfg.timeZone,
    nowDateIso: clock.dateIso,
    nowMinutes: clock.minutesOfDay,
    days,
    earliestFeasible,
  }
}

export function validateSelectedSlot(input: {
  destinationId: string
  slotDate: string
  slotTime: string
  nowIso: string
  bookedBySlotKey?: Record<string, number>
  overrideConfig?: Partial<DestinationScheduleConfig>
}):
  | { ok: true; dateIso: string; slotId: AppointmentSlotTemplate['id']; maxCapacity: number; booked: number }
  | {
      ok: false
      code: 'CONFLICT' | 'INVALID_INPUT'
      message: string
      alternative?: DestinationAvailabilityResult['earliestFeasible']
    } {
  const schedule = evaluateDestinationSchedule({
    destinationId: input.destinationId,
    nowIso: input.nowIso,
    dayCount: 4,
    bookedBySlotKey: input.bookedBySlotKey,
    overrideConfig: input.overrideConfig,
  })
  const parsedSlotId = slotIdFromLabel(input.slotTime)
  if (!parsedSlotId) {
    return {
      ok: false,
      code: 'INVALID_INPUT',
      message: 'Select a recognised appointment window.',
      alternative: schedule.earliestFeasible,
    }
  }

  // Match either YYYY-MM-DD directly or formatted label like "Today (20 Dec)"
  const matchedDay = schedule.days.find(
    d => d.dateIso === input.slotDate || d.label.startsWith(input.slotDate.split(' · ')[0]),
  )
  if (!matchedDay) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(input.slotDate) && input.slotDate < schedule.nowDateIso) {
      return {
        ok: false,
        code: 'CONFLICT',
        message: 'Selected appointment date has already passed in the destination timezone.',
        alternative: schedule.earliestFeasible,
      }
    }
    return {
      ok: false,
      code: 'INVALID_INPUT',
      message: 'Choose Today, Tomorrow, or an upcoming listed date.',
      alternative: schedule.earliestFeasible,
    }
  }

  const slot = matchedDay.slots.find(s => s.slotId === parsedSlotId)!
  if (!slot.available) {
    const altText = schedule.earliestFeasible
      ? ` Try ${schedule.earliestFeasible.dateLabel} (${schedule.earliestFeasible.slotLabel}).`
      : ''
    if (slot.reason === 'full') {
      return {
        ok: false,
        code: 'CONFLICT',
        message: `That appointment slot just filled (${slot.booked}/${slot.maxCapacity} booked).${altText}`,
        alternative: schedule.earliestFeasible,
      }
    }
    if (slot.reason === 'past_cutoff') {
      return {
        ok: false,
        code: 'CONFLICT',
        message: `That appointment window has passed for ${matchedDay.dateIso} (${schedule.timeZone}).${altText}`,
        alternative: schedule.earliestFeasible,
      }
    }
    return {
      ok: false,
      code: 'CONFLICT',
      message: `${input.destinationId} is closed or outside opening hours for ${matchedDay.label}.${altText}`,
      alternative: schedule.earliestFeasible,
    }
  }

  return {
    ok: true,
    dateIso: matchedDay.dateIso,
    slotId: slot.slotId,
    maxCapacity: slot.maxCapacity,
    booked: slot.booked,
  }
}
