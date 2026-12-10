using System.Net;
using System.Text.Json.Nodes;
using LittleHaven.Api.Storage;

namespace LittleHaven.Tests;

public sealed class ValidationAndPersistenceTests : IDisposable
{
    private readonly GameHost host = new();
    private readonly HttpClient http;

    public ValidationAndPersistenceTests() { http = host.CreateClient(); }
    public void Dispose() => host.Dispose();

    [Fact]
    public async Task MalformedRequestsAreRejectedWithRequestIdAndNoStateChange()
    {
        var p = await Player.NewAsync(http);
        var before = await p.Snapshot();
        (await p.SendRaw("{not json")).Rejected(HttpStatusCode.BadRequest, "MALFORMED_REQUEST");
        (await p.SendRaw("{\"type\":\"MOVE\",\"x\":10,\"y\":234}")).Rejected(HttpStatusCode.BadRequest, "MALFORMED_REQUEST"); // no actionId
        (await p.Act(new { type = "DANCE" })).Rejected(HttpStatusCode.BadRequest, "UNKNOWN_ACTION");
        (await p.Act(new { type = "MOVE", x = 20 })).Rejected(HttpStatusCode.BadRequest, "MALFORMED_REQUEST");
        (await p.SendRaw("{\"actionId\":\"z1\",\"type\":\"MOVE\",\"x\":\"far\",\"y\":1}")).Rejected(HttpStatusCode.BadRequest, "MALFORMED_REQUEST");
        (await p.Act(new { type = "PLANT", targetId = "plot-1", cropType = "potato" })).Rejected(HttpStatusCode.UnprocessableEntity, "OUT_OF_RANGE");
        Assert.Equal(before, await p.Snapshot());
    }

    [Fact]
    public async Task BlockedAndOutOfBoundsMovesAreRejected()
    {
        var p = await Player.NewAsync(http);
        await p.Go("house");
        var before = await p.Snapshot();
        (await p.Act(new { type = "MOVE", x = 88, y = 200 })).Rejected(HttpStatusCode.UnprocessableEntity, "BLOCKED_MOVE"); // inside the cottage
        (await p.Act(new { type = "MOVE", x = -40, y = 226 })).Rejected(HttpStatusCode.UnprocessableEntity, "OUT_OF_BOUNDS");
        (await p.Act(new { type = "MOVE", x = 600, y = 226 })).Rejected(HttpStatusCode.UnprocessableEntity, "MOVE_TOO_FAR"); // teleport
        Assert.Equal(before, await p.Snapshot());
    }

    [Fact]
    public async Task FarmFencesBlockTopAndBottomButTheSidesAreOpen()
    {
        var p = await Player.NewAsync(http);
        await p.Go("hub");
        await p.MoveTo(300, 228); // main street, just below the farm's south fence
        var before = await p.Snapshot();
        (await p.Act(new { type = "MOVE", x = 300, y = 212 })).Rejected(HttpStatusCode.UnprocessableEntity, "BLOCKED_MOVE"); // hop over the fence
        (await p.Act(new { type = "MOVE", x = 300, y = 218 })).Rejected(HttpStatusCode.UnprocessableEntity, "BLOCKED_MOVE"); // into the fence
        Assert.Equal(before, await p.Snapshot());

        // From the forest path, the north fence blocks too.
        await p.MoveTo(232, 228); await p.MoveTo(232, 140); await p.MoveTo(300, 140);
        (await p.Act(new { type = "MOVE", x = 300, y = 160 })).Rejected(HttpStatusCode.UnprocessableEntity, "BLOCKED_MOVE");

        // The west side is open: walk in beside the fence and reach a plot.
        await p.MoveTo(232, 140); await p.MoveTo(232, 190); await p.MoveTo(272, 180);
        (await p.Act(new { type = "PLANT", targetId = "plot-1", cropType = "carrot" })).Ok();
    }

    [Fact]
    public async Task ReplayedActionIdsAreNotAppliedTwice()
    {
        var p = await Player.NewAsync(http);
        await GameplayTests.FarmCarrots(p, host.Clock, 2);
        await p.Go("shop");
        var sell = new { type = "SELL", targetId = "shop", item = "carrot", quantity = 1 };
        (await p.Act(sell, actionId: "sale-0001")).Ok();
        var before = await p.Snapshot();
        (await p.Act(sell, actionId: "sale-0001")).Rejected(HttpStatusCode.Conflict, "DUPLICATE_ACTION");
        var s = await p.Get();
        Assert.Equal(15, s.Int("coins"));
        Assert.Equal(1, s.Int("inventory.carrot"));
        Assert.Equal(before, await p.Snapshot());
    }

    [Fact]
    public async Task ConcurrentSalesNeverOversell()
    {
        var p = await Player.NewAsync(http);
        await GameplayTests.FarmCarrots(p, host.Clock, 1);
        await p.Go("shop");
        var results = await Task.WhenAll(Enumerable.Range(0, 6).Select(_ =>
            p.Act(new { type = "SELL", targetId = "shop", item = "carrot", quantity = 1 })));
        Assert.Single(results, r => r.Status == HttpStatusCode.OK);
        var s = await p.Get();
        Assert.Equal(15, s.Int("coins"));
        Assert.Equal(0, s.Int("inventory.carrot"));
    }

