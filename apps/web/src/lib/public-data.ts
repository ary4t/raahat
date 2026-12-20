import type { DistanceKind, GeoCoordinates } from '@raahat/workflow'

export type NeedUrgency = 'normal' | 'urgent' | 'critical'
export type VerificationState = 'verified' | 'pending_verification' | 'action_required'

export type NeedCategory =
  | 'Blankets'
  | 'Clothing'
  | 'Food'
  | 'Medicines'
  | 'Hygiene Products'
  | 'Other Essentials'

export const NEED_CATEGORIES: readonly NeedCategory[] = [
  'Blankets',
  'Clothing',
  'Food',
  'Medicines',
  'Hygiene Products',
  'Other Essentials',
] as const

export interface ShelterRequirement {
  id: string
  shelterId: string
  shelterName: string
  area: string
  distanceKm: number | null
  distanceKind?: DistanceKind
  addressPrivacy?: 'public' | 'protected'
  publicCoordinates?: GeoCoordinates | null
  verified: boolean
  verificationStatus?: VerificationState
  category: NeedCategory
  itemTitle: string
  conditionAccepted: string
  requested: number
  received: number
  promised: number
  deadlineLabel: string
  deadlineHours: number
  urgency: NeedUrgency
  addedDaysAgo: number
  imageUrl: string
  imageAlt: string
  mapPosition: { x: number; y: number }
}

export interface ShelterGalleryPhoto {
  url: string
  alt: string
  caption: string
}

export interface ShelterSummary {
  id: string
  name: string
  area: string
  distanceKm: number | null
  distanceKind?: DistanceKind
  addressPrivacy?: 'public' | 'protected'
  publicCoordinates?: GeoCoordinates | null
  verified: boolean
  verificationStatus?: VerificationState
  verificationNote?: string
  operationalStatus?: 'open' | 'closed'
  closureReason?: string
  intro: string
  aboutDetails: string
  servingSummary: string
  acceptsUsedItems: boolean
  conditionPolicy: string
  acceptedCategories: NeedCategory[]
  directDeliveryAvailable: boolean
  directDeliveryHours: string
  partnerNgos: Array<{ id: string; name: string; area: string }>
  publicAddressApproved: boolean
  publicLocationNote: string
  directionsText: string
  privacyNote: string
  coverImageUrl: string
  gallery: ShelterGalleryPhoto[]
}

export interface CollectionCentreSummary {
  id: string
  name: string
  area: string
  distanceKm: number | null
  distanceKind?: DistanceKind
  publicCoordinates?: GeoCoordinates | null
  verified: boolean
  verificationStatus?: VerificationState
  verificationNote?: string
  hours: string
  acceptedCategories: NeedCategory[]
  capacityStatus: string
  capacityFull?: boolean
  serviceAreas?: string
  partnerSheltersCount: number
  about: string
  dropOffAddress: string
  directions: string
  custodyNote: string
  partnerShelters: Array<{ id: string; name: string; area: string }>
  imageUrl: string
  imageAlt: string
  mapPosition: { x: number; y: number }
  searchKeywords: string[]
}

