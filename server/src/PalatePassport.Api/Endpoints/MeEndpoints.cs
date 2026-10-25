using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PalatePassport.Api.Auth;
using PalatePassport.Api.Contracts;
using PalatePassport.Api.Data;

namespace PalatePassport.Api.Endpoints;

public static class MeEndpoints
{
    public static void MapMe(this IEndpointRouteBuilder app)
    {
        var g = app.MapGroup("/api/me").RequireAuthorization();

        g.MapGet("/", async (HttpContext ctx, AppDbContext db, CancellationToken ct) =>
            Results.Ok(await MeMapper.LoadAsync(db, ctx.User.UserId(), ct)));

        g.MapPatch("/", async (UpdateProfileRequest req, HttpContext ctx, AppDbContext db, CancellationToken ct) =>
        {
            var name = (req.DisplayName ?? "").Trim();
            if (name.Length is < 1 or > 60)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["displayName"] = ["Use 1–60 characters."] });
            var id = ctx.User.UserId();
            await db.Users.Where(u => u.Id == id).ExecuteUpdateAsync(u => u.SetProperty(x => x.DisplayName, name), ct);
            return Results.Ok(await MeMapper.LoadAsync(db, id, ct));
        });

        g.MapPut("/preferences", async (PreferencesDto req, HttpContext ctx, AppDbContext db, CancellationToken ct) =>
        {
            var errors = new Dictionary<string, string[]>();
            if (req.RadiusKm is < 0.5 or > 25) errors["radiusKm"] = ["Choose between 0.5 and 25 km."];
            if (req.MaxPrice is < 1 or > 4) errors["maxPrice"] = ["Choose a budget from $ to $$$$."];
            if (req.Theme is not ("light" or "dark" or "system")) errors["theme"] = ["Unknown theme."];
            if (req.Dietary.Any(d => !Diet.All.Contains(d))) errors["dietary"] = ["Unknown dietary preference."];
            if ((req.HomeLat is null) != (req.HomeLng is null) || req.HomeLat is < -90 or > 90 || req.HomeLng is < -180 or > 180)
                errors["home"] = ["That location isn't valid."];
            if (errors.Count > 0) return Results.ValidationProblem(errors);

            var id = ctx.User.UserId();
            var p = await db.UserPreferences.FirstOrDefaultAsync(x => x.UserId == id, ct);
            if (p is null) db.UserPreferences.Add(p = new UserPreferences { UserId = id });
            p.HomeLabel = req.HomeLabel?.Trim() is { Length: > 0 } l ? l[..Math.Min(l.Length, 160)] : null;
            // Rounded to ~100 m: enough for recommendations, not a precise home address.
            p.HomeLat = req.HomeLat is { } la ? Math.Round(la, 3) : null;
            p.HomeLng = req.HomeLng is { } ln ? Math.Round(ln, 3) : null;
            p.RadiusKm = req.RadiusKm;
            p.Dietary = req.Dietary.Distinct().ToList();
            p.MaxPrice = req.MaxPrice;
            p.Theme = req.Theme;
            p.UseDeviceLocation = req.UseDeviceLocation;
            p.DefaultReviewsPublic = req.DefaultReviewsPublic;
            p.UpdatedAt = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync(ct);
            return Results.Ok(MeMapper.ToDto(p));
        });

        g.MapPost("/password", async (ChangePasswordRequest req, HttpContext ctx, AppDbContext db, Passwords pw, SessionService sessions, CancellationToken ct) =>
        {
            var user = await db.Users.FirstAsync(u => u.Id == ctx.User.UserId(), ct);
            if (user.IsGuest) return Results.Problem(title: "Create an account first.", statusCode: 400);
            if (user.PasswordHash is not null && !pw.Verify(user, req.CurrentPassword ?? ""))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["currentPassword"] = ["That isn't your current password."] });
            if (Passwords.Check(req.NewPassword) is { } perr)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["newPassword"] = [perr] });
            user.PasswordHash = pw.Hash(user, req.NewPassword);
            await db.SaveChangesAsync(ct);
            // Other devices must sign in again; this one gets a fresh session.
            await sessions.EndAllAsync(user.Id, ct);
            await sessions.StartAsync(user.Id, ct);
            return Results.NoContent();
        });

        g.MapPost("/google", async (GoogleLoginRequest req, HttpContext ctx, AppDbContext db, IConfiguration config, CancellationToken ct) =>
        {
            var payload = await AuthEndpoints.ValidateGoogleAsync(req.Credential, config);
            if (payload is null) return Results.Problem(title: "Google sign-in couldn't be verified.", statusCode: 401);
            var id = ctx.User.UserId();
            if (await db.Users.AnyAsync(u => u.GoogleSubject == payload.Subject && u.Id != id, ct))
                return Results.Problem(title: "That Google account is already connected to another passport.", statusCode: 409);
            var user = await db.Users.FirstAsync(u => u.Id == id, ct);
            if (user.IsGuest) return Results.Problem(title: "Create an account first.", statusCode: 400);
            user.GoogleSubject = payload.Subject;
            if (payload.EmailVerified && string.Equals(payload.Email, user.Email, StringComparison.OrdinalIgnoreCase)) user.EmailVerified = true;
            await db.SaveChangesAsync(ct);
            return Results.Ok(await MeMapper.LoadAsync(db, id, ct));
        });

        g.MapDelete("/google", async (HttpContext ctx, AppDbContext db, CancellationToken ct) =>
        {
            var user = await db.Users.FirstAsync(u => u.Id == ctx.User.UserId(), ct);
            if (user.PasswordHash is null)
                return Results.Problem(title: "Set a password before disconnecting Google, or you'd be locked out.", statusCode: 400);
            user.GoogleSubject = null;
            await db.SaveChangesAsync(ct);
            return Results.Ok(await MeMapper.LoadAsync(db, user.Id, ct));
        });

        g.MapPost("/logout-all", async (HttpContext ctx, SessionService sessions, CancellationToken ct) =>
        {
            await sessions.EndAllAsync(ctx.User.UserId(), ct);
            SessionService.ClearCookie(ctx);
            return Results.NoContent();
        });

        g.MapGet("/export", async (HttpContext ctx, AppDbContext db, CancellationToken ct) =>
        {
            var id = ctx.User.UserId();
            var me = await MeMapper.LoadAsync(db, id, ct);
            var visits = await JournalQueries.LoadVisitsAsync(db, db.Visits.Where(v => v.UserId == id).OrderBy(v => v.VisitedOn), ct);
            var passport = await db.PassportEntries.AsNoTracking().Where(p => p.UserId == id)
                .Select(p => new PassportEntryDto(p.TraditionSlug, p.FirstExperiencedOn, p.StampedAt, p.Rotation, p.VisitCount)).ToListAsync(ct);
            var saved = await db.SavedRestaurants.AsNoTracking().Where(s => s.UserId == id)
                .Select(s => new { s.RestaurantId, s.Restaurant.Name, s.Restaurant.Address, s.SavedAt }).ToListAsync(ct);
            var body = JsonSerializer.SerializeToUtf8Bytes(new
            {
                exportedAt = DateTimeOffset.UtcNow,
                account = me,
                passport,
                visits,
                saved,
                note = "Photos are listed by id; download them from the app while signed in.",
            }, new JsonSerializerOptions(JsonSerializerDefaults.Web) { WriteIndented = true });
            return Results.File(body, "application/json", $"palate-passport-{DateTime.UtcNow:yyyy-MM-dd}.json");
        });

        g.MapDelete("/", async ([Microsoft.AspNetCore.Mvc.FromBody] DeleteAccountRequest req, HttpContext ctx, AppDbContext db, Passwords pw, CancellationToken ct) =>
        {
            var user = await db.Users.FirstAsync(u => u.Id == ctx.User.UserId(), ct);
            if (!string.Equals(req.Confirm?.Trim(), "DELETE", StringComparison.Ordinal))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["confirm"] = ["Type DELETE to confirm."] });
            if (user.PasswordHash is not null && !pw.Verify(user, req.Password ?? ""))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["password"] = ["That password isn't right."] });
            // Visits, reviews, photos, stamps, saved places, sessions and preferences cascade.
            var photoIds = await db.VisitPhotos.Where(p => p.UserId == user.Id).Select(p => p.Id).ToListAsync(ct);
            await db.VisitPhotoBlobs.Where(b => photoIds.Contains(b.PhotoId)).ExecuteDeleteAsync(ct);
            db.Users.Remove(user);
            await db.SaveChangesAsync(ct);
            SessionService.ClearCookie(ctx);
            return Results.NoContent();
        });
    }
}
