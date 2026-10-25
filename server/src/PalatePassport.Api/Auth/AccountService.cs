using System.Net;
using System.Net.Mail;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using PalatePassport.Api.Contracts;
using PalatePassport.Api.Data;

namespace PalatePassport.Api.Auth;

public static class Emails
{
    public static string Normalize(string email) => email.Trim().ToUpperInvariant();

    public static bool IsValid(string? email)
    {
        if (string.IsNullOrWhiteSpace(email) || email.Length > 254) return false;
        try
        {
            var addr = new MailAddress(email.Trim());
            return addr.Address == email.Trim() && addr.Host.Contains('.');
        }
        catch (FormatException)
        {
            return false;
        }
    }
}

public class Passwords
{
    private readonly PasswordHasher<User> _hasher = new();

    public string Hash(User u, string password) => _hasher.HashPassword(u, password);

    public bool Verify(User u, string password)
    {
        if (u.PasswordHash is null) return false;
        return _hasher.VerifyHashedPassword(u, u.PasswordHash, password) != PasswordVerificationResult.Failed;
    }

    /// <summary>Returns an error message, or null when the password is acceptable.</summary>
    public static string? Check(string? password)
    {
        if (string.IsNullOrEmpty(password) || password.Length < 8) return "Use at least 8 characters.";
        if (password.Length > 200) return "That password is too long.";
        if (password.Distinct().Count() < 4) return "Choose something less repetitive.";
        return null;
    }
}

public static class MeMapper
{
    public static async Task<MeDto> LoadAsync(AppDbContext db, Guid userId, CancellationToken ct)
    {
        var u = await db.Users.AsNoTracking().Include(x => x.Preferences).FirstAsync(x => x.Id == userId, ct);
        var p = u.Preferences ?? new UserPreferences { UserId = u.Id };
        return new MeDto(u.Id, u.Email, u.DisplayName, u.IsGuest, u.PasswordHash is not null, u.GoogleSubject is not null,
            u.CreatedAt, ToDto(p));
    }

    public static PreferencesDto ToDto(UserPreferences p) =>
        new(p.HomeLabel, p.HomeLat, p.HomeLng, p.RadiusKm, p.Dietary, p.MaxPrice, p.Theme, p.UseDeviceLocation, p.DefaultReviewsPublic);
}

public interface IEmailSender
{
    bool Enabled { get; }
    Task SendAsync(string to, string subject, string text, CancellationToken ct);
}

/// <summary>SMTP delivery (works with any provider, e.g. Resend, Postmark or SES SMTP endpoints).</summary>
public class SmtpEmailSender(IConfiguration config, IHostEnvironment env, ILogger<SmtpEmailSender> log) : IEmailSender
{
    private string? Host => config["Email:SmtpHost"];
    public bool Enabled => !string.IsNullOrWhiteSpace(Host) || env.IsDevelopment();

    public async Task SendAsync(string to, string subject, string text, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(Host))
        {
            // Development without SMTP: the link goes to the console so the flow is testable.
            log.LogWarning("Email (dev, not sent) to {To}: {Subject}\n{Text}", to, subject, text);
            return;
        }
        using var client = new SmtpClient(Host, config.GetValue("Email:SmtpPort", 587))
        {
            EnableSsl = true,
            Credentials = new NetworkCredential(config["Email:SmtpUser"], config["Email:SmtpPassword"]),
        };
        using var msg = new MailMessage(config["Email:From"] ?? "Palate Passport <no-reply@localhost>", to, subject, text);
        await client.SendMailAsync(msg, ct);
    }
}
