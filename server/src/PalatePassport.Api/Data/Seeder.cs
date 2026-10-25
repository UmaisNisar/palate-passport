using System.Globalization;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PalatePassport.Api.Services;

namespace PalatePassport.Api.Data;

/// <summary>
/// Idempotent seed of the tradition catalogue and the hand-checked Toronto restaurants
/// (from the original Toronto Food Passport). Safe to run on every boot: rows are upserted by
/// their stable keys and user data is never touched.
/// </summary>
public class Seeder(AppDbContext db, TraditionCatalog catalog, ILogger<Seeder> log)
{
    private static readonly (string Id, string Name)[] RegionList =
    [
        ("east-asia", "East Asia"),
        ("southeast-asia", "Southeast Asia"),
        ("south-asia", "South Asia"),
        ("central-asia", "Central Asia & the Caucasus"),
        ("middle-east", "Middle East"),
        ("africa", "Africa"),
        ("caribbean", "Caribbean"),
        ("latin-america", "Latin America"),
        ("europe", "Europe"),
        ("north-america", "North America"),
    ];

    private static readonly JsonSerializerOptions Json = new() { PropertyNameCaseInsensitive = true };

    private sealed record TraditionSeed(
        string Slug, string Name, string? Parent, string Region, List<string> Countries, string Origin, string Kind,
        string Intro, List<Dish> Dishes, string? PorkNote, List<string> Osm, string Motif, string StampWord);

    private sealed record TraditionFile(int Version, List<TraditionSeed> Traditions);

    private sealed record CuratedSeed(
        string Key, string Tradition, string Name, string Address, string? Neighbourhood, string City, double Lat, double Lng,
        string? OsmId, string? OpeningHours, string? Website, string? Phone, string Order, string? Note,
        bool PorkCaution, bool ListedHalal, bool WorthTheTrip, int Price, DateOnly CheckedOn);

    public static string SeedPath(string file) => Path.Combine(AppContext.BaseDirectory, "Seed", file);

    public async Task RunAsync(CancellationToken ct = default)
    {
        await SeedRegionsAsync(ct);
        await SeedTraditionsAsync(ct);
        catalog.Invalidate();
        await SeedCuratedAsync(ct);
    }

    private async Task SeedRegionsAsync(CancellationToken ct)
    {
        var existing = await db.Regions.ToDictionaryAsync(r => r.Id, ct);
        for (var i = 0; i < RegionList.Length; i++)
        {
            var (id, name) = RegionList[i];
            if (!existing.TryGetValue(id, out var r)) db.Regions.Add(r = new Region { Id = id });
            r.Name = name;
            r.SortOrder = i;
        }
        await db.SaveChangesAsync(ct);
    }

    private async Task SeedTraditionsAsync(CancellationToken ct)
    {
        var file = JsonSerializer.Deserialize<TraditionFile>(await File.ReadAllTextAsync(SeedPath("traditions.json"), ct), Json)
                   ?? throw new InvalidOperationException("traditions.json is empty");

        var codes = file.Traditions.SelectMany(t => t.Countries).Select(c => c.ToUpperInvariant()).Distinct().ToList();
        var countries = await db.Countries.ToDictionaryAsync(c => c.Code, ct);
        foreach (var code in codes)
        {
            if (countries.ContainsKey(code)) continue;
            string name;
            try { name = new RegionInfo(code).EnglishName; } catch (ArgumentException) { name = code; }
            db.Countries.Add(new Country { Code = code, Name = name });
        }

        var existing = await db.Traditions.ToDictionaryAsync(t => t.Slug, ct);
        // Parents first so the self-referencing FK is always satisfied.
        var ordered = file.Traditions.Select((t, i) => (t, i)).OrderBy(x => x.t.Parent is null ? 0 : 1);
        foreach (var (t, i) in ordered)
        {
            if (!existing.TryGetValue(t.Slug, out var e)) db.Traditions.Add(e = new CuisineTradition { Slug = t.Slug });
            e.Name = t.Name;
            e.ParentSlug = t.Parent;
            e.RegionId = t.Region;
            e.Origin = t.Origin;
            e.Kind = t.Kind;
            e.Intro = t.Intro;
            e.Dishes = t.Dishes;
            e.PorkNote = t.PorkNote;
            e.OsmTags = t.Osm.Select(o => o.ToLowerInvariant()).ToList();
            e.CountryCodes = t.Countries.Select(c => c.ToUpperInvariant()).ToList();
            e.Motif = t.Motif;
            e.StampWord = t.StampWord;
            e.SortOrder = i;
        }
        await db.SaveChangesAsync(ct);
    }

    private async Task SeedCuratedAsync(CancellationToken ct)
    {
        var path = SeedPath("curated-restaurants.json");
        var items = JsonSerializer.Deserialize<List<CuratedSeed>>(await File.ReadAllTextAsync(path, ct), Json) ?? [];
        var existing = await db.Restaurants.Include(r => r.Cuisines)
            .Where(r => r.Source == RestaurantSource.Curated)
            .ToDictionaryAsync(r => r.ExternalId, ct);

        foreach (var s in items)
        {
            if (!existing.TryGetValue(s.Key, out var r))
            {
                r = new Restaurant { Source = RestaurantSource.Curated, ExternalId = s.Key };
                db.Restaurants.Add(r);
            }
            r.Name = s.Name;
            r.Address = s.Address;
            r.Neighbourhood = s.Neighbourhood;
            r.City = s.City;
            r.Lat = s.Lat;
            r.Lng = s.Lng;
            r.OsmId = s.OsmId;
            r.OpeningHours = s.OpeningHours;
            r.Website = s.Website;
            r.Phone = s.Phone;
            r.EditorialOrder = s.Order;
            r.EditorialNote = s.Note;
            r.PorkCaution = s.PorkCaution;
            r.Halal = s.ListedHalal ? true : null;
            r.WorthTheTrip = s.WorthTheTrip;
            r.PriceLevel = s.Price;
            r.CheckedOn = s.CheckedOn;
            r.DataQuality = 1;
            r.IsChain = false;
            if (r.Cuisines.All(c => c.TraditionSlug != s.Tradition))
                r.Cuisines.Add(new RestaurantCuisine { TraditionSlug = s.Tradition, Source = CuisineSource.Editorial, IsPrimary = true });
        }
        await db.SaveChangesAsync(ct);

        // If OSM imported one of these before it was linked, fold the duplicate into the curated row.
        var links = await db.Restaurants.Where(r => r.Source == RestaurantSource.Curated && r.OsmId != null)
            .Select(r => new { r.Id, r.OsmId }).ToListAsync(ct);
        foreach (var link in links)
        {
            var dupe = await db.Restaurants.Where(r => r.Source == RestaurantSource.Osm && r.ExternalId == link.OsmId)
                .Select(r => (Guid?)r.Id).FirstOrDefaultAsync(ct);
            if (dupe is not { } dupeId) continue;
            await db.Visits.Where(v => v.RestaurantId == dupeId).ExecuteUpdateAsync(u => u.SetProperty(v => v.RestaurantId, link.Id), ct);
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO saved_restaurants (user_id, restaurant_id, saved_at)
                SELECT user_id, {link.Id}, saved_at FROM saved_restaurants WHERE restaurant_id = {dupeId}
                ON CONFLICT DO NOTHING
                """, ct);
            await db.Restaurants.Where(r => r.Id == dupeId).ExecuteDeleteAsync(ct);
        }
        log.LogInformation("Seeded {Count} curated restaurants", items.Count);
    }
}
