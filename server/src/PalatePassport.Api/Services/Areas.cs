using System.Text.Json;
using PalatePassport.Api.Data;

namespace PalatePassport.Api.Services;

public sealed record Metro(string Id, string Name, string Province, double Lat, double Lng, double? WarmKm, double[]? WarmBox);

public sealed record Area(string Id, string Name, string City, string Metro, double Lat, double Lng, double RadiusKm);

/// <summary>
/// The cities we warm up and the neighbourhood presets people can pick, from Seed/areas.json
/// (extended by web/scripts/import-picks.mjs as each city's editor's picks arrive). Centres are
/// approximate area midpoints. Anywhere else still works: places load on demand.
/// </summary>
public static class Areas
{
    private sealed record AreaFile(List<Metro> Metros, List<Area> Areas);

    private static readonly Lazy<AreaFile> Data = new(() =>
        JsonSerializer.Deserialize<AreaFile>(File.ReadAllText(Seeder.SeedPath("areas.json")), new JsonSerializerOptions { PropertyNameCaseInsensitive = true })
        ?? throw new InvalidOperationException("Seed/areas.json is empty"));

    public static IReadOnlyList<Metro> Metros => Data.Value.Metros;
    public static IReadOnlyList<Area> All => Data.Value.Areas;

    public static Area? Nearest(double lat, double lng)
    {
        Area? best = null;
        var bestD = double.MaxValue;
        foreach (var a in All)
        {
            var d = Geo.DistanceKm(lat, lng, a.Lat, a.Lng);
            if (d <= a.RadiusKm && d < bestD) { best = a; bestD = d; }
        }
        return best;
    }

    /// <summary>The closest city we cover, if one is within <paramref name="withinKm"/>.</summary>
    public static Metro? NearestMetro(double lat, double lng, double withinKm) =>
        Metros.Select(m => (m, d: Geo.DistanceKm(lat, lng, m.Lat, m.Lng))).Where(x => x.d <= withinKm)
            .OrderBy(x => x.d).Select(x => x.m).FirstOrDefault();

    /// <summary>South, west, north, east of the area warmed up for a city.</summary>
    public static (double S, double W, double N, double E) WarmBox(Metro m)
    {
        if (m.WarmBox is [var s, var w, var n, var e]) return (s, w, n, e);
        var km = m.WarmKm ?? 5;
        var dLat = km / 111.0;
        var dLng = km / (111.0 * Math.Cos(m.Lat * Math.PI / 180));
        return (m.Lat - dLat, m.Lng - dLng, m.Lat + dLat, m.Lng + dLng);
    }
}

public static class Geo
{
    public static double DistanceKm(double lat1, double lng1, double lat2, double lng2)
    {
        const double R = 6371.0;
        var dLat = (lat2 - lat1) * Math.PI / 180;
        var dLng = (lng2 - lng1) * Math.PI / 180;
        var a = Math.Sin(dLat / 2) * Math.Sin(dLat / 2) +
                Math.Cos(lat1 * Math.PI / 180) * Math.Cos(lat2 * Math.PI / 180) * Math.Sin(dLng / 2) * Math.Sin(dLng / 2);
        return 2 * R * Math.Asin(Math.Min(1, Math.Sqrt(a)));
    }

    public static (double South, double West, double North, double East) BoundingBox(double lat, double lng, double radiusKm)
    {
        var dLat = radiusKm / 110.574;
        var dLng = radiusKm / (111.320 * Math.Cos(lat * Math.PI / 180));
        return (lat - dLat, lng - dLng, lat + dLat, lng + dLng);
    }
}
