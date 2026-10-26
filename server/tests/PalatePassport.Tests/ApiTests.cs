using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;

namespace PalatePassport.Tests;

[Collection("api")]
public class ApiTests(ApiFactory api)
{
    private static readonly DateOnly Today = DateOnly.FromDateTime(DateTime.UtcNow);

    private async Task<CardBody> CuratedAsync(HttpClient c, string slug)
    {
        var res = await c.GetFromJsonAsync<DiscoverBody>($"/api/discover?lat=43.6529&lng=-79.398&radiusKm=25&curatedOnly=true&tradition={slug}");
        return res!.Items.First();
    }

    private static Task<HttpResponseMessage> Stamp(HttpClient c, Guid id, Guid? restaurantId, string slug, DateOnly? on = null, object? review = null) =>
        c.PostAsJsonAsync("/api/visits", new { id, restaurantId, placeName = restaurantId is null ? "Grandma's kitchen" : null, traditionSlug = slug, visitedOn = on ?? Today, dishes = new[] { "Soup" }, review });

    private static async Task<PassportBody> PassportOf(HttpClient c) => (await c.GetFromJsonAsync<PassportBody>("/api/passport"))!;

    // ── Accounts & sessions ────────────────────────────────────────────────

    [Fact]
    public async Task Register_starts_a_session_that_survives_new_clients_with_the_same_cookie()
    {
        var (c, id) = await api.RegisteredAsync();
        var me = await c.GetFromJsonAsync<MeBody>("/api/me");
        Assert.Equal(id, me!.Id);
        Assert.False(me.IsGuest);
    }

    [Fact]
    public async Task Same_account_on_two_devices_sees_the_same_passport()
    {
        var email = $"sync{Guid.NewGuid():N}@example.com";
        var (laptop, _) = await api.RegisteredAsync(email);
        var phone = api.Browser();
        (await phone.PostAsJsonAsync("/api/auth/login", new { email, password = "correct horse battery" })).EnsureSuccessStatusCode();

        var r = await CuratedAsync(phone, "japanese");
        (await Stamp(phone, Guid.NewGuid(), r.Id, "japanese")).EnsureSuccessStatusCode();

        var onLaptop = await PassportOf(laptop);
        Assert.Contains(onLaptop.Entries, e => e.Slug == "japanese");
    }

    [Fact]
    public async Task Wrong_password_is_rejected_and_duplicate_email_is_a_validation_error()
    {
        var email = $"dup{Guid.NewGuid():N}@example.com";
        await api.RegisteredAsync(email);
        var c = api.Browser();
        Assert.Equal(HttpStatusCode.Unauthorized, (await c.PostAsJsonAsync("/api/auth/login", new { email, password = "nope nope nope" })).StatusCode);
        var dup = await c.PostAsJsonAsync("/api/auth/register", new { email = email.ToUpperInvariant(), password = "another long password" });
        Assert.Equal(HttpStatusCode.BadRequest, dup.StatusCode);
    }

