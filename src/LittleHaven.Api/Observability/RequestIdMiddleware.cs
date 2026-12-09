using System.Diagnostics;
using System.Text.RegularExpressions;

namespace LittleHaven.Api.Observability;

/// <summary>
/// Assigns every request a requestId (honours a well-formed incoming X-Request-ID), echoes it in the response,
/// tags the current trace span with it, and opens a logging scope so every log line carries it.
/// </summary>
public sealed partial class RequestIdMiddleware(RequestDelegate next, ILogger<RequestIdMiddleware> logger)
{
    public const string Header = "X-Request-ID";

    [GeneratedRegex("^[A-Za-z0-9_.:-]{8,64}$")]
    private static partial Regex Valid();

    public async Task InvokeAsync(HttpContext context)
    {
        var incoming = context.Request.Headers[Header].ToString();
        var requestId = Valid().IsMatch(incoming) ? incoming : "req-" + Guid.NewGuid().ToString("N")[..16];
        context.TraceIdentifier = requestId;
        Activity.Current?.SetTag("request.id", requestId);
        context.Response.OnStarting(() =>
        {
            context.Response.Headers[Header] = requestId;
            if (Activity.Current is { } a) context.Response.Headers["X-Trace-ID"] = a.TraceId.ToString();
            return Task.CompletedTask;
        });

        var started = Stopwatch.GetTimestamp();
        using var scope = logger.BeginScope(new Dictionary<string, object?>
        {
            ["request_id"] = requestId,
            ["trace_id"] = Activity.Current?.TraceId.ToString(),
        });
        var status = 500;
        try
        {
            await next(context);
            status = context.Response.StatusCode;
        }
        finally
        {
            if (context.Request.Path.StartsWithSegments("/api") || status >= 400)
                logger.LogInformation(
                    "HTTP {method} {path} -> {http_status} in {duration_ms:0.0}ms request_id={request_id}",
                    context.Request.Method, context.Request.Path.Value, status,
                    Stopwatch.GetElapsedTime(started).TotalMilliseconds, requestId);
        }
    }
}