export const SHELTER_SUMMARIES: Record<string, ShelterSummary> = {
  'shelter-basera': {
    id: 'shelter-basera',
    name: 'Basera Night Shelter',
    area: 'Kashmere Gate, North Delhi',
    distanceKm: null,
    addressPrivacy: 'public',
    publicCoordinates: { lat: 28.6675, lng: 77.2286 },
    verified: true,
    intro:
      'Provides safe overnight beds, warm bedding, and evening meals for daily-wage workers and elderly residents near North Delhi transit hubs.',
    aboutDetails:
      'Operated year-round with dedicated winter capacity expansion from November to February. Every donated item is checked at the reception desk and logged so donors and partner NGOs know exactly what reached guests.',
    servingSummary: 'Up to 90 overnight guests · Verified municipal partner',
    acceptsUsedItems: true,
    conditionPolicy: 'Clean, freshly washed blankets and winter jackets with working zips/buttons. Packaged dry food must be sealed.',
    acceptedCategories: ['Blankets', 'Clothing', 'Food'],
    directDeliveryAvailable: true,
    directDeliveryHours: 'Daily · 8:00 AM – 8:30 PM',
    partnerNgos: [
      { id: 'ngo-saanjh', name: 'Saanjh Relief Hub', area: 'Connaught Place (1.4 km)' },
      { id: 'ngo-asha-kiran', name: 'Aasha Kiran Collection Centre', area: 'Rohini Sector 7 (3.9 km)' },
    ],
    publicAddressApproved: true,
    publicLocationNote: 'Public gate reception beside Kashmere Gate Metro Gate 3, Ring Road service lane.',
    directionsText:
      'Exit Kashmere Gate Metro Gate 3, walk 120 metres east along the service lane beside the municipal community hall. Look for the blue reception board at the main courtyard gate.',
    privacyNote: 'Public reception desk address is approved for direct donor drop-offs; guest dormitories remain private.',
    coverImageUrl: '/images/shelter-blankets-warmth.jpg',
    gallery: [
      {
        url: '/images/shelter-blankets-warmth.jpg',
        alt: 'Coordinators organizing neatly stacked woollen blankets inside Basera Night Shelter',
        caption: 'Morning bedding preparation & shelf count',
      },
      {
        url: '/images/hero-community-relief.jpg',
        alt: 'Volunteers packing labelled winter relief boxes at a partner community centre',
        caption: 'Volunteer-packed winter bundles before dispatch',
      },
      {
        url: '/images/shelter-food-kits.jpg',
        alt: 'Sealed dry ration kits organized inside crates for evening distribution',
        caption: 'Dry ration & evening meal prep area',
      },
    ],
  },
  'shelter-umeed': {
    id: 'shelter-umeed',
    name: 'Umeed Women & Child Shelter',
    area: 'Lajpat Nagar II, South Delhi',
    distanceKm: null,
    distanceKind: 'protected_area',
    addressPrivacy: 'protected',
    publicCoordinates: null,
    verified: true,
    intro:
      'Supports women and children in transition with safe accommodation, winter clothing, hygiene essentials, and school continuity support.',
    aboutDetails:
      'Runs residential support rooms, an on-site learning corner for children, and health check-ins. To safeguard families, all visitor drop-offs go through the security desk or an authorised partner NGO.',
    servingSummary: '42 women & children residents · Registered charitable trust',
    acceptsUsedItems: true,
    conditionPolicy: 'Gently used or new winter clothing sorted by size; hygiene and medical essentials must be factory-sealed.',
    acceptedCategories: ['Clothing', 'Hygiene Products', 'Blankets'],
    directDeliveryAvailable: true,
    directDeliveryHours: 'Mon – Sun · 10:00 AM – 6:00 PM (security desk check-in)',
    partnerNgos: [
      { id: 'ngo-saanjh', name: 'Saanjh Relief Hub', area: 'Connaught Place (1.4 km)' },
      { id: 'ngo-hamdard', name: 'Hamdard Care Point', area: 'Okhla Phase II (6.2 km)' },
    ],
    publicAddressApproved: false,
    publicLocationNote: 'General neighbourhood: Lajpat Nagar II, South Delhi.',
    directionsText:
      'Exact street address and gate contact are shared only after your donation slot is confirmed, or you can drop off directly at Saanjh Relief Hub or Hamdard Care Point.',
    privacyNote: 'Exact street address, personal phone numbers, and resident photos are hidden to protect women and children.',
    coverImageUrl: '/images/hero-community-relief.jpg',
    gallery: [
      {
        url: '/images/hero-community-relief.jpg',
        alt: 'Volunteers sorting clean winter donations in a bright community hub',
        caption: 'Volunteer sorting table (off-site community intake)',
      },
      {
        url: '/images/shelter-blankets-warmth.jpg',
        alt: 'Warm blankets stacked neatly on wooden shelves',
        caption: 'Storage room inventory check',
      },
    ],
  },
  'shelter-seva-kunj': {
    id: 'shelter-seva-kunj',
    name: 'Seva Kunj Community Home',
    area: 'Mayur Vihar Phase 1, East Delhi',
    distanceKm: null,
    addressPrivacy: 'public',
    publicCoordinates: { lat: 28.609, lng: 77.2945 },
    verified: true,
    intro:
      'Runs an evening community kitchen and senior care wing serving low-income families across East Delhi.',
    aboutDetails:
      'Focuses on nutrition kits for elderly residents living alone and daily hot meals during peak cold-wave weeks.',
    servingSummary: '60+ senior households & community kitchen',
    acceptsUsedItems: false,
    conditionPolicy: 'Food kits and dry rations must be commercially sealed and within expiry dates.',
    acceptedCategories: ['Food', 'Blankets'],
    directDeliveryAvailable: true,
    directDeliveryHours: 'Daily · 9:00 AM – 7:00 PM',
    partnerNgos: [{ id: 'ngo-hamdard', name: 'Hamdard Care Point', area: 'Okhla Phase II (6.2 km)' }],
    publicAddressApproved: true,
    publicLocationNote: 'Community Hall Courtyard, Block B, Mayur Vihar Phase 1.',
    directionsText:
      'Located 300 metres from Mayur Vihar Phase 1 Metro Station beside the Neighbourhood Welfare Courtyard. Vehicle unloading bay is open during daytime hours.',
    privacyNote: 'Courtyard reception desk is public; senior home addresses remain confidential.',
    coverImageUrl: '/images/shelter-food-kits.jpg',
    gallery: [
      {
        url: '/images/shelter-food-kits.jpg',
        alt: 'Volunteer checking neatly packed dry ration crates inside Seva Kunj',
        caption: 'Dry ration kit inspection before distribution',
      },
      {
        url: '/images/shelter-blankets-warmth.jpg',
        alt: 'Clean winter supplies stacked on wooden shelves',
        caption: 'Winter supply shelf',
      },
    ],
  },
  'shelter-navjyoti': {
    id: 'shelter-navjyoti',
    name: 'Navjyoti Care Residence',
    area: 'Sarai Rohilla, Central Delhi',
    distanceKm: null,
    addressPrivacy: 'public',
    publicCoordinates: { lat: 28.6645, lng: 77.1862 },
    verified: true,
    intro:
      'Offers convalescent shelter beds and basic first-aid support for recovering patients discharged without family support.',
    aboutDetails:
      'Bridges hospital discharge and recovery with clean bedding, basic non-prescription care kits, and volunteer accompaniment.',
    servingSummary: '28 recovery beds · Healthcare partner shelter',
    acceptsUsedItems: false,
    conditionPolicy: 'Unopened first-aid kits, OTC essentials, and sealed sanitary supplies only.',
    acceptedCategories: ['Medicines', 'Hygiene Products'],
    directDeliveryAvailable: true,
    directDeliveryHours: 'Daily · 9:30 AM – 6:30 PM',
    partnerNgos: [
      { id: 'ngo-saanjh', name: 'Saanjh Relief Hub', area: 'Connaught Place (1.4 km)' },
      { id: 'ngo-asha-kiran', name: 'Aasha Kiran Collection Centre', area: 'Rohini Sector 7 (3.9 km)' },
    ],
    publicAddressApproved: true,
    publicLocationNote: 'Clinic Annex Reception, Sarai Rohilla Station Road.',
    directionsText:
      'Enter via the Clinic Annex gate opposite the Sarai Rohilla Dispensary parking lot. Reception staff sign for supplies at the ground floor window.',
    privacyNote: 'Medical records and patient room details are strictly private.',
    coverImageUrl: '/images/hero-community-relief.jpg',
    gallery: [
      {
        url: '/images/hero-community-relief.jpg',
        alt: 'Volunteers assembling labelled care boxes',
        caption: 'Packaged care kit assembly',
      },
    ],
  },
  'shelter-nirmal': {
    id: 'shelter-nirmal',
    name: 'Nirmal Winter Camp',
    area: 'Nizamuddin East, South East Delhi',
    distanceKm: null,
    addressPrivacy: 'public',
    publicCoordinates: { lat: 28.5884, lng: 77.2535 },
    verified: false,
    verificationStatus: 'pending_verification',
    verificationNote: 'Municipal winter camp permit review in progress.',
    operationalStatus: 'closed',
    closureReason: 'Closed temporarily for municipal safety inspection until next week. Please donate via partner NGO Hamdard Care Point.',
    intro:
      'Seasonal winter relief shelter operated by neighbourhood volunteers providing warm mats, tarps, and hot tea.',
    aboutDetails:
      'Community-run temporary shelter currently completing its verification documentation while operating nightly warmth support.',
    servingSummary: '35 seasonal night spots · Pending verification',
    acceptsUsedItems: true,
    conditionPolicy: 'Clean, dry mats, thermals, and rechargeable torches in working order.',
    acceptedCategories: ['Other Essentials', 'Blankets'],
    directDeliveryAvailable: true,
    directDeliveryHours: 'Daily · 4:00 PM – 9:30 PM',
    partnerNgos: [{ id: 'ngo-hamdard', name: 'Hamdard Care Point', area: 'Okhla Phase II (6.2 km)' }],
    publicAddressApproved: true,
    publicLocationNote: 'Parkside Relief Tent near Nizamuddin Station East entry.',
    directionsText:
      'Adjacent to the East Entry footpath park; evening coordinator wears a blue volunteer badge between 4:00 PM and 9:30 PM.',
    privacyNote: 'Organisation verification is pending review—you may also donate via verified partner NGO Hamdard Care Point.',
    coverImageUrl: '/images/shelter-blankets-warmth.jpg',
    gallery: [
      {
        url: '/images/shelter-blankets-warmth.jpg',
        alt: 'Stacked sleeping mats and warm blankets on wooden shelves',
        caption: 'Evening bedding preparation',
      },
    ],
  },
  'shelter-hamirpur': {
    id: 'shelter-hamirpur',
    name: 'Shakti Night Shelter Hamirpur',
    area: 'Hamirpur Bus Stand, Hamirpur, HP',
    distanceKm: null,
    addressPrivacy: 'public',
    publicCoordinates: { lat: 31.6862, lng: 76.5213 },
    verified: true,
    intro:
      'Mountain winter night shelter near Hamirpur ISBT supporting transit workers, elderly travellers, and hill-district families during cold waves.',
    aboutDetails:
      'Accepts warm woollen blankets, thermal wear, and sealed dry rations throughout the Himachal winter season.',
    servingSummary: '48 winter beds · Municipal shelter',
    acceptsUsedItems: true,
    conditionPolicy: 'Clean, freshly washed heavy woollen blankets and thermal jackets.',
    acceptedCategories: ['Blankets', 'Clothing', 'Food'],
    directDeliveryAvailable: true,
    directDeliveryHours: 'Daily · 7:30 AM – 9:00 PM',
    partnerNgos: [{ id: 'ngo-hamirpur', name: 'Beas Valley Relief Point', area: 'Gandhi Chowk, Hamirpur' }],
    publicAddressApproved: true,
    publicLocationNote: 'Municipal Transit Wing, beside Hamirpur Bus Stand.',
    directionsText: 'Enter through the courtyard gate opposite the Hamirpur Bus Stand waiting shed.',
    privacyNote: 'Public courtyard reception is open for daytime drop-offs; guest rooms stay private.',
    coverImageUrl: '/images/shelter-blankets-warmth.jpg',
    gallery: [
      {
        url: '/images/shelter-blankets-warmth.jpg',
        alt: 'Stacked woollen blankets inside Shakti Night Shelter Hamirpur',
        caption: 'Winter blanket shelf intake desk',
      },
    ],
  },
}

