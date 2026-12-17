using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Xml.Linq;
using EclatPlus.SmsAgent.Configuration;
using EclatPlus.SmsAgent.Models;
using Microsoft.Extensions.Options;

namespace EclatPlus.SmsAgent.Services;

/// <summary>
/// Ozeki HTTP client.
/// Primary: REST API v2 POST /api/v2/messages (official current docs).
/// Optional: legacy /api?action=sendmessage (older gateways).
/// </summary>
public sealed class OzekiSmsClient
{
    private readonly HttpClient _http;
    private readonly SmsAgentOptions _options;
    private readonly ILogger<OzekiSmsClient> _logger;

    public OzekiSmsClient(HttpClient http, IOptions<SmsAgentOptions> options, ILogger<OzekiSmsClient> logger)
    {
        _http = http;
        _options = options.Value;
        _logger = logger;
        _http.Timeout = TimeSpan.FromSeconds(45);
    }

    public async Task<OzekiSendResult> SendSmsAsync(string to, string body, string? clientReference, CancellationToken ct)
    {
        var version = (_options.Ozeki.ApiVersion ?? "v2").Trim().ToLowerInvariant();
        return version switch
        {
            "legacy" or "v1" or "http" => await SendLegacyAsync(to, body, ct).ConfigureAwait(false),
            _ => await SendRestV2Async(to, body, clientReference, ct).ConfigureAwait(false)
        };
    }

    public async Task<OzekiStatusResult> GetStatusAsync(string messageId, CancellationToken ct)
    {
        var version = (_options.Ozeki.ApiVersion ?? "v2").Trim().ToLowerInvariant();
        if (version is "legacy" or "v1" or "http")
        {
            return new OzekiStatusResult { Success = false, Error = "DLR poll not supported in legacy mode" };
        }

        var url = $"{_options.Ozeki.BaseUrl.TrimEnd('/')}/api/v2/messages/{Uri.EscapeDataString(messageId)}?view=status_only";
        using var req = new HttpRequestMessage(HttpMethod.Get, url);
        ApplyAuth(req);
        using var res = await _http.SendAsync(req, ct).ConfigureAwait(false);
        var text = await res.Content.ReadAsStringAsync(ct).ConfigureAwait(false);
        if (!res.IsSuccessStatusCode)
        {
            return new OzekiStatusResult
            {
                Success = false,
                MessageId = messageId,
                Error = $"HTTP {(int)res.StatusCode}: {SecretRedaction.Redact(text)}"
            };
        }

        using var doc = JsonDocument.Parse(text);
        var root = doc.RootElement;
        return new OzekiStatusResult
        {
            Success = true,
            MessageId = root.TryGetProperty("messageId", out var mid) ? mid.GetString() : messageId,
            Status = root.TryGetProperty("status", out var st) ? st.GetString() : null,
            StatusDescription = root.TryGetProperty("statusDescription", out var sd) ? sd.GetString() : null
        };
    }

