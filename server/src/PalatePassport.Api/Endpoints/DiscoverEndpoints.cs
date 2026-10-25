using System.Globalization;
using Microsoft.EntityFrameworkCore;
using PalatePassport.Api.Auth;
using PalatePassport.Api.Contracts;
using PalatePassport.Api.Data;
using PalatePassport.Api.Services;

namespace PalatePassport.Api.Endpoints;

public static class DiscoverEndpoints
{
    // Downtown Toronto, used only when the client has no location at all.
    public const double DefaultLat = 43.6510, DefaultLng = -79.3810;

    public static void MapDiscover(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/catalog", async (TraditionCatalog catalog, HttpContext ctx, CancellationToken ct) =>
        {
            var cat = await catalog.GetAsync(ct);
            ctx.Response.Headers.CacheControl = "public, max-age=600";
            return Results.Ok(new CatalogDto(
                cat.Regions.Select(r => new RegionDto(r.Id, r.Name, cat.All.Count(t => t.RegionId == r.Id))).ToList(),
                cat.All.Select(t => ToDto(t, cat)).ToList()));
        });

        app.MapGet("/api/areas", () => Areas.All.Select(a => new AreaDto(a.Id, a.Name, a.City, a.Metro, a.Lat, a.Lng)));
        app.MapGet("/api/metros", () => Areas.Metros.Select(m => new MetroDto(m.Id, m.Name, m.Province, m.Lat, m.Lng)));

        // A first-time visitor's starting city, before they share a location or pick one. Vercel adds
        // the visitor's approximate (city-level) position to requests it forwards; failing that, the
        // browser's time zone and language narrow it to a region. Nothing is stored or logged.
        app.MapGet("/api/whereabouts", (HttpContext ctx, string? tz, string? lang) =>
            Whereabouts.Guess(ctx.Request.Headers, tz, lang) is { } p ? Results.Ok(p) : Results.NoContent());

        app.MapGet("/api/geocode", async (string q, GeocodingService geo, CancellationToken ct) =>
            Results.Ok(await geo.SearchAsync(q, ct))).RequireRateLimiting("geo");

        app.MapGet("/api/geocode/reverse", async (double lat, double lng, GeocodingService geo, CancellationToken ct) =>
            await geo.ReverseAsync(lat, lng, ct) is { } p ? Results.Ok(p) : Results.NoContent()).RequireRateLimiting("geo");

        app.MapGet("/api/discover", async (HttpContext ctx, DiscoveryService discovery, OsmPlacesService osm,
            double? lat, double? lng, double? radiusKm, string? tradition, string? region, string? country, int? maxPrice,
            string? diet, bool? openNow, string? localTime, string? q, string? sort, bool? unstampedOnly, bool? savedOnly,
            bool? curatedOnly, int? page, int? pageSize, CancellationToken ct) =>
        {
            var query = new DiscoverQuery
            {
                Lat = lat ?? DefaultLat, Lng = lng ?? DefaultLng, RadiusKm = radiusKm ?? 5, Tradition = tradition, Region = region,
                Country = country, MaxPrice = maxPrice, Diet = SplitList(diet), OpenNow = openNow ?? false,
                LocalTime = ParseLocal(localTime), Q = q, Sort = sort ?? "recommended", UnstampedOnly = unstampedOnly ?? false,
                SavedOnly = savedOnly ?? false, CuratedOnly = curatedOnly ?? false, Page = page ?? 1, PageSize = pageSize ?? 20,
            };
            var coverage = await osm.EnsureCoverageAsync(query.Lat, query.Lng, query.RadiusKm, ct);
            var user = await discovery.LoadUserAsync(ctx.User.MaybeUserId(), ct);
            var (items, total, hidden) = await discovery.SearchAsync(query, user, ct);
            return Results.Ok(new DiscoverResult(items, total, Math.Max(1, query.Page), Math.Clamp(query.PageSize, 1, 50),
                new Coverage(coverage.ToString().ToLowerInvariant(), "OpenStreetMap"), hidden));
        }).RequireRateLimiting("discover");

