using System.Globalization;
using Microsoft.EntityFrameworkCore;
using PalatePassport.Api.Contracts;
using PalatePassport.Api.Data;

namespace PalatePassport.Api.Services;

public sealed record DiscoverQuery
{
    public double Lat { get; init; }
    public double Lng { get; init; }
    public double RadiusKm { get; init; } = 5;
    public string? Tradition { get; init; }
    public string? Region { get; init; }
    public string? Country { get; init; }
    public int? MaxPrice { get; init; }
    public string[] Diet { get; init; } = [];
    public bool OpenNow { get; init; }
    public DateTime? LocalTime { get; init; }
    public string? Q { get; init; }
    public string Sort { get; init; } = "recommended";
    public bool UnstampedOnly { get; init; }
    public bool SavedOnly { get; init; }
    public bool CuratedOnly { get; init; }
    public int Page { get; init; } = 1;
    public int PageSize { get; init; } = 20;
}

/// <summary>
/// Finds restaurants for a place and ranks them. Ranking favours a meaningful first taste of a
/// tradition — a place that teaches you a cuisine you haven't stamped beats a closer one you have —
/// and every boost or penalty leaves a human-readable reason so the ordering is explainable.
/// </summary>
public class DiscoveryService(AppDbContext db, TraditionCatalog catalog)
{
    private sealed record Candidate(
        Guid Id, string Name, string? Address, string? Neighbourhood, string? City, double Lat, double Lng,
        int? Price, RestaurantSource Source, string? EditorialOrder, string? EditorialNote, bool PorkCaution,
        bool WorthTheTrip, DateOnly? CheckedOn, bool? Halal, bool? Vegetarian, bool? Vegan, bool IsChain,
        double Quality, string? Hours, List<(string Slug, bool Primary, CuisineSource Source)> Cuisines);

    public sealed record UserContext(
        HashSet<string> Stamped, HashSet<Guid> Saved, Dictionary<Guid, int> VisitCounts, string[] Diet, int? MaxPrice)
    {
        public static readonly UserContext Anonymous = new([], [], [], [], null);
    }

