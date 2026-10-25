using System.Globalization;
using System.Text.Json;
using Microsoft.Extensions.Caching.Memory;

namespace PalatePassport.Api.Services;

public sealed record Place(string Label, string? Detail, double Lat, double Lng);

/// <summary>
/// Manual location search and reverse lookup through OpenStreetMap Nominatim, following its usage
/// policy: identified User-Agent, at most one request per second server-wide, results cached.
/// Coordinates are rounded before reverse lookups so we never send or keep precise positions.
/// </summary>
public class GeocodingService(IHttpClientFactory httpFactory, IMemoryCache cache, IConfiguration config, ILogger<GeocodingService> log)
{
    private static readonly SemaphoreSlim Gate = new(1, 1);
    private static DateTimeOffset _last = DateTimeOffset.MinValue;

    private string BaseUrl => config["Geocoding:NominatimUrl"] ?? "https://nominatim.openstreetmap.org";

    public async Task<IReadOnlyList<Place>> SearchAsync(string q, CancellationToken ct)
    {
        q = q.Trim();
        if (q.Length < 2) return [];
        var key = "geo:s:" + q.ToLowerInvariant();
        if (cache.TryGetValue(key, out IReadOnlyList<Place>? hit) && hit is not null) return hit;

        var countries = config["Geocoding:Countries"] ?? "ca,us";
        var url = $"{BaseUrl}/search?format=jsonv2&addressdetails=1&limit=6&countrycodes={countries}&q={Uri.EscapeDataString(q)}";
        using var doc = await GetAsync(url, ct);
        if (doc is null) return [];

        var results = doc.RootElement.EnumerateArray().Select(e =>
        {
            var a = e.TryGetProperty("address", out var ad) ? ad : default;
            string? A(string k) => a.ValueKind == JsonValueKind.Object && a.TryGetProperty(k, out var v) ? v.GetString() : null;
            var name = A("neighbourhood") ?? A("suburb") ?? A("quarter") ?? A("postcode") ?? e.GetProperty("name").GetString();
            var city = A("city") ?? A("town") ?? A("village") ?? A("municipality");
            var region = A("state");
            var label = string.IsNullOrWhiteSpace(name) ? city ?? e.GetProperty("display_name").GetString()! : name!;
            var detail = string.Join(", ", new[] { city, region }.Where(x => !string.IsNullOrWhiteSpace(x) && x != label));
            return new Place(label, detail.Length == 0 ? null : detail,
                double.Parse(e.GetProperty("lat").GetString()!, CultureInfo.InvariantCulture),
                double.Parse(e.GetProperty("lon").GetString()!, CultureInfo.InvariantCulture));
        }).DistinctBy(p => (p.Label, p.Detail)).ToList();

        cache.Set(key, (IReadOnlyList<Place>)results, TimeSpan.FromHours(24));
        return results;
    }

    public async Task<Place?> ReverseAsync(double lat, double lng, CancellationToken ct)
    {
        lat = Math.Round(lat, 3);
        lng = Math.Round(lng, 3);
        var preset = Areas.Nearest(lat, lng);
        var key = $"geo:r:{lat}:{lng}";
        if (cache.TryGetValue(key, out Place? hit)) return hit;

        var url = string.Create(CultureInfo.InvariantCulture, $"{BaseUrl}/reverse?format=jsonv2&zoom=14&addressdetails=1&lat={lat}&lon={lng}");
        using var doc = await GetAsync(url, ct);
        Place? place = null;
        if (doc is not null && doc.RootElement.TryGetProperty("address", out var a))
        {
            string? A(string k) => a.TryGetProperty(k, out var v) ? v.GetString() : null;
            var city = A("city") ?? A("town") ?? A("village") ?? A("municipality");
            var hood = preset?.Name ?? A("neighbourhood") ?? A("suburb") ?? A("quarter") ?? city;
            if (hood is not null) place = new Place(hood, hood == city ? A("state") : city, lat, lng);
        }
        place ??= preset is null ? null : new Place(preset.Name, preset.City, lat, lng);
        cache.Set(key, place, TimeSpan.FromHours(24));
        return place;
    }

    private async Task<JsonDocument?> GetAsync(string url, CancellationToken ct)
    {
        await Gate.WaitAsync(ct);
        try
        {
            var wait = _last.AddMilliseconds(1100) - DateTimeOffset.UtcNow;
            if (wait > TimeSpan.Zero) await Task.Delay(wait, ct);
            _last = DateTimeOffset.UtcNow;
            var http = httpFactory.CreateClient("osm");
            using var res = await http.GetAsync(url, ct);
            if (!res.IsSuccessStatusCode)
            {
                log.LogWarning("Nominatim returned {Status}", (int)res.StatusCode);
                return null;
            }
            return await JsonDocument.ParseAsync(await res.Content.ReadAsStreamAsync(ct), cancellationToken: ct);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or JsonException)
        {
            log.LogWarning(ex, "Nominatim request failed");
            return null;
        }
        finally
        {
            Gate.Release();
        }
    }
}
