using EclatPlus.SmsAgent.Configuration;
using Microsoft.Extensions.Options;

namespace EclatPlus.SmsAgent.Services;

/// <summary>
/// Local pause/resume via control file.
/// Commands: pause | resume | restart (restart clears pause).
/// </summary>
public sealed class AgentControlService
{
    private readonly SmsAgentOptions _options;
    private readonly ILogger<AgentControlService> _logger;
    private readonly object _gate = new();
    private bool _paused;
    private bool _restartRequested;

    public AgentControlService(IOptions<SmsAgentOptions> options, ILogger<AgentControlService> logger)
    {
        _options = options.Value;
        _logger = logger;
    }

    public bool IsPaused
    {
        get
        {
            RefreshFromFile();
            lock (_gate) return _paused;
        }
    }

    public bool ConsumeRestartRequest()
    {
        RefreshFromFile();
        lock (_gate)
        {
            if (!_restartRequested) return false;
            _restartRequested = false;
            WriteControl("resume");
            return true;
        }
    }

    public void Pause()
    {
        lock (_gate)
        {
            _paused = true;
            WriteControl("pause");
            _logger.LogWarning("Agent paused");
        }
    }

    public void Resume()
    {
        lock (_gate)
        {
            _paused = false;
            WriteControl("resume");
            _logger.LogInformation("Agent resumed");
        }
    }

    private void RefreshFromFile()
    {
        try
        {
            var path = _options.ControlFilePath;
            if (string.IsNullOrWhiteSpace(path) || !File.Exists(path)) return;
            var cmd = File.ReadAllText(path).Trim().ToLowerInvariant();
            lock (_gate)
            {
                if (cmd is "pause" or "paused") _paused = true;
                else if (cmd is "resume" or "run" or "running") _paused = false;
                else if (cmd is "restart")
                {
                    _paused = false;
                    _restartRequested = true;
                }
            }
        }
        catch (Exception ex)
        {
            _logger.LogDebug(ex, "Control file read skipped");
        }
    }

    private void WriteControl(string command)
    {
        try
        {
            var path = _options.ControlFilePath;
            if (string.IsNullOrWhiteSpace(path)) return;
            File.WriteAllText(path, command + Environment.NewLine);
        }
        catch (Exception ex)
        {
            _logger.LogDebug(ex, "Control file write skipped");
        }
    }
}