    public async Task<UserContext> LoadUserAsync(Guid? userId, CancellationToken ct)
    {
        if (userId is not { } id) return UserContext.Anonymous;
        var stamped = (await db.PassportEntries.Where(p => p.UserId == id).Select(p => p.TraditionSlug).ToListAsync(ct)).ToHashSet();
        var saved = (await db.SavedRestaurants.Where(s => s.UserId == id).Select(s => s.RestaurantId).ToListAsync(ct)).ToHashSet();
        var visits = await db.Visits.Where(v => v.UserId == id && v.RestaurantId != null)
            .GroupBy(v => v.RestaurantId!.Value).Select(g => new { g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.Key, x => x.Count, ct);
        var prefs = await db.UserPreferences.AsNoTracking().FirstOrDefaultAsync(p => p.UserId == id, ct);
        return new UserContext(stamped, saved, visits, prefs?.Dietary.ToArray() ?? [], prefs?.MaxPrice);
    }

    public async Task<(List<RestaurantCardDto> Items, int Total, int HiddenUnknownHours)> SearchAsync(
        DiscoverQuery q, UserContext user, CancellationToken ct)
    {
        var cat = await catalog.GetAsync(ct);
        var radius = Math.Clamp(q.RadiusKm, 0.3, 25);
        var (s, w, n, e) = Geo.BoundingBox(q.Lat, q.Lng, radius);

        var query = db.Restaurants.AsNoTracking()
            .Where(r => r.Lat >= s && r.Lat <= n && r.Lng >= w && r.Lng <= e);

        HashSet<string>? slugs = null;
        if (!string.IsNullOrWhiteSpace(q.Tradition) && cat.BySlug.ContainsKey(q.Tradition))
            slugs = cat.WithDescendants(q.Tradition);
        if (!string.IsNullOrWhiteSpace(q.Region))
        {
            var inRegion = cat.All.Where(t => t.RegionId == q.Region).Select(t => t.Slug).ToHashSet();
            slugs = slugs is null ? inRegion : slugs.Intersect(inRegion).ToHashSet();
        }
        if (!string.IsNullOrWhiteSpace(q.Country))
        {
            var code = q.Country.ToUpperInvariant();
            var inCountry = cat.All.Where(t => t.CountryCodes.Contains(code)).Select(t => t.Slug).ToHashSet();
            slugs = slugs is null ? inCountry : slugs.Intersect(inCountry).ToHashSet();
        }
        if (q.UnstampedOnly && user.Stamped.Count > 0)
        {
            var open = cat.All.Select(t => t.Slug).Where(x => !user.Stamped.Contains(x)).ToHashSet();
            slugs = slugs is null ? open : slugs.Intersect(open).ToHashSet();
        }
        if (slugs is not null)
        {
            var list = slugs.ToList();
            query = query.Where(r => r.Cuisines.Any(c => list.Contains(c.TraditionSlug)));
        }

        foreach (var d in q.Diet)
        {
            query = d switch
            {
                Diet.Halal => query.Where(r => r.Halal == true),
                Diet.Vegetarian => query.Where(r => r.Vegetarian == true || r.Vegan == true),
                Diet.Vegan => query.Where(r => r.Vegan == true),
                Diet.GlutenFree => query.Where(r => r.GlutenFree == true),
                _ => query, // "no-pork" can't be filtered from source data; it shapes ranking and notes instead
            };
        }
        if (q.MaxPrice is { } mp) query = query.Where(r => r.PriceLevel == null || r.PriceLevel <= mp);
        if (q.CuratedOnly) query = query.Where(r => r.Source == RestaurantSource.Curated);
        if (q.SavedOnly)
        {
            var saved = user.Saved.ToList();
            query = query.Where(r => saved.Contains(r.Id));
        }
        if (!string.IsNullOrWhiteSpace(q.Q))
        {
            var term = "%" + q.Q.Trim().Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_") + "%";
            // Names, cuisines, and dishes our editors recommend there (so "ramen" finds ramen shops).
            query = query.Where(r => EF.Functions.ILike(r.Name, term)
                || r.Cuisines.Any(c => EF.Functions.ILike(c.Tradition.Name, term))
                || (r.EditorialOrder != null && EF.Functions.ILike(r.EditorialOrder, term)));
        }

        var rows = await query.Select(r => new
        {
            r.Id, r.Name, r.Address, r.Neighbourhood, r.City, r.Lat, r.Lng, r.PriceLevel, r.Source, r.EditorialOrder,
            r.EditorialNote, r.PorkCaution, r.WorthTheTrip, r.CheckedOn, r.Halal, r.Vegetarian, r.Vegan, r.IsChain,
            r.DataQuality, r.OpeningHours,
            Cuisines = r.Cuisines.Select(c => new { c.TraditionSlug, c.IsPrimary, c.Source }).ToList(),
        }).ToListAsync(ct);

        var local = q.LocalTime ?? DateTime.UtcNow;
        var hiddenUnknown = 0;
        var scored = new List<(Candidate C, double Distance, OpenStatus Open, double Score, List<string> Reasons)>();
        foreach (var r in rows)
        {
            var dist = Geo.DistanceKm(q.Lat, q.Lng, r.Lat, r.Lng);
            if (dist > radius) continue;
            var open = OpeningHours.StatusAt(r.OpeningHours, local);
            if (q.OpenNow && open.State != OpenState.Open)
            {
                if (open.State == OpenState.Unknown) hiddenUnknown++;
                continue;
            }
            var c = new Candidate(r.Id, r.Name, r.Address, r.Neighbourhood, r.City, r.Lat, r.Lng, r.PriceLevel, r.Source,
                r.EditorialOrder, r.EditorialNote, r.PorkCaution, r.WorthTheTrip, r.CheckedOn, r.Halal, r.Vegetarian,
                r.Vegan, r.IsChain, r.DataQuality, r.OpeningHours,
                r.Cuisines.OrderByDescending(x => x.IsPrimary).Select(x => (x.TraditionSlug, x.IsPrimary, x.Source)).ToList());
            var (score, reasons) = Score(c, dist, radius, open, user, cat, q.Diet);
            scored.Add((c, dist, open, score, reasons));
        }

        List<(Candidate C, double Distance, OpenStatus Open, double Score, List<string> Reasons)> ordered = q.Sort switch
        {
            "distance" => scored.OrderBy(x => x.Distance).ToList(),
            "name" => scored.OrderBy(x => x.C.Name, StringComparer.OrdinalIgnoreCase).ToList(),
            _ => Diversify(scored.OrderByDescending(x => x.Score).ToList()),
        };

        var pageSize = Math.Clamp(q.PageSize, 1, 50);
        var page = Math.Max(1, q.Page);
        var slice = ordered.Skip((page - 1) * pageSize).Take(pageSize).ToList();
        var ids = slice.Select(x => x.C.Id).ToList();
        var community = await CommunityAsync(ids, ct);

        var items = slice.Select(x => ToCard(x.C, x.Distance, x.Open, x.Reasons, user, cat, community.GetValueOrDefault(x.C.Id))).ToList();
        return (items, ordered.Count, hiddenUnknown);
    }

    /// <summary>Keeps one tradition from crowding the top of the list.</summary>
    private static List<(Candidate C, double Distance, OpenStatus Open, double Score, List<string> Reasons)> Diversify(
        List<(Candidate C, double Distance, OpenStatus Open, double Score, List<string> Reasons)> byScore)
    {
        var result = new List<(Candidate, double, OpenStatus, double, List<string>)>(byScore.Count);
        var seen = new Dictionary<string, int>();
        var pool = byScore.ToList();
        // Re-rank only the head; beyond it the plain score order is fine and cheap.
        var head = Math.Min(pool.Count, 60);
        for (var i = 0; i < head; i++)
        {
            var bestIdx = 0;
            var best = double.MinValue;
            for (var j = 0; j < Math.Min(pool.Count, 40); j++)
            {
                var primary = pool[j].C.Cuisines.FirstOrDefault().Slug ?? "";
                var adjusted = pool[j].Score - 9 * seen.GetValueOrDefault(primary);
                if (adjusted > best) { best = adjusted; bestIdx = j; }
            }
            var pick = pool[bestIdx];
            pool.RemoveAt(bestIdx);
            var key = pick.C.Cuisines.FirstOrDefault().Slug ?? "";
            seen[key] = seen.GetValueOrDefault(key) + 1;
            result.Add(pick);
        }
        result.AddRange(pool);
        return result;
    }

    private static (double, List<string>) Score(
        Candidate c, double dist, double radius, OpenStatus open, UserContext user, TraditionCatalog.Snapshot cat, string[] queryDiet)
    {
        var reasons = new List<string>();
        double score = 0;
        var diet = queryDiet.Concat(user.Diet).ToHashSet();

        var unstamped = c.Cuisines.Where(x => !user.Stamped.Contains(x.Slug)).Select(x => x.Slug).ToList();
        if (unstamped.Count > 0)
        {
            score += 30;
            var name = cat.BySlug.TryGetValue(unstamped[0], out var t) ? t.Name : unstamped[0];
            reasons.Add($"A new stamp: {name}");
        }
        else if (c.Cuisines.Count > 0)
        {
            score += 4;
        }

        if (c.Source == RestaurantSource.Curated)
        {
            score += 24;
            reasons.Add(c.EditorialOrder is null ? "Editor's pick" : $"Editor's pick — order the {LowerFirst(c.EditorialOrder)}");
        }

        score += c.Quality * 14;
        score += 22 * Math.Exp(-2.2 * dist / Math.Max(radius, 1));
        if (dist < 1) reasons.Add(dist < 0.15 ? "Right around the corner" : $"{Math.Round(dist * 1000 / 50) * 50:0} m away");

        if (user.MaxPrice is { } max && c.Price is { } p)
        {
            if (p <= max) score += 4;
            else score -= 14;
        }
        if (diet.Contains(Diet.Halal) && c.Halal == true) { score += 10; reasons.Add("Listed halal"); }
        if ((diet.Contains(Diet.Vegetarian) || diet.Contains(Diet.Vegan)) && (c.Vegetarian == true || c.Vegan == true))
        {
            score += 8;
            reasons.Add(c.Vegan == true ? "Vegan options listed" : "Vegetarian options listed");
        }
        if (diet.Contains(Diet.NoPork) && c.Source == RestaurantSource.Curated)
        {
            score += 5;
            reasons.Add("Pork-free order noted");
        }
        if (open.State == OpenState.Open) score += 3;
        if (c.IsChain) score -= 12;
        if (c.WorthTheTrip) score += 2;
        if (user.Saved.Contains(c.Id)) { score += 6; reasons.Add("On your saved list"); }
        if (user.VisitCounts.TryGetValue(c.Id, out var v) && v > 0) { score -= 10; reasons.Add(v == 1 ? "You've been here once" : $"You've been here {v} times"); }

        return (score, reasons.Take(3).ToList());
    }

    private static string LowerFirst(string s) => s.Length > 1 && char.IsUpper(s[0]) && !char.IsUpper(s[1])
        ? char.ToLower(s[0], CultureInfo.InvariantCulture) + s[1..]
        : s;

    public async Task<Dictionary<Guid, CommunityRating>> CommunityAsync(List<Guid> ids, CancellationToken ct)
    {
        if (ids.Count == 0) return [];
        return await db.Reviews.AsNoTracking()
            .Where(r => r.Visibility == ReviewVisibility.Public && r.Visit.RestaurantId != null && ids.Contains(r.Visit.RestaurantId!.Value))
            .GroupBy(r => r.Visit.RestaurantId!.Value)
            .Select(g => new { g.Key, Avg = g.Average(r => (double)r.Overall), Count = g.Count() })
            .ToDictionaryAsync(x => x.Key, x => new CommunityRating(Math.Round(x.Avg, 1), x.Count), ct);
    }

    private static RestaurantCardDto ToCard(
        Candidate c, double? dist, OpenStatus open, List<string> reasons, UserContext user, TraditionCatalog.Snapshot cat, CommunityRating? community) =>
        new(c.Id, c.Name, c.Address, c.Neighbourhood, c.City, c.Lat, c.Lng, dist is null ? null : Math.Round(dist.Value, 2),
            c.Price,
            c.Cuisines.Where(x => cat.BySlug.ContainsKey(x.Slug)).Select(x => new CuisineTagDto(
                x.Slug, cat.BySlug[x.Slug].Name, cat.BySlug[x.Slug].RegionId, x.Primary,
                x.Source == CuisineSource.Editorial ? "editorial" : "osm")).ToList(),
            c.Source == RestaurantSource.Curated ? "curated" : "osm",
            c.EditorialOrder, c.EditorialNote, c.PorkCaution, c.WorthTheTrip, c.CheckedOn,
            c.Halal, c.Vegetarian, c.Vegan, c.IsChain,
            open.State.ToString().ToLowerInvariant(), open.Detail,
            user.Saved.Contains(c.Id), user.VisitCounts.GetValueOrDefault(c.Id),
            c.Cuisines.Select(x => x.Slug).Where(user.Stamped.Contains).ToList(),
            reasons, community);

    public async Task<RestaurantCardDto?> CardAsync(Guid id, double? lat, double? lng, DateTime? localTime, UserContext user, CancellationToken ct)
    {
        var cat = await catalog.GetAsync(ct);
        var r = await db.Restaurants.AsNoTracking().Include(x => x.Cuisines).FirstOrDefaultAsync(x => x.Id == id, ct);
        if (r is null) return null;
        var c = new Candidate(r.Id, r.Name, r.Address, r.Neighbourhood, r.City, r.Lat, r.Lng, r.PriceLevel, r.Source,
            r.EditorialOrder, r.EditorialNote, r.PorkCaution, r.WorthTheTrip, r.CheckedOn, r.Halal, r.Vegetarian, r.Vegan,
            r.IsChain, r.DataQuality, r.OpeningHours,
            r.Cuisines.OrderByDescending(x => x.IsPrimary).Select(x => (x.TraditionSlug, x.IsPrimary, x.Source)).ToList());
        double? dist = lat is { } la && lng is { } ln ? Geo.DistanceKm(la, ln, r.Lat, r.Lng) : null;
        var open = OpeningHours.StatusAt(r.OpeningHours, localTime ?? DateTime.UtcNow);
        var (_, reasons) = Score(c, dist ?? 2, 5, open, user, cat, []);
        var community = (await CommunityAsync([id], ct)).GetValueOrDefault(id);
        return ToCard(c, dist, open, reasons, user, cat, community);
    }
}
