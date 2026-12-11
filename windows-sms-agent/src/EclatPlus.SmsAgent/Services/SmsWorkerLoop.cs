using System.Collections.Concurrent;
using EclatPlus.SmsAgent.Configuration;
using EclatPlus.SmsAgent.Models;
using Microsoft.Extensions.Options;

namespace EclatPlus.SmsAgent.Services;

/// <summary>
/// Core poll → reserve → send → report loop with reconnect, dedupe, DLR poll.
/// </summary>
public sealed class SmsWorkerLoop
{
    private readonly EclatPlusApiClient _api;
    private readonly OzekiSmsClient _ozeki;
    private readonly AgentControlService _control;
    private readonly SmsAgentOptions _options;
    private readonly ILogger<SmsWorkerLoop> _logger;
    private readonly ConcurrentDictionary<string, byte> _inFlight = new();
    private readonly ConcurrentQueue<(string OutboxId, string OzekiId, DateTimeOffset Due)> _dlrQueue = new();

    public SmsWorkerLoop(
        EclatPlusApiClient api,
        OzekiSmsClient ozeki,
        AgentControlService control,
        IOptions<SmsAgentOptions> options,
        ILogger<SmsWorkerLoop> logger)
    {
        _api = api;
        _ozeki = ozeki;
        _control = control;
        _options = options.Value;
        _logger = logger;
    }

    public async Task RunAsync(CancellationToken stoppingToken)
    {
        var interval = TimeSpan.FromSeconds(Math.Max(1, _options.SyncIntervalSeconds));
        _logger.LogInformation(
            "ECLAT-PLUS SMS worker started. Base={Base} Interval={Interval}s Ozeki={Ozeki}/{Version}",
            _options.EclatPlusBaseUrl,
            interval.TotalSeconds,
            _options.Ozeki.BaseUrl,
            _options.Ozeki.ApiVersion);

        var consecutiveFailures = 0;

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                if (_control.ConsumeRestartRequest())
                {
                    _logger.LogWarning("Restart requested via control file — re-authenticating");
                    await _api.EnsureAuthenticatedAsync(stoppingToken).ConfigureAwait(false);
                }

                if (_control.IsPaused)
                {
                    _logger.LogDebug("Agent paused — skipping tick");
                }
                else
                {
                    await ProcessTickAsync(stoppingToken).ConfigureAwait(false);
                    await ProcessDlrQueueAsync(stoppingToken).ConfigureAwait(false);
                    consecutiveFailures = 0;
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                consecutiveFailures++;
                var backoff = TimeSpan.FromSeconds(Math.Min(60, Math.Pow(2, Math.Min(5, consecutiveFailures))));
                _logger.LogError(ex, "Worker tick failed (#{Count}); reconnect backoff {Backoff}s", consecutiveFailures, backoff.TotalSeconds);
                try
                {
                    await Task.Delay(backoff, stoppingToken).ConfigureAwait(false);
                }
                catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
                {
                    break;
                }
            }

            try
            {
                await Task.Delay(interval, stoppingToken).ConfigureAwait(false);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
        }

        _logger.LogInformation("ECLAT-PLUS SMS worker stopped");
    }

    private async Task ProcessTickAsync(CancellationToken ct)
    {
        var pending = await _api.GetPendingAsync(ct).ConfigureAwait(false);
        if (pending.Count == 0)
        {
            _logger.LogDebug("No pending SMS");
            return;
        }

        var candidates = pending
            .Where(m => !string.IsNullOrWhiteSpace(m.Id))
            .Where(m => _inFlight.TryAdd(m.Id, 0))
            .ToList();

        if (candidates.Count == 0) return;

        try
        {
            var reserve = await _api.ReserveAsync(candidates.Select(c => c.Id), ct).ConfigureAwait(false);
            foreach (var skipped in reserve.Skipped)
            {
                _inFlight.TryRemove(skipped, out _);
                _logger.LogInformation("Skip already reserved/unavailable {Id}", skipped);
            }

            foreach (var msg in reserve.Reserved)
            {
                await ProcessOneAsync(msg, ct).ConfigureAwait(false);
            }
        }
        finally
        {
            foreach (var c in candidates)
            {
                _inFlight.TryRemove(c.Id, out _);
            }
        }
    }

