using Npgsql;

namespace PalatePassport.Api.Services;

public static class ConnectionStrings
{
    /// <summary>
    /// Accepts either a key/value connection string or a postgres:// URL (as Neon and most hosts
    /// hand out), from ConnectionStrings:Postgres or DATABASE_URL.
    /// </summary>
    public static string Resolve(IConfiguration config)
    {
        var raw = config.GetConnectionString("Postgres") ?? config["DATABASE_URL"]
                  ?? "Host=localhost;Port=5433;Database=palate;Username=palate;Password=palate";
        if (!raw.StartsWith("postgres://", StringComparison.OrdinalIgnoreCase) && !raw.StartsWith("postgresql://", StringComparison.OrdinalIgnoreCase))
            return raw;

        var uri = new Uri(raw);
        var userInfo = uri.UserInfo.Split(':', 2);
        var b = new NpgsqlConnectionStringBuilder
        {
            Host = uri.Host,
            Port = uri.Port > 0 ? uri.Port : 5432,
            Database = uri.AbsolutePath.TrimStart('/'),
            Username = Uri.UnescapeDataString(userInfo[0]),
            Password = userInfo.Length > 1 ? Uri.UnescapeDataString(userInfo[1]) : null,
            SslMode = SslMode.Require,
        };
        var query = System.Web.HttpUtility.ParseQueryString(uri.Query);
        if (query["sslmode"] is { } mode && Enum.TryParse<SslMode>(mode.Replace("-", ""), true, out var parsed)) b.SslMode = parsed;
        return b.ConnectionString;
    }
}
