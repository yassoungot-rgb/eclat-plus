using System.Text.Json.Serialization;

namespace EclatPlus.SmsAgent.Models;

public sealed class TokenResponse
{
    [JsonPropertyName("accessToken")]
    public string AccessToken { get; set; } = "";

    [JsonPropertyName("refreshToken")]
    public string RefreshToken { get; set; } = "";

    [JsonPropertyName("expiresAt")]
    public string? ExpiresAt { get; set; }

    [JsonPropertyName("refreshExpiresAt")]
    public string? RefreshExpiresAt { get; set; }

    [JsonPropertyName("sessionId")]
    public string? SessionId { get; set; }
}

public sealed class PendingResponse
{
    [JsonPropertyName("messages")]
    public List<SmsMessageDto> Messages { get; set; } = new();
}

public sealed class SmsMessageDto
{
    [JsonPropertyName("id")]
    public string Id { get; set; } = "";

    [JsonPropertyName("to")]
    public string To { get; set; } = "";

    [JsonPropertyName("body")]
    public string Body { get; set; } = "";

    [JsonPropertyName("status")]
    public string? Status { get; set; }

    [JsonPropertyName("attempts")]
    public int Attempts { get; set; }

    [JsonPropertyName("maxAttempts")]
    public int MaxAttempts { get; set; }

    [JsonPropertyName("clientReference")]
    public string? ClientReference { get; set; }
}

public sealed class ReserveResponse
{
    [JsonPropertyName("reserved")]
    public List<SmsMessageDto> Reserved { get; set; } = new();

    [JsonPropertyName("skipped")]
    public List<string> Skipped { get; set; } = new();

    [JsonPropertyName("reservationExpiresAt")]
    public string? ReservationExpiresAt { get; set; }
}

public sealed class ReportRequest
{
    [JsonPropertyName("id")]
    public string Id { get; set; } = "";

    [JsonPropertyName("success")]
    public bool Success { get; set; }

    [JsonPropertyName("ozekiMessageId")]
    public string? OzekiMessageId { get; set; }

    [JsonPropertyName("error")]
    public string? Error { get; set; }

    [JsonPropertyName("ozekiResponse")]
    public object? OzekiResponse { get; set; }
}

public sealed class DlrRequest
{
    [JsonPropertyName("id")]
    public string? Id { get; set; }

    [JsonPropertyName("ozekiMessageId")]
    public string? OzekiMessageId { get; set; }

    [JsonPropertyName("status")]
    public string Status { get; set; } = "";
}

public sealed class OzekiSendResult
{
    public bool Success { get; init; }
    public string? MessageId { get; init; }
    public string? Status { get; init; }
    public string? StatusDescription { get; init; }
    public string? RawBody { get; init; }
    public int HttpStatus { get; init; }
    public string? Error { get; init; }
    public object? Parsed { get; init; }
}

public sealed class OzekiStatusResult
{
    public bool Success { get; init; }
    public string? MessageId { get; init; }
    public string? Status { get; init; }
    public string? StatusDescription { get; init; }
    public string? Error { get; init; }
}

public sealed class TokenCacheFile
{
    public string AccessToken { get; set; } = "";
    public string RefreshToken { get; set; } = "";
    public string? ExpiresAt { get; set; }
}