    private async Task ProcessOneAsync(SmsMessageDto msg, CancellationToken ct)
    {
        var clientRef = string.IsNullOrWhiteSpace(msg.ClientReference) ? msg.Id : msg.ClientReference!;
        _logger.LogInformation("Sending SMS {Id} to {To}", msg.Id, msg.To);

        OzekiSendResult result;
        try
        {
            result = await _ozeki.SendSmsAsync(msg.To, msg.Body, clientRef, ct).ConfigureAwait(false);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Ozeki send exception for {Id}", msg.Id);
            await _api.ReportAsync(new ReportRequest
            {
                Id = msg.Id,
                Success = false,
                Error = ex.Message
            }, ct).ConfigureAwait(false);
            return;
        }

        await _api.ReportAsync(new ReportRequest
        {
            Id = msg.Id,
            Success = result.Success,
            OzekiMessageId = result.MessageId,
            Error = result.Error,
            OzekiResponse = result.Parsed ?? result.RawBody
        }, ct).ConfigureAwait(false);

        if (result.Success)
        {
            _logger.LogInformation("Reported success {Id} ozeki={OzekiId}", msg.Id, result.MessageId ?? "-");
            if (_options.Ozeki.PollDeliveryReceipts && !string.IsNullOrWhiteSpace(result.MessageId))
            {
                var due = DateTimeOffset.UtcNow.AddSeconds(Math.Max(5, _options.Ozeki.DeliveryPollDelaySeconds));
                _dlrQueue.Enqueue((msg.Id, result.MessageId!, due));
            }
        }
        else
        {
            _logger.LogWarning("Reported failure {Id}: {Error}", msg.Id, SecretRedaction.Redact(result.Error));
        }
    }

    private async Task ProcessDlrQueueAsync(CancellationToken ct)
    {
        if (!_options.Ozeki.PollDeliveryReceipts) return;
        var pending = new List<(string OutboxId, string OzekiId, DateTimeOffset Due)>();
        while (_dlrQueue.TryDequeue(out var item))
        {
            pending.Add(item);
        }

        foreach (var item in pending)
        {
            if (item.Due > DateTimeOffset.UtcNow)
            {
                _dlrQueue.Enqueue(item);
                continue;
            }

            try
            {
                var status = await _ozeki.GetStatusAsync(item.OzekiId, ct).ConfigureAwait(false);
                if (!status.Success || string.IsNullOrWhiteSpace(status.Status))
                {
                    // Retry once later if still unknown
                    _dlrQueue.Enqueue((item.OutboxId, item.OzekiId, DateTimeOffset.UtcNow.AddSeconds(30)));
                    continue;
                }

                // Terminal-ish statuses from Ozeki v2 docs
                var terminal = status.Status is "delivered" or "deliveryfailed" or "rejected"
                    or "submitfailed" or "viewed" or "submitted" or "partiallydelivered"
                    or "partiallysubmitted";

                await _api.ReportDlrAsync(new DlrRequest
                {
                    Id = item.OutboxId,
                    OzekiMessageId = item.OzekiId,
                    Status = status.Status!
                }, ct).ConfigureAwait(false);

                _logger.LogInformation("DLR {Id} status={Status}", item.OutboxId, status.Status);

                if (!terminal && status.Status is "queued")
                {
                    _dlrQueue.Enqueue((item.OutboxId, item.OzekiId, DateTimeOffset.UtcNow.AddSeconds(30)));
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "DLR poll failed for {Id}", item.OutboxId);
                _dlrQueue.Enqueue((item.OutboxId, item.OzekiId, DateTimeOffset.UtcNow.AddSeconds(60)));
            }
        }
    }
}
