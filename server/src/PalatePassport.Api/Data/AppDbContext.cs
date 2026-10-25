using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;

namespace PalatePassport.Api.Data;

public class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    public DbSet<User> Users => Set<User>();
    public DbSet<Session> Sessions => Set<Session>();
    public DbSet<PasswordResetToken> PasswordResetTokens => Set<PasswordResetToken>();
    public DbSet<UserPreferences> UserPreferences => Set<UserPreferences>();
    public DbSet<Region> Regions => Set<Region>();
    public DbSet<Country> Countries => Set<Country>();
    public DbSet<CuisineTradition> Traditions => Set<CuisineTradition>();
    public DbSet<Restaurant> Restaurants => Set<Restaurant>();
    public DbSet<RestaurantCuisine> RestaurantCuisines => Set<RestaurantCuisine>();
    public DbSet<PlaceCell> PlaceCells => Set<PlaceCell>();
    public DbSet<PassportEntry> PassportEntries => Set<PassportEntry>();
    public DbSet<Visit> Visits => Set<Visit>();
    public DbSet<Review> Reviews => Set<Review>();
    public DbSet<VisitPhoto> VisitPhotos => Set<VisitPhoto>();
    public DbSet<VisitPhotoBlob> VisitPhotoBlobs => Set<VisitPhotoBlob>();
    public DbSet<SavedRestaurant> SavedRestaurants => Set<SavedRestaurant>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        b.Entity<User>(e =>
        {
            e.HasIndex(x => x.NormalizedEmail).IsUnique();
            e.HasIndex(x => x.GoogleSubject).IsUnique();
            e.Property(x => x.Email).HasMaxLength(254);
            e.Property(x => x.NormalizedEmail).HasMaxLength(254);
            e.Property(x => x.DisplayName).HasMaxLength(60);
            e.HasOne(x => x.Preferences).WithOne().HasForeignKey<UserPreferences>(p => p.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<Session>(e =>
        {
            e.HasIndex(x => x.TokenHash).IsUnique();
            e.HasIndex(x => x.UserId);
            e.Property(x => x.UserAgent).HasMaxLength(300);
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<PasswordResetToken>(e =>
        {
            e.HasIndex(x => x.TokenHash).IsUnique();
            e.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<UserPreferences>(e =>
        {
            e.HasKey(x => x.UserId);
            e.Property(x => x.HomeLabel).HasMaxLength(160);
            e.Property(x => x.Theme).HasMaxLength(10);
        });

        b.Entity<Region>(e => e.HasKey(x => x.Id));
        b.Entity<Country>(e => e.HasKey(x => x.Code));

        var dishesComparer = new ValueComparer<List<Dish>>(
            (a, c) => JsonSerializer.Serialize(a, (JsonSerializerOptions?)null) == JsonSerializer.Serialize(c, (JsonSerializerOptions?)null),
            v => JsonSerializer.Serialize(v, (JsonSerializerOptions?)null).GetHashCode(),
            v => v.Select(d => new Dish { Name = d.Name, Note = d.Note }).ToList());

        b.Entity<CuisineTradition>(e =>
        {
            e.HasKey(x => x.Slug);
            e.HasOne(x => x.Region).WithMany().HasForeignKey(x => x.RegionId);
            e.HasOne<CuisineTradition>().WithMany().HasForeignKey(x => x.ParentSlug).OnDelete(DeleteBehavior.Restrict);
            e.Property(x => x.Dishes).HasColumnType("jsonb").HasConversion(
                v => JsonSerializer.Serialize(v, (JsonSerializerOptions?)null),
                v => JsonSerializer.Deserialize<List<Dish>>(v, (JsonSerializerOptions?)null) ?? new List<Dish>(),
                dishesComparer);
            e.HasIndex(x => x.RegionId);
        });

        b.Entity<Restaurant>(e =>
        {
            e.HasIndex(x => new { x.Source, x.ExternalId }).IsUnique();
            e.HasIndex(x => x.OsmId);
            e.HasIndex(x => new { x.Lat, x.Lng });
            e.Property(x => x.Name).HasMaxLength(200);
            e.Property(x => x.ExternalId).HasMaxLength(80);
        });

        b.Entity<RestaurantCuisine>(e =>
        {
            e.HasKey(x => new { x.RestaurantId, x.TraditionSlug });
            e.HasOne(x => x.Restaurant).WithMany(r => r.Cuisines).HasForeignKey(x => x.RestaurantId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Tradition).WithMany().HasForeignKey(x => x.TraditionSlug).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => x.TraditionSlug);
        });

        b.Entity<PlaceCell>(e => e.HasKey(x => x.Key));

        b.Entity<PassportEntry>(e =>
        {
            // One stamp per user per tradition, enforced by the database.
            e.HasKey(x => new { x.UserId, x.TraditionSlug });
            e.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<CuisineTradition>().WithMany().HasForeignKey(x => x.TraditionSlug).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<Visit>(e =>
        {
            e.Property(x => x.Id).ValueGeneratedNever();
            e.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Restaurant).WithMany().HasForeignKey(x => x.RestaurantId).OnDelete(DeleteBehavior.SetNull);
            e.HasOne(x => x.Tradition).WithMany().HasForeignKey(x => x.TraditionSlug).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Review).WithOne(r => r.Visit).HasForeignKey<Review>(r => r.VisitId).OnDelete(DeleteBehavior.Cascade);
            e.HasMany(x => x.Photos).WithOne().HasForeignKey(p => p.VisitId).OnDelete(DeleteBehavior.Cascade);
            e.Property(x => x.PlaceName).HasMaxLength(160);
            e.HasIndex(x => new { x.UserId, x.VisitedOn });
            e.HasIndex(x => new { x.UserId, x.TraditionSlug });
            e.HasIndex(x => x.RestaurantId);
            e.ToTable(t => t.HasCheckConstraint("ck_visit_place", "restaurant_id IS NOT NULL OR place_name IS NOT NULL"));
        });

        b.Entity<Review>(e =>
        {
            e.HasKey(x => x.VisitId);
            e.Property(x => x.Notes).HasMaxLength(4000);
            e.Property(x => x.Surprise).HasMaxLength(500);
            e.Property(x => x.OrderAgain).HasMaxLength(500);
            e.Property(x => x.NextTime).HasMaxLength(500);
            e.HasIndex(x => x.Visibility);
            e.ToTable(t =>
            {
                t.HasCheckConstraint("ck_review_overall", "overall BETWEEN 1 AND 5");
                t.HasCheckConstraint("ck_review_food", "food IS NULL OR food BETWEEN 1 AND 5");
                t.HasCheckConstraint("ck_review_value", "value IS NULL OR value BETWEEN 1 AND 5");
                t.HasCheckConstraint("ck_review_ambience", "ambience IS NULL OR ambience BETWEEN 1 AND 5");
                t.HasCheckConstraint("ck_review_service", "service IS NULL OR service BETWEEN 1 AND 5");
            });
        });

        b.Entity<VisitPhoto>(e =>
        {
            e.HasIndex(x => x.UserId);
            e.HasOne<VisitPhotoBlob>().WithOne().HasForeignKey<VisitPhotoBlob>(x => x.PhotoId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<VisitPhotoBlob>(e => e.HasKey(x => x.PhotoId));

        b.Entity<SavedRestaurant>(e =>
        {
            e.HasKey(x => new { x.UserId, x.RestaurantId });
            e.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Restaurant).WithMany().HasForeignKey(x => x.RestaurantId).OnDelete(DeleteBehavior.Cascade);
        });
    }
}
