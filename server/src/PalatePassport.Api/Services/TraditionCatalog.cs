using Microsoft.EntityFrameworkCore;
using PalatePassport.Api.Data;

namespace PalatePassport.Api.Services;

/// <summary>In-memory copy of the (small, rarely changing) tradition catalogue.</summary>
public class TraditionCatalog(IServiceScopeFactory scopes)
{
    private volatile Snapshot? _snap;

    public sealed class Snapshot
    {
        public required List<CuisineTradition> All { get; init; }
        public required List<Region> Regions { get; init; }
        public required Dictionary<string, CuisineTradition> BySlug { get; init; }
        public required Dictionary<string, string> OsmTagToSlug { get; init; }
        public required Dictionary<string, string> CountryNames { get; init; }

        /// <summary>The slug plus all of its descendants.</summary>
        public HashSet<string> WithDescendants(string slug)
        {
            var set = new HashSet<string> { slug };
            bool grew;
            do
            {
                grew = false;
                foreach (var t in All)
                    if (t.ParentSlug is not null && set.Contains(t.ParentSlug) && set.Add(t.Slug)) grew = true;
            } while (grew);
            return set;
        }
    }

    public void Invalidate() => _snap = null;

    public async Task<Snapshot> GetAsync(CancellationToken ct = default)
    {
        if (_snap is { } s) return s;
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var all = await db.Traditions.AsNoTracking().OrderBy(t => t.SortOrder).ToListAsync(ct);
        var regions = await db.Regions.AsNoTracking().OrderBy(r => r.SortOrder).ToListAsync(ct);
        var countries = await db.Countries.AsNoTracking().ToDictionaryAsync(c => c.Code, c => c.Name, ct);
        var tagMap = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        // Children first so a specific tag ("sichuan") never resolves to its parent.
        foreach (var t in all.OrderByDescending(t => t.ParentSlug is not null))
        foreach (var tag in t.OsmTags)
            tagMap.TryAdd(tag, t.Slug);
        s = new Snapshot
        {
            All = all,
            Regions = regions,
            BySlug = all.ToDictionary(t => t.Slug),
            OsmTagToSlug = tagMap,
            CountryNames = countries,
        };
        _snap = s;
        return s;
    }

    public async Task<IReadOnlyDictionary<string, string>> OsmTagMapAsync(CancellationToken ct) =>
        (await GetAsync(ct)).OsmTagToSlug;
}
