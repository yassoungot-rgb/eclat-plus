namespace EclatPlus.SmsAgent.Configuration;

public sealed class SmsAgentOptions
{
    public const string SectionName = "SmsAgent";

    /// <summary>Base URL of ECLAT-PLUS (e.g. https://eclat-plus.apps.grok.bot).</summary>
    public string EclatPlusBaseUrl { get; set; } = "https://eclat-plus.apps.grok.bot";

    /// <summary>Bootstrap secret matching server SMS_AGENT_BOOTSTRAP_SECRET (never logged).</summary>
    public string BootstrapSecret { get; set; } = "";

    /// <summary>Optional persisted access token; refreshed automatically.</summary>
    public string AccessToken { get; set; } = "";

    /// <summary>Optional persisted refresh token.</summary>
    public string RefreshToken { get; set; } = "";

    /// <summary>Poll interval in seconds (default 5).</summary>
    public int SyncIntervalSeconds { get; set; } = 5;

    /// <summary>Max messages fetched per poll.</summary>
    public int PendingLimit { get; set; } = 20;

    /// <summary>Reservation TTL requested from ECLAT-PLUS (ms).</summary>
    public int ReservationTtlMs { get; set; } = 120_000;

    /// <summary>Path to optional local control file (pause/resume).</summary>
    public string ControlFilePath { get; set; } = "sms-agent.control";

    /// <summary>Path for token cache (access/refresh) — secrets never written to logs.</summary>
    public string TokenCachePath { get; set; } = "sms-agent.tokens.json";

    public OzekiOptions Ozeki { get; set; } = new();
}

public sealed class OzekiOptions
{
    /// <summary>v2 (default REST) or legacy (query-string HTTP API).</summary>
    public string ApiVersion { get; set; } = "v2";

    public string Host { get; set; } = "127.0.0.1";

    /// <summary>Default 9509 for REST v2; legacy often 9501.</summary>
    public int Port { get; set; } = 9509;

    public bool UseHttps { get; set; }

    /// <summary>Bearer API key for REST v2 (preferred).</summary>
    public string ApiKey { get; set; } = "";

    /// <summary>Basic / legacy username.</summary>
    public string Username { get; set; } = "";

    /// <summary>Basic / legacy password (never logged).</summary>
    public string Password { get; set; } = "";

    /// <summary>Optional sender (from) for REST v2.</summary>
    public string? From { get; set; }

    /// <summary>Poll Ozeki for DLR after send (REST v2 only).</summary>
    public bool PollDeliveryReceipts { get; set; } = true;

    public int DeliveryPollDelaySeconds { get; set; } = 15;

    public string BaseUrl
    {
        get
        {
            var scheme = UseHttps ? "https" : "http";
            return $"{scheme}://{Host}:{Port}";
        }
    }
}
