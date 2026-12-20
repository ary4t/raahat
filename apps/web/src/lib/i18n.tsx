import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'

export type AppLanguage = 'en' | 'hi'

const LANG_KEY = 'raahat-language-v1'

const TRANSLATIONS = {
  en: {
    'a11y.skipToMain': 'Skip to main content',
    'route.loading': 'Loading page',
    'nav.explore': 'Explore Needs',
    'nav.ngos': 'Find NGOs',
    'nav.howItWorks': 'How It Works',
    'nav.signIn': 'Sign In',
    'nav.getInvolved': 'Get Involved',
    'nav.dashboard': 'Dashboard',
    'nav.signOut': 'Sign out',
    'hero.badge': 'Local community relief · Public discovery',
    'hero.titleLead': 'Someone nearby needs',
    'hero.titleAccent': 'what you have.',
    'hero.subtitle':
      'Donate supplies directly to a verified shelter or drop them off at a nearby NGO collection centre, with transparent tracking from pledge to physical receipt.',
    'hero.ctaFind': 'Find needs',
    'hero.searchPlaceholder': 'Enter a location, item, or organisation…',
    'explore.eyebrow': 'Explore Needs',
    'explore.title': 'I have something to donate. Who needs it?',
    'ngos.eyebrow': 'Find NGOs · Collection centres',
    'ngos.title': 'Drop off supplies at a verified collection centre',
    'how.eyebrow': 'How It Works',
    'how.title': 'Simple, accountable community relief',
    'offline.banner': 'You are offline — showing saved information. Browsing works offline; new confirmations will wait until your connection returns.',
    'need.iCanHelp': 'I can help',
    'need.viewShelter': 'View shelter',
    'need.seeAlternatives': 'See alternatives',
    'need.fulfilledJustNow': 'Fulfilled just now',
    'need.protectedArea': 'Area only · address protected',
    'progress.receivedLabel': 'received',
    'progress.promisedLabel': 'promised',
    'progress.incomingLabel': 'incoming',
    'progress.openLabel': 'open for donation',
    'progress.arrivedLabel': 'arrived',
    'progress.outstandingLabel': 'physically outstanding',
    'status.critical': 'Critical',
    'status.urgent': 'Urgent',
    'status.normal': 'Open',
    'status.verified': 'Verified',
    'status.pending': 'Pending',
    'status.promised': 'Promised',
    'status.received_by_ngo': 'Received by NGO',
    'status.in_transit': 'In transit',
    'status.received': 'Received',
    'status.cancelled': 'Cancelled',
    'status.expired': 'Expired',
    'notifications.panelHeading': 'Activity & alerts',
    'notifications.unreadUnit': 'unread',
    'notifications.unreadSection': 'Unread',
    'notifications.earlierSection': 'Earlier',
    'notifications.markRead': 'Mark read',
    'notifications.markAllRead': 'Mark all read',
    'notifications.open': 'Open',
    'notifications.refresh': 'Refresh notifications',
    'notifications.offlineNote': 'Showing your saved private updates',
    'notifications.emptyTitle': 'You are all caught up',
    'notifications.emptyBody': 'Updates on your contributions, scheduled drop-offs, receipts, and deliveries appear here once recorded.',
    'notifications.catActionRequired': 'Action needed',
    'notifications.catDeliveries': 'Deliveries',
    'notifications.catDonations': 'Donations',
    'recovery.reportProblem': 'Report a problem',
    'recovery.delay': 'Report a transit or traffic delay',
    'recovery.cancelBeforePickup': 'Cancel before collection',
    'recovery.closedShelter': 'Shelter closed or recipient unavailable',
    'recovery.damagedOrWrong': 'Damaged items or quantity mismatch',
    'recovery.nextStep': 'Next step',
    'donate.confirmedTitle': 'Contribution confirmed',
    'donate.practiceTitle': 'Practice receipt saved',
    'donate.reference': 'Reference',
    'donate.nextStepAppointment': 'Next step & appointment',
    'donate.dropoffDirections': 'Drop-off directions & schedule',
    'donate.backToExplore': 'Back to Explore Needs',
    'donate.viewDashboard': 'View in Dashboard',
    'auth.errUserNotConfirmed': 'Your email is not verified yet. Enter the verification code sent to your inbox.',
    'auth.errNotAuthorized': 'Incorrect email or password. Double-check your details or reset your password below.',
    'auth.errUserNotFound': 'No account found with that email. Use Create account to register first.',
    'auth.errUsernameExists': 'An account already exists with this email. Sign in below instead.',
    'auth.errInvalidPassword': 'Password must be at least 8 characters and include uppercase, lowercase, a number, and a symbol.',
    'auth.errCodeMismatch': 'That verification code does not match. Check the latest email or request a new code.',
    'auth.errExpiredCode': 'That verification code has expired. Request a fresh code below.',
    'auth.errLimitExceeded': 'Too many attempts. Wait a minute before requesting another verification code.',
    'auth.errSignupDisabled': 'Self-registration is currently restricted by the deployed account directory. Sign in with an approved account or try again later.',
    'auth.errDefault': 'Authentication could not be completed. Please try again.',
  },
  hi: {
    'a11y.skipToMain': 'मुख्य सामग्री पर जाएं',
    'route.loading': 'पृष्ठ लोड हो रहा है',
    'nav.explore': 'ज़रूरतें देखें',
    'nav.ngos': 'NGO खोजें',
    'nav.howItWorks': 'कैसे काम करता है',
    'nav.signIn': 'साइन इन',
    'nav.getInvolved': 'जुड़ें',
    'nav.dashboard': 'डैशबोर्ड',
    'nav.signOut': 'साइन आउट',
    'hero.badge': 'सामुदायिक सहायता · बिना लॉगिन देखें',
    'hero.titleLead': 'पास के किसी व्यक्ति को',
    'hero.titleAccent': 'आपकी मदद की ज़रूरत है।',
    'hero.subtitle':
      'सत्यापित आश्रयों को सीधे सामान पहुंचाएं या पास के NGO संग्रह केंद्र पर जमा करें — वादे से रसीद तक पारदर्शी ट्रैकिंग के साथ।',
    'hero.ctaFind': 'ज़रूरतें खोजें',
    'hero.searchPlaceholder': 'स्थान, सामान या संस्था का नाम लिखें…',
    'explore.eyebrow': 'ज़रूरतें देखें',
    'explore.title': 'मेरे पास देने के लिए सामान है। किसे ज़रूरत है?',
    'ngos.eyebrow': 'NGO और संग्रह केंद्र',
    'ngos.title': 'सत्यापित संग्रह केंद्र पर सामान जमा करें',
    'how.eyebrow': 'कैसे काम करता है',
    'how.title': 'सरल और पारदर्शी सामुदायिक सहायता',
    'offline.banner': 'आप ऑफ़लाइन हैं — सहेजी गई जानकारी दिखाई जा रही है। नई पुष्टि नेटवर्क वापस आने पर ही हो सकेगी।',
    'need.iCanHelp': 'मैं मदद कर सकता हूँ',
    'need.viewShelter': 'आश्रय देखें',
    'need.seeAlternatives': 'विकल्प देखें',
    'need.fulfilledJustNow': 'अभी पूरा हुआ',
    'need.protectedArea': 'केवल क्षेत्र · पता सुरक्षित',
    'progress.receivedLabel': 'प्राप्त',
    'progress.promisedLabel': 'वादा किया',
    'progress.incomingLabel': 'आ रहा है',
    'progress.openLabel': 'दान के लिए शेष',
    'progress.arrivedLabel': 'पहुंचा',
    'progress.outstandingLabel': 'भौतिक रूप से शेष',
    'status.critical': 'अति आवश्यक',
    'status.urgent': 'तत्काल',
    'status.normal': 'खुला',
    'status.verified': 'सत्यापित',
    'status.pending': 'लंबित',
    'status.promised': 'वादा किया',
    'status.received_by_ngo': 'NGO द्वारा प्राप्त',
    'status.in_transit': 'रास्ते में',
    'status.received': 'प्राप्त हुआ',
    'status.cancelled': 'रद्द',
    'status.expired': 'समय समाप्त',
    'notifications.panelHeading': 'गतिविधि और सूचनाएं',
    'notifications.unreadUnit': 'अपठित',
    'notifications.unreadSection': 'अपठित',
    'notifications.earlierSection': 'पहले की',
    'notifications.markRead': 'पठित करें',
    'notifications.markAllRead': 'सभी पठित करें',
    'notifications.open': 'खोलें',
    'notifications.refresh': 'सूचनाएं ताज़ा करें',
    'notifications.offlineNote': 'सहेजे गए निजी अपडेट दिखाए जा रहे हैं',
    'notifications.emptyTitle': 'सभी सूचनाएं पढ़ ली गई हैं',
    'notifications.emptyBody': 'आपके योगदान, अपॉइंटमेंट, रसीद और डिलीवरी की जानकारी रिकॉर्ड होने पर यहाँ दिखेगी।',
    'notifications.catActionRequired': 'कार्रवाई आवश्यक',
    'notifications.catDeliveries': 'डिलीवरी',
    'notifications.catDonations': 'दान',
    'recovery.reportProblem': 'समस्या दर्ज करें',
    'recovery.delay': 'रास्ते में देरी की सूचना दें',
    'recovery.cancelBeforePickup': 'पिकअप से पहले रद्द करें',
    'recovery.closedShelter': 'आश्रय बंद है या प्राप्तकर्ता उपलब्ध नहीं',
    'recovery.damagedOrWrong': 'क्षतिग्रस्त सामान या मात्रा में अंतर',
    'recovery.nextStep': 'अगला कदम',
    'donate.confirmedTitle': 'योगदान की पुष्टि हो गई',
    'donate.practiceTitle': 'अभ्यास रसीद सहेजी गई',
    'donate.reference': 'संदर्भ संख्या',
    'donate.nextStepAppointment': 'अगला कदम और अपॉइंटमेंट',
    'donate.dropoffDirections': 'ड्रॉप-ऑफ़ पता और समय',
    'donate.backToExplore': 'ज़रूरतें देखें पर लौटें',
    'donate.viewDashboard': 'डैशबोर्ड में देखें',
    'auth.errUserNotConfirmed': 'आपका ईमेल अभी सत्यापित नहीं है। इनबॉक्स में भेजा गया सत्यापन कोड दर्ज करें।',
    'auth.errNotAuthorized': 'ईमेल या पासवर्ड गलत है। कृपया विवरण जांचें या नीचे पासवर्ड रीसेट करें।',
    'auth.errUserNotFound': 'इस ईमेल से कोई खाता नहीं मिला। पहले नया खाता बनाएं।',
    'auth.errUsernameExists': 'इस ईमेल से पहले ही खाता मौजूद है। कृपया साइन इन करें।',
    'auth.errInvalidPassword': 'पासवर्ड कम से कम 8 अक्षरों का होना चाहिए (बड़ा, छोटा अक्षर, अंक और चिह्न सहित)।',
    'auth.errCodeMismatch': 'यह सत्यापन कोड मेल नहीं खाता। नया ईमेल जांचें या नया कोड मंगवाएं।',
    'auth.errExpiredCode': 'इस कोड की समय-सीमा समाप्त हो गई है। कृपया नया कोड मंगवाएं।',
    'auth.errLimitExceeded': 'बहुत अधिक प्रयास हुए। कृपया एक मिनट बाद पुनः प्रयास करें।',
    'auth.errSignupDisabled': 'इस वातावरण में नया पंजीकरण प्रतिबंधित है। कृपया स्वीकृत खाते से साइन इन करें।',
    'auth.errDefault': 'प्रमाणीकरण पूरा नहीं हो सका। कृपया पुनः प्रयास करें।',
  },
} as const

