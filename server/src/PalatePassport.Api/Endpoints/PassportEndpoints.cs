using Microsoft.EntityFrameworkCore;
using PalatePassport.Api.Auth;
using PalatePassport.Api.Contracts;
using PalatePassport.Api.Data;
using PalatePassport.Api.Services;

namespace PalatePassport.Api.Endpoints;

public static class JournalQueries
{
    public static async Task<List<VisitDto>> LoadVisitsAsync(AppDbContext db, IQueryable<Visit> q, CancellationToken ct)
    {
        var rows = await q.AsNoTracking().Select(v => new
        {
            v.Id, v.TraditionSlug, v.VisitedOn, v.PlaceName, v.Dishes, v.CreatedAt, v.UpdatedAt, v.Version,
            Restaurant = v.Restaurant == null ? null : new VisitRestaurantDto(v.Restaurant.Id, v.Restaurant.Name, v.Restaurant.Neighbourhood, v.Restaurant.Lat, v.Restaurant.Lng),
            v.Review,
            Photos = v.Photos.OrderBy(p => p.CreatedAt).Select(p => new PhotoDto(p.Id, p.Width, p.Height)).ToList(),
        }).ToListAsync(ct);
        return rows.Select(v => new VisitDto(v.Id, v.TraditionSlug, v.VisitedOn, v.Restaurant?.Name ?? v.PlaceName ?? "",
            v.Restaurant, v.Dishes, v.Review is null ? null : ToDto(v.Review), v.Photos, v.CreatedAt, v.UpdatedAt, v.Version)).ToList();
    }

    public static ReviewDto ToDto(Review r) => new(r.Overall, r.Food, r.Value, r.Ambience, r.Service, r.Notes, r.Surprise,
        r.OrderAgain, r.WouldRecommend, r.NextTime, r.Visibility == ReviewVisibility.Public ? "public" : "private", r.UpdatedAt, r.Version);
}

public static class PassportEndpoints
{
    private static readonly DateOnly Earliest = new(1950, 1, 1);

    public static void MapPassport(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/passport", async (HttpContext ctx, AppDbContext db, TraditionCatalog catalog, CancellationToken ct) =>
        {
            var id = ctx.User.UserId();
            var cat = await catalog.GetAsync(ct);
            var entries = await db.PassportEntries.AsNoTracking().Where(p => p.UserId == id).OrderBy(p => p.FirstExperiencedOn)
                .Select(p => new PassportEntryDto(p.TraditionSlug, p.FirstExperiencedOn, p.StampedAt, p.Rotation, p.VisitCount)).ToListAsync(ct);
            var stampedTraditions = entries.Select(e => cat.BySlug.GetValueOrDefault(e.Slug)).OfType<CuisineTradition>().ToList();
            return Results.Ok(new PassportDto(entries, cat.All.Count, entries.Count,
                stampedTraditions.SelectMany(t => t.CountryCodes).Distinct().Count(),
                stampedTraditions.Select(t => t.RegionId).Distinct().Count()));
        }).RequireAuthorization();

        // Removes a stamp together with every visit of that tradition (the UI confirms first).
        app.MapDelete("/api/passport/{slug}", async (string slug, HttpContext ctx, AppDbContext db, PassportService passport, CancellationToken ct) =>
        {
            var id = ctx.User.UserId();
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            await passport.LockUserAsync(id, ct);
            var removed = await db.Visits.Where(v => v.UserId == id && v.TraditionSlug == slug).ExecuteDeleteAsync(ct);
            await passport.RecomputeAsync(id, slug, ct);
            await tx.CommitAsync(ct);
            return Results.Ok(new { removedVisits = removed });
        }).RequireAuthorization();

        var v = app.MapGroup("/api/visits").RequireAuthorization();

