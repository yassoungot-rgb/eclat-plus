using System.Text.RegularExpressions;

namespace EclatPlus.SmsAgent.Services;

/// <summary>Prevents secrets from appearing in operational logs.</summary>
public static partial class SecretRedaction
{
    private static readonly string[] SensitiveKeys =
    [
        "password", "secret", "token", "apikey", "api_key", "authorization", "bootstrap"
    ];

    public static string Redact(string? input)
    {
        if (string.IsNullOrEmpty(input)) return input ?? "";
        var s = BearerRegex().Replace(input, "Bearer ***");
        s = BasicRegex().Replace(s, "Basic ***");
        foreach (var key in SensitiveKeys)
        {
            s = Regex.Replace(
                s,
                $@"(""{key}""\s*:\s*"")[^""]*("")",
                "$1***$2",
                RegexOptions.IgnoreCase);
            s = Regex.Replace(
                s,
                $@"({key}=)[^&\s]+",
                "$1***",
                RegexOptions.IgnoreCase);
        }
        return s;
    }

    [GeneratedRegex(@"Bearer\s+\S+", RegexOptions.IgnoreCase)]
    private static partial Regex BearerRegex();

    [GeneratedRegex(@"Basic\s+\S+", RegexOptions.IgnoreCase)]
    private static partial Regex BasicRegex();
}
