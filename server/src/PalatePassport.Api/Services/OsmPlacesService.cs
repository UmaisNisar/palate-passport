using System.Collections.Concurrent;
using System.Globalization;
using System.Text.Json;
using System.Threading.Channels;
using Microsoft.EntityFrameworkCore;
using PalatePassport.Api.Data;

namespace PalatePassport.Api.Services;

/// <summary>
/// fresh: every cell in range is current. updating: some cells are being fetched right now (results
/// may grow — the client re-polls). partial: a fetch failed recently, showing what's stored.
/// unavailable: nothing stored and the source isn't answering.
/// </summary>
public enum CoverageStatus { Fresh, Updating, Partial, Unavailable }

/// <summary>
/// Map cells queued for an OpenStreetMap fetch. Requests never wait on Overpass (public mirrors
/// can take a minute); they enqueue missing cells and a single background worker fills them.
/// </summary>
public class CoverageQueue
{
    // Two lanes: cells someone is looking at right now, and the background warm-up of whole cities.
    // The worker always drains the first before touching the second.
    private readonly Channel<List<(int Y, int X)>> _now = Channel.CreateUnbounded<List<(int, int)>>();
    private readonly Channel<List<(int Y, int X)>> _later = Channel.CreateUnbounded<List<(int, int)>>();
    private readonly ConcurrentDictionary<string, byte> _pending = new();
    private readonly ConcurrentDictionary<string, byte> _urgent = new();
    private readonly ConcurrentDictionary<string, DateTimeOffset> _failed = new();
    public static readonly TimeSpan RetryAfter = TimeSpan.FromMinutes(10);

    public bool IsPending(string key) => _pending.ContainsKey(key);

    public bool RecentlyFailed(string key) =>
        _failed.TryGetValue(key, out var at) && DateTimeOffset.UtcNow - at < RetryAfter;

    /// <summary>Queues cells (in chunks the worker can fetch in one request). Returns how many are newly pending.</summary>
    public int Enqueue(IEnumerable<(int Y, int X)> cells, bool background = false)
    {
        var all = cells.Where(c => !RecentlyFailed(OsmPlacesService.Key(c))).ToList();
        var fresh = all.Where(c => _pending.TryAdd(OsmPlacesService.Key(c), 0)).ToList();
        // Someone is looking at these: put them in the front lane once, even if the warm-up already
        // queued them. The warm-up's copy is skipped later as already fetched.
        var send = background ? fresh : all.Where(c => _urgent.TryAdd(OsmPlacesService.Key(c), 0)).ToList();
        var lane = background ? _later : _now;
        foreach (var chunk in send.GroupBy(c => (c.Y / 2, c.X / 2)))
            lane.Writer.TryWrite(chunk.ToList());
        return fresh.Count;
    }

    /// <summary>The next chunk to fetch, people first.</summary>
    public async ValueTask<List<(int Y, int X)>> NextAsync(CancellationToken ct)
    {
        while (true)
        {
            if (_now.Reader.TryRead(out var chunk) || _later.Reader.TryRead(out chunk)) return chunk;
            await Task.WhenAny(_now.Reader.WaitToReadAsync(ct).AsTask(), _later.Reader.WaitToReadAsync(ct).AsTask());
            ct.ThrowIfCancellationRequested();
        }
    }

    public void Complete(IEnumerable<(int Y, int X)> cells, bool ok)
    {
        foreach (var c in cells)
        {
            var k = OsmPlacesService.Key(c);
            _pending.TryRemove(k, out _);
            _urgent.TryRemove(k, out _);
            if (ok) _failed.TryRemove(k, out _);
            else _failed[k] = DateTimeOffset.UtcNow;
        }
    }
}

