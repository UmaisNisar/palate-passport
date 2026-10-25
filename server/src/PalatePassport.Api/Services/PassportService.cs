using Microsoft.EntityFrameworkCore;
using PalatePassport.Api.Data;

namespace PalatePassport.Api.Services;

/// <summary>
/// Keeps passport entries consistent with visits. A stamp exists exactly while the user has at
/// least one visit of that tradition; its date is the earliest visit. All mutations for one user
/// are serialised with a transaction-scoped advisory lock, so double taps, retries and two
/// devices writing at once can't produce duplicate stamps or stale visit counts.
/// </summary>
public class PassportService(AppDbContext db)
{
    public async Task LockUserAsync(Guid userId, CancellationToken ct)
    {
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"SELECT pg_advisory_xact_lock(hashtextextended({userId.ToString()}, 7))", ct);
    }

    public sealed record RecomputeResult(bool Exists, bool Inserted, bool Removed);

    public async Task<RecomputeResult> RecomputeAsync(Guid userId, string slug, CancellationToken ct)
    {
        var agg = await db.Visits
            .Where(v => v.UserId == userId && v.TraditionSlug == slug)
            .GroupBy(_ => 1)
            .Select(g => new { First = g.Min(v => v.VisitedOn), Count = g.Count() })
            .FirstOrDefaultAsync(ct);

        if (agg is null)
        {
            var removed = await db.PassportEntries
                .Where(p => p.UserId == userId && p.TraditionSlug == slug)
                .ExecuteDeleteAsync(ct);
            return new RecomputeResult(false, false, removed > 0);
        }

        var rotation = RandomRotation();
        var now = DateTimeOffset.UtcNow;
        var inserted = await db.Database.SqlQuery<bool>($"""
            INSERT INTO passport_entries (user_id, tradition_slug, first_experienced_on, stamped_at, rotation, visit_count)
            VALUES ({userId}, {slug}, {agg.First}, {now}, {rotation}, {agg.Count})
            ON CONFLICT (user_id, tradition_slug) DO UPDATE
              SET first_experienced_on = EXCLUDED.first_experienced_on,
                  visit_count = EXCLUDED.visit_count
            RETURNING (xmax = 0) AS "Value"
            """).ToListAsync(ct);
        return new RecomputeResult(true, inserted.FirstOrDefault(), false);
    }

    public static int RandomRotation()
    {
        var r = Random.Shared.Next(3, 13);
        return Random.Shared.Next(2) == 0 ? -r : r;
    }

    public sealed record MergeResult(int Visits, int Skipped, int Saved, int Stamps);

    /// <summary>Moves a guest's journal into a registered account, skipping exact duplicates.</summary>
    public async Task<MergeResult> MergeGuestAsync(Guid guestId, Guid targetId, CancellationToken ct)
    {
        if (guestId == targetId) return new MergeResult(0, 0, 0, 0);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await LockUserAsync(targetId, ct);
        await LockUserAsync(guestId, ct);

        var guestVisits = await db.Visits.Where(v => v.UserId == guestId).ToListAsync(ct);
        var targetKeys = (await db.Visits.Where(v => v.UserId == targetId)
                .Select(v => new { v.RestaurantId, v.PlaceName, v.TraditionSlug, v.VisitedOn })
                .ToListAsync(ct))
            .Select(k => (k.RestaurantId, k.RestaurantId is null ? k.PlaceName : null, k.TraditionSlug, k.VisitedOn))
            .ToHashSet();

        int moved = 0, skipped = 0;
        var touched = new HashSet<string>();
        foreach (var v in guestVisits)
        {
            var key = (v.RestaurantId, v.RestaurantId is null ? v.PlaceName : null, v.TraditionSlug, v.VisitedOn);
            if (targetKeys.Contains(key)) { db.Visits.Remove(v); skipped++; continue; }
            v.UserId = targetId;
            targetKeys.Add(key);
            touched.Add(v.TraditionSlug);
            moved++;
        }
        await db.VisitPhotos.Where(p => p.UserId == guestId).ExecuteUpdateAsync(u => u.SetProperty(p => p.UserId, targetId), ct);
        await db.SaveChangesAsync(ct);

        var saved = await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO saved_restaurants (user_id, restaurant_id, saved_at)
            SELECT {targetId}, restaurant_id, saved_at FROM saved_restaurants WHERE user_id = {guestId}
            ON CONFLICT DO NOTHING
            """, ct);

        // Keep the guest's stamp angles for traditions new to the account.
        var guestRotations = await db.PassportEntries.Where(p => p.UserId == guestId)
            .ToDictionaryAsync(p => p.TraditionSlug, p => p.Rotation, ct);
        await db.PassportEntries.Where(p => p.UserId == guestId).ExecuteDeleteAsync(ct);

        int stamps = 0;
        foreach (var slug in touched)
        {
            var r = await RecomputeAsync(targetId, slug, ct);
            if (r.Inserted)
            {
                stamps++;
                if (guestRotations.TryGetValue(slug, out var rot))
                    await db.PassportEntries.Where(p => p.UserId == targetId && p.TraditionSlug == slug)
                        .ExecuteUpdateAsync(u => u.SetProperty(p => p.Rotation, rot), ct);
            }
        }

        await db.Users.Where(u => u.Id == guestId && u.IsGuest).ExecuteDeleteAsync(ct);
        await tx.CommitAsync(ct);
        return new MergeResult(moved, skipped, saved, stamps);
    }
}
