using Google.Apis.Auth;
using Microsoft.EntityFrameworkCore;
using PalatePassport.Api.Auth;
using PalatePassport.Api.Contracts;
using PalatePassport.Api.Data;
using PalatePassport.Api.Services;

namespace PalatePassport.Api.Endpoints;

public static class AuthEndpoints
{
    public static void MapAuth(this IEndpointRouteBuilder app)
    {
        var g = app.MapGroup("/api/auth").RequireRateLimiting("auth");

        g.MapGet("/config", (IConfiguration config, IEmailSender email) =>
            new AuthConfig(NullIfEmpty(config["Google:ClientId"]), email.Enabled, true)).DisableRateLimiting();

        g.MapPost("/guest", async (HttpContext ctx, AppDbContext db, SessionService sessions, CancellationToken ct) =>
        {
            if (ctx.User.MaybeUserId() is { } existing) return Results.Ok(new AuthResult(await MeMapper.LoadAsync(db, existing, ct), null));
            var user = new User { IsGuest = true, DisplayName = "Traveller", Preferences = new UserPreferences() };
            db.Users.Add(user);
            await db.SaveChangesAsync(ct);
            await sessions.StartAsync(user.Id, ct);
            return Results.Ok(new AuthResult(await MeMapper.LoadAsync(db, user.Id, ct), null));
        });

        g.MapPost("/register", async (RegisterRequest req, HttpContext ctx, AppDbContext db, Passwords pw, SessionService sessions, CancellationToken ct) =>
        {
            var errors = new Dictionary<string, string[]>();
            if (!Emails.IsValid(req.Email)) errors["email"] = ["Enter a valid email address."];
            if (Passwords.Check(req.Password) is { } perr) errors["password"] = [perr];
            var name = (req.DisplayName ?? "").Trim();
            if (name.Length > 60) errors["displayName"] = ["Keep it under 60 characters."];
            if (errors.Count > 0) return Results.ValidationProblem(errors);

            var normalized = Emails.Normalize(req.Email);
            if (await db.Users.AnyAsync(u => u.NormalizedEmail == normalized, ct))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["email"] = ["An account with this email already exists. Sign in instead."] });

            // A guest who registers keeps everything: the guest account is upgraded in place.
            User? user = null;
            if (ctx.User.MaybeUserId() is { } current && ctx.User.IsGuest())
                user = await db.Users.FirstOrDefaultAsync(u => u.Id == current && u.IsGuest, ct);
            var upgraded = user is not null;
            if (user is null)
            {
                user = new User { Preferences = new UserPreferences() };
                db.Users.Add(user);
            }
            user.Email = req.Email.Trim();
            user.NormalizedEmail = normalized;
            user.DisplayName = name.Length > 0 ? name : req.Email.Trim().Split('@')[0];
            user.IsGuest = false;
            user.PasswordHash = pw.Hash(user, req.Password);
            await db.SaveChangesAsync(ct);

            if (upgraded) await sessions.EndAllAsync(user.Id, ct); // rotate the guest token
            await sessions.StartAsync(user.Id, ct);
            return Results.Ok(new AuthResult(await MeMapper.LoadAsync(db, user.Id, ct), null));
        });

        g.MapPost("/login", async (LoginRequest req, HttpContext ctx, AppDbContext db, Passwords pw, SessionService sessions, PassportService passport, CancellationToken ct) =>
        {
            var normalized = Emails.Normalize(req.Email ?? "");
            var user = await db.Users.FirstOrDefaultAsync(u => u.NormalizedEmail == normalized && !u.IsGuest, ct);
            if (user is null || !pw.Verify(user, req.Password ?? ""))
                return Results.Problem(title: "That email and password don't match.", statusCode: 401);

            var merged = await MergeCurrentGuestAsync(ctx, user.Id, db, passport, ct);
            await sessions.StartAsync(user.Id, ct);
            return Results.Ok(new AuthResult(await MeMapper.LoadAsync(db, user.Id, ct), merged));
        });

        g.MapPost("/google", async (GoogleLoginRequest req, HttpContext ctx, AppDbContext db, IConfiguration config, SessionService sessions, PassportService passport, CancellationToken ct) =>
        {
            var payload = await ValidateGoogleAsync(req.Credential, config);
            if (payload is null) return Results.Problem(title: "Google sign-in couldn't be verified. Please try again.", statusCode: 401);

            var user = await db.Users.FirstOrDefaultAsync(u => u.GoogleSubject == payload.Subject, ct);
            if (user is null && payload.EmailVerified && payload.Email is { } email)
            {
                var normalized = Emails.Normalize(email);
                var byEmail = await db.Users.FirstOrDefaultAsync(u => u.NormalizedEmail == normalized && !u.IsGuest, ct);
                if (byEmail is not null)
                {
                    // Linking by email alone would let anyone who registered this address first
                    // capture the Google user's data, so only verified emails link automatically.
                    if (!byEmail.EmailVerified)
                        return Results.Problem(
                            title: "An account with this email already exists. Sign in with your password, then connect Google from Settings.",
                            statusCode: 409);
                    byEmail.GoogleSubject = payload.Subject;
                    user = byEmail;
                }
                else
                {
                    user = new User
                    {
                        Email = email, NormalizedEmail = normalized, EmailVerified = true, GoogleSubject = payload.Subject,
                        DisplayName = Truncate(payload.GivenName ?? payload.Name ?? email.Split('@')[0], 60),
                        Preferences = new UserPreferences(),
                    };
                    db.Users.Add(user);
                }
                await db.SaveChangesAsync(ct);
            }
            if (user is null) return Results.Problem(title: "Your Google account has no verified email.", statusCode: 401);

            var merged = await MergeCurrentGuestAsync(ctx, user.Id, db, passport, ct);
            await sessions.StartAsync(user.Id, ct);
            return Results.Ok(new AuthResult(await MeMapper.LoadAsync(db, user.Id, ct), merged));
        });

        g.MapPost("/logout", async (SessionService sessions, CancellationToken ct) =>
        {
            await sessions.EndCurrentAsync(ct);
            return Results.NoContent();
        }).DisableRateLimiting();

        g.MapPost("/forgot-password", async (ForgotPasswordRequest req, HttpContext ctx, AppDbContext db, IEmailSender email, IConfiguration config, CancellationToken ct) =>
        {
            if (!email.Enabled) return Results.Problem(title: "Password reset by email isn't available on this server.", statusCode: 503);
            var normalized = Emails.Normalize(req.Email ?? "");
            var user = await db.Users.FirstOrDefaultAsync(u => u.NormalizedEmail == normalized && !u.IsGuest, ct);
            if (user is not null)
            {
                var token = SessionService.NewToken();
                db.PasswordResetTokens.Add(new PasswordResetToken
                {
                    UserId = user.Id, TokenHash = SessionService.Hash(token), ExpiresAt = DateTimeOffset.UtcNow.AddHours(1),
                });
                await db.SaveChangesAsync(ct);
                var origin = config["App:PublicUrl"] ?? $"{ctx.Request.Scheme}://{ctx.Request.Host}";
                await email.SendAsync(user.Email!, "Reset your Palate Passport password",
                    $"Hi {user.DisplayName},\n\nUse this link within the next hour to choose a new password:\n{origin.TrimEnd('/')}/reset-password?token={token}\n\nIf you didn't ask for this, you can ignore this email — your password hasn't changed.\n",
                    ct);
            }
            // Same answer either way so this can't be used to discover who has an account.
            return Results.Accepted();
        });

        g.MapPost("/reset-password", async (ResetPasswordRequest req, AppDbContext db, Passwords pw, SessionService sessions, CancellationToken ct) =>
        {
            if (Passwords.Check(req.Password) is { } perr)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["password"] = [perr] });
            var hash = SessionService.Hash(req.Token ?? "");
            var now = DateTimeOffset.UtcNow;
            var token = await db.PasswordResetTokens.FirstOrDefaultAsync(t => t.TokenHash == hash && t.UsedAt == null && t.ExpiresAt > now, ct);
            if (token is null) return Results.Problem(title: "This reset link has expired or was already used.", statusCode: 400);
            var user = await db.Users.FirstAsync(u => u.Id == token.UserId, ct);
            user.PasswordHash = pw.Hash(user, req.Password);
            user.EmailVerified = true; // they proved they can read the inbox
            token.UsedAt = now;
            await db.SaveChangesAsync(ct);
            await sessions.EndAllAsync(user.Id, ct);
            await sessions.StartAsync(user.Id, ct);
            return Results.Ok(new AuthResult(await MeMapper.LoadAsync(db, user.Id, ct), null));
        });
    }

    private static async Task<MergeSummary?> MergeCurrentGuestAsync(HttpContext ctx, Guid targetId, AppDbContext db, PassportService passport, CancellationToken ct)
    {
        if (ctx.User.MaybeUserId() is not { } current || !ctx.User.IsGuest() || current == targetId) return null;
        var r = await passport.MergeGuestAsync(current, targetId, ct);
        return new MergeSummary(r.Visits, r.Skipped, r.Saved, r.Stamps);
    }

    internal static async Task<GoogleJsonWebSignature.Payload?> ValidateGoogleAsync(string? credential, IConfiguration config)
    {
        var clientId = config["Google:ClientId"];
        if (string.IsNullOrWhiteSpace(clientId) || string.IsNullOrWhiteSpace(credential)) return null;
        try
        {
            return await GoogleJsonWebSignature.ValidateAsync(credential, new GoogleJsonWebSignature.ValidationSettings { Audience = [clientId] });
        }
        catch (InvalidJwtException)
        {
            return null;
        }
    }

    private static string? NullIfEmpty(string? s) => string.IsNullOrWhiteSpace(s) ? null : s;
    private static string Truncate(string s, int n) => s.Length <= n ? s : s[..n];
}