/// <summary>
/// Pulls eating places with a cuisine tag from OpenStreetMap (Overpass API), maps OSM cuisine tags
/// onto our traditions, and stores them. OSM data is ODbL: storing it is allowed with attribution,
/// which the client shows wherever these places appear. Cells refresh at most weekly.
/// </summary>
public class OsmPlacesService(
    AppDbContext db,
    IHttpClientFactory httpFactory,
    TraditionCatalog catalog,
    CoverageQueue queue,
    IConfiguration config,
    ILogger<OsmPlacesService> log)
{
    public const double CellLat = 0.03;
    public const double CellLng = 0.04;
    private static readonly TimeSpan CellTtl = TimeSpan.FromDays(7);

    private string[] Endpoints => config.GetSection("Osm:OverpassEndpoints").Get<string[]>() is { Length: > 0 } e
        ? e
        :
        [
            "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
            "https://overpass-api.de/api/interpreter",
            "https://overpass.private.coffee/api/interpreter",
        ];

    public static IEnumerable<(int Y, int X)> CellsFor(double lat, double lng, double radiusKm)
    {
        var (s, w, n, e) = Geo.BoundingBox(lat, lng, radiusKm);
        return CellsInBox(s, w, n, e);
    }

    public static IEnumerable<(int Y, int X)> CellsInBox(double s, double w, double n, double e)
    {
        for (var y = (int)Math.Floor(s / CellLat); y <= (int)Math.Floor(n / CellLat); y++)
        for (var x = (int)Math.Floor(w / CellLng); x <= (int)Math.Floor(e / CellLng); x++)
            yield return (y, x);
    }

    public static string Key((int Y, int X) c) => $"{c.Y}:{c.X}";

    /// <summary>Checks the cells a search covers and queues any that are missing or stale.</summary>
    public async Task<CoverageStatus> EnsureCoverageAsync(double lat, double lng, double radiusKm, CancellationToken ct)
    {
        if (!config.GetValue("Osm:Enabled", true)) return CoverageStatus.Fresh;
        var cells = CellsFor(lat, lng, Math.Min(radiusKm, 12)).ToList();
        var keys = cells.Select(Key).ToList();
        var cutoff = DateTimeOffset.UtcNow - CellTtl;
        var known = await db.PlaceCells.AsNoTracking().Where(c => keys.Contains(c.Key))
            .ToDictionaryAsync(c => c.Key, c => c.FetchedAt, ct);
        var missing = cells.Where(c => !known.TryGetValue(Key(c), out var at) || at < cutoff).ToList();
        if (missing.Count == 0) return CoverageStatus.Fresh;

        queue.Enqueue(missing);
        if (missing.Any(c => queue.IsPending(Key(c)))) return CoverageStatus.Updating;
        return known.Count > 0 ? CoverageStatus.Partial : CoverageStatus.Unavailable;
    }

    /// <summary>Fetches one chunk of cells (called by the background worker).</summary>
    public async Task<bool> FetchCellsAsync(List<(int Y, int X)> cells, CancellationToken ct)
    {
        // A cell can be queued twice (warm-up, then someone looking at it); don't fetch it twice.
        var recent = DateTimeOffset.UtcNow.AddHours(-1);
        var queuedKeys = cells.Select(Key).ToList();
        var done = (await db.PlaceCells.AsNoTracking().Where(c => queuedKeys.Contains(c.Key) && c.FetchedAt >= recent)
            .Select(c => c.Key).ToListAsync(ct)).ToHashSet();
        cells = cells.Where(c => !done.Contains(Key(c))).ToList();
        if (cells.Count == 0) return true;

        var s = cells.Min(c => c.Y) * CellLat;
        var n = (cells.Max(c => c.Y) + 1) * CellLat;
        var w = cells.Min(c => c.X) * CellLng;
        var e = (cells.Max(c => c.X) + 1) * CellLng;
        var elements = await FetchAsync(s, w, n, e, ct);
        if (elements is null) return false;

        var stored = await UpsertAsync(elements, ct);
        var now = DateTimeOffset.UtcNow;
        var keys = cells.Select(Key).ToList();
        var rows = await db.PlaceCells.Where(c => keys.Contains(c.Key)).ToDictionaryAsync(c => c.Key, ct);
        foreach (var k in keys)
        {
            if (rows.TryGetValue(k, out var row)) { row.FetchedAt = now; row.Count = stored; }
            else db.PlaceCells.Add(new PlaceCell { Key = k, FetchedAt = now, Count = stored });
        }
        await db.SaveChangesAsync(ct);
        log.LogInformation("OSM: stored {Count} places for {Cells} cells", stored, cells.Count);
        return true;
    }

    private async Task<List<JsonElement>?> FetchAsync(double s, double w, double n, double e, CancellationToken ct)
    {
        var bbox = string.Join(',', new[] { s, w, n, e }.Select(v => v.ToString("0.#####", CultureInfo.InvariantCulture)));
        var query = $"""
            [out:json][timeout:60];
            nwr["amenity"~"^(restaurant|fast_food|cafe|food_court)$"]["cuisine"]["name"]({bbox});
            out center tags;
            """;
        var http = httpFactory.CreateClient("overpass");
        foreach (var endpoint in Endpoints)
        {
            try
            {
                using var res = await http.PostAsync(endpoint, new FormUrlEncodedContent([new("data", query)]), ct);
                if (!res.IsSuccessStatusCode)
                {
                    log.LogWarning("Overpass {Endpoint} returned {Status}", endpoint, (int)res.StatusCode);
                    continue;
                }
                await using var stream = await res.Content.ReadAsStreamAsync(ct);
                using var doc = await JsonDocument.ParseAsync(stream, cancellationToken: ct);
                return doc.RootElement.GetProperty("elements").EnumerateArray().Select(x => x.Clone()).ToList();
            }
            catch (Exception ex) when ((ex is HttpRequestException or TaskCanceledException or JsonException) && !ct.IsCancellationRequested)
            {
                log.LogWarning("Overpass {Endpoint} failed: {Message}", endpoint, ex.Message);
            }
        }
        return null;
    }

    public sealed record OsmPlace(
        string ExternalId, string Name, double Lat, double Lng, string? Address, string? City, string? Neighbourhood,
        string? OpeningHours, string? Website, string? Phone, bool? Halal, bool? Vegetarian, bool? Vegan, bool? GlutenFree,
        bool IsChain, List<string> Traditions, double Quality);

    /// <summary>Pure mapping from one Overpass element; null when it isn't a world-cuisine place.</summary>
    public static OsmPlace? Map(JsonElement el, IReadOnlyDictionary<string, string> tagToSlug)
    {
        if (!el.TryGetProperty("tags", out var tags)) return null;
        string? T(string k) => tags.TryGetProperty(k, out var v) ? v.GetString() : null;

        var name = T("name");
        var cuisine = T("cuisine");
        if (string.IsNullOrWhiteSpace(name) || string.IsNullOrWhiteSpace(cuisine)) return null;

        var slugs = cuisine.Split(';', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(c => c.ToLowerInvariant().Replace(' ', '_'))
            .Select(c => tagToSlug.TryGetValue(c, out var s) ? s : null)
            .OfType<string>().Distinct().ToList();
        if (slugs.Count == 0) return null;

        double lat, lng;
        if (el.TryGetProperty("lat", out var la)) { lat = la.GetDouble(); lng = el.GetProperty("lon").GetDouble(); }
        else if (el.TryGetProperty("center", out var c)) { lat = c.GetProperty("lat").GetDouble(); lng = c.GetProperty("lon").GetDouble(); }
        else return null;

        var type = el.GetProperty("type").GetString();
        var id = el.GetProperty("id").GetInt64();
        var street = T("addr:street");
        var number = T("addr:housenumber");
        var address = street is null ? null : number is null ? street : $"{number} {street}";
        static bool? Diet(string? v) => v switch { "yes" or "only" => true, "no" => false, _ => null };

        var hours = T("opening_hours");
        var website = T("website") ?? T("contact:website");
        var phone = T("phone") ?? T("contact:phone");
        var chain = T("brand") is not null || T("brand:wikidata") is not null;
        var quality = 0.4 + (address is not null ? 0.15 : 0) + (hours is not null ? 0.15 : 0)
                      + (website is not null || phone is not null ? 0.1 : 0) - (chain ? 0.25 : 0);

        return new OsmPlace($"{type}/{id}", name.Trim(), lat, lng, address, T("addr:city"),
            T("addr:neighbourhood") ?? T("addr:suburb"), hours, website, phone,
            Diet(T("diet:halal")), Diet(T("diet:vegetarian")), Diet(T("diet:vegan")), Diet(T("diet:gluten_free")),
            chain, slugs, Math.Clamp(quality, 0.05, 0.9));
    }

    private async Task<int> UpsertAsync(List<JsonElement> elements, CancellationToken ct)
    {
        var map = await catalog.OsmTagMapAsync(ct);
        var places = elements.Select(e => Map(e, map)).OfType<OsmPlace>()
            .GroupBy(p => p.ExternalId).Select(g => g.First()).ToList();
        if (places.Count == 0) return 0;

        var ids = places.Select(p => p.ExternalId).ToList();
        var curatedOsm = (await db.Restaurants.Where(r => r.Source == RestaurantSource.Curated && r.OsmId != null)
            .Select(r => r.OsmId!).ToListAsync(ct)).ToHashSet();
        var existing = await db.Restaurants.Include(r => r.Cuisines)
            .Where(r => r.Source == RestaurantSource.Osm && ids.Contains(r.ExternalId))
            .ToDictionaryAsync(r => r.ExternalId, ct);

        var now = DateTimeOffset.UtcNow;
        var count = 0;
        foreach (var p in places)
        {
            if (curatedOsm.Contains(p.ExternalId)) continue;
            if (!existing.TryGetValue(p.ExternalId, out var r))
            {
                r = new Restaurant { Source = RestaurantSource.Osm, ExternalId = p.ExternalId, OsmId = p.ExternalId };
                db.Restaurants.Add(r);
            }
            r.Name = p.Name.Length > 200 ? p.Name[..200] : p.Name;
            r.Lat = p.Lat;
            r.Lng = p.Lng;
            r.Address = p.Address;
            r.City = p.City;
            r.Neighbourhood = p.Neighbourhood ?? Areas.Nearest(p.Lat, p.Lng)?.Name;
            r.OpeningHours = p.OpeningHours;
            r.Website = p.Website;
            r.Phone = p.Phone;
            r.Halal = p.Halal;
            r.Vegetarian = p.Vegetarian;
            r.Vegan = p.Vegan;
            r.GlutenFree = p.GlutenFree;
            r.IsChain = p.IsChain;
            r.DataQuality = p.Quality;
            r.FetchedAt = now;

            r.Cuisines.RemoveAll(c => !p.Traditions.Contains(c.TraditionSlug));
            for (var i = 0; i < p.Traditions.Count; i++)
            {
                var slug = p.Traditions[i];
                var c = r.Cuisines.FirstOrDefault(x => x.TraditionSlug == slug);
                if (c is null) r.Cuisines.Add(new RestaurantCuisine { TraditionSlug = slug, Source = CuisineSource.Osm, IsPrimary = i == 0 });
                else c.IsPrimary = i == 0;
            }
            count++;
        }
        await db.SaveChangesAsync(ct);
        return count;
    }
}

/// <summary>Drains the coverage queue one chunk at a time, politely.</summary>
public class CoverageWorker(CoverageQueue queue, IServiceScopeFactory scopes, ILogger<CoverageWorker> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            var chunk = await queue.NextAsync(stoppingToken);
            var ok = false;
            try
            {
                using var scope = scopes.CreateScope();
                ok = await scope.ServiceProvider.GetRequiredService<OsmPlacesService>().FetchCellsAsync(chunk, stoppingToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                log.LogWarning(ex, "Coverage fetch failed");
            }
            queue.Complete(chunk, ok);
            await Task.Delay(TimeSpan.FromSeconds(ok ? 2 : 10), stoppingToken);
        }
    }
}