    [Fact]
    public async Task Logout_invalidates_the_session()
    {
        var (c, _) = await api.RegisteredAsync();
        (await c.PostAsync("/api/auth/logout", null)).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.Unauthorized, (await c.GetAsync("/api/me")).StatusCode);
    }

    [Fact]
    public async Task State_changing_requests_without_the_csrf_header_are_refused()
    {
        var c = api.CreateClient(new() { BaseAddress = new Uri("https://localhost") });
        var res = await c.PostAsync("/api/auth/guest", null);
        Assert.Equal(HttpStatusCode.Forbidden, res.StatusCode);
    }

    // ── Stamping ───────────────────────────────────────────────────────────

    [Fact]
    public async Task Retrying_a_stamp_with_the_same_id_never_duplicates_it()
    {
        var (c, _) = await api.RegisteredAsync();
        var r = await CuratedAsync(c, "vietnamese");
        var id = Guid.NewGuid();

        var first = await (await Stamp(c, id, r.Id, "vietnamese")).Content.ReadFromJsonAsync<MutationBody>();
        var second = await Stamp(c, id, r.Id, "vietnamese");
        Assert.Equal(HttpStatusCode.OK, second.StatusCode);
        var replay = await second.Content.ReadFromJsonAsync<MutationBody>();

        Assert.True(first!.NewStamp);
        Assert.True(replay!.Replayed);
        Assert.False(replay.NewStamp);
        var journal = await c.GetFromJsonAsync<JournalBody>("/api/visits");
        Assert.Equal(1, journal!.Total);
        Assert.Single((await PassportOf(c)).Entries);
    }

    [Fact]
    public async Task Simultaneous_double_taps_create_one_visit()
    {
        var (c, _) = await api.RegisteredAsync();
        var r = await CuratedAsync(c, "thai");
        var id = Guid.NewGuid();
        var results = await Task.WhenAll(Enumerable.Range(0, 6).Select(_ => Stamp(c, id, r.Id, "thai")));
        Assert.All(results, x => Assert.True(x.IsSuccessStatusCode, x.StatusCode.ToString()));
        Assert.Equal(1, (await c.GetFromJsonAsync<JournalBody>("/api/visits"))!.Total);
    }

    [Fact]
    public async Task Concurrent_visits_of_one_cuisine_share_one_stamp_with_an_exact_count()
    {
        var (c, _) = await api.RegisteredAsync();
        var r = await CuratedAsync(c, "korean");
        await Task.WhenAll(Enumerable.Range(0, 8).Select(i => Stamp(c, Guid.NewGuid(), r.Id, "korean", Today.AddDays(-i))));
        var entry = Assert.Single((await PassportOf(c)).Entries);
        Assert.Equal(8, entry.VisitCount);
        Assert.Equal(Today.AddDays(-7), entry.FirstExperiencedOn);
    }

    [Fact]
    public async Task Repeat_visits_keep_history_and_the_stamp_goes_only_with_the_last_visit()
    {
        var (c, _) = await api.RegisteredAsync();
        var r = await CuratedAsync(c, "ethiopian");
        var early = Guid.NewGuid();
        var later = Guid.NewGuid();
        (await Stamp(c, early, r.Id, "ethiopian", Today.AddDays(-10))).EnsureSuccessStatusCode();
        var again = await (await Stamp(c, later, r.Id, "ethiopian")).Content.ReadFromJsonAsync<MutationBody>();
        Assert.False(again!.NewStamp);
        Assert.Equal(2, again.Entry!.VisitCount);

        var del1 = await (await c.DeleteAsync($"/api/visits/{early}")).Content.ReadFromJsonAsync<DeleteBody>();
        Assert.False(del1!.StampRemoved);
        var entry = Assert.Single((await PassportOf(c)).Entries);
        Assert.Equal(Today, entry.FirstExperiencedOn); // recomputed from what's left

        var del2 = await (await c.DeleteAsync($"/api/visits/{later}")).Content.ReadFromJsonAsync<DeleteBody>();
        Assert.True(del2!.StampRemoved);
        Assert.Empty((await PassportOf(c)).Entries);
    }

    [Fact]
    public async Task A_visit_needs_a_real_place_and_cannot_be_in_the_future()
    {
        var (c, _) = await api.RegisteredAsync();
        var bad = await c.PostAsJsonAsync("/api/visits", new { id = Guid.NewGuid(), traditionSlug = "greek", visitedOn = Today.AddDays(5) });
        Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);
        var unknown = await c.PostAsJsonAsync("/api/visits", new { id = Guid.NewGuid(), placeName = "x y", traditionSlug = "atlantean", visitedOn = Today });
        Assert.Equal(HttpStatusCode.BadRequest, unknown.StatusCode);
    }

    // ── Reviews ────────────────────────────────────────────────────────────

    [Fact]
    public async Task Reviews_are_private_by_default_and_appear_publicly_only_when_shared()
    {
        var (c, _) = await api.RegisteredAsync();
        var r = await CuratedAsync(c, "georgian");
        var id = Guid.NewGuid();
        var note = $"Cheese pull of the decade {Guid.NewGuid():N}";
        (await Stamp(c, id, r.Id, "georgian", review: new { overall = 5, notes = note, visibility = "private" })).EnsureSuccessStatusCode();

        var stranger = api.Browser();
        var detail = await stranger.GetFromJsonAsync<DetailBody>($"/api/restaurants/{r.Id}");
        Assert.DoesNotContain(detail!.CommunityReviews, x => x.Notes == note);

        var visit = await c.GetFromJsonAsync<VisitBody>($"/api/visits/{id}");
        (await c.PutAsJsonAsync($"/api/visits/{id}/review", new { overall = 4, notes = note, visibility = "public", version = visit!.Review!.Version })).EnsureSuccessStatusCode();
        detail = await stranger.GetFromJsonAsync<DetailBody>($"/api/restaurants/{r.Id}");
        var shared = Assert.Single(detail!.CommunityReviews, x => x.Notes == note);
        Assert.Equal(4, shared.Overall);

        (await c.DeleteAsync($"/api/visits/{id}/review")).EnsureSuccessStatusCode();
        detail = await stranger.GetFromJsonAsync<DetailBody>($"/api/restaurants/{r.Id}");
        Assert.DoesNotContain(detail!.CommunityReviews, x => x.Notes == note);
        Assert.Single((await PassportOf(c)).Entries); // deleting a review keeps the stamp
    }

    [Fact]
    public async Task Editing_with_a_stale_version_is_a_conflict_not_a_silent_overwrite()
    {
        var (c, _) = await api.RegisteredAsync();
        var r = await CuratedAsync(c, "turkish");
        var id = Guid.NewGuid();
        var created = await (await Stamp(c, id, r.Id, "turkish")).Content.ReadFromJsonAsync<MutationBody>();
        var v = created!.Visit.Version;

        var body = new { restaurantId = r.Id, traditionSlug = "turkish", visitedOn = Today, dishes = new[] { "Adana kebab" }, version = v };
        (await c.PutAsJsonAsync($"/api/visits/{id}", body)).EnsureSuccessStatusCode(); // device A
        var stale = await c.PutAsJsonAsync($"/api/visits/{id}", body with { dishes = new[] { "Trileçe" } }); // device B, old version
        Assert.Equal(HttpStatusCode.Conflict, stale.StatusCode);

        var now = await c.GetFromJsonAsync<VisitBody>($"/api/visits/{id}");
        Assert.Equal(["Adana kebab"], now!.Dishes);
    }

    // ── Isolation ──────────────────────────────────────────────────────────

    [Fact]
    public async Task Users_cannot_see_or_change_each_others_journal()
    {
        var (alice, _) = await api.RegisteredAsync();
        var (mallory, _) = await api.RegisteredAsync();
        var r = await CuratedAsync(alice, "persian");
        var id = Guid.NewGuid();
        (await Stamp(alice, id, r.Id, "persian", review: new { overall = 3, notes = "secret", visibility = "private" })).EnsureSuccessStatusCode();

        Assert.Equal(HttpStatusCode.NotFound, (await mallory.GetAsync($"/api/visits/{id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await mallory.DeleteAsync($"/api/visits/{id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await mallory.PutAsJsonAsync($"/api/visits/{id}/review", new { overall = 1, visibility = "public" })).StatusCode);
        // Reusing someone else's visit id can't hijack or reveal it.
        Assert.Equal(HttpStatusCode.Conflict, (await Stamp(mallory, id, r.Id, "persian")).StatusCode);
        Assert.Equal(0, (await mallory.GetFromJsonAsync<JournalBody>("/api/visits"))!.Total);
        Assert.Equal(HttpStatusCode.Unauthorized, (await api.Browser().GetAsync("/api/visits")).StatusCode);
    }

    [Fact]
    public async Task Photos_are_validated_and_served_only_to_their_owner()
    {
        var (c, _) = await api.RegisteredAsync();
        var (other, _) = await api.RegisteredAsync();
        var r = await CuratedAsync(c, "mexican");
        var id = Guid.NewGuid();
        (await Stamp(c, id, r.Id, "mexican")).EnsureSuccessStatusCode();

        var notImage = new MultipartFormDataContent { { new ByteArrayContent("hello"u8.ToArray()), "file", "x.jpg" } };
        Assert.Equal(HttpStatusCode.UnsupportedMediaType, (await c.PostAsync($"/api/visits/{id}/photos", notImage)).StatusCode);

        var jpeg = new ByteArrayContent([0xFF, 0xD8, 0xFF, 0xE0, 0, 0x10, 0x4A, 0x46, 0x49, 0x46, 0, 1, 0xFF, 0xD9]);
        jpeg.Headers.ContentType = new MediaTypeHeaderValue("image/jpeg");
        var ok = await c.PostAsync($"/api/visits/{id}/photos", new MultipartFormDataContent { { jpeg, "file", "a.jpg" }, { new StringContent("10"), "width" }, { new StringContent("10"), "height" } });
        ok.EnsureSuccessStatusCode();
        var photo = await ok.Content.ReadFromJsonAsync<PhotoBody>();

        Assert.Equal(HttpStatusCode.OK, (await c.GetAsync($"/api/photos/{photo!.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await other.GetAsync($"/api/photos/{photo.Id}")).StatusCode);
    }

    public sealed record PhotoBody(Guid Id);

    // ── Guests ─────────────────────────────────────────────────────────────

    [Fact]
    public async Task A_guest_who_registers_keeps_their_passport()
    {
        var guest = await api.GuestAsync();
        var r = await CuratedAsync(guest, "lebanese");
        (await Stamp(guest, Guid.NewGuid(), r.Id, "lebanese")).EnsureSuccessStatusCode();
        var res = await guest.PostAsJsonAsync("/api/auth/register", new { email = $"g{Guid.NewGuid():N}@example.com", password = "correct horse battery" });
        res.EnsureSuccessStatusCode();
        var me = await guest.GetFromJsonAsync<MeBody>("/api/me");
        Assert.False(me!.IsGuest);
        Assert.Contains((await PassportOf(guest)).Entries, e => e.Slug == "lebanese");
    }

    [Fact]
    public async Task Signing_in_from_a_guest_session_merges_and_skips_exact_duplicates()
    {
        var email = $"m{Guid.NewGuid():N}@example.com";
        var (account, _) = await api.RegisteredAsync(email);
        var italian = await CuratedAsync(account, "italian");
        var greek = await CuratedAsync(account, "greek");
        (await Stamp(account, Guid.NewGuid(), italian.Id, "italian")).EnsureSuccessStatusCode();

        var guest = await api.GuestAsync();
        (await Stamp(guest, Guid.NewGuid(), italian.Id, "italian")).EnsureSuccessStatusCode(); // same meal, logged twice
        (await Stamp(guest, Guid.NewGuid(), greek.Id, "greek")).EnsureSuccessStatusCode();
        (await guest.PutAsync($"/api/saved/{greek.Id}", null)).EnsureSuccessStatusCode();

        var login = await guest.PostAsJsonAsync("/api/auth/login", new { email, password = "correct horse battery" });
        var body = await login.Content.ReadFromJsonAsync<AuthBody>();
        Assert.Equal(1, body!.Merged!.Visits);
        Assert.Equal(1, body.Merged.Skipped);
        Assert.Equal(1, body.Merged.Saved);

        var passport = await PassportOf(account);
        Assert.Equal(["greek", "italian"], passport.Entries.Select(e => e.Slug).Order());
        Assert.All(passport.Entries, e => Assert.Equal(1, e.VisitCount));
    }

    // ── Discovery ──────────────────────────────────────────────────────────

    [Fact]
    public async Task Discovery_is_paginated_server_side_and_respects_the_radius()
    {
        var c = api.Browser();
        var page1 = await c.GetFromJsonAsync<DiscoverBody>("/api/discover?lat=43.6529&lng=-79.398&radiusKm=3&pageSize=5&page=1");
        var page2 = await c.GetFromJsonAsync<DiscoverBody>("/api/discover?lat=43.6529&lng=-79.398&radiusKm=3&pageSize=5&page=2");
        Assert.Equal(5, page1!.Items.Count);
        Assert.Empty(page1.Items.Select(i => i.Id).Intersect(page2!.Items.Select(i => i.Id)));
        Assert.All(page1.Items.Concat(page2.Items), i => Assert.True(i.DistanceKm <= 3));
        Assert.All(page1.Items, i => Assert.NotEmpty(i.Reasons));

        var far = await c.GetFromJsonAsync<DiscoverBody>("/api/discover?lat=46.49&lng=-80.99&radiusKm=2&curatedOnly=true"); // Sudbury: no picks
        Assert.Equal(0, far!.Total);
    }

    [Fact]
    public async Task Selecting_a_parent_cuisine_includes_its_regional_traditions()
    {
        var c = api.Browser();
        var res = await c.GetFromJsonAsync<DiscoverBody>("/api/discover?lat=43.6529&lng=-79.398&radiusKm=10&tradition=chinese&curatedOnly=true&pageSize=50");
        var slugs = res!.Items.SelectMany(i => i.Cuisines.Select(x => x.Slug)).ToHashSet();
        Assert.Contains("cantonese", slugs);
        Assert.Contains("northern-chinese", slugs);
    }

    [Fact]
    public async Task Searching_a_dish_finds_places_whose_editors_order_includes_it()
    {
        var c = api.Browser();
        // Neither the name nor the cuisine says "gyoza"; the editor's order does.
        var res = await c.GetFromJsonAsync<DiscoverBody>("/api/discover?lat=43.6529&lng=-79.398&radiusKm=10&curatedOnly=true&q=gyoza&pageSize=50");
        Assert.Contains(res!.Items, i => i.Name == "Ikkousha Ramen Chicken");
    }

    // ── Cities ─────────────────────────────────────────────────────────────

    private sealed record MetroBody(string Id, string Name, string Province);
    private sealed record AreaBody(string Id, string Name, string City, string Metro);
    private sealed record PlaceBody(string Label, string? Detail, double Lat, double Lng);

    [Fact]
    public async Task Cities_across_Canada_are_offered_with_their_neighbourhoods()
    {
        var c = api.Browser();
        var metros = await c.GetFromJsonAsync<List<MetroBody>>("/api/metros");
        Assert.Equal("toronto", metros![0].Id);
        Assert.Contains(metros, m => m.Id == "vancouver" && m.Province == "BC");
        var areas = await c.GetFromJsonAsync<List<AreaBody>>("/api/areas");
        // Every city has at least its centre to pick; Toronto's suburbs belong to Toronto.
        Assert.All(metros, m => Assert.Contains(areas!, a => a.Metro == m.Id));
        Assert.Equal("toronto", areas!.Single(a => a.Id == "markham").Metro);
    }

    [Fact]
    public async Task A_first_visit_starts_in_the_nearest_city_from_a_rough_guess()
    {
        var c = api.Browser();
        // Vercel's city-level position, when the request came through it.
        var viaNetwork = new HttpRequestMessage(HttpMethod.Get, "/api/whereabouts");
        viaNetwork.Headers.Add("x-vercel-ip-latitude", "49.26");
        viaNetwork.Headers.Add("x-vercel-ip-longitude", "-123.11");
        var near = await (await c.SendAsync(viaNetwork)).Content.ReadFromJsonAsync<PlaceBody>();
        Assert.Equal("Downtown Vancouver", near!.Label);

        // Otherwise the time zone, with French in the Eastern zone meaning Montréal.
        Assert.Equal("Downtown Calgary", (await c.GetFromJsonAsync<PlaceBody>("/api/whereabouts?tz=America/Edmonton"))!.Label);
        Assert.Equal("Downtown Montréal", (await c.GetFromJsonAsync<PlaceBody>("/api/whereabouts?tz=America/Toronto&lang=fr-CA"))!.Label);
        Assert.Equal("Downtown Toronto", (await c.GetFromJsonAsync<PlaceBody>("/api/whereabouts?tz=America/Toronto&lang=en-CA"))!.Label);
        Assert.Equal(HttpStatusCode.NoContent, (await c.GetAsync("/api/whereabouts?tz=Europe/Paris")).StatusCode);
    }

    // ── Account deletion ───────────────────────────────────────────────────

    [Fact]
    public async Task Deleting_an_account_removes_its_data_and_public_reviews()
    {
        var (c, _) = await api.RegisteredAsync();
        var r = await CuratedAsync(c, "somali");
        var note = $"bye {Guid.NewGuid():N}";
        (await Stamp(c, Guid.NewGuid(), r.Id, "somali", review: new { overall = 5, notes = note, visibility = "public" })).EnsureSuccessStatusCode();

        var wrong = new HttpRequestMessage(HttpMethod.Delete, "/api/me") { Content = JsonContent.Create(new { confirm = "DELETE", password = "wrong" }) };
        Assert.Equal(HttpStatusCode.BadRequest, (await c.SendAsync(wrong)).StatusCode);
        var right = new HttpRequestMessage(HttpMethod.Delete, "/api/me") { Content = JsonContent.Create(new { confirm = "DELETE", password = "correct horse battery" }) };
        Assert.Equal(HttpStatusCode.NoContent, (await c.SendAsync(right)).StatusCode);

        var detail = await api.Browser().GetFromJsonAsync<DetailBody>($"/api/restaurants/{r.Id}");
        Assert.DoesNotContain(detail!.CommunityReviews, x => x.Notes == note);
        Assert.Equal(HttpStatusCode.Unauthorized, (await c.GetAsync("/api/me")).StatusCode);
    }
}
