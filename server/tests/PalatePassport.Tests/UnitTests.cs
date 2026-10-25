using System.Text.Json;
using Microsoft.Extensions.Configuration;
using PalatePassport.Api.Services;

namespace PalatePassport.Tests;

public class OpeningHoursTests
{
    // 2026-10-26 is a Monday.
    private static DateTime At(int day, int h, int m = 0) => new DateTime(2026, 10, 26, h, m, 0).AddDays(day);

    [Theory]
    [InlineData("Mo-Fr 11:00-22:00", 0, 12, OpenState.Open)]
    [InlineData("Mo-Fr 11:00-22:00", 5, 12, OpenState.Closed)]
    [InlineData("Mo-Fr 11:00-14:00,17:00-22:00", 2, 15, OpenState.Closed)]
    [InlineData("Mo-Fr 11:00-14:00,17:00-22:00", 2, 18, OpenState.Open)]
    [InlineData("24/7", 6, 3, OpenState.Open)]
    [InlineData("Mo-Su 10:30-02:00", 1, 1, OpenState.Open)] // Monday's late shift, still open on Tuesday at 1am
    [InlineData("Mo-Su 10:30-02:00", 1, 3, OpenState.Closed)]
    [InlineData("Tu-Su 12:00-21:00; Mo off", 0, 13, OpenState.Closed)]
    [InlineData("Mo-Sa 11:00-21:00; Su 12:00-20:00; PH off", 6, 19, OpenState.Open)]
    [InlineData("Fr-Mo 17:00-23:00", 0, 18, OpenState.Open)] // wrapping day range
    public void Reads_common_formats(string raw, int day, int hour, OpenState expected) =>
        Assert.Equal(expected, OpeningHours.StatusAt(raw, At(day, hour)).State);

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("sunrise-sunset")]
    [InlineData("Jan-Mar Mo-Fr 10:00-18:00")]
    [InlineData("by appointment")]
    public void Unknown_rather_than_guessing(string? raw) =>
        Assert.Equal(OpenState.Unknown, OpeningHours.StatusAt(raw, At(0, 12)).State);

    [Fact]
    public void Says_when_it_closes_and_opens()
    {
        Assert.Equal("Until 10pm", OpeningHours.StatusAt("Mo-Fr 11:00-22:00", At(0, 12)).Detail);
        Assert.Equal("Opens 5pm", OpeningHours.StatusAt("Mo-Fr 17:00-22:00", At(0, 12)).Detail);
        Assert.Equal("Opens tomorrow 11am", OpeningHours.StatusAt("Mo-Fr 11:00-22:00", At(0, 23)).Detail);
    }
}

public class OsmMappingTests
{
    private static readonly Dictionary<string, string> Tags = new(StringComparer.OrdinalIgnoreCase)
    {
        ["chinese"] = "chinese", ["sichuan"] = "sichuan", ["szechuan"] = "sichuan", ["ethiopian"] = "ethiopian",
    };

    private static JsonElement El(string json) => JsonDocument.Parse(json).RootElement;

    [Fact]
    public void Maps_specific_and_national_tags_and_reads_diet_and_address()
    {
        var p = OsmPlacesService.Map(El("""
            {"type":"node","id":42,"lat":43.65,"lon":-79.39,"tags":{"name":"Chili House","cuisine":"szechuan;chinese","addr:housenumber":"12","addr:street":"Baldwin St","diet:halal":"yes","opening_hours":"Mo-Su 11:00-22:00"}}
            """), Tags)!;
        Assert.Equal("node/42", p.ExternalId);
        Assert.Equal(["sichuan", "chinese"], p.Traditions);
        Assert.Equal("12 Baldwin St", p.Address);
        Assert.True(p.Halal);
        Assert.False(p.IsChain);
    }

    [Fact]
    public void Ignores_places_without_a_world_cuisine()
    {
        Assert.Null(OsmPlacesService.Map(El("""{"type":"node","id":1,"lat":1,"lon":1,"tags":{"name":"Burger Barn","cuisine":"burger"}}"""), Tags));
        Assert.Null(OsmPlacesService.Map(El("""{"type":"node","id":2,"lat":1,"lon":1,"tags":{"cuisine":"ethiopian"}}"""), Tags));
    }

    [Fact]
    public void Ways_use_their_centre_and_brands_are_marked_as_chains()
    {
        var p = OsmPlacesService.Map(El("""
            {"type":"way","id":7,"center":{"lat":43.7,"lon":-79.4},"tags":{"name":"Big Chain","cuisine":"chinese","brand":"Big Chain","brand:wikidata":"Q1"}}
            """), Tags)!;
        Assert.Equal("way/7", p.ExternalId);
        Assert.Equal(43.7, p.Lat);
        Assert.True(p.IsChain);
    }

    [Fact]
    public void Cells_cover_the_search_circle()
    {
        var cells = OsmPlacesService.CellsFor(43.65, -79.38, 5).ToList();
        Assert.InRange(cells.Count, 9, 30);
        Assert.Equal(cells.Count, cells.Distinct().Count());
    }
}

public class InfrastructureTests
{
    [Fact]
    public void Postgres_urls_from_hosting_providers_become_npgsql_strings()
    {
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["ConnectionStrings:Postgres"] = "postgresql://user:p%40ss@ep-cool.aws.neon.tech/neondb?sslmode=require",
        }).Build();
        var cs = ConnectionStrings.Resolve(config);
        Assert.Contains("Host=ep-cool.aws.neon.tech", cs);
        Assert.Contains("Password=p@ss", cs);
        Assert.Contains("SSL Mode=Require", cs);
    }

    [Fact]
    public void Distance_is_sane() => Assert.InRange(Geo.DistanceKm(43.6532, -79.3832, 43.6426, -79.3871), 1.1, 1.3);
}