export const SHELTER_REQUIREMENTS: ShelterRequirement[] = [
  {
    id: 'need-basera-blankets',
    shelterId: 'shelter-basera',
    shelterName: 'Basera Night Shelter',
    area: 'Kashmere Gate, North Delhi',
    distanceKm: null,
    addressPrivacy: 'public',
    publicCoordinates: { lat: 28.6675, lng: 77.2286 },
    verified: true,
    category: 'Blankets',
    itemTitle: 'Heavy woollen blankets',
    conditionAccepted: 'New or freshly washed clean',
    requested: 30,
    received: 12,
    promised: 6,
    deadlineLabel: 'Needed by tomorrow, 6:00 PM',
    deadlineHours: 24,
    urgency: 'critical',
    addedDaysAgo: 0,
    imageUrl: '/images/shelter-blankets-warmth.jpg',
    imageAlt: 'Neatly stacked woollen blankets arranged inside a sunlit community shelter room',
    mapPosition: { x: 52, y: 26 },
  },
  {
    id: 'need-basera-jackets',
    shelterId: 'shelter-basera',
    shelterName: 'Basera Night Shelter',
    area: 'Kashmere Gate, North Delhi',
    distanceKm: null,
    addressPrivacy: 'public',
    publicCoordinates: { lat: 28.6675, lng: 77.2286 },
    verified: true,
    category: 'Clothing',
    itemTitle: 'Adult winter jackets (M/L)',
    conditionAccepted: 'Gently used or new, intact zips',
    requested: 15,
    received: 5,
    promised: 3,
    deadlineLabel: 'Needed in 3 days',
    deadlineHours: 72,
    urgency: 'urgent',
    addedDaysAgo: 1,
    imageUrl: '/images/hero-community-relief.jpg',
    imageAlt: 'Volunteers folding winter jackets and blankets at a community hub',
    mapPosition: { x: 52, y: 26 },
  },
  {
    id: 'need-basera-food',
    shelterId: 'shelter-basera',
    shelterName: 'Basera Night Shelter',
    area: 'Kashmere Gate, North Delhi',
    distanceKm: null,
    addressPrivacy: 'public',
    publicCoordinates: { lat: 28.6675, lng: 77.2286 },
    verified: true,
    category: 'Food',
    itemTitle: 'Ready dry ration & tea kits',
    conditionAccepted: 'Commercially sealed packs only',
    requested: 50,
    received: 20,
    promised: 10,
    deadlineLabel: 'Needed this week',
    deadlineHours: 120,
    urgency: 'normal',
    addedDaysAgo: 2,
    imageUrl: '/images/shelter-food-kits.jpg',
    imageAlt: 'Dry ration kits packed cleanly inside distribution crates',
    mapPosition: { x: 52, y: 26 },
  },
  {
    id: 'need-umeed-jackets',
    shelterId: 'shelter-umeed',
    shelterName: 'Umeed Women & Child Shelter',
    area: 'Lajpat Nagar II, South Delhi',
    distanceKm: null,
    distanceKind: 'protected_area',
    addressPrivacy: 'protected',
    publicCoordinates: null,
    verified: true,
    category: 'Clothing',
    itemTitle: 'Winter jackets (Women & Kids)',
    conditionAccepted: 'Gently used or new',
    requested: 25,
    received: 9,
    promised: 6,
    deadlineLabel: 'Needed in 3 days',
    deadlineHours: 72,
    urgency: 'urgent',
    addedDaysAgo: 1,
    imageUrl: '/images/hero-community-relief.jpg',
    imageAlt: 'Volunteers sorting clean winter jackets and sweaters by size at a community hub',
    mapPosition: { x: 58, y: 68 },
  },
  {
    id: 'need-seva-ration',
    shelterId: 'shelter-seva-kunj',
    shelterName: 'Seva Kunj Community Home',
    area: 'Mayur Vihar Phase 1, East Delhi',
    distanceKm: null,
    addressPrivacy: 'public',
    publicCoordinates: { lat: 28.609, lng: 77.2945 },
    verified: true,
    category: 'Food',
    itemTitle: 'Dry winter ration kits (5 kg)',
    conditionAccepted: 'Sealed packets only',
    requested: 30,
    received: 18,
    promised: 4,
    deadlineLabel: 'Needed this week',
    deadlineHours: 120,
    urgency: 'normal',
    addedDaysAgo: 2,
    imageUrl: '/images/shelter-food-kits.jpg',
    imageAlt: 'Packaged dry ration kits neatly arranged inside crates at a community kitchen',
    mapPosition: { x: 78, y: 54 },
  },
  {
    id: 'need-navjyoti-meds',
    shelterId: 'shelter-navjyoti',
    shelterName: 'Navjyoti Care Residence',
    area: 'Sarai Rohilla, Central Delhi',
    distanceKm: null,
    addressPrivacy: 'public',
    publicCoordinates: { lat: 28.6645, lng: 77.1862 },
    verified: true,
    category: 'Medicines',
    itemTitle: 'Basic first-aid & ORS kits',
    conditionAccepted: 'Sealed & within expiry',
    requested: 20,
    received: 5,
    promised: 3,
    deadlineLabel: 'Needed within 48 hours',
    deadlineHours: 48,
    urgency: 'critical',
    addedDaysAgo: 0,
    imageUrl: '/images/hero-community-relief.jpg',
    imageAlt: 'Community volunteers preparing labelled essential relief boxes',
    mapPosition: { x: 34, y: 38 },
  },
  {
    id: 'need-umeed-hygiene',
    shelterId: 'shelter-umeed',
    shelterName: 'Umeed Women & Child Shelter',
    area: 'Lajpat Nagar II, South Delhi',
    distanceKm: null,
    distanceKind: 'protected_area',
    addressPrivacy: 'protected',
    publicCoordinates: null,
    verified: true,
    category: 'Hygiene Products',
    itemTitle: 'Sanitary pads & winter soap kits',
    conditionAccepted: 'Sealed packs only',
    requested: 50,
    received: 20,
    promised: 10,
    deadlineLabel: 'Needed in 4 days',
    deadlineHours: 96,
    urgency: 'urgent',
    addedDaysAgo: 3,
    imageUrl: '/images/hero-community-relief.jpg',
    imageAlt: 'Care essentials packed into labelled community boxes',
    mapPosition: { x: 58, y: 68 },
  },
  {
    id: 'need-nirmal-mats',
    shelterId: 'shelter-nirmal',
    shelterName: 'Nirmal Winter Camp',
    area: 'Nizamuddin East, South East Delhi',
    distanceKm: null,
    addressPrivacy: 'public',
    publicCoordinates: { lat: 28.5884, lng: 77.2535 },
    verified: false,
    verificationStatus: 'pending_verification',
    category: 'Other Essentials',
    itemTitle: 'Insulated sleeping mats & torches',
    conditionAccepted: 'Clean, working condition',
    requested: 18,
    received: 4,
    promised: 2,
    deadlineLabel: 'Needed in 5 days',
    deadlineHours: 120,
    urgency: 'normal',
    addedDaysAgo: 4,
    imageUrl: '/images/shelter-blankets-warmth.jpg',
    imageAlt: 'Warm bedding and winter mats stacked neatly on wooden shelves',
    mapPosition: { x: 66, y: 60 },
  },
  {
    id: 'need-hamirpur-blankets',
    shelterId: 'shelter-hamirpur',
    shelterName: 'Shakti Night Shelter Hamirpur',
    area: 'Hamirpur Bus Stand, Hamirpur, HP',
    distanceKm: null,
    addressPrivacy: 'public',
    publicCoordinates: { lat: 31.6862, lng: 76.5213 },
    verified: true,
    category: 'Blankets',
    itemTitle: 'Heavy thermal blankets (hill winter)',
    conditionAccepted: 'New or freshly washed clean',
    requested: 24,
    received: 8,
    promised: 4,
    deadlineLabel: 'Needed within 48 hours',
    deadlineHours: 48,
    urgency: 'urgent',
    addedDaysAgo: 0,
    imageUrl: '/images/shelter-blankets-warmth.jpg',
    imageAlt: 'Heavy winter woollen blankets stacked at Shakti Night Shelter Hamirpur',
    mapPosition: { x: 30, y: 18 },
  },
]

