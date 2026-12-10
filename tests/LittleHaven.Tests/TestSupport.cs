using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;

namespace LittleHaven.Tests;

/// <summary>Deterministic clock so crop timers can be tested without waiting.</summary>
public sealed class ManualClock : TimeProvider
{
    private DateTimeOffset now = new(2026, 12, 8, 9, 0, 0, TimeSpan.Zero);
    public override DateTimeOffset GetUtcNow() => now;
    public void Advance(TimeSpan by) => now += by;
    public void AdvanceSeconds(double s) => now += TimeSpan.FromSeconds(s);
}

/// <summary>Hosts the real API in memory against a temp storage directory.</summary>
public sealed class GameHost : WebApplicationFactory<Program>
{
    public string DataDir { get; }
    public ManualClock Clock { get; }

    public GameHost(string? dataDir = null, ManualClock? clock = null)
    {
        DataDir = dataDir ?? Path.Combine(Path.GetTempPath(), "littlehaven-tests", Guid.NewGuid().ToString("N"));
        Clock = clock ?? new ManualClock();
    }

    public string DatabasePath => Path.Combine(DataDir, LittleHaven.Api.Storage.SqliteSessionStore.DatabaseFileName);

    /// <summary>Direct connection to the host's SQLite store, for tests that tamper with stored rows.</summary>
    public Microsoft.Data.Sqlite.SqliteConnection OpenDatabase()
    {
        var connection = new Microsoft.Data.Sqlite.SqliteConnection($"Data Source={DatabasePath}");
        connection.Open();
        return connection;
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseSetting("Storage:DataDirectory", DataDir);
        builder.UseSetting("Hints:TimeoutMs", "200");
        builder.ConfigureTestServices(s => s.AddSingleton<TimeProvider>(Clock));
    }
}

public sealed record ApiResult(HttpStatusCode Status, JsonNode? Body, HttpResponseMessage Response)
{
    public string? ErrorCode => Body?["error"]?["code"]?.GetValue<string>();
    public string? ErrorRequestId => Body?["error"]?["requestId"]?.GetValue<string>();
    public JsonNode State => Body!["state"]!;
}

/// <summary>A scripted player that walks along walkable corridors and issues actions.</summary>
public sealed class Player
{
    private readonly HttpClient http;
    private int seq;
    public string Id { get; }
    public (double X, double Y) Pos { get; private set; } = (14, 234);
    private string at = "spawn";

    // Waypoints from the hub (200,232) on the main street to each location.
    private static readonly Dictionary<string, (double, double)[]> Routes = new()
    {
        ["hub"] = [],
        ["spawn"] = [(14, 234)],
        ["heartwood"] = [(250, 232), (250, 316), (320, 316)],
        ["house"] = [(88, 226)],
        ["shop"] = [(440, 232), (536, 222)],
        ["plot-1"] = [(232, 232), (232, 190), (272, 180)],
        ["plot-2"] = [(232, 232), (232, 190), (320, 180)],
        ["plot-3"] = [(232, 232), (232, 190), (368, 180)],
        ["plot-4"] = [(232, 232), (232, 212), (272, 210)],
        ["tree-1"] = [(200, 126), (48, 126), (48, 60)],
        ["tree-2"] = [(200, 126), (96, 126), (96, 50)],
        ["tree-3"] = [(200, 126), (144, 126), (144, 62)],
        ["tree-4"] = [(200, 126), (72, 126), (72, 102)],
        ["tree-5"] = [(200, 126), (124, 126), (124, 106)],
        ["stone-1"] = [(200, 126), (264, 126), (264, 68)],
        ["stone-2"] = [(200, 126), (320, 126), (320, 56)],
        ["stone-3"] = [(200, 126), (376, 126), (376, 74)],
        ["flower-1"] = [(200, 126), (464, 126), (464, 52)],
        ["flower-2"] = [(200, 126), (512, 126), (512, 52)],
        ["flower-3"] = [(200, 126), (560, 126), (560, 52)],
        ["flower-4"] = [(200, 126), (464, 126), (464, 94)],
        ["flower-5"] = [(200, 126), (512, 126), (512, 94)],
        ["flower-6"] = [(200, 126), (560, 126), (560, 94)],
        ["bakery"] = [(200, 332), (200, 424), (92, 420)],
        ["museum"] = [(200, 332), (200, 424), (320, 420)],
        ["flower_shop"] = [(200, 332), (200, 424), (540, 420)],
        ["dairy"] = [(200, 232), (200, 305), (164, 305)], // the front (south) of the milk stall
        ["cat"] = [(200, 332), (200, 424), (172, 424)],
    };

    public Player(HttpClient http, string id) { this.http = http; Id = id; }