/// <summary>On boot, queues the cities in Seed/areas.json so they're filled before anyone asks.</summary>
public class PlacesWarmup(IServiceScopeFactory scopes, CoverageQueue queue, IConfiguration config, ILogger<PlacesWarmup> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!config.GetValue("Osm:Warmup", true)) return;
        try
        {
            await Task.Delay(TimeSpan.FromSeconds(3), stoppingToken);
            using var scope = scopes.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var cutoff = DateTimeOffset.UtcNow.AddDays(-7);
            var fresh = (await db.PlaceCells.Where(c => c.FetchedAt >= cutoff).Select(c => c.Key).ToListAsync(stoppingToken)).ToHashSet();
            // City by city in the order of Seed/areas.json (Toronto first), each from its centre
            // outward so downtown lands before the suburbs. Background lane: anyone looking at a
            // place goes first.
            var queued = 0;
            foreach (var m in Areas.Metros)
            {
                var (s, w, n, e) = Areas.WarmBox(m);
                var cells = OsmPlacesService.CellsInBox(s, w, n, e)
                    .Where(c => !fresh.Contains(OsmPlacesService.Key(c)))
                    .OrderBy(c => Math.Abs((c.Y + 0.5) * OsmPlacesService.CellLat - m.Lat) + Math.Abs((c.X + 0.5) * OsmPlacesService.CellLng - m.Lng))
                    .ToList();
                queued += queue.Enqueue(cells, background: true);
            }
            if (queued > 0) log.LogInformation("Warm-up queued {Count} map cells", queued);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            log.LogWarning(ex, "Places warm-up failed; areas will load on demand");
        }
    }
}
