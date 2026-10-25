using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.EntityFrameworkCore;
using PalatePassport.Api.Auth;
using PalatePassport.Api.Data;
using PalatePassport.Api.Endpoints;
using PalatePassport.Api.Services;

var builder = WebApplication.CreateBuilder(args);
var config = builder.Configuration;

builder.Services.AddDbContext<AppDbContext>(o => o
    .UseNpgsql(ConnectionStrings.Resolve(config))
    .UseSnakeCaseNamingConvention());

builder.Services.AddHttpContextAccessor();
builder.Services.AddMemoryCache();
builder.Services.AddProblemDetails();
builder.Services.AddHttpClient("osm", c =>
{
    c.Timeout = TimeSpan.FromSeconds(30);
    c.DefaultRequestHeaders.UserAgent.ParseAdd(config["Osm:UserAgent"] ?? "PalatePassport/1.0 (+https://github.com/UmaisNisar/palate-passport)");
});

builder.Services.AddHttpClient("overpass", c =>
{
    c.Timeout = TimeSpan.FromSeconds(75);
    c.DefaultRequestHeaders.UserAgent.ParseAdd(config["Osm:UserAgent"] ?? "PalatePassport/1.0 (+https://github.com/UmaisNisar/palate-passport)");
});

builder.Services.AddSingleton<TraditionCatalog>();
builder.Services.AddSingleton<Passwords>();
builder.Services.AddSingleton<IEmailSender, SmtpEmailSender>();
builder.Services.AddScoped<SessionService>();
builder.Services.AddScoped<PassportService>();
builder.Services.AddScoped<DiscoveryService>();
builder.Services.AddScoped<OsmPlacesService>();
builder.Services.AddScoped<GeocodingService>();
builder.Services.AddScoped<Seeder>();
builder.Services.AddSingleton<CoverageQueue>();
builder.Services.AddHostedService<CoverageWorker>();
builder.Services.AddHostedService<PlacesWarmup>();

builder.Services.AddAuthentication(SessionDefaults.Scheme)
    .AddScheme<AuthenticationSchemeOptions, SessionAuthHandler>(SessionDefaults.Scheme, null);
builder.Services.AddAuthorization();

builder.Services.Configure<ForwardedHeadersOptions>(o =>
{
    o.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    o.KnownIPNetworks.Clear(); // behind the host's and the web front end's proxies
    o.KnownProxies.Clear();
    o.ForwardLimit = 2;
});

builder.Services.AddRateLimiter(o =>
{
    o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    static string Key(HttpContext c) => c.User.MaybeUserId()?.ToString() ?? c.Connection.RemoteIpAddress?.ToString() ?? "anon";
    var authLimit = config.GetValue("RateLimits:AuthPerMinute", 20);
    o.AddPolicy("auth", c => RateLimitPartition.GetFixedWindowLimiter(c.Connection.RemoteIpAddress?.ToString() ?? "anon",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = authLimit, Window = TimeSpan.FromMinutes(1) }));
    o.AddPolicy("discover", c => RateLimitPartition.GetFixedWindowLimiter(Key(c),
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 120, Window = TimeSpan.FromMinutes(1) }));
    o.AddPolicy("geo", c => RateLimitPartition.GetFixedWindowLimiter(Key(c),
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 30, Window = TimeSpan.FromMinutes(1) }));
});

var origins = (config["AllowedOrigins"] ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
builder.Services.AddCors(o => o.AddDefaultPolicy(p =>
{
    if (origins.Length > 0) p.WithOrigins(origins).AllowCredentials().AllowAnyHeader().AllowAnyMethod();
}));

var app = builder.Build();

app.UseForwardedHeaders();
app.UseExceptionHandler(e => e.Run(async ctx =>
{
    var ex = ctx.Features.Get<IExceptionHandlerFeature>()?.Error;
    var status = ex switch
    {
        BadHttpRequestException b => b.StatusCode,
        OperationCanceledException => 499,
        _ => 500,
    };
    if (status == 500) app.Logger.LogError(ex, "Unhandled error on {Path}", ctx.Request.Path);
    ctx.Response.StatusCode = status;
    await ctx.Response.WriteAsJsonAsync(new
    {
        title = status == 400 ? "That request wasn't quite right." : "Something went wrong on our side. Please try again.",
        status,
    });
}));
app.UseCors();

// CSRF defence for cookie sessions: state-changing requests must carry a custom header,
// which a cross-site form can't add and a cross-origin script can't send without CORS approval.
app.Use(async (ctx, next) =>
{
    var m = ctx.Request.Method;
    if (ctx.Request.Path.StartsWithSegments("/api") && !HttpMethods.IsGet(m) && !HttpMethods.IsHead(m) && !HttpMethods.IsOptions(m)
        && ctx.Request.Headers["X-Requested-With"] != "palate")
    {
        ctx.Response.StatusCode = StatusCodes.Status403Forbidden;
        await ctx.Response.WriteAsJsonAsync(new { title = "Missing request header.", status = 403 });
        return;
    }
    await next();
});

app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter();

app.MapGet("/health", () => Results.Ok(new { status = "ok" }));
app.MapGet("/api/health", async (AppDbContext db, CancellationToken ct) =>
    await db.Database.CanConnectAsync(ct) ? Results.Ok(new { status = "ok" }) : Results.StatusCode(503));
app.MapAuth();
app.MapMe();
app.MapPassport();
app.MapDiscover();
app.MapPhotos();

if (config.GetValue("Database:MigrateOnStartup", true))
{
    using var scope = app.Services.CreateScope();
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    await db.Database.MigrateAsync();
    await scope.ServiceProvider.GetRequiredService<Seeder>().RunAsync();
}

app.Run();

public partial class Program;