        v.MapGet("/", async (HttpContext ctx, AppDbContext db, string? tradition, Guid? restaurantId, int? minRating,
            DateOnly? from, DateOnly? to, string? q, string? visibility, int? page, int? pageSize, CancellationToken ct) =>
        {
            var id = ctx.User.UserId();
            var query = db.Visits.Where(x => x.UserId == id);
            if (!string.IsNullOrWhiteSpace(tradition)) query = query.Where(x => x.TraditionSlug == tradition);
            if (restaurantId is { } rid) query = query.Where(x => x.RestaurantId == rid);
            if (minRating is { } mr) query = query.Where(x => x.Review != null && x.Review.Overall >= mr);
            if (from is { } f) query = query.Where(x => x.VisitedOn >= f);
            if (to is { } t) query = query.Where(x => x.VisitedOn <= t);
            if (visibility == "public") query = query.Where(x => x.Review != null && x.Review.Visibility == ReviewVisibility.Public);
            if (!string.IsNullOrWhiteSpace(q))
            {
                var term = "%" + q.Trim().Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_") + "%";
                query = query.Where(x => EF.Functions.ILike(x.PlaceName ?? "", term) || EF.Functions.ILike(x.Tradition.Name, term)
                                         || (x.Review != null && EF.Functions.ILike(x.Review.Notes ?? "", term)));
            }
            var size = Math.Clamp(pageSize ?? 20, 1, 50);
            var p = Math.Max(1, page ?? 1);
            var total = await query.CountAsync(ct);
            var items = await JournalQueries.LoadVisitsAsync(db,
                query.OrderByDescending(x => x.VisitedOn).ThenByDescending(x => x.CreatedAt).Skip((p - 1) * size).Take(size), ct);
            return Results.Ok(new JournalPage(items, total, p, size));
        });

        v.MapGet("/{visitId:guid}", async (Guid visitId, HttpContext ctx, AppDbContext db, CancellationToken ct) =>
        {
            var id = ctx.User.UserId();
            var list = await JournalQueries.LoadVisitsAsync(db, db.Visits.Where(x => x.Id == visitId && x.UserId == id), ct);
            return list.Count == 0 ? Results.NotFound() : Results.Ok(list[0]);
        });

        v.MapPost("/", async (CreateVisitRequest req, HttpContext ctx, AppDbContext db, PassportService passport, TraditionCatalog catalog, CancellationToken ct) =>
        {
            var id = ctx.User.UserId();
            var cat = await catalog.GetAsync(ct);
            var errors = ValidateVisit(req.Id, req.RestaurantId, req.PlaceName, req.TraditionSlug, req.VisitedOn, req.Dishes, cat);
            if (req.Review is not null) ValidateReview(req.Review, errors);
            if (errors.Count > 0) return Results.ValidationProblem(errors);

            await using var tx = await db.Database.BeginTransactionAsync(ct);
            await passport.LockUserAsync(id, ct);

            // Idempotent create: a retried request with the same id returns the original.
            var existing = await db.Visits.AsNoTracking().Where(x => x.Id == req.Id).Select(x => new { x.UserId, x.TraditionSlug }).FirstOrDefaultAsync(ct);
            if (existing is not null)
            {
                await tx.RollbackAsync(ct);
                if (existing.UserId != id) return Results.Problem(title: "That visit id is already in use.", statusCode: 409);
                var replay = (await JournalQueries.LoadVisitsAsync(db, db.Visits.Where(x => x.Id == req.Id), ct))[0];
                return Results.Ok(new VisitMutationResult(replay, await EntryAsync(db, id, existing.TraditionSlug, ct), false, true));
            }

            string placeName;
            if (req.RestaurantId is { } rid)
            {
                var name = await db.Restaurants.Where(r => r.Id == rid).Select(r => r.Name).FirstOrDefaultAsync(ct);
                if (name is null) return Results.ValidationProblem(new Dictionary<string, string[]> { ["restaurantId"] = ["That restaurant no longer exists."] });
                placeName = name;
            }
            else placeName = req.PlaceName!.Trim();

            var now = DateTimeOffset.UtcNow;
            var visit = new Visit
            {
                Id = req.Id, UserId = id, RestaurantId = req.RestaurantId, PlaceName = placeName,
                TraditionSlug = req.TraditionSlug, VisitedOn = req.VisitedOn, Dishes = CleanDishes(req.Dishes),
                CreatedAt = now, UpdatedAt = now,
            };
            if (req.Review is { } rv) visit.Review = ApplyReview(new Review { CreatedAt = now }, rv, now);
            db.Visits.Add(visit);
            await db.SaveChangesAsync(ct);
            var result = await passport.RecomputeAsync(id, visit.TraditionSlug, ct);
            await tx.CommitAsync(ct);

            var dto = (await JournalQueries.LoadVisitsAsync(db, db.Visits.Where(x => x.Id == visit.Id), ct))[0];
            return Results.Created($"/api/visits/{visit.Id}",
                new VisitMutationResult(dto, await EntryAsync(db, id, visit.TraditionSlug, ct), result.Inserted, false));
        });

