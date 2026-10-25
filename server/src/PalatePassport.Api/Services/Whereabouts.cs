using System.Globalization;
using Microsoft.AspNetCore.Http;

namespace PalatePassport.Api.Services;

/// <summary>A rough starting city for someone who hasn't shared a location or chosen one yet.</summary>
public static class Whereabouts
{
    // Canadian time zones to the biggest city we cover in each. America/Toronto also covers
    // Quebec (America/Montreal is an alias), so a French-speaking browser there starts in Montréal.
    private static readonly Dictionary<string, string> ByZone = new(StringComparer.OrdinalIgnoreCase)
    {
        ["America/Vancouver"] = "vancouver",
        ["America/Edmonton"] = "calgary",
        ["America/Regina"] = "saskatoon",
        ["America/Swift_Current"] = "saskatoon",
        ["America/Winnipeg"] = "winnipeg",
        ["America/Toronto"] = "toronto",
        ["America/Montreal"] = "toronto",
        ["America/Nipigon"] = "toronto",
        ["America/Thunder_Bay"] = "toronto",
        ["America/Halifax"] = "halifax",
        ["America/Glace_Bay"] = "halifax",
        ["America/Moncton"] = "halifax",
    };

    public static Place? Guess(IHeaderDictionary headers, string? tz, string? lang)
    {
        if (double.TryParse(headers["x-vercel-ip-latitude"], NumberStyles.Float, CultureInfo.InvariantCulture, out var lat)
            && double.TryParse(headers["x-vercel-ip-longitude"], NumberStyles.Float, CultureInfo.InvariantCulture, out var lng))
        {
            if (Areas.NearestMetro(lat, lng, 80) is { } near) return Start(near, "Rough guess from your network");
            var city = Uri.UnescapeDataString(headers["x-vercel-ip-city"].ToString());
            if (city.Length > 0) return new Place(city, "Rough guess from your network", Math.Round(lat, 2), Math.Round(lng, 2));
        }
        if (tz is not null && ByZone.TryGetValue(tz, out var id))
        {
            if (id == "toronto" && lang?.StartsWith("fr", StringComparison.OrdinalIgnoreCase) == true) id = "montreal";
            if (Areas.Metros.FirstOrDefault(m => m.Id == id) is { } m) return Start(m, "Rough guess from your time zone");
        }
        return null;
    }

    /// <summary>A city's centre preset, labelled the way people say it ("Downtown Vancouver", "Vieux-Québec").</summary>
    private static Place Start(Metro m, string detail)
    {
        var centre = Areas.All.FirstOrDefault(a => a.Metro == m.Id);
        if (centre is null) return new Place(m.Name, detail, m.Lat, m.Lng);
        var label = centre.Name == "Downtown" ? $"Downtown {m.Name}" : centre.Name;
        return new Place(label, detail, centre.Lat, centre.Lng);
    }
}