        app.MapGet("/api/restaurants/search", async (string q, double? lat, double? lng, AppDbContext db, TraditionCatalog catalog, CancellationToken ct) =>
        {
            q = (q ?? "").Trim();
            if (q.Length < 2) return Results.Ok(Array.Empty<object>());
            var cat = await catalog.GetAsync(ct);
            var term = "%" + q.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_") + "%";
            var la = lat ?? DefaultLat;
            var ln = lng ?? DefaultLng;
            var kx = 111.32 * Math.Cos(la * Math.PI / 180);
            var rows = await db.Restaurants.AsNoTracking().Where(r => EF.Functions.ILike(r.Name, term))
                .OrderBy(r => (r.Lat - la) * (r.Lat - la) * 12226 + (r.Lng - ln) * (r.Lng - ln) * kx * kx)
                .Take(12)
                .Select(r => new { r.Id, r.Name, r.Address, r.Neighbourhood, r.Lat, r.Lng, Slugs = r.Cuisines.OrderByDescending(c => c.IsPrimary).Select(c => c.TraditionSlug).ToList() })
                .ToListAsync(ct);
            return Results.Ok(rows.Select(r => new
            {
                r.Id, r.Name, r.Address, r.Neighbourhood,
                DistanceKm = Math.Round(Geo.DistanceKm(la, ln, r.Lat, r.Lng), 2),
                Cuisines = r.Slugs.Where(cat.BySlug.ContainsKey).Select(s => new { Slug = s, cat.BySlug[s].Name }),
            }));
        }).RequireRateLimiting("discover");

        app.MapGet("/api/restaurants/{id:guid}", async (Guid id, double? lat, double? lng, string? localTime, HttpContext ctx,
            AppDbContext db, DiscoveryService discovery, CancellationToken ct) =>
        {
            var userId = ctx.User.MaybeUserId();
            var user = await discovery.LoadUserAsync(userId, ct);
            var card = await discovery.CardAsync(id, lat, lng, ParseLocal(localTime), user, ct);
            if (card is null) return Results.NotFound();
            var r = await db.Restaurants.AsNoTracking().Where(x => x.Id == id)
                .Select(x => new { x.Phone, x.Website, x.OpeningHours, x.OsmId, x.FetchedAt }).FirstAsync(ct);

            var mine = userId is { } uid
                ? await JournalQueries.LoadVisitsAsync(db, db.Visits.Where(v => v.UserId == uid && v.RestaurantId == id).OrderByDescending(v => v.VisitedOn), ct)
                : [];

            var publicReviews = await db.Reviews.AsNoTracking()
                .Where(x => x.Visibility == ReviewVisibility.Public && x.Visit.RestaurantId == id)
                .OrderByDescending(x => x.PublishedAt).Take(20)
                .Select(x => new
                {
                    x.Overall, x.Food, x.Value, x.Ambience, x.Service, x.Notes, x.OrderAgain, x.WouldRecommend,
                    x.Visit.Dishes, x.Visit.VisitedOn, x.Visit.TraditionSlug, x.Visit.UserId,
                }).ToListAsync(ct);
            var authorIds = publicReviews.Select(x => x.UserId).Distinct().ToList();
            var authors = await db.Users.Where(u => authorIds.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.DisplayName, ct);
            var community = publicReviews.Select(x => new CommunityReviewDto(authors.GetValueOrDefault(x.UserId, "A traveller"),
                x.Overall, x.Food, x.Value, x.Ambience, x.Service, x.Notes, x.Dishes, x.OrderAgain, x.WouldRecommend,
                x.VisitedOn, x.TraditionSlug)).ToList();

            // Dishes members actually ordered here, counted from public reviews only.
            var dishes = publicReviews.SelectMany(x => x.Dishes.Select(d => d.Trim()))
                .GroupBy(d => d, StringComparer.OrdinalIgnoreCase)
                .Select(g => new DishMentionDto(g.First(), g.Count()))
                .OrderByDescending(d => d.Count).Take(8).ToList();

            return Results.Ok(new RestaurantDetailDto(card, r.Phone, r.Website, r.OpeningHours, r.OsmId, r.FetchedAt, mine, community, dishes));
        });

        var saved = app.MapGroup("/api/saved").RequireAuthorization();
        saved.MapGet("/", async (HttpContext ctx, AppDbContext db, DiscoveryService discovery, double? lat, double? lng, CancellationToken ct) =>
        {
            var id = ctx.User.UserId();
            var user = await discovery.LoadUserAsync(id, ct);
            var ids = await db.SavedRestaurants.Where(s => s.UserId == id).OrderByDescending(s => s.SavedAt).Select(s => s.RestaurantId).ToListAsync(ct);
            var cards = new List<RestaurantCardDto>();
            foreach (var rid in ids)
                if (await discovery.CardAsync(rid, lat, lng, null, user, ct) is { } c) cards.Add(c);
            return Results.Ok(cards);
        });
        saved.MapPut("/{restaurantId:guid}", async (Guid restaurantId, HttpContext ctx, AppDbContext db, CancellationToken ct) =>
        {
            var id = ctx.User.UserId();
            if (!await db.Restaurants.AnyAsync(r => r.Id == restaurantId, ct)) return Results.NotFound();
            await db.Database.ExecuteSqlInterpolatedAsync(
                $"INSERT INTO saved_restaurants (user_id, restaurant_id, saved_at) VALUES ({id}, {restaurantId}, {DateTimeOffset.UtcNow}) ON CONFLICT DO NOTHING", ct);
            return Results.NoContent();
        });
        saved.MapDelete("/{restaurantId:guid}", async (Guid restaurantId, HttpContext ctx, AppDbContext db, CancellationToken ct) =>
        {
            var id = ctx.User.UserId();
            await db.SavedRestaurants.Where(s => s.UserId == id && s.RestaurantId == restaurantId).ExecuteDeleteAsync(ct);
            return Results.NoContent();
        });