export type TranslationKey = keyof typeof TRANSLATIONS.en

interface I18nContextValue {
  lang: AppLanguage
  setLang: (lang: AppLanguage) => void
  toggleLang: () => void
  t: (key: TranslationKey) => string
}

const I18nContext = createContext<I18nContextValue | null>(null)

export function translateByKey(key: TranslationKey, lang: AppLanguage = 'en'): string {
  return TRANSLATIONS[lang][key] ?? TRANSLATIONS.en[key]
}

export function translateAuthErrorCode(name: string, rawMessage: string, lang: AppLanguage = 'en'): string {
  if (name === 'UserNotConfirmedException') return translateByKey('auth.errUserNotConfirmed', lang)
  if (name === 'NotAuthorizedException') return translateByKey('auth.errNotAuthorized', lang)
  if (name === 'UserNotFoundException') return translateByKey('auth.errUserNotFound', lang)
  if (name === 'UsernameExistsException') return translateByKey('auth.errUsernameExists', lang)
  if (name === 'InvalidPasswordException') return translateByKey('auth.errInvalidPassword', lang)
  if (name === 'CodeMismatchException') return translateByKey('auth.errCodeMismatch', lang)
  if (name === 'ExpiredCodeException') return translateByKey('auth.errExpiredCode', lang)
  if (name === 'LimitExceededException') return translateByKey('auth.errLimitExceeded', lang)
  if (/SignUp is not permitted/i.test(rawMessage)) return translateByKey('auth.errSignupDisabled', lang)
  return rawMessage || translateByKey('auth.errDefault', lang)
}

