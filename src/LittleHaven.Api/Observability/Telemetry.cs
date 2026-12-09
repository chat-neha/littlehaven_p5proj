using System.Diagnostics;

namespace LittleHaven.Api.Observability;

public static class Telemetry
{
    public const string ServiceName = "little-haven";
    public static readonly ActivitySource Source = new("LittleHaven.Api");
}
