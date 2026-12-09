using LittleHaven.Api;
using LittleHaven.Api.Api;
using LittleHaven.Api.Game;
using LittleHaven.Api.Hints;
using LittleHaven.Api.Observability;
using LittleHaven.Api.Storage;
using OpenTelemetry.Logs;
using OpenTelemetry.Resources;
using OpenTelemetry.Trace;

var builder = WebApplication.CreateBuilder(args);

builder.Logging.ClearProviders();
builder.Logging.AddJsonConsole(o =>
{
    o.IncludeScopes = true;
    o.UseUtcTimestamp = true;
    o.TimestampFormat = "yyyy-MM-ddTHH:mm:ss.fffZ ";
});

builder.Services.Configure<GameConfig>(builder.Configuration.GetSection("Game"));
builder.Services.Configure<HintOptions>(builder.Configuration.GetSection("Hints"));
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddSingleton<ISessionStore>(sp =>
{
    var dir = builder.Configuration["Storage:DataDirectory"];
    if (string.IsNullOrWhiteSpace(dir)) dir = Path.Combine(builder.Environment.ContentRootPath, "App_Data", "sessions");
    return new JsonFileSessionStore(dir, sp.GetRequiredService<ILogger<JsonFileSessionStore>>());
});
builder.Services.AddSingleton<GameEngine>();
builder.Services.AddSingleton<GameService>();
builder.Services.AddSingleton<IHintProvider, SimulatedHintProvider>();
builder.Services.AddSingleton<HintService>();

// Traces/logs are exported over OTLP only when a collector endpoint is configured (e.g. the supplied collector).
var otlp = builder.Configuration["OTEL_EXPORTER_OTLP_ENDPOINT"];
var otel = builder.Services.AddOpenTelemetry()
    .ConfigureResource(r => r.AddService(Telemetry.ServiceName))
    .WithTracing(t =>
    {
        t.AddSource(Telemetry.Source.Name).AddAspNetCoreInstrumentation();
        if (!string.IsNullOrWhiteSpace(otlp)) t.AddOtlpExporter();
    });
if (!string.IsNullOrWhiteSpace(otlp))
    builder.Logging.AddOpenTelemetry(o => { o.IncludeScopes = true; o.AddOtlpExporter(); });

var app = builder.Build();

app.UseMiddleware<RequestIdMiddleware>();
app.UseDefaultFiles();
app.UseStaticFiles(new StaticFileOptions
{
    OnPrepareResponse = c => c.Context.Response.Headers.CacheControl = "no-cache",
});
app.MapGameEndpoints();

app.Run();

public partial class Program;
