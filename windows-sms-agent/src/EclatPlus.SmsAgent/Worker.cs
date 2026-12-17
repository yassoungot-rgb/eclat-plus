using EclatPlus.SmsAgent.Services;

namespace EclatPlus.SmsAgent;

public sealed class Worker : BackgroundService
{
    private readonly SmsWorkerLoop _loop;
    private readonly ILogger<Worker> _logger;

    public Worker(SmsWorkerLoop loop, ILogger<Worker> logger)
    {
        _loop = loop;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        _logger.LogInformation("ECLAT-PLUS Windows SMS Agent service starting");
        await _loop.RunAsync(stoppingToken).ConfigureAwait(false);
    }
}