    /// <param name="visitHeartwood">Touch the Heartwood (the only thing allowed before it) and walk back to spawn.</param>
    public static async Task<Player> NewAsync(HttpClient http, bool skipIntro = true, bool visitHeartwood = true)
    {
        var res = await http.PostAsync("/api/sessions", null);
        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        var body = JsonNode.Parse(await res.Content.ReadAsStringAsync())!;
        var p = new Player(http, body["sessionId"]!.GetValue<string>());
        if (skipIntro) (await p.Act(new { type = "INTRO_COMPLETE" })).Ok();
        if (skipIntro && visitHeartwood)
        {
            (await p.At("heartwood", new { type = "TALK", targetId = "heartwood" })).Ok();
            await p.Go("spawn");
        }
        return p;
    }

    public string NextId() => $"t-{Id[..6]}-{++seq}";

    public async Task<ApiResult> Act(object body, string? actionId = null)
    {
        var node = JsonSerializer.SerializeToNode(body)!.AsObject();
        node["actionId"] ??= actionId ?? NextId();
        return await Send(node);
    }

    public async Task<ApiResult> Send(JsonNode node)
    {
        var res = await http.PostAsync($"/api/sessions/{Id}/actions",
            new StringContent(node.ToJsonString(), System.Text.Encoding.UTF8, "application/json"));
        return await Read(res);
    }

    public async Task<ApiResult> SendRaw(string raw)
    {
        var res = await http.PostAsync($"/api/sessions/{Id}/actions", new StringContent(raw, System.Text.Encoding.UTF8, "application/json"));
        return await Read(res);
    }

    public static async Task<ApiResult> Read(HttpResponseMessage res)
    {
        var text = await res.Content.ReadAsStringAsync();
        JsonNode? node;
        try { node = string.IsNullOrWhiteSpace(text) ? null : JsonNode.Parse(text); }
        catch (System.Text.Json.JsonException) { node = new JsonObject { ["raw"] = text.Length > 1500 ? text[..1500] : text }; }
        return new ApiResult(res.StatusCode, node, res);
    }

    public async Task<JsonNode> Get()
    {
        var res = await http.GetAsync($"/api/sessions/{Id}");
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        return JsonNode.Parse(await res.Content.ReadAsStringAsync())!;
    }

    /// <summary>Stored state minus the fields that legitimately change on every read.</summary>
    public async Task<string> Snapshot()
    {
        var s = (await Get()).AsObject();
        s.Remove("serverTime");
        foreach (var key in new[] { "plots", "trees", "flowers" })
            foreach (var p in s[key]!.AsArray()) p!.AsObject().Remove("remainingSeconds");
        return s.ToJsonString();
    }

    public async Task MoveTo(double x, double y)
    {
        var (cx, cy) = Pos;
        var d = Math.Sqrt((x - cx) * (x - cx) + (y - cy) * (y - cy));
        var steps = Math.Max(1, (int)Math.Ceiling(d / 36));
        for (var i = 1; i <= steps; i++)
        {
            var nx = cx + (x - cx) * i / steps; var ny = cy + (y - cy) * i / steps;
            var r = await Act(new { type = "MOVE", x = nx, y = ny });
            Assert.True(r.Status == HttpStatusCode.OK, $"Move to ({nx:0},{ny:0}) failed: {r.Body}");
        }
        Pos = (x, y);
    }

    public async Task Go(string location)
    {
        if (location == at) return;
        if (at != "hub")
            foreach (var wp in Routes[at].Reverse().Skip(1)) await MoveTo(wp.Item1, wp.Item2);
        await MoveTo(200, 232);
        foreach (var wp in Routes[location]) await MoveTo(wp.Item1, wp.Item2);
        at = location;
    }

    public async Task<ApiResult> At(string location, object action)
    {
        await Go(location);
        return await Act(action);
    }
}

public static class ResultExtensions
{
    public static ApiResult Ok(this ApiResult r)
    {
        Assert.True(r.Status == HttpStatusCode.OK, $"Expected 200 but got {(int)r.Status}: {r.Body}");
        return r;
    }

    public static ApiResult Rejected(this ApiResult r, HttpStatusCode status, string code)
    {
        Assert.True(r.Status == status && r.ErrorCode == code, $"Expected {(int)status} {code} but got {(int)r.Status}: {r.Body}");
        Assert.False(string.IsNullOrEmpty(r.ErrorRequestId));
        Assert.Equal(r.ErrorRequestId, r.Response.Headers.GetValues("X-Request-ID").Single());
        return r;
    }

    public static int Int(this JsonNode n, string path)
    {
        JsonNode? cur = n;
        foreach (var part in path.Split('.')) cur = cur?[part];
        return cur!.GetValue<int>();
    }

    public static string? Str(this JsonNode n, string path)
    {
        JsonNode? cur = n;
        foreach (var part in path.Split('.')) cur = cur?[part];
        return cur?.GetValue<string>();
    }

    public static bool Bool(this JsonNode n, string path)
    {
        JsonNode? cur = n;
        foreach (var part in path.Split('.')) cur = cur?[part];
        return cur!.GetValue<bool>();
    }
}