export function formatLocalDateTimeIST(isoOrLabel: string, lang: AppLanguage = 'en'): string {
  const parsed = Date.parse(isoOrLabel)
  if (Number.isNaN(parsed)) return isoOrLabel
  return new Date(parsed).toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN', {
    timeZone: 'Asia/Kolkata',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function formatReadableQuantity(qty: number, unit: string | undefined, lang: AppLanguage = 'en'): string {
  const formatted = new Intl.NumberFormat(lang === 'hi' ? 'hi-IN' : 'en-IN').format(qty)
  return unit ? `${formatted} ${unit}` : formatted
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<AppLanguage>(() => {
    try {
      const saved = localStorage.getItem(LANG_KEY)
      if (saved === 'hi' || saved === 'en') return saved
    } catch {
      // Ignore storage restrictions.
    }
    return 'en'
  })

  useEffect(() => {
    document.documentElement.lang = lang
    try {
      localStorage.setItem(LANG_KEY, lang)
    } catch {
      // Ignore storage restrictions.
    }
  }, [lang])

  const setLang = useCallback((next: AppLanguage) => setLangState(next), [])
  const toggleLang = useCallback(() => setLangState(curr => (curr === 'en' ? 'hi' : 'en')), [])

  const t = useCallback((key: TranslationKey) => translateByKey(key, lang), [lang])

  const value = useMemo(() => ({ lang, setLang, toggleLang, t }), [lang, setLang, toggleLang, t])

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext)
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider')
  return ctx
}

export function useI18nOptional(): I18nContextValue {
  const ctx = useContext(I18nContext)
  return (
    ctx ?? {
      lang: 'en',
      setLang: () => {},
      toggleLang: () => {},
      t: key => translateByKey(key, 'en'),
    }
  )
}