        v.MapPut("/{visitId:guid}", async (Guid visitId, UpdateVisitRequest req, HttpContext ctx, AppDbContext db, PassportService passport, TraditionCatalog catalog, CancellationToken ct) =>
        {
            var id = ctx.User.UserId();
            var cat = await catalog.GetAsync(ct);
            var errors = ValidateVisit(visitId, req.RestaurantId, req.PlaceName, req.TraditionSlug, req.VisitedOn, req.Dishes, cat);
            if (errors.Count > 0) return Results.ValidationProblem(errors);

            await using var tx = await db.Database.BeginTransactionAsync(ct);
            await passport.LockUserAsync(id, ct);
            var visit = await db.Visits.FirstOrDefaultAsync(x => x.Id == visitId && x.UserId == id, ct);
            if (visit is null) return Results.NotFound();
            if (visit.Version != req.Version) return Conflict();

            var oldSlug = visit.TraditionSlug;
            if (req.RestaurantId is { } rid && rid != visit.RestaurantId)
            {
                var name = await db.Restaurants.Where(r => r.Id == rid).Select(r => r.Name).FirstOrDefaultAsync(ct);
                if (name is null) return Results.ValidationProblem(new Dictionary<string, string[]> { ["restaurantId"] = ["That restaurant no longer exists."] });
                visit.PlaceName = name;
            }
            else if (req.RestaurantId is null) visit.PlaceName = req.PlaceName!.Trim();
            visit.RestaurantId = req.RestaurantId;
            visit.TraditionSlug = req.TraditionSlug;
            visit.VisitedOn = req.VisitedOn;
            visit.Dishes = CleanDishes(req.Dishes);
            visit.UpdatedAt = DateTimeOffset.UtcNow;
            db.Entry(visit).Property(x => x.Version).OriginalValue = req.Version;
            try { await db.SaveChangesAsync(ct); }
            catch (DbUpdateConcurrencyException) { return Conflict(); }

            await passport.RecomputeAsync(id, visit.TraditionSlug, ct);
            if (oldSlug != visit.TraditionSlug) await passport.RecomputeAsync(id, oldSlug, ct);
            await tx.CommitAsync(ct);
            var dto = (await JournalQueries.LoadVisitsAsync(db, db.Visits.Where(x => x.Id == visit.Id), ct))[0];
            return Results.Ok(new VisitMutationResult(dto, await EntryAsync(db, id, visit.TraditionSlug, ct), false, false));
        });

        v.MapDelete("/{visitId:guid}", async (Guid visitId, HttpContext ctx, AppDbContext db, PassportService passport, CancellationToken ct) =>
        {
            var id = ctx.User.UserId();
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            await passport.LockUserAsync(id, ct);
            var slug = await db.Visits.Where(x => x.Id == visitId && x.UserId == id).Select(x => x.TraditionSlug).FirstOrDefaultAsync(ct);
            if (slug is null) return Results.NotFound();
            await db.Visits.Where(x => x.Id == visitId).ExecuteDeleteAsync(ct);
            var r = await passport.RecomputeAsync(id, slug, ct);
            await tx.CommitAsync(ct);
            return Results.Ok(new VisitDeleteResult(slug, r.Removed));
        });

        v.MapPut("/{visitId:guid}/review", async (Guid visitId, ReviewInput req, HttpContext ctx, AppDbContext db, CancellationToken ct) =>
        {
            var id = ctx.User.UserId();
            var errors = new Dictionary<string, string[]>();
            ValidateReview(req, errors);
            if (errors.Count > 0) return Results.ValidationProblem(errors);
            var visit = await db.Visits.Include(x => x.Review).FirstOrDefaultAsync(x => x.Id == visitId && x.UserId == id, ct);
            if (visit is null) return Results.NotFound();
            var now = DateTimeOffset.UtcNow;
            if (visit.Review is null)
            {
                visit.Review = ApplyReview(new Review { CreatedAt = now }, req, now);
            }
            else
            {
                if (req.Version is { } ver && ver != visit.Review.Version) return Conflict();
                if (req.Version is { } ver2) db.Entry(visit.Review).Property(x => x.Version).OriginalValue = ver2;
                ApplyReview(visit.Review, req, now);
            }
            visit.UpdatedAt = now;
            try { await db.SaveChangesAsync(ct); }
            catch (DbUpdateConcurrencyException) { return Conflict(); }
            return Results.Ok(JournalQueries.ToDto(visit.Review));
        });

