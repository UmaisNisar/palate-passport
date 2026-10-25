using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Testcontainers.PostgreSql;

namespace PalatePassport.Tests;

/// <summary>
/// Runs the real API against a real PostgreSQL: TEST_DATABASE_URL when set (CI service container
/// or a disposable cloud branch), otherwise a throwaway Testcontainers instance.
/// </summary>
public class ApiFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    private PostgreSqlContainer? _container;
    private string _connection = "";

    public async Task InitializeAsync()
    {
        var url = Environment.GetEnvironmentVariable("TEST_DATABASE_URL");
        if (string.IsNullOrWhiteSpace(url))
        {
            _container = new PostgreSqlBuilder().WithImage("postgres:17-alpine").Build();
            await _container.StartAsync();
            url = _container.GetConnectionString();
        }
        _connection = url;
        _ = Server; // boot: applies migrations and seeds once
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.UseSetting("ConnectionStrings:Postgres", _connection);
        builder.UseSetting("Osm:Enabled", "false");
        builder.UseSetting("Osm:Warmup", "false");
        builder.UseSetting("RateLimits:AuthPerMinute", "100000");
    }

    public new async Task DisposeAsync()
    {
        await base.DisposeAsync();
        if (_container is not null) await _container.DisposeAsync();
    }

    /// <summary>A browser-like client: keeps cookies, speaks HTTPS, sends the CSRF header.</summary>
    public HttpClient Browser()
    {
        var c = CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost"), HandleCookies = true });
        c.DefaultRequestHeaders.Add("X-Requested-With", "palate");
        return c;
    }

    public async Task<(HttpClient Client, Guid UserId)> RegisteredAsync(string? email = null)
    {
        var c = Browser();
        var res = await c.PostAsJsonAsync("/api/auth/register", new
        {
            email = email ?? $"t{Guid.NewGuid():N}@example.com",
            password = "correct horse battery",
            displayName = "Tester",
        });
        res.EnsureSuccessStatusCode();
        var body = await res.Content.ReadFromJsonAsync<AuthBody>();
        return (c, body!.Me.Id);
    }

    public async Task<HttpClient> GuestAsync()
    {
        var c = Browser();
        (await c.PostAsync("/api/auth/guest", null)).EnsureSuccessStatusCode();
        return c;
    }
}

[CollectionDefinition("api")]
public class ApiCollection : ICollectionFixture<ApiFactory>;

public sealed record MeBody(Guid Id, string? Email, string DisplayName, bool IsGuest);
public sealed record AuthBody(MeBody Me, MergeBody? Merged);
public sealed record MergeBody(int Visits, int Skipped, int Saved, int Stamps);
public sealed record EntryBody(string Slug, DateOnly FirstExperiencedOn, int Rotation, int VisitCount);
public sealed record PassportBody(List<EntryBody> Entries, int Total, int Stamped, int Countries, int Regions);
public sealed record ReviewBody(int Overall, string? Notes, string Visibility, uint Version);
public sealed record VisitBody(Guid Id, string TraditionSlug, DateOnly VisitedOn, string PlaceName, List<string> Dishes, ReviewBody? Review, uint Version);
public sealed record MutationBody(VisitBody Visit, EntryBody? Entry, bool NewStamp, bool Replayed);
public sealed record DeleteBody(string TraditionSlug, bool StampRemoved);
public sealed record CuisineBody(string Slug, string Name);
public sealed record CardBody(Guid Id, string Name, double? DistanceKm, string Source, List<CuisineBody> Cuisines, List<string> Reasons, bool Saved);
public sealed record DiscoverBody(List<CardBody> Items, int Total, int Page, int PageSize);
public sealed record CommunityBody(string Author, int Overall, string? Notes);
public sealed record DetailBody(CardBody Card, List<VisitBody> MyVisits, List<CommunityBody> CommunityReviews);
public sealed record JournalBody(List<VisitBody> Items, int Total);
