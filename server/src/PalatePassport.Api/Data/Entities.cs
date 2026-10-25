using System.ComponentModel.DataAnnotations;

namespace PalatePassport.Api.Data;

// ── Accounts ────────────────────────────────────────────────────────────────

public class User
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string? Email { get; set; }
    public string? NormalizedEmail { get; set; }
    public string? PasswordHash { get; set; }
    public string DisplayName { get; set; } = "";
    /// <summary>Guest accounts live only behind one browser's session cookie until upgraded.</summary>
    public bool IsGuest { get; set; }
    public bool EmailVerified { get; set; }
    public string? GoogleSubject { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;

    public UserPreferences? Preferences { get; set; }
}

public class Session
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid UserId { get; set; }
    public User User { get; set; } = null!;
    public string TokenHash { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset LastSeenAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset ExpiresAt { get; set; }
    public string? UserAgent { get; set; }
}

public class PasswordResetToken
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid UserId { get; set; }
    public string TokenHash { get; set; } = "";
    public DateTimeOffset ExpiresAt { get; set; }
    public DateTimeOffset? UsedAt { get; set; }
}

public class UserPreferences
{
    public Guid UserId { get; set; }
    public string? HomeLabel { get; set; }
    public double? HomeLat { get; set; }
    public double? HomeLng { get; set; }
    public double RadiusKm { get; set; } = 5;
    /// <summary>Subset of <see cref="Diet.All"/>.</summary>
    public List<string> Dietary { get; set; } = [];
    public int? MaxPrice { get; set; }
    public string Theme { get; set; } = "system";
    /// <summary>When false the app never asks the browser for GPS and uses the home location.</summary>
    public bool UseDeviceLocation { get; set; } = true;
    public bool DefaultReviewsPublic { get; set; }
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
}

public static class Diet
{
    public const string Halal = "halal";
    public const string NoPork = "no-pork";
    public const string Vegetarian = "vegetarian";
    public const string Vegan = "vegan";
    public const string GlutenFree = "gluten-free";
    public static readonly string[] All = [Halal, NoPork, Vegetarian, Vegan, GlutenFree];
}

// ── Reference data ──────────────────────────────────────────────────────────

public class Region
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public int SortOrder { get; set; }
}

public class Country
{
    [MaxLength(2)] public string Code { get; set; } = "";
    public string Name { get; set; } = "";
}

public class Dish
{
    public string Name { get; set; } = "";
    public string? Note { get; set; }
}

/// <summary>
/// A culinary tradition — national ("Indian"), regional ("Sichuan") or cross-border ("Balkan").
/// Cuisine is not nationality, so countries are a many-to-many tag rather than the identity.
/// </summary>
public class CuisineTradition
{
    public string Slug { get; set; } = "";
    public string Name { get; set; } = "";
    public string? ParentSlug { get; set; }
    public string RegionId { get; set; } = "";
    public Region Region { get; set; } = null!;
    public string Origin { get; set; } = "";
    public string Kind { get; set; } = "national";
    public string Intro { get; set; } = "";
    public List<Dish> Dishes { get; set; } = [];
    public string? PorkNote { get; set; }
    public List<string> OsmTags { get; set; } = [];
    public List<string> CountryCodes { get; set; } = [];
    public string Motif { get; set; } = "bowl";
    public string StampWord { get; set; } = "";
    public int SortOrder { get; set; }
}

// ── Restaurants (public data) ───────────────────────────────────────────────

public enum RestaurantSource { Curated = 0, Osm = 1 }

