import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'

export type AppLanguage = 'en' | 'hi'

const LANG_KEY = 'raahat-language-v1'

const TRANSLATIONS = {
  en: {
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
      'Discover verified shelter needs near you, donate warm essentials or dry rations, and help your community with clear, honest tracking from drop-off to receipt.',
    'hero.ctaFind': 'Find needs',
    'hero.searchPlaceholder': 'Enter a location, item, or organisation…',
    'explore.eyebrow': 'Explore Needs',
    'explore.title': 'I have something to donate. Who needs it?',
    'ngos.eyebrow': 'Find NGOs · Collection centres',
    'ngos.title': 'Drop off supplies at a verified collection centre',
    'how.eyebrow': 'How It Works',
    'how.title': 'Simple, accountable community relief',
    'offline.banner': 'You are offline — showing saved information. Browsing works offline; new confirmations will wait until your connection returns.',
  },
  hi: {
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
      'अपने आस-पास के सत्यापित आश्रयों की ज़रूरतें देखें, कंबल, कपड़े या राशन दान करें, और ड्रॉप-ऑफ से रसीद तक पारदर्शी ट्रैकिंग पाएं।',
    'hero.ctaFind': 'ज़रूरतें खोजें',
    'hero.searchPlaceholder': 'स्थान, सामान या संस्था का नाम लिखें…',
    'explore.eyebrow': 'ज़रूरतें देखें',
    'explore.title': 'मेरे पास देने के लिए सामान है। किसे ज़रूरत है?',
    'ngos.eyebrow': 'NGO और संग्रह केंद्र',
    'ngos.title': 'सत्यापित संग्रह केंद्र पर सामान जमा करें',
    'how.eyebrow': 'कैसे काम करता है',
    'how.title': 'सरल और पारदर्शी सामुदायिक सहायता',
    'offline.banner': 'आप ऑफ़लाइन हैं — सहेजी गई जानकारी दिखाई जा रही है। नई पुष्टि नेटवर्क वापस आने पर ही हो सकेगी।',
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

  const t = useCallback((key: TranslationKey) => TRANSLATIONS[lang][key] ?? TRANSLATIONS.en[key], [lang])

  const value = useMemo(() => ({ lang, setLang, toggleLang, t }), [lang, setLang, toggleLang, t])

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext)
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider')
  return ctx
}
