using System.Text.Json;
using EclatPlus.SmsAgent.Configuration;
using EclatPlus.SmsAgent.Models;
using Microsoft.Extensions.Options;

namespace EclatPlus.SmsAgent.Services;

public sealed class TokenStore
{
    private readonly SmsAgentOptions _options;
    private readonly ILogger<TokenStore> _logger;
    private readonly object _gate = new();
    private string _accessToken;
    private string _refreshToken;
    private string? _expiresAt;

    public TokenStore(IOptions<SmsAgentOptions> options, ILogger<TokenStore> logger)
    {
        _options = options.Value;
        _logger = logger;
        _accessToken = _options.AccessToken ?? "";
        _refreshToken = _options.RefreshToken ?? "";
        LoadFromDisk();
    }

    public string AccessToken
    {
        get { lock (_gate) return _accessToken; }
    }

    public string RefreshToken
    {
        get { lock (_gate) return _refreshToken; }
    }

    public bool HasRefreshToken
    {
        get { lock (_gate) return !string.IsNullOrWhiteSpace(_refreshToken); }
    }

    public bool AccessLikelyExpired
    {
        get
        {
            lock (_gate)
            {
                if (string.IsNullOrWhiteSpace(_expiresAt)) return false;
                if (!DateTimeOffset.TryParse(_expiresAt, out var exp)) return false;
                return exp <= DateTimeOffset.UtcNow.AddMinutes(2);
            }
        }
    }

    public void Update(TokenResponse tokens)
    {
        lock (_gate)
        {
            _accessToken = tokens.AccessToken ?? "";
            _refreshToken = tokens.RefreshToken ?? "";
            _expiresAt = tokens.ExpiresAt;
            PersistLocked();
        }
        _logger.LogInformation("Agent tokens updated (session {SessionId})", tokens.SessionId ?? "?");
    }

    private void LoadFromDisk()
    {
        try
        {
            var path = _options.TokenCachePath;
            if (string.IsNullOrWhiteSpace(path) || !File.Exists(path)) return;
            var json = File.ReadAllText(path);
            var data = JsonSerializer.Deserialize<TokenCacheFile>(json);
            if (data is null) return;
            if (!string.IsNullOrWhiteSpace(data.AccessToken)) _accessToken = data.AccessToken;
            if (!string.IsNullOrWhiteSpace(data.RefreshToken)) _refreshToken = data.RefreshToken;
            _expiresAt = data.ExpiresAt;
            _logger.LogInformation("Loaded token cache from disk");
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Token cache load failed");
        }
    }

    private void PersistLocked()
    {
        try
        {
            var path = _options.TokenCachePath;
            if (string.IsNullOrWhiteSpace(path)) return;
            var json = JsonSerializer.Serialize(new TokenCacheFile
            {
                AccessToken = _accessToken,
                RefreshToken = _refreshToken,
                ExpiresAt = _expiresAt
            });
            File.WriteAllText(path, json);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Token cache persist failed");
        }
    }
}
