using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using EclatPlus.SmsAgent.Configuration;
using EclatPlus.SmsAgent.Models;
using Microsoft.Extensions.Options;

namespace EclatPlus.SmsAgent.Services;

public sealed class EclatPlusApiClient
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNameCaseInsensitive = true
    };

    private readonly HttpClient _http;
    private readonly SmsAgentOptions _options;
    private readonly TokenStore _tokens;
    private readonly ILogger<EclatPlusApiClient> _logger;
    private readonly SemaphoreSlim _authLock = new(1, 1);

    public EclatPlusApiClient(
        HttpClient http,
        IOptions<SmsAgentOptions> options,
        TokenStore tokens,
        ILogger<EclatPlusApiClient> logger)
    {
        _http = http;
        _options = options.Value;
        _tokens = tokens;
        _logger = logger;
        _http.BaseAddress = new Uri(NormalizeBase(_options.EclatPlusBaseUrl));
        _http.Timeout = TimeSpan.FromSeconds(60);
    }

    public async Task EnsureAuthenticatedAsync(CancellationToken ct)
    {
        if (!string.IsNullOrWhiteSpace(_tokens.AccessToken) && !_tokens.AccessLikelyExpired)
        {
            return;
        }

        await _authLock.WaitAsync(ct).ConfigureAwait(false);
        try
        {
            if (!string.IsNullOrWhiteSpace(_tokens.AccessToken) && !_tokens.AccessLikelyExpired)
            {
                return;
            }

            if (_tokens.HasRefreshToken)
            {
                try
                {
                    await RefreshAsync(ct).ConfigureAwait(false);
                    return;
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex, "Token refresh failed; falling back to bootstrap");
                }
            }

            await BootstrapAsync(ct).ConfigureAwait(false);
        }
        finally
        {
            _authLock.Release();
        }
    }

    public async Task BootstrapAsync(CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(_options.BootstrapSecret))
        {
            throw new InvalidOperationException("SmsAgent:BootstrapSecret is required for first authentication.");
        }

        using var req = new HttpRequestMessage(HttpMethod.Post, "/api/sms-agent/auth/token");
        req.Content = JsonContent.Create(new
        {
            bootstrapSecret = _options.BootstrapSecret,
            label = "windows-sms-agent"
        });
        using var res = await _http.SendAsync(req, ct).ConfigureAwait(false);
        var body = await res.Content.ReadAsStringAsync(ct).ConfigureAwait(false);
        if (!res.IsSuccessStatusCode)
        {
            throw new HttpRequestException($"Bootstrap auth failed HTTP {(int)res.StatusCode}: {SecretRedaction.Redact(body)}");
        }

        var tokens = JsonSerializer.Deserialize<TokenResponse>(body, JsonOptions)
                     ?? throw new InvalidOperationException("Empty token response");
        _tokens.Update(tokens);
        _logger.LogInformation("Authenticated with ECLAT-PLUS via bootstrap secret");
    }

    public async Task RefreshAsync(CancellationToken ct)
    {
        using var req = new HttpRequestMessage(HttpMethod.Post, "/api/sms-agent/auth/refresh");
        req.Content = JsonContent.Create(new { refreshToken = _tokens.RefreshToken });
        using var res = await _http.SendAsync(req, ct).ConfigureAwait(false);
        var body = await res.Content.ReadAsStringAsync(ct).ConfigureAwait(false);
        if (!res.IsSuccessStatusCode)
        {
            throw new HttpRequestException($"Refresh failed HTTP {(int)res.StatusCode}: {SecretRedaction.Redact(body)}");
        }

        var tokens = JsonSerializer.Deserialize<TokenResponse>(body, JsonOptions)
                     ?? throw new InvalidOperationException("Empty refresh response");
        _tokens.Update(tokens);
        _logger.LogInformation("Refreshed ECLAT-PLUS agent access token");
    }

    public async Task<List<SmsMessageDto>> GetPendingAsync(CancellationToken ct)
    {
        var res = await SendAsync<PendingResponse>(
            HttpMethod.Get,
            $"/api/sms-agent/pending?limit={_options.PendingLimit}",
            null,
            ct).ConfigureAwait(false);
        return res.Messages ?? new List<SmsMessageDto>();
    }

    public Task<ReserveResponse> ReserveAsync(IEnumerable<string> ids, CancellationToken ct)
        => SendAsync<ReserveResponse>(
            HttpMethod.Post,
            "/api/sms-agent/reserve",
            new { ids = ids.ToArray(), ttlMs = _options.ReservationTtlMs },
            ct);

    public Task ReportAsync(ReportRequest report, CancellationToken ct)
        => SendAsync<object>(HttpMethod.Post, "/api/sms-agent/report", report, ct);

    public Task ReportDlrAsync(DlrRequest dlr, CancellationToken ct)
        => SendAsync<object>(HttpMethod.Post, "/api/sms-agent/dlr", dlr, ct);

    public Task<object> HealthAsync(CancellationToken ct)
        => SendAsync<object>(HttpMethod.Get, "/api/sms-agent/health", null, ct);

    private async Task<T> SendAsync<T>(HttpMethod method, string path, object? body, CancellationToken ct)
    {
        await EnsureAuthenticatedAsync(ct).ConfigureAwait(false);

        async Task<HttpResponseMessage> OnceAsync()
        {
            var req = new HttpRequestMessage(method, path);
            req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _tokens.AccessToken);
            if (body is not null)
            {
                req.Content = JsonContent.Create(body);
            }
            return await _http.SendAsync(req, ct).ConfigureAwait(false);
        }

        var res = await OnceAsync().ConfigureAwait(false);
        if (res.StatusCode == System.Net.HttpStatusCode.Unauthorized)
        {
            res.Dispose();
            await _authLock.WaitAsync(ct).ConfigureAwait(false);
            try
            {
                if (_tokens.HasRefreshToken)
                {
                    try { await RefreshAsync(ct).ConfigureAwait(false); }
                    catch { await BootstrapAsync(ct).ConfigureAwait(false); }
                }
                else
                {
                    await BootstrapAsync(ct).ConfigureAwait(false);
                }
            }
            finally
            {
                _authLock.Release();
            }

            res = await OnceAsync().ConfigureAwait(false);
        }

        var text = await res.Content.ReadAsStringAsync(ct).ConfigureAwait(false);
        var statusCode = (int)res.StatusCode;
        res.Dispose();
        if (statusCode < 200 || statusCode >= 300)
        {
            throw new HttpRequestException($"ECLAT-PLUS {method} {path} → HTTP {statusCode}: {SecretRedaction.Redact(text)}");
        }

        if (typeof(T) == typeof(object))
        {
            if (string.IsNullOrWhiteSpace(text)) return default!;
            var obj = JsonSerializer.Deserialize<object>(text, JsonOptions);
            return (T)(obj ?? new object());
        }

        var parsed = JsonSerializer.Deserialize<T>(text, JsonOptions);
        return parsed ?? throw new InvalidOperationException($"Cannot parse response for {path}");
    }

    private static string NormalizeBase(string url)
    {
        var u = (url ?? "").Trim().TrimEnd('/');
        if (string.IsNullOrWhiteSpace(u))
        {
            throw new InvalidOperationException("SmsAgent:EclatPlusBaseUrl is required");
        }
        return u + "/";
    }
}