    [Fact]
    public async Task UnknownAndInvalidSessionsReturnClearErrors()
    {
        var missing = await Player.Read(await http.GetAsync($"/api/sessions/{new string('a', 32)}"));
        Assert.Equal(HttpStatusCode.NotFound, missing.Status);
        Assert.Equal("SESSION_NOT_FOUND", missing.ErrorCode);
        var bad = await Player.Read(await http.GetAsync("/api/sessions/..%2f..%2fetc"));
        Assert.True(bad.Status is HttpStatusCode.BadRequest or HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task ServerRestartKeepsSessionIdTimersAndProgress()
    {
        var dir = Path.Combine(Path.GetTempPath(), "littlehaven-tests", Guid.NewGuid().ToString("N"));
        var clock = new ManualClock();
        string id;
        string snapshot;
        using (var first = new GameHost(dir, clock))
        {
            var c = first.CreateClient();
            var p = await GameplayTests.CompleteLevelOne(c, clock);
            (await p.At("plot-3", new { type = "PLANT", targetId = "plot-3", cropType = "strawberry" })).Ok();
            (await p.Act(new { type = "WATER", targetId = "plot-3" })).Ok();
            id = p.Id;
            snapshot = await p.Snapshot();
        }

        using var second = new GameHost(dir, clock);
        var client = second.CreateClient();
        var again = new Player(client, id);
        Assert.Equal(snapshot, await again.Snapshot());
        var latest = await Player.Read(await client.GetAsync("/api/sessions/latest"));
        Assert.Equal(id, latest.Body.Str("sessionId"));

        // The persisted watering timestamp keeps counting across the restart.
        clock.AdvanceSeconds(300);
        var plot = (await again.Get())["plots"]!.AsArray().First(x => x!["id"]!.GetValue<string>() == "plot-3")!;
        Assert.Equal("mature", plot["status"]!.GetValue<string>());

        // New Game creates a separate session and does not delete the retained one.
        var fresh = await Player.NewAsync(client);
        Assert.NotEqual(id, fresh.Id);
        Assert.Equal("restore_bakery", (await again.Get()).Str("activeQuestId"));
    }

    [Fact]
    public void MigratesVersionOneDocumentsToCurrentSchema()
    {
        var v1 = new JsonObject
        {
            ["schemaVersion"] = 1,
            ["sessionId"] = new string('b', 32),
            ["inventory"] = new JsonObject { ["carrot"] = 2 },
            ["repairedBuildings"] = new JsonArray("bakery"),
            ["stats"] = new JsonObject { ["coinsEarned"] = 10 },
        };
        Assert.True(SessionMigrator.Migrate(v1));
        Assert.Equal(SessionMigrator.CurrentVersion, v1["schemaVersion"]!.GetValue<int>());
        Assert.Equal(0, v1["inventory"]!["milk"]!.GetValue<int>());
        Assert.Equal(2, v1["inventory"]!["carrot"]!.GetValue<int>());
        Assert.True(v1["cat"]!["unlocked"]!.GetValue<bool>());
        Assert.False(SessionMigrator.Migrate(v1)); // idempotent
    }

    [Fact]
    public async Task StoredVersionOneRowLoadsThroughTheApi()
    {
        var p = await Player.NewAsync(http);
        await using var db = host.OpenDatabase();
        await using (var read = db.CreateCommand())
        {
            read.CommandText = "SELECT document FROM sessions WHERE session_id = $id;";
            read.Parameters.AddWithValue("$id", p.Id);
            var doc = JsonNode.Parse((string)(await read.ExecuteScalarAsync())!)!.AsObject();
            doc["schemaVersion"] = 1;
            doc.Remove("cat");
            doc["inventory"]!.AsObject().Remove("milk");

            await using var write = db.CreateCommand();
            write.CommandText = "UPDATE sessions SET document = $doc, schema_version = 1 WHERE session_id = $id;";
            write.Parameters.AddWithValue("$doc", doc.ToJsonString());
            write.Parameters.AddWithValue("$id", p.Id);
            Assert.Equal(1, await write.ExecuteNonQueryAsync());
        }

        var s = await p.Get();
        Assert.Equal(SessionMigrator.CurrentVersion, s.Int("schemaVersion"));
        Assert.False(s.Bool("cat.unlocked"));
        Assert.Equal(0, s.Int("inventory.milk"));
    }

    [Fact]
    public async Task LegacyJsonSessionFilesAreImportedIntoSqliteAndKept()
    {
        // Produce a real session document, then drop it into a fresh data directory as an old-style JSON save.
        var source = await Player.NewAsync(http);
        JsonObject doc;
        await using (var db = host.OpenDatabase())
        await using (var read = db.CreateCommand())
        {
            read.CommandText = "SELECT document FROM sessions WHERE session_id = $id;";
            read.Parameters.AddWithValue("$id", source.Id);
            doc = JsonNode.Parse((string)(await read.ExecuteScalarAsync())!)!.AsObject();
        }
        var legacyId = new string('c', 32);
        doc["sessionId"] = legacyId;
        doc["schemaVersion"] = 1;
        doc.Remove("cat");

        var dir = Path.Combine(Path.GetTempPath(), "littlehaven-tests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(dir);
        var legacyFile = Path.Combine(dir, legacyId + ".json");
        await File.WriteAllTextAsync(legacyFile, doc.ToJsonString());

        using (var first = new GameHost(dir))
        {
            var c = first.CreateClient();
            var s = await new Player(c, legacyId).Get();
            Assert.Equal(SessionMigrator.CurrentVersion, s.Int("schemaVersion"));
            Assert.Equal(legacyId, (await Player.Read(await c.GetAsync("/api/sessions/latest"))).Body.Str("sessionId"));
        }
        Assert.True(File.Exists(legacyFile)); // the import never deletes the original

        // A second start does not re-import over progress made in SQLite.
        using var second = new GameHost(dir);
        var again = new Player(second.CreateClient(), legacyId);
        (await again.Act(new { type = "MOVE", x = 20, y = 234 })).Ok();
        using var third = new GameHost(dir);
        Assert.Equal(20, (await new Player(third.CreateClient(), legacyId).Get())["playerPosition"]!["x"]!.GetValue<double>());
    }
}