    private async Task<OzekiSendResult> SendRestV2Async(string to, string body, string? clientReference, CancellationToken ct)
    {
        var e164 = PhoneNormalizer.ToE164(to);
        var url = $"{_options.Ozeki.BaseUrl.TrimEnd('/')}/api/v2/messages";
        var payload = new Dictionary<string, object?>
        {
            ["to"] = e164,
            ["type"] = "text",
            ["content"] = body
        };
        if (!string.IsNullOrWhiteSpace(_options.Ozeki.From))
        {
            payload["from"] = _options.Ozeki.From;
        }
        if (!string.IsNullOrWhiteSpace(clientReference))
        {
            payload["clientReference"] = clientReference;
        }

        using var req = new HttpRequestMessage(HttpMethod.Post, url);
        ApplyAuth(req);
        req.Content = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json");

        _logger.LogInformation("Ozeki v2 send to {To} ref={Ref}", e164, clientReference ?? "-");
        using var res = await _http.SendAsync(req, ct).ConfigureAwait(false);
        var text = await res.Content.ReadAsStringAsync(ct).ConfigureAwait(false);
        var code = (int)res.StatusCode;

        if (code is < 200 or >= 300)
        {
            return new OzekiSendResult
            {
                Success = false,
                HttpStatus = code,
                RawBody = text,
                Error = $"Ozeki v2 HTTP {code}: {SecretRedaction.Redact(text)}"
            };
        }

        try
        {
            using var doc = JsonDocument.Parse(string.IsNullOrWhiteSpace(text) ? "{}" : text);
            var root = doc.RootElement;
            var messageId = root.TryGetProperty("messageId", out var mid) ? mid.GetString() : null;
            var status = root.TryGetProperty("status", out var st) ? st.GetString() : null;
            var statusDescription = root.TryGetProperty("statusDescription", out var sd) ? sd.GetString() : null;
            object? parsed = JsonSerializer.Deserialize<object>(text);
            return new OzekiSendResult
            {
                Success = true,
                HttpStatus = code,
                MessageId = messageId,
                Status = status,
                StatusDescription = statusDescription,
                RawBody = text,
                Parsed = parsed
            };
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Ozeki v2 accepted but JSON parse failed");
            return new OzekiSendResult
            {
                Success = true,
                HttpStatus = code,
                RawBody = text,
                Parsed = text
            };
        }
    }

    private async Task<OzekiSendResult> SendLegacyAsync(string to, string body, CancellationToken ct)
    {
        var o = _options.Ozeki;
        var url =
            $"{o.BaseUrl.TrimEnd('/')}/api?action=sendmessage" +
            $"&username={Uri.EscapeDataString(o.Username)}" +
            $"&password={Uri.EscapeDataString(o.Password)}" +
            $"&recipient={Uri.EscapeDataString(to)}" +
            "&messagetype=SMS%3ATEXT" +
            $"&messagedata={Uri.EscapeDataString(body)}";

        _logger.LogInformation("Ozeki legacy send to {To}", to);
        using var req = new HttpRequestMessage(HttpMethod.Get, url);
        using var res = await _http.SendAsync(req, ct).ConfigureAwait(false);
        var text = await res.Content.ReadAsStringAsync(ct).ConfigureAwait(false);
        var code = (int)res.StatusCode;
        if (!res.IsSuccessStatusCode)
        {
            return new OzekiSendResult
            {
                Success = false,
                HttpStatus = code,
                RawBody = text,
                Error = $"Ozeki legacy HTTP {code}"
            };
        }

        try
        {
            var xml = XDocument.Parse(text);
            var report = xml.Descendants("acceptreport").FirstOrDefault();
            var statusCode = report?.Element("statuscode")?.Value;
            var statusMessage = report?.Element("statusmessage")?.Value;
            var messageId = report?.Element("messageid")?.Value;
            var ok = statusCode == "0";
            return new OzekiSendResult
            {
                Success = ok,
                HttpStatus = code,
                MessageId = messageId,
                Status = statusCode,
                StatusDescription = statusMessage,
                RawBody = text,
                Error = ok ? null : statusMessage,
                Parsed = new
                {
                    statuscode = statusCode,
                    statusmessage = statusMessage,
                    messageid = messageId
                }
            };
        }
        catch (Exception ex)
        {
            return new OzekiSendResult
            {
                Success = false,
                HttpStatus = code,
                RawBody = text,
                Error = "Legacy XML parse failed: " + ex.Message
            };
        }
    }

    private void ApplyAuth(HttpRequestMessage req)
    {
        var o = _options.Ozeki;
        if (!string.IsNullOrWhiteSpace(o.ApiKey))
        {
            req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", o.ApiKey);
            return;
        }

        if (!string.IsNullOrWhiteSpace(o.Username))
        {
            var raw = Convert.ToBase64String(Encoding.UTF8.GetBytes($"{o.Username}:{o.Password}"));
            req.Headers.Authorization = new AuthenticationHeaderValue("Basic", raw);
        }
    }
}
