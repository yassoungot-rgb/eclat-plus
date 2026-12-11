using EclatPlus.SmsAgent;
using EclatPlus.SmsAgent.Configuration;
using EclatPlus.SmsAgent.Services;
using Microsoft.Extensions.Logging.Console;

var builder = Host.CreateApplicationBuilder(args);

builder.Services.AddWindowsService(options =>
{
    options.ServiceName = "EclatPlusSmsAgent";
});

builder.Logging.ClearProviders();
builder.Logging.AddSimpleConsole(o =>
{
    o.SingleLine = true;
    o.TimestampFormat = "HH:mm:ss ";
    o.ColorBehavior = LoggerColorBehavior.Disabled;
});

builder.Services
    .AddOptions<SmsAgentOptions>()
    .Bind(builder.Configuration.GetSection(SmsAgentOptions.SectionName))
    .Validate(o => !string.IsNullOrWhiteSpace(o.EclatPlusBaseUrl), "SmsAgent:EclatPlusBaseUrl required")
    .ValidateOnStart();

builder.Services.AddSingleton<TokenStore>();
builder.Services.AddSingleton<AgentControlService>();
builder.Services.AddSingleton<SmsWorkerLoop>();
builder.Services.AddHttpClient<EclatPlusApiClient>();
builder.Services.AddHttpClient<OzekiSmsClient>();
builder.Services.AddHostedService<Worker>();

var host = builder.Build();
host.Run();
