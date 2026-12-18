export type DispatchLocale = 'en' | 'hi'

const STATUS_LABELS: Record<string, Record<DispatchLocale, string>> = {
  available: {
    en: 'Available at yard (ready to claim)',
    hi: 'उपलब्ध (यार्ड में रखा है — क्लेम के लिए तैयार)',
  },
  reserved: {
    en: 'Reserved (held for assigned volunteer — not yet picked up)',
    hi: 'आरक्षित (स्वयंसेवक के नाम पर रोका गया — अभी उठाया नहीं गया)',
  },
  'in transit': {
    en: 'Collected / In transit (with volunteer)',
    hi: 'संग्रह हो गया / रास्ते में (सप्लाई स्वयंसेवक के पास है)',
  },
  delivered: {
    en: 'Received (confirmed by shelter)',
    hi: 'प्राप्त हुआ (शेल्टर द्वारा पक्का किया गया)',
  },
  'return-pending': {
    en: 'Return pending yard verification',
    hi: 'वापसी जांच लंबित (यार्ड पर गिनती बाकी)',
  },
  damaged: {
    en: 'Verified damaged (removed from stock)',
    hi: 'क्षतिग्रस्त (स्टॉक से हटाया गया)',
  },
}

const UI_COPY = {
  en: {
    title: 'Field Dispatch & Verification',
    langToggle: 'हिंदी में देखें',
    voiceDraftBtn: 'Voice draft (review before submit)',
    voiceListening: 'Listening… review text before saving',
    voiceUnsupported: 'Voice input unavailable — type or pick a quick note',
    gateDirections: 'Open directions (no GPS permission needed)',
    entrancePinLabel: 'Verified entrance pin',
    handoffCodeLabel: 'Delivery verification QR / short code',
    scanPlaceholder: 'Enter or scan code (e.g. RHT-BR001A-01)',
    verifyCodeBtn: 'Inspect code (no stock change)',
    confirmWithCodeBtn: 'Confirm receipt with code',
    combinedTitle: 'M11 · 2-Stop combined pre-pickup claim',
    previewCombinedBtn: 'Preview 2-stop plan',
    acceptCombinedBtn: 'Confirm 2-stop claim',
    dockTitle: 'M11 · Shared handoff dock slot lease (10m)',
    acquireDockBtn: 'Reserve dock slot (10m)',
    renewDockBtn: 'Renew lease (+10m)',
    releaseDockBtn: 'Release slot',
    cutoffConfirmedBy: 'Confirmed by',
    cutoffLeaveBy: 'Leave by',
    cutoffNeedsReview: 'Needs review — cutoff passed or estimate unknown',
  },
  hi: {
    title: 'फ़ील्ड डिस्पैच और सत्यापन',
    langToggle: 'Switch to English',
    voiceDraftBtn: 'बोलकर ड्राफ़्ट लिखें (सेव से पहले जांचें)',
    voiceListening: 'सुन रहा है… सबमिट से पहले टेक्स्ट जांच लें',
    voiceUnsupported: 'वॉइस इनपुट उपलब्ध नहीं — टाइप करें या शॉर्ट नोट चुनें',
    gateDirections: 'मैप दिशा खोलें (GPS अनुमति के बिना)',
    entrancePinLabel: 'सत्यापित गेट पिन',
    handoffCodeLabel: 'डिलीवरी सत्यापन QR / शॉर्ट कोड',
    scanPlaceholder: 'कोड दर्ज या स्कैन करें (जैसे RHT-BR001A-01)',
    verifyCodeBtn: 'कोड जांचें (स्टॉक नहीं बदलेगा)',
    confirmWithCodeBtn: 'कोड के साथ प्राप्ति पक्की करें',
    combinedTitle: 'M11 · 2-शेल्टर संयुक्त क्लेम (पिकअप से पहले)',
    previewCombinedBtn: '2-स्टॉप प्लान देखें',
    acceptCombinedBtn: '2-स्टॉप क्लेम पक्का करें',
    dockTitle: 'M11 · साझा हैंडऑफ़ डॉक स्लॉट लीज़ (10 मिनट)',
    acquireDockBtn: 'डॉक स्लॉट लें (10m)',
    renewDockBtn: 'लीज़ बढ़ाएं (+10m)',
    releaseDockBtn: 'स्लॉट छोड़ें',
    cutoffConfirmedBy: 'पुष्टि कर्ता',
    cutoffLeaveBy: 'निकलने की अंतिम सीमा',
    cutoffNeedsReview: 'समीक्षा आवश्यक — समय सीमा पार या अनुमान अज्ञात',
  },
} as const

export function translateCustodyStatus(status: string, locale: DispatchLocale): string {
  return STATUS_LABELS[status]?.[locale] ?? status
}

export function fieldText(locale: DispatchLocale) {
  return UI_COPY[locale]
}