        v.MapDelete("/{visitId:guid}/review", async (Guid visitId, HttpContext ctx, AppDbContext db, CancellationToken ct) =>
        {
            var id = ctx.User.UserId();
            var n = await db.Reviews.Where(r => r.VisitId == visitId && r.Visit.UserId == id).ExecuteDeleteAsync(ct);
            return n == 0 ? Results.NotFound() : Results.NoContent();
        });
    }

    private static IResult Conflict() => Results.Problem(
        title: "This entry was changed on another device. We've loaded the latest version — please check it and save again.",
        statusCode: 409);

    private static async Task<PassportEntryDto?> EntryAsync(AppDbContext db, Guid userId, string slug, CancellationToken ct) =>
        await db.PassportEntries.AsNoTracking().Where(p => p.UserId == userId && p.TraditionSlug == slug)
            .Select(p => new PassportEntryDto(p.TraditionSlug, p.FirstExperiencedOn, p.StampedAt, p.Rotation, p.VisitCount))
            .FirstOrDefaultAsync(ct);

    private static List<string> CleanDishes(List<string>? dishes) =>
        (dishes ?? []).Select(d => d.Trim()).Where(d => d.Length > 0).Select(d => d.Length > 120 ? d[..120] : d)
            .Distinct(StringComparer.OrdinalIgnoreCase).Take(12).ToList();

    private static Dictionary<string, string[]> ValidateVisit(Guid id, Guid? restaurantId, string? placeName, string? slug,
        DateOnly visitedOn, List<string>? dishes, TraditionCatalog.Snapshot cat)
    {
        var errors = new Dictionary<string, string[]>();
        if (id == Guid.Empty) errors["id"] = ["A visit id is required."];
        if (string.IsNullOrWhiteSpace(slug) || !cat.BySlug.ContainsKey(slug)) errors["traditionSlug"] = ["Choose a cuisine."];
        if (restaurantId is null && string.IsNullOrWhiteSpace(placeName)) errors["placeName"] = ["Tell us where you ate."];
        if (placeName is { Length: > 160 }) errors["placeName"] = ["Keep the place name under 160 characters."];
        var tomorrow = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(1));
        if (visitedOn > tomorrow) errors["visitedOn"] = ["The visit date can't be in the future."];
        if (visitedOn < Earliest) errors["visitedOn"] = ["That date is too far back."];
        if (dishes is { Count: > 12 }) errors["dishes"] = ["Up to 12 dishes per visit."];
        return errors;
    }

    private static void ValidateReview(ReviewInput r, Dictionary<string, string[]> errors)
    {
        if (r.Overall is < 1 or > 5) errors["review.overall"] = ["Choose 1 to 5 stars."];
        foreach (var (name, val) in new[] { ("food", r.Food), ("value", r.Value), ("ambience", r.Ambience), ("service", r.Service) })
            if (val is < 1 or > 5) errors[$"review.{name}"] = ["Choose 1 to 5."];
        if (r.Visibility is not ("public" or "private")) errors["review.visibility"] = ["Choose public or private."];
        if (r.Notes is { Length: > 4000 }) errors["review.notes"] = ["Keep notes under 4,000 characters."];
        foreach (var (name, val) in new[] { ("surprise", r.Surprise), ("orderAgain", r.OrderAgain), ("nextTime", r.NextTime) })
            if (val is { Length: > 500 }) errors[$"review.{name}"] = ["Keep this under 500 characters."];
    }

    private static Review ApplyReview(Review target, ReviewInput r, DateTimeOffset now)
    {
        static string? Clean(string? s) => string.IsNullOrWhiteSpace(s) ? null : s.Trim();
        var isPublic = r.Visibility == "public";
        target.Overall = r.Overall;
        target.Food = r.Food;
        target.Value = r.Value;
        target.Ambience = r.Ambience;
        target.Service = r.Service;
        target.Notes = Clean(r.Notes);
        target.Surprise = Clean(r.Surprise);
        target.OrderAgain = Clean(r.OrderAgain);
        target.WouldRecommend = r.WouldRecommend;
        target.NextTime = Clean(r.NextTime);
        if (isPublic && target.Visibility != ReviewVisibility.Public) target.PublishedAt = now;
        if (!isPublic) target.PublishedAt = null;
        target.Visibility = isPublic ? ReviewVisibility.Public : ReviewVisibility.Private;
        target.UpdatedAt = now;
        return target;
    }
}
