using System.Text.RegularExpressions;

namespace EclatPlus.SmsAgent.Services;

public static partial class PhoneNormalizer
{
    /// <summary>
    /// Normalize CI / local numbers toward E.164 for Ozeki REST v2.
    /// Leaves already-international numbers intact.
    /// </summary>
    public static string ToE164(string raw, string defaultCountryCode = "225")
    {
        var trimmed = (raw ?? "").Trim();
        if (string.IsNullOrEmpty(trimmed)) return trimmed;

        if (trimmed.StartsWith('+'))
        {
            var digits = DigitsOnly(trimmed[1..]);
            return "+" + digits;
        }

        var all = DigitsOnly(trimmed);
        if (all.StartsWith("00") && all.Length > 4)
        {
            return "+" + all[2..];
        }

        if (all.StartsWith(defaultCountryCode) && all.Length >= defaultCountryCode.Length + 8)
        {
            return "+" + all;
        }

        // Local Orange CI style 07/05/01… → +225…
        if (all.Length is >= 8 and <= 10)
        {
            return "+" + defaultCountryCode + all;
        }

        return trimmed.StartsWith('+') ? trimmed : "+" + all;
    }

    private static string DigitsOnly(string s) => NonDigitRegex().Replace(s, "");

    [GeneratedRegex(@"\D")]
    private static partial Regex NonDigitRegex();
}