export const FEATURED_SHELTER_NEEDS = [
  SHELTER_REQUIREMENTS[0],
  SHELTER_REQUIREMENTS[3],
  SHELTER_REQUIREMENTS[4],
]

export const NEARBY_COLLECTION_CENTRES: CollectionCentreSummary[] = [
  {
    id: 'ngo-saanjh',
    name: 'Saanjh Relief Hub',
    area: 'Connaught Place, Central Delhi',
    distanceKm: null,
    publicCoordinates: { lat: 28.6315, lng: 77.2167 },
    verified: true,
    hours: 'Open daily · 9:00 AM – 8:00 PM',
    acceptedCategories: ['Blankets', 'Clothing', 'Hygiene Products'],
    capacityStatus: 'Accepting drop-offs today',
    partnerSheltersCount: 3,
    about:
      'Saanjh Relief Hub operates a central neighbourhood intake desk where donors can drop off clean winter clothing, blankets, and sealed hygiene supplies on their way through central Delhi.',
    dropOffAddress: 'Gate 2 Courtyard, Radial Road 4, Connaught Place, Central Delhi',
    directions:
      'Two minutes on foot from Rajiv Chowk Metro Exit 5. Ground-floor reception desk handles quick condition checks and digital drop-off receipts.',
    custodyNote:
      'Once Saanjh Relief Hub accepts your items at the desk, responsibility for sorting, storage, and onward delivery to a partner shelter transfers to Saanjh Relief Hub.',
    partnerShelters: [
      { id: 'shelter-basera', name: 'Basera Night Shelter', area: 'Kashmere Gate, North Delhi' },
      { id: 'shelter-umeed', name: 'Umeed Women & Child Shelter', area: 'Lajpat Nagar II, South Delhi' },
      { id: 'shelter-navjyoti', name: 'Navjyoti Care Residence', area: 'Sarai Rohilla, Central Delhi' },
    ],
    imageUrl: '/images/hero-community-relief.jpg',
    imageAlt: 'Volunteers sorting clean blankets and winter garments inside Saanjh Relief Hub',
    mapPosition: { x: 46, y: 48 },
    searchKeywords: ['winter clothes', 'jackets', 'sweaters', 'woollens', 'sanitary', 'soap', 'blankets'],
  },
  {
    id: 'ngo-asha-kiran',
    name: 'Aasha Kiran Collection Centre',
    area: 'Rohini Sector 7, North West Delhi',
    distanceKm: null,
    publicCoordinates: { lat: 28.7041, lng: 77.118 },
    verified: true,
    hours: 'Mon – Sat · 10:00 AM – 7:00 PM',
    acceptedCategories: ['Blankets', 'Food', 'Medicines'],
    capacityStatus: 'Accepting drop-offs today',
    partnerSheltersCount: 2,
    about:
      'Aasha Kiran collects dry ration packs, sealed non-prescription medical kits, and heavy blankets from North West Delhi residents and routes them to northern night shelters.',
    dropOffAddress: 'Community Wing B-14, Rohini Sector 7, North West Delhi',
    directions:
      'Opposite Rohini East Metro parking lane; volunteer intake counter is open Monday through Saturday.',
    custodyNote:
      'Accepted items enter Aasha Kiran inventory and are allocated to verified shelters based on urgency and shelf capacity.',
    partnerShelters: [
      { id: 'shelter-basera', name: 'Basera Night Shelter', area: 'Kashmere Gate, North Delhi' },
      { id: 'shelter-navjyoti', name: 'Navjyoti Care Residence', area: 'Sarai Rohilla, Central Delhi' },
    ],
    imageUrl: '/images/shelter-food-kits.jpg',
    imageAlt: 'Packaged dry ration kits and relief boxes inside Aasha Kiran Collection Centre',
    mapPosition: { x: 26, y: 24 },
    searchKeywords: ['ration', 'dry food', 'first aid', 'ors', 'medicines', 'blankets'],
  },
  {
    id: 'ngo-hamdard',
    name: 'Hamdard Care Point',
    area: 'Okhla Phase II, South East Delhi',
    distanceKm: null,
    publicCoordinates: { lat: 28.5355, lng: 77.2732 },
    verified: true,
    hours: 'Open daily · 8:30 AM – 6:30 PM',
    acceptedCategories: ['Clothing', 'Food', 'Other Essentials'],
    capacityStatus: 'Volunteers available for pickup',
    partnerSheltersCount: 3,
    about:
      'Hamdard Care Point combines small household donations—jackets, sleeping mats, torches, and ration kits—into full shelter-ready bundles for South and East Delhi.',
    dropOffAddress: 'Plot 19 Ground Bay, Okhla Phase II, South East Delhi',
    directions:
      'Enter via the main community bay beside Govindpuri Metro road; loading support is available all day.',
    custodyNote:
      'After physical intake at Hamdard Care Point, the NGO assumes full custody until shelter handover is confirmed.',
    partnerShelters: [
      { id: 'shelter-umeed', name: 'Umeed Women & Child Shelter', area: 'Lajpat Nagar II, South Delhi' },
      { id: 'shelter-seva-kunj', name: 'Seva Kunj Community Home', area: 'Mayur Vihar Phase 1, East Delhi' },
      { id: 'shelter-nirmal', name: 'Nirmal Winter Camp', area: 'Nizamuddin East, South East Delhi' },
    ],
    imageUrl: '/images/shelter-blankets-warmth.jpg',
    imageAlt: 'Coordinators organizing warm blankets and essentials on wooden shelves',
    mapPosition: { x: 68, y: 74 },
    searchKeywords: ['winter clothes', 'jackets', 'mats', 'torches', 'ration', 'sleeping mats'],
  },
  {
    id: 'ngo-seva-sangam',
    name: 'Seva Sangam Neighbourhood Desk',
    area: 'Janakpuri District Centre, West Delhi',
    distanceKm: null,
    publicCoordinates: { lat: 28.6289, lng: 77.0819 },
    verified: false,
    verificationStatus: 'action_required',
    verificationNote: 'Action required: Please re-upload a readable copy of your trust registration certificate.',
    hours: 'Tue – Sun · 11:00 AM – 6:00 PM',
    acceptedCategories: ['Blankets', 'Clothing', 'Hygiene Products'],
    capacityStatus: 'Verification under review · Open for enquiries',
    partnerSheltersCount: 1,
    about:
      'West Delhi volunteer collection desk currently completing organisation verification while preparing winter clothing drives.',
    dropOffAddress: 'Block C Community Booth, Janakpuri, West Delhi',
    directions: 'Beside Janakpuri West Metro concourse exit 2.',
    custodyNote:
      'Verification is pending review. Once verified, donations received here enter managed NGO inventory for partner shelters.',
    partnerShelters: [{ id: 'shelter-navjyoti', name: 'Navjyoti Care Residence', area: 'Sarai Rohilla, Central Delhi' }],
    imageUrl: '/images/hero-community-relief.jpg',
    imageAlt: 'Volunteers sorting winter clothes at Seva Sangam collection desk',
    mapPosition: { x: 16, y: 58 },
    searchKeywords: ['winter clothes', 'sweaters', 'blankets', 'hygiene'],
  },
  {
    id: 'ngo-hamirpur',
    name: 'Beas Valley Relief Point',
    area: 'Gandhi Chowk, Hamirpur, HP',
    distanceKm: null,
    publicCoordinates: { lat: 31.6895, lng: 76.5235 },
    verified: true,
    hours: 'Mon – Sat · 9:00 AM – 6:30 PM',
    acceptedCategories: ['Blankets', 'Clothing', 'Food', 'Medicines'],
    capacityStatus: 'Accepting hill-winter drop-offs',
    serviceAreas: 'Hamirpur Town, Nadaun Road, Sujanpur block',
    partnerSheltersCount: 1,
    about:
      'Hamirpur district collection centre receiving blankets, woollens, and dry food for hill-region shelters across Hamirpur.',
    dropOffAddress: 'Civic Hall Counter, Gandhi Chowk, Hamirpur, HP 177001',
    directions: '50 metres north of Gandhi Chowk fountain opposite District Library.',
    custodyNote:
      'Once accepted at Beas Valley Relief Point, local volunteers handle winter sorting and onward delivery to Hamirpur shelters.',
    partnerShelters: [{ id: 'shelter-hamirpur', name: 'Shakti Night Shelter Hamirpur', area: 'Hamirpur Bus Stand' }],
    imageUrl: '/images/shelter-blankets-warmth.jpg',
    imageAlt: 'Blankets sorted neatly at Beas Valley Relief Point in Hamirpur',
    mapPosition: { x: 32, y: 20 },
    searchKeywords: ['hamirpur', '177001', 'blankets', 'winter clothes', 'himachal'],
  },
  {
    id: 'ngo-karol-full',
    name: 'Karol Bagh Overflow Relief Hub',
    area: 'Karol Bagh, Central Delhi',
    distanceKm: null,
    publicCoordinates: { lat: 28.6514, lng: 77.1907 },
    verified: true,
    hours: 'Mon – Sun · 9:00 AM – 7:00 PM',
    acceptedCategories: ['Blankets', 'Clothing'],
    capacityStatus: 'Currently at full capacity — drop-offs paused',
    capacityFull: true,
    serviceAreas: 'Karol Bagh, Patel Nagar, Rajendra Place',
    partnerSheltersCount: 2,
    about:
      'Central Delhi sorting bay that temporarily pauses new intake whenever shelves reach full fire-safety capacity.',
    dropOffAddress: 'Block 4 Civic Hall Yard, Karol Bagh, Central Delhi',
    directions: 'Opposite Karol Bagh Metro Gate 1. Please choose an open nearby hub while sorting clears.',
    custodyNote:
      'When space reopens, accepted items transfer into managed NGO inventory for dispatch to partner shelters.',
    partnerShelters: [
      { id: 'shelter-basera', name: 'Basera Night Shelter', area: 'Kashmere Gate, North Delhi' },
      { id: 'shelter-navjyoti', name: 'Navjyoti Care Residence', area: 'Sarai Rohilla, Central Delhi' },
    ],
    imageUrl: '/images/shelter-blankets-warmth.jpg',
    imageAlt: 'Full shelves of sorted blankets inside Karol Bagh Overflow Relief Hub',
    mapPosition: { x: 36, y: 42 },
    searchKeywords: ['karol bagh', 'full', 'blankets', 'jackets'],
  },
]