public class Restaurant
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public RestaurantSource Source { get; set; }
    /// <summary>Stable id within the source: curated key, or OSM "node/123".</summary>
    public string ExternalId { get; set; } = "";
    public string? OsmId { get; set; }
    public string Name { get; set; } = "";
    public string? Address { get; set; }
    public string? Neighbourhood { get; set; }
    public string? City { get; set; }
    public double Lat { get; set; }
    public double Lng { get; set; }
    public int? PriceLevel { get; set; }
    public string? Phone { get; set; }
    public string? Website { get; set; }
    /// <summary>OSM opening_hours syntax, verbatim from the source.</summary>
    public string? OpeningHours { get; set; }
    public bool? Halal { get; set; }
    public bool? Vegetarian { get; set; }
    public bool? Vegan { get; set; }
    public bool? GlutenFree { get; set; }
    public bool IsChain { get; set; }
    public double DataQuality { get; set; }
    // Editorial fields (curated entries only).
    public string? EditorialOrder { get; set; }
    public string? EditorialNote { get; set; }
    public bool PorkCaution { get; set; }
    public bool WorthTheTrip { get; set; }
    public DateOnly? CheckedOn { get; set; }
    public DateTimeOffset FetchedAt { get; set; } = DateTimeOffset.UtcNow;

    public List<RestaurantCuisine> Cuisines { get; set; } = [];
}

public enum CuisineSource { Editorial = 0, Osm = 1 }

public class RestaurantCuisine
{
    public Guid RestaurantId { get; set; }
    public Restaurant Restaurant { get; set; } = null!;
    public string TraditionSlug { get; set; } = "";
    public CuisineTradition Tradition { get; set; } = null!;
    public CuisineSource Source { get; set; }
    public bool IsPrimary { get; set; }
}

/// <summary>Tracks which map cells have been pulled from OpenStreetMap and when.</summary>
public class PlaceCell
{
    public string Key { get; set; } = "";
    public DateTimeOffset FetchedAt { get; set; }
    public int Count { get; set; }
}

// ── The passport (user-owned data) ──────────────────────────────────────────

/// <summary>A user's relationship with a tradition: exists while at least one visit of it exists.</summary>
public class PassportEntry
{
    public Guid UserId { get; set; }
    public string TraditionSlug { get; set; } = "";
    public DateOnly FirstExperiencedOn { get; set; }
    public DateTimeOffset StampedAt { get; set; } = DateTimeOffset.UtcNow;
    /// <summary>Stored so a stamp lands at the same angle on every device.</summary>
    public int Rotation { get; set; }
    public int VisitCount { get; set; }
}

public class Visit
{
    /// <summary>Client-generated, so a retried create is idempotent.</summary>
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public Guid? RestaurantId { get; set; }
    public Restaurant? Restaurant { get; set; }
    /// <summary>Free-text place when the restaurant isn't in the directory.</summary>
    public string? PlaceName { get; set; }
    public string TraditionSlug { get; set; } = "";
    public CuisineTradition Tradition { get; set; } = null!;
    public DateOnly VisitedOn { get; set; }
    public List<string> Dishes { get; set; } = [];
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
    [Timestamp] public uint Version { get; set; }

    public Review? Review { get; set; }
    public List<VisitPhoto> Photos { get; set; } = [];
}

public enum ReviewVisibility { Private = 0, Public = 1 }

public class Review
{
    public Guid VisitId { get; set; }
    public Visit Visit { get; set; } = null!;
    public int Overall { get; set; }
    public int? Food { get; set; }
    public int? Value { get; set; }
    public int? Ambience { get; set; }
    public int? Service { get; set; }
    public string? Notes { get; set; }
    public string? Surprise { get; set; }
    public string? OrderAgain { get; set; }
    public bool? WouldRecommend { get; set; }
    public string? NextTime { get; set; }
    public ReviewVisibility Visibility { get; set; } = ReviewVisibility.Private;
    public DateTimeOffset? PublishedAt { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
    [Timestamp] public uint Version { get; set; }
}

public class VisitPhoto
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid VisitId { get; set; }
    public Guid UserId { get; set; }
    public string ContentType { get; set; } = "image/jpeg";
    public int Width { get; set; }
    public int Height { get; set; }
    public int SizeBytes { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}

/// <summary>Photo bytes, split from the metadata so listings never load them.</summary>
public class VisitPhotoBlob
{
    public Guid PhotoId { get; set; }
    public byte[] Data { get; set; } = [];
}

public class SavedRestaurant
{
    public Guid UserId { get; set; }
    public Guid RestaurantId { get; set; }
    public Restaurant Restaurant { get; set; } = null!;
    public DateTimeOffset SavedAt { get; set; } = DateTimeOffset.UtcNow;
}
