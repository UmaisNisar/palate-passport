namespace PalatePassport.Api.Services;

public sealed record Area(string Id, string Name, string City, double Lat, double Lng, double RadiusKm);

/// <summary>Neighbourhood presets for the launch city. Centres are approximate area midpoints.</summary>
public static class Areas
{
    public static readonly Area[] All =
    [
        new("downtown", "Downtown", "Toronto", 43.6510, -79.3810, 1.6),
        new("chinatown", "Chinatown", "Toronto", 43.6529, -79.3980, 0.7),
        new("kensington", "Kensington Market", "Toronto", 43.6547, -79.4005, 0.5),
        new("koreatown", "Koreatown", "Toronto", 43.6640, -79.4175, 0.7),
        new("little-italy", "Little Italy", "Toronto", 43.6550, -79.4140, 0.7),
        new("queen-west", "Queen West", "Toronto", 43.6465, -79.4080, 0.8),
        new("ossington", "Ossington", "Toronto", 43.6470, -79.4200, 0.6),
        new("liberty-village", "Liberty Village", "Toronto", 43.6380, -79.4210, 0.6),
        new("parkdale", "Parkdale", "Toronto", 43.6400, -79.4370, 0.9),
        new("roncesvalles", "Roncesvalles", "Toronto", 43.6480, -79.4490, 0.8),
        new("bloor-west", "Bloor West Village", "Toronto", 43.6500, -79.4790, 0.9),
        new("junction", "The Junction", "Toronto", 43.6650, -79.4680, 0.8),
        new("annex", "The Annex & Dupont", "Toronto", 43.6720, -79.4060, 0.9),
        new("yorkville", "Yorkville", "Toronto", 43.6710, -79.3930, 0.6),
        new("st-lawrence", "St. Lawrence", "Toronto", 43.6487, -79.3715, 0.6),
        new("cabbagetown", "Cabbagetown", "Toronto", 43.6670, -79.3640, 0.7),
        new("danforth", "Danforth & Greektown", "Toronto", 43.6780, -79.3500, 1.2),
        new("leslieville", "Leslieville", "Toronto", 43.6620, -79.3330, 0.9),
        new("gerrard-india-bazaar", "Gerrard India Bazaar", "Toronto", 43.6720, -79.3230, 0.6),
        new("thorncliffe", "Thorncliffe Park", "Toronto", 43.7050, -79.3460, 1.0),
        new("north-york", "North York Centre", "Toronto", 43.7680, -79.4130, 2.0),
        new("scarborough", "Scarborough", "Toronto", 43.7850, -79.2780, 3.0),
        new("markham", "Markham", "Markham", 43.8250, -79.3050, 3.0),
        new("mississauga", "Mississauga City Centre", "Mississauga", 43.5930, -79.6420, 3.0),
    ];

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