        app.MapGet("/api/home", async (HttpContext ctx, AppDbContext db, DiscoveryService discovery, OsmPlacesService osm,
            TraditionCatalog catalog, double? lat, double? lng, double? radiusKm, string? localTime, CancellationToken ct) =>
        {
            var userId = ctx.User.MaybeUserId();
            var user = await discovery.LoadUserAsync(userId, ct);
            var cat = await catalog.GetAsync(ct);
            var la = lat ?? DefaultLat;
            var ln = lng ?? DefaultLng;
            var radius = radiusKm ?? 5;
            var local = ParseLocal(localTime);
            var coverage = await osm.EnsureCoverageAsync(la, ln, radius, ct);

            var (nearby, _, _) = await discovery.SearchAsync(new DiscoverQuery { Lat = la, Lng = ln, RadiusKm = radius, LocalTime = local, PageSize = 12 }, user, ct);
            var next = nearby.FirstOrDefault(c => c.Cuisines.Any(x => !user.Stamped.Contains(x.Slug))) ?? nearby.FirstOrDefault();

            // Feature the unstamped tradition with the strongest nearby options, rotating daily.
            FeaturedTradition? featured = null;
            var candidates = nearby.SelectMany(c => c.Cuisines.Select(x => x.Slug)).Where(s => !user.Stamped.Contains(s) && s != next?.Cuisines.FirstOrDefault()?.Slug)
                .Distinct().ToList();
            if (candidates.Count > 0)
            {
                var slug = candidates[DateTime.UtcNow.DayOfYear % Math.Min(candidates.Count, 4)];
                var (picks, _, _) = await discovery.SearchAsync(new DiscoverQuery { Lat = la, Lng = ln, RadiusKm = Math.Max(radius, 8), Tradition = slug, LocalTime = local, PageSize = 3 }, user, ct);
                featured = new FeaturedTradition(ToDto(cat.BySlug[slug], cat), picks);
            }

            var savedToTry = new List<RestaurantCardDto>();
            var recent = new List<VisitDto>();
            string? greeting = null;
            if (userId is { } uid)
            {
                var savedIds = await db.SavedRestaurants.Where(s => s.UserId == uid).OrderByDescending(s => s.SavedAt).Select(s => s.RestaurantId).Take(12).ToListAsync(ct);
                foreach (var rid in savedIds.Where(r => !user.VisitCounts.ContainsKey(r)).Take(4))
                    if (await discovery.CardAsync(rid, la, ln, local, user, ct) is { } c) savedToTry.Add(c);
                recent = await JournalQueries.LoadVisitsAsync(db, db.Visits.Where(v => v.UserId == uid).OrderByDescending(v => v.VisitedOn).ThenByDescending(v => v.CreatedAt).Take(3), ct);
                greeting = await db.Users.Where(u => u.Id == uid && !u.IsGuest).Select(u => u.DisplayName).FirstOrDefaultAsync(ct);
            }

            return Results.Ok(new HomeDto(greeting, featured, next, nearby.Where(c => c.Id != next?.Id).Take(8).ToList(), savedToTry, recent,
                new Coverage(coverage.ToString().ToLowerInvariant(), "OpenStreetMap")));
        }).RequireRateLimiting("discover");
    }

    public static TraditionDto ToDto(CuisineTradition t, TraditionCatalog.Snapshot cat) =>
        new(t.Slug, t.Name, t.ParentSlug, t.RegionId, t.Origin, t.Kind, t.Intro,
            t.Dishes.Select(d => new DishDto(d.Name, d.Note)).ToList(), t.PorkNote,
            t.CountryCodes.Select(c => new CountryDto(c, cat.CountryNames.GetValueOrDefault(c, c))).ToList(),
            t.Motif, t.StampWord, t.SortOrder);

    private static string[] SplitList(string? s) =>
        string.IsNullOrWhiteSpace(s) ? [] : s.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

    /// <summary>The client's wall-clock time ("2026-10-24T19:30"), used for open-now checks near the user.</summary>
    private static DateTime? ParseLocal(string? s) =>
        DateTime.TryParse(s, CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) ? d : null;
}
