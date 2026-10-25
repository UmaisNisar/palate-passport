export type Diet = "halal" | "no-pork" | "vegetarian" | "vegan" | "gluten-free"

export interface Preferences {
  homeLabel: string | null
  homeLat: number | null
  homeLng: number | null
  radiusKm: number
  dietary: Diet[]
  maxPrice: number | null
  theme: "light" | "dark" | "system"
  useDeviceLocation: boolean
  defaultReviewsPublic: boolean
}

export interface Me {
  id: string
  email: string | null
  displayName: string
  isGuest: boolean
  hasPassword: boolean
  googleLinked: boolean
  createdAt: string
  preferences: Preferences
}

export interface MergeSummary {
  visits: number
  skipped: number
  saved: number
  stamps: number
}

export interface AuthResult {
  me: Me
  merged: MergeSummary | null
}

export interface AuthConfig {
  googleClientId: string | null
  passwordResetEnabled: boolean
  guestEnabled: boolean
}

export interface Region {
  id: string
  name: string
  total: number
}

export interface Dish {
  name: string
  note: string | null
}

export interface Tradition {
  slug: string
  name: string
  parent: string | null
  region: string
  origin: string
  kind: "national" | "regional" | "cross-border"
  intro: string
  dishes: Dish[]
  porkNote: string | null
  countries: { code: string; name: string }[]
  motif: string
  stampWord: string
  order: number
}

export interface Catalog {
  regions: Region[]
  traditions: Tradition[]
}

export interface CuisineTag {
  slug: string
  name: string
  region: string
  primary: boolean
  source: "editorial" | "osm"
}

export interface RestaurantCard {
  id: string
  name: string
  address: string | null
  neighbourhood: string | null
  city: string | null
  lat: number
  lng: number
  distanceKm: number | null
  price: number | null
  cuisines: CuisineTag[]
  source: "curated" | "osm"
  editorialOrder: string | null
  editorialNote: string | null
  porkCaution: boolean
  worthTheTrip: boolean
  checkedOn: string | null
  halal: boolean | null
  vegetarian: boolean | null
  vegan: boolean | null
  isChain: boolean
  openState: "open" | "closed" | "unknown"
  openDetail: string | null
  saved: boolean
  visitCount: number
  stampedSlugs: string[]
  reasons: string[]
  community: { average: number; count: number } | null
}

export type CoverageStatus = "fresh" | "updating" | "partial" | "unavailable"

export interface DiscoverResult {
  items: RestaurantCard[]
  total: number
  page: number
  pageSize: number
  coverage: { status: CoverageStatus; source: string }
  hiddenUnknownHours: number
}

export interface Review {
  overall: number
  food: number | null
  value: number | null
  ambience: number | null
  service: number | null
  notes: string | null
  surprise: string | null
  orderAgain: string | null
  wouldRecommend: boolean | null
  nextTime: string | null
  visibility: "public" | "private"
  updatedAt: string
  version: number
}

export type ReviewInput = Omit<Review, "updatedAt" | "version"> & { version?: number | null }

export interface Photo {
  id: string
  width: number
  height: number
}

export interface Visit {
  id: string
  traditionSlug: string
  visitedOn: string
  placeName: string
  restaurant: { id: string; name: string; neighbourhood: string | null; lat: number; lng: number } | null
  dishes: string[]
  review: Review | null
  photos: Photo[]
  createdAt: string
  updatedAt: string
  version: number
  /** Client-only: queued offline, not yet confirmed by the server. */
  pending?: boolean
}

export interface PassportEntry {
  slug: string
  firstExperiencedOn: string
  stampedAt: string
  rotation: number
  visitCount: number
}

export interface Passport {
  entries: PassportEntry[]
  total: number
  stamped: number
  countries: number
  regions: number
}

export interface VisitMutationResult {
  visit: Visit
  entry: PassportEntry | null
  newStamp: boolean
  replayed: boolean
}

export interface JournalPage {
  items: Visit[]
  total: number
  page: number
  pageSize: number
}

export interface CommunityReview {
  author: string
  overall: number
  food: number | null
  value: number | null
  ambience: number | null
  service: number | null
  notes: string | null
  dishes: string[]
  orderAgain: string | null
  wouldRecommend: boolean | null
  visitedOn: string
  tradition: string
}

export interface RestaurantDetail {
  card: RestaurantCard
  phone: string | null
  website: string | null
  openingHours: string | null
  osmId: string | null
  fetchedAt: string
  myVisits: Visit[]
  communityReviews: CommunityReview[]
  memberDishes: { name: string; count: number }[]
}

export interface Home {
  greeting: string | null
  featured: { tradition: Tradition; restaurants: RestaurantCard[] } | null
  nextUp: RestaurantCard | null
  nearby: RestaurantCard[]
  savedToTry: RestaurantCard[]
  recentVisits: Visit[]
  coverage: { status: CoverageStatus; source: string }
}

export interface Place {
  label: string
  detail: string | null
  lat: number
  lng: number
}

export interface Area {
  id: string
  name: string
  city: string
  /** The city it belongs to for picking (Markham and Mississauga belong to Toronto). */
  metro: string
  lat: number
  lng: number
}

export interface Metro {
  id: string
  name: string
  province: string
  lat: number
  lng: number
}

export interface CreateVisitInput {
  id: string
  restaurantId: string | null
  placeName: string | null
  traditionSlug: string
  visitedOn: string
  dishes: string[]
  review: ReviewInput | null
}
