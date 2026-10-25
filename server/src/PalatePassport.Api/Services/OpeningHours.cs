using System.Text.RegularExpressions;

namespace PalatePassport.Api.Services;

public enum OpenState { Unknown, Open, Closed }

public sealed record OpenStatus(OpenState State, string? Detail);

/// <summary>
/// A deliberately small reader for OpenStreetMap opening_hours. It understands the forms most
/// restaurants use (24/7, weekday ranges, comma lists, split shifts, past-midnight closing,
/// "off"). Anything it can't read confidently — months, holidays-only, sunrise, comments —
/// yields Unknown rather than a guess.
/// </summary>
public static partial class OpeningHours
{
    private static readonly string[] Days = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

    /// <summary>Per weekday (0 = Monday) a list of [start, end) minute ranges; end may exceed 1440.</summary>
    public static List<(int Start, int End)>[]? Parse(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return null;
        var text = raw.Trim();
        var week = Enumerable.Range(0, 7).Select(_ => new List<(int, int)>()).ToArray();
        if (text == "24/7")
        {
            foreach (var d in week) d.Add((0, 1440));
            return week;
        }

        foreach (var ruleRaw in text.Split(';', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            var rule = ruleRaw.Replace('–', '-').Replace('—', '-');
            if (rule.StartsWith("PH", StringComparison.Ordinal) || rule.StartsWith("SH", StringComparison.Ordinal)) continue;
            var m = RuleRx().Match(rule);
            if (!m.Success) return null;

            var days = m.Groups["days"].Success ? ParseDays(m.Groups["days"].Value) : Enumerable.Range(0, 7).ToList();
            if (days is null) return null;
            var times = m.Groups["times"].Value.Trim();

            foreach (var d in days) week[d].Clear(); // later rules override earlier ones
            if (times is "off" or "closed") continue;
            if (times == "24/7" || times == "00:00-24:00")
            {
                foreach (var d in days) week[d].Add((0, 1440));
                continue;
            }
            foreach (var span in times.Split(',', StringSplitOptions.TrimEntries))
            {
                var t = SpanRx().Match(span);
                if (!t.Success) return null;
                var start = int.Parse(t.Groups[1].Value) * 60 + int.Parse(t.Groups[2].Value);
                var end = int.Parse(t.Groups[3].Value) * 60 + int.Parse(t.Groups[4].Value);
                if (end <= start) end += 1440;
                if (start >= 1440 || end > 2880) return null;
                foreach (var d in days) week[d].Add((start, end));
            }
        }
        return week;
    }

    private static List<int>? ParseDays(string s)
    {
        var result = new List<int>();
        foreach (var part in s.Split(',', StringSplitOptions.TrimEntries))
        {
            if (part == "PH") continue;
            var range = part.Split('-');
            var a = Array.IndexOf(Days, range[0]);
            if (a < 0) return null;
            if (range.Length == 1) { result.Add(a); continue; }
            var b = Array.IndexOf(Days, range[1]);
            if (b < 0) return null;
            for (var i = a; ; i = (i + 1) % 7)
            {
                result.Add(i);
                if (i == b) break;
            }
        }
        return result.Count == 0 ? null : result;
    }

    public static OpenStatus StatusAt(string? raw, DateTime local)
    {
        var week = Parse(raw);
        if (week is null) return new OpenStatus(OpenState.Unknown, null);
        var day = ((int)local.DayOfWeek + 6) % 7; // Monday = 0
        var minute = local.Hour * 60 + local.Minute;

        foreach (var (s, e) in week[day])
            if (minute >= s && minute < e) return new OpenStatus(OpenState.Open, $"Until {Clock(e)}");
        var yesterday = (day + 6) % 7;
        foreach (var (s, e) in week[yesterday])
            if (e > 1440 && minute < e - 1440) return new OpenStatus(OpenState.Open, $"Until {Clock(e)}");

        var later = week[day].Where(r => r.Start > minute).OrderBy(r => r.Start).FirstOrDefault();
        if (later != default) return new OpenStatus(OpenState.Closed, $"Opens {Clock(later.Start)}");
        for (var i = 1; i <= 7; i++)
        {
            var next = week[(day + i) % 7].OrderBy(r => r.Start).FirstOrDefault();
            if (next != default)
                return new OpenStatus(OpenState.Closed, i == 1 ? $"Opens tomorrow {Clock(next.Start)}" : $"Opens {Days[(day + i) % 7]} {Clock(next.Start)}");
        }
        return new OpenStatus(OpenState.Closed, null);
    }

    private static string Clock(int minutes)
    {
        minutes %= 1440;
        var h = minutes / 60;
        var m = minutes % 60;
        var suffix = h < 12 ? "am" : "pm";
        var h12 = h % 12 == 0 ? 12 : h % 12;
        return m == 0 ? $"{h12}{suffix}" : $"{h12}:{m:00}{suffix}";
    }

    [GeneratedRegex(@"^(?:(?<days>(?:Mo|Tu|We|Th|Fr|Sa|Su|PH)(?:-(?:Mo|Tu|We|Th|Fr|Sa|Su))?(?:\s*,\s*(?:Mo|Tu|We|Th|Fr|Sa|Su|PH)(?:-(?:Mo|Tu|We|Th|Fr|Sa|Su))?)*)\s+)?(?<times>off|closed|24/7|\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2}(?:\s*,\s*\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2})*)$")]
    private static partial Regex RuleRx();

    [GeneratedRegex(@"^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$")]
    private static partial Regex SpanRx();
}
