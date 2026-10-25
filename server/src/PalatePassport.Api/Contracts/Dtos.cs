namespace PalatePassport.Api.Contracts;

// ── Auth & account ──────────────────────────────────────────────────────────

public sealed record RegisterRequest(string Email, string Password, string? DisplayName);
public sealed record LoginRequest(string Email, string Password);
public sealed record GoogleLoginRequest(string Credential);
public sealed record ForgotPasswordRequest(string Email);
public sealed record ResetPasswordRequest(string Token, string Password);
public sealed record ChangePasswordRequest(string? CurrentPassword, string NewPassword);
public sealed record UpdateProfileRequest(string DisplayName);
public sealed record DeleteAccountRequest(string Confirm, string? Password);

public sealed record AuthConfig(string? GoogleClientId, bool PasswordResetEnabled, bool GuestEnabled);

public sealed record MeDto(
    Guid Id, string? Email, string DisplayName, bool IsGuest, bool HasPassword, bool GoogleLinked,
    DateTimeOffset CreatedAt, PreferencesDto Preferences);

public sealed record PreferencesDto(
    string? HomeLabel, double? HomeLat, double? HomeLng, double RadiusKm, List<string> Dietary,
    int? MaxPrice, string Theme, bool UseDeviceLocation, bool DefaultReviewsPublic);

public sealed record MergeSummary(int Visits, int Skipped, int Saved, int Stamps);
public sealed record AuthResult(MeDto Me, MergeSummary? Merged);

// ── Catalogue ───────────────────────────────────────────────────────────────

public sealed record RegionDto(string Id, string Name, int Total);
public sealed record DishDto(string Name, string? Note);
public sealed record CountryDto(string Code, string Name);

public sealed record TraditionDto(
    string Slug, string Name, string? Parent, string Region, string Origin, string Kind, string Intro,
    List<DishDto> Dishes, string? PorkNote, List<CountryDto> Countries, string Motif, string StampWord, int Order);

public sealed record CatalogDto(List<RegionDto> Regions, List<TraditionDto> Traditions);

// ── Restaurants & discovery ─────────────────────────────────────────────────

public sealed record CuisineTagDto(string Slug, string Name, string Region, bool Primary, string Source);
public sealed record CommunityRating(double Average, int Count);

public sealed record RestaurantCardDto(
    Guid Id, string Name, string? Address, string? Neighbourhood, string? City, double Lat, double Lng,
    double? DistanceKm, int? Price, List<CuisineTagDto> Cuisines, string Source,
    string? EditorialOrder, string? EditorialNote, bool PorkCaution, bool WorthTheTrip, DateOnly? CheckedOn,
    bool? Halal, bool? Vegetarian, bool? Vegan, bool IsChain,
    string OpenState, string? OpenDetail, bool Saved, int VisitCount, List<string> StampedSlugs,
    List<string> Reasons, CommunityRating? Community);

public sealed record Coverage(string Status, string Source);

public sealed record DiscoverResult(
    List<RestaurantCardDto> Items, int Total, int Page, int PageSize, Coverage Coverage, int HiddenUnknownHours);

public sealed record CommunityReviewDto(
    string Author, int Overall, int? Food, int? Value, int? Ambience, int? Service, string? Notes,
    List<string> Dishes, string? OrderAgain, bool? WouldRecommend, DateOnly VisitedOn, string Tradition);

public sealed record DishMentionDto(string Name, int Count);

public sealed record RestaurantDetailDto(
    RestaurantCardDto Card, string? Phone, string? Website, string? OpeningHours, string? OsmId,
    DateTimeOffset FetchedAt, List<VisitDto> MyVisits, List<CommunityReviewDto> CommunityReviews,
    List<DishMentionDto> MemberDishes);

// ── Passport & journal ──────────────────────────────────────────────────────

public sealed record PassportEntryDto(string Slug, DateOnly FirstExperiencedOn, DateTimeOffset StampedAt, int Rotation, int VisitCount);
public sealed record PassportDto(List<PassportEntryDto> Entries, int Total, int Stamped, int Countries, int Regions);

public sealed record ReviewInput(
    int Overall, int? Food, int? Value, int? Ambience, int? Service, string? Notes, string? Surprise,
    string? OrderAgain, bool? WouldRecommend, string? NextTime, string Visibility, uint? Version);

public sealed record CreateVisitRequest(
    Guid Id, Guid? RestaurantId, string? PlaceName, string TraditionSlug, DateOnly VisitedOn,
    List<string>? Dishes, ReviewInput? Review);

public sealed record UpdateVisitRequest(
    Guid? RestaurantId, string? PlaceName, string TraditionSlug, DateOnly VisitedOn, List<string>? Dishes, uint Version);

public sealed record ReviewDto(
    int Overall, int? Food, int? Value, int? Ambience, int? Service, string? Notes, string? Surprise,
    string? OrderAgain, bool? WouldRecommend, string? NextTime, string Visibility, DateTimeOffset UpdatedAt, uint Version);

public sealed record PhotoDto(Guid Id, int Width, int Height);

public sealed record VisitRestaurantDto(Guid Id, string Name, string? Neighbourhood, double Lat, double Lng);

public sealed record VisitDto(
    Guid Id, string TraditionSlug, DateOnly VisitedOn, string PlaceName, VisitRestaurantDto? Restaurant,
    List<string> Dishes, ReviewDto? Review, List<PhotoDto> Photos, DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt, uint Version);

public sealed record VisitMutationResult(VisitDto Visit, PassportEntryDto? Entry, bool NewStamp, bool Replayed);
public sealed record VisitDeleteResult(string TraditionSlug, bool StampRemoved);

public sealed record JournalPage(List<VisitDto> Items, int Total, int Page, int PageSize);

// ── Home ────────────────────────────────────────────────────────────────────

public sealed record FeaturedTradition(TraditionDto Tradition, List<RestaurantCardDto> Restaurants);

public sealed record HomeDto(
    string? Greeting, FeaturedTradition? Featured, RestaurantCardDto? NextUp, List<RestaurantCardDto> Nearby,
    List<RestaurantCardDto> SavedToTry, List<VisitDto> RecentVisits, Coverage Coverage);

public sealed record AreaDto(string Id, string Name, string City, string Metro, double Lat, double Lng);
public sealed record MetroDto(string Id, string Name, string Province, double Lat, double Lng);
