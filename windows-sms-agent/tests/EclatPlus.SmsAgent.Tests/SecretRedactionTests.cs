using EclatPlus.SmsAgent.Services;

namespace EclatPlus.SmsAgent.Tests;

public class SecretRedactionTests
{
    [Fact]
    public void RedactsBearerAndPassword()
    {
        var raw = """Authorization: Bearer abcdef012345 {"password":"secret123"} password=plain""";
        var redacted = SecretRedaction.Redact(raw);
        Assert.DoesNotContain("abcdef012345", redacted);
        Assert.DoesNotContain("secret123", redacted);
        Assert.DoesNotContain("plain", redacted);
        Assert.Contains("***", redacted);
    }
}
