using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using PalatePassport.Api.Data;

namespace PalatePassport.Api.Auth;

public static class SessionDefaults
{
    public const string Scheme = "Session";
    public const string CookieName = "pp_session";
    public const string GuestClaim = "pp_guest";
    public const string SessionClaim = "pp_sid";
    public static readonly TimeSpan Lifetime = TimeSpan.FromDays(90);
}

/// <summary>
/// Opaque, server-side sessions. The browser holds a random token in an httpOnly cookie;
/// the database holds only its SHA-256 hash, so a leaked table can't be replayed and
/// sign-out (or "sign out everywhere") takes effect immediately on every device.
/// </summary>
public class SessionService(AppDbContext db, IHttpContextAccessor http, IHostEnvironment env)
{
    public static string Hash(string token) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));

    public static string NewToken() =>
        Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    public async Task<string> StartAsync(Guid userId, CancellationToken ct = default)
    {
        var token = NewToken();
        var ctx = http.HttpContext;
        db.Sessions.Add(new Session
        {
            UserId = userId,
            TokenHash = Hash(token),
            ExpiresAt = DateTimeOffset.UtcNow.Add(SessionDefaults.Lifetime),
            UserAgent = Truncate(ctx?.Request.Headers.UserAgent.ToString(), 300),
        });
        await db.SaveChangesAsync(ct);
        if (ctx is not null) WriteCookie(ctx, token);
        return token;
    }

    public async Task EndCurrentAsync(CancellationToken ct = default)
    {
        var ctx = http.HttpContext;
        if (ctx is null) return;
        var sid = ctx.User.FindFirstValue(SessionDefaults.SessionClaim);
        if (Guid.TryParse(sid, out var id))
            await db.Sessions.Where(s => s.Id == id).ExecuteDeleteAsync(ct);
        ClearCookie(ctx);
    }

    public Task EndAllAsync(Guid userId, CancellationToken ct = default) =>
        db.Sessions.Where(s => s.UserId == userId).ExecuteDeleteAsync(ct);

    private void WriteCookie(HttpContext ctx, string token) =>
        ctx.Response.Cookies.Append(SessionDefaults.CookieName, token, new CookieOptions
        {
            HttpOnly = true,
            Secure = !env.IsDevelopment() || ctx.Request.IsHttps,
            SameSite = SameSiteMode.Lax,
            Path = "/",
            Expires = DateTimeOffset.UtcNow.Add(SessionDefaults.Lifetime),
            IsEssential = true,
        });

    public static void ClearCookie(HttpContext ctx) =>
        ctx.Response.Cookies.Delete(SessionDefaults.CookieName, new CookieOptions { Path = "/" });

    private static string? Truncate(string? s, int n) => s is null ? null : s.Length <= n ? s : s[..n];
}

public class SessionAuthHandler(
    IOptionsMonitor<AuthenticationSchemeOptions> options,
    ILoggerFactory logger,
    UrlEncoder encoder,
    AppDbContext db) : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        string? token = Request.Cookies[SessionDefaults.CookieName];
        var header = Request.Headers.Authorization.ToString();
        if (string.IsNullOrEmpty(token) && header.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
            token = header["Bearer ".Length..].Trim();
        if (string.IsNullOrEmpty(token)) return AuthenticateResult.NoResult();

        var hash = SessionService.Hash(token);
        var now = DateTimeOffset.UtcNow;
        var row = await db.Sessions.AsNoTracking()
            .Where(s => s.TokenHash == hash && s.ExpiresAt > now)
            .Select(s => new { s.Id, s.UserId, s.LastSeenAt, s.User.IsGuest })
            .FirstOrDefaultAsync(Context.RequestAborted);
        if (row is null) return AuthenticateResult.Fail("Session expired");

        // Sliding expiry, written at most once a day per session.
        if (now - row.LastSeenAt > TimeSpan.FromDays(1))
        {
            await db.Sessions.Where(s => s.Id == row.Id).ExecuteUpdateAsync(u => u
                .SetProperty(s => s.LastSeenAt, now)
                .SetProperty(s => s.ExpiresAt, now.Add(SessionDefaults.Lifetime)), Context.RequestAborted);
        }

        var identity = new ClaimsIdentity(
        [
            new Claim(ClaimTypes.NameIdentifier, row.UserId.ToString()),
            new Claim(SessionDefaults.SessionClaim, row.Id.ToString()),
            new Claim(SessionDefaults.GuestClaim, row.IsGuest ? "true" : "false"),
        ], SessionDefaults.Scheme);
        return AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), SessionDefaults.Scheme));
    }

    protected override Task HandleChallengeAsync(AuthenticationProperties properties)
    {
        Response.StatusCode = StatusCodes.Status401Unauthorized;
        return Response.WriteAsJsonAsync(new { title = "Please sign in to continue.", status = 401 });
    }

    protected override Task HandleForbiddenAsync(AuthenticationProperties properties)
    {
        Response.StatusCode = StatusCodes.Status403Forbidden;
        return Response.WriteAsJsonAsync(new { title = "You don't have access to that.", status = 403 });
    }
}

public static class ClaimsExtensions
{
    public static Guid UserId(this ClaimsPrincipal p) =>
        Guid.Parse(p.FindFirstValue(ClaimTypes.NameIdentifier) ?? throw new InvalidOperationException("Not signed in"));

    public static Guid? MaybeUserId(this ClaimsPrincipal p) =>
        Guid.TryParse(p.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : null;

    public static bool IsGuest(this ClaimsPrincipal p) => p.FindFirstValue(SessionDefaults.GuestClaim) == "true";
}
