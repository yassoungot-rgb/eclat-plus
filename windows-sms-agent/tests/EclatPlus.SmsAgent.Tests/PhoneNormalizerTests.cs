using EclatPlus.SmsAgent.Services;

namespace EclatPlus.SmsAgent.Tests;

public class PhoneNormalizerTests
{
    [Theory]
    [InlineData("+2250708091011", "+2250708091011")]
    [InlineData("0708091011", "+2250708091011")]
    [InlineData("2250708091011", "+2250708091011")]
    [InlineData("002250708091011", "+2250708091011")]
    public void ToE164_NormalizesCiNumbers(string input, string expected)
    {
        Assert.Equal(expected, PhoneNormalizer.ToE164(input));
    }
}
