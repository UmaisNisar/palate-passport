using Microsoft.EntityFrameworkCore;
using PalatePassport.Api.Auth;
using PalatePassport.Api.Contracts;
using PalatePassport.Api.Data;

namespace PalatePassport.Api.Endpoints;

/// <summary>
/// Personal food photos. The client resizes before upload; the server checks the real file
/// signature (not just the declared type) and serves photos only to their owner.
/// </summary>
public static class PhotoEndpoints
{
    public const int MaxBytes = 2 * 1024 * 1024;
    public const int MaxPerVisit = 6;

    public static void MapPhotos(this IEndpointRouteBuilder app)
    {
        app.MapPost("/api/visits/{visitId:guid}/photos", async (Guid visitId, HttpRequest request, HttpContext ctx, AppDbContext db, CancellationToken ct) =>
        {
            var id = ctx.User.UserId();
            if (!await db.Visits.AnyAsync(v => v.Id == visitId && v.UserId == id, ct)) return Results.NotFound();
            if (await db.VisitPhotos.CountAsync(p => p.VisitId == visitId, ct) >= MaxPerVisit)
                return Results.Problem(title: $"Up to {MaxPerVisit} photos per visit.", statusCode: 400);
            if (!request.HasFormContentType) return Results.Problem(title: "Upload a photo file.", statusCode: 400);

            var form = await request.ReadFormAsync(ct);
            var file = form.Files.GetFile("file");
            if (file is null || file.Length == 0) return Results.Problem(title: "Upload a photo file.", statusCode: 400);
            if (file.Length > MaxBytes) return Results.Problem(title: "That photo is larger than 2 MB.", statusCode: 413);

            using var ms = new MemoryStream();
            await file.CopyToAsync(ms, ct);
            var bytes = ms.ToArray();
            var type = Sniff(bytes);
            if (type is null) return Results.Problem(title: "Photos must be JPEG, PNG or WebP.", statusCode: 415);

            int.TryParse(form["width"], out var width);
            int.TryParse(form["height"], out var height);
            var photo = new VisitPhoto
            {
                VisitId = visitId, UserId = id, ContentType = type, SizeBytes = bytes.Length,
                Width = Math.Clamp(width, 0, 10000), Height = Math.Clamp(height, 0, 10000),
            };
            db.VisitPhotos.Add(photo);
            db.VisitPhotoBlobs.Add(new VisitPhotoBlob { PhotoId = photo.Id, Data = bytes });
            await db.SaveChangesAsync(ct);
            return Results.Ok(new PhotoDto(photo.Id, photo.Width, photo.Height));
        }).RequireAuthorization().DisableAntiforgery();

        app.MapGet("/api/photos/{photoId:guid}", async (Guid photoId, HttpContext ctx, AppDbContext db, CancellationToken ct) =>
        {
            var id = ctx.User.UserId();
            var photo = await db.VisitPhotos.AsNoTracking().Where(p => p.Id == photoId && p.UserId == id)
                .Select(p => new { p.ContentType }).FirstOrDefaultAsync(ct);
            if (photo is null) return Results.NotFound();
            var data = await db.VisitPhotoBlobs.AsNoTracking().Where(b => b.PhotoId == photoId).Select(b => b.Data).FirstAsync(ct);
            ctx.Response.Headers.CacheControl = "private, max-age=86400, immutable";
            return Results.File(data, photo.ContentType);
        }).RequireAuthorization();

        app.MapDelete("/api/photos/{photoId:guid}", async (Guid photoId, HttpContext ctx, AppDbContext db, CancellationToken ct) =>
        {
            var id = ctx.User.UserId();
            var n = await db.VisitPhotos.Where(p => p.Id == photoId && p.UserId == id).ExecuteDeleteAsync(ct);
            return n == 0 ? Results.NotFound() : Results.NoContent();
        }).RequireAuthorization();
    }

    private static string? Sniff(byte[] b)
    {
        if (b.Length > 3 && b[0] == 0xFF && b[1] == 0xD8 && b[2] == 0xFF) return "image/jpeg";
        if (b.Length > 8 && b[0] == 0x89 && b[1] == 0x50 && b[2] == 0x4E && b[3] == 0x47) return "image/png";
        if (b.Length > 12 && b[0] == 'R' && b[1] == 'I' && b[2] == 'F' && b[3] == 'F' && b[8] == 'W' && b[9] == 'E' && b[10] == 'B' && b[11] == 'P') return "image/webp";
        return null;
    }
}
