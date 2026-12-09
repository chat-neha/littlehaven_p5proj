using System.Net;

namespace LittleHaven.Tests;

public sealed class CatAndHintTests : IDisposable
{
    private readonly GameHost host = new();
    private readonly HttpClient http;

    public CatAndHintTests() { http = host.CreateClient(); }
    public void Dispose() => host.Dispose();

    private async Task<Player> RepairBakery()
    {
        var p = await GameplayTests.CompleteLevelOne(http, host.Clock);
        (await p.At("shop", new { type = "TALK", targetId = "npc:mia" })).Ok();
        await GameplayTests.FarmCarrots(p, host.Clock, 4);
        await GameplayTests.GatherWoodAndStone(p, host.Clock, 3, 2);
        (await p.At("shop", new { type = "SELL", targetId = "shop", item = "carrot", all = true })).Ok();
        (await p.At("bakery", new { type = "REPAIR", targetId = "bakery" })).Ok();
        return p;
    }

    [Fact]
    public async Task CatAndMilkAreLockedBeforeTheBakeryRepair()
    {
        var p = await GameplayTests.CompleteLevelOne(http, host.Clock);
        var before = await p.Snapshot();
        (await p.At("dairy", new { type = "BUY_MILK", targetId = "dairy" })).Rejected(HttpStatusCode.UnprocessableEntity, "LOCKED");
        (await p.At("cat", new { type = "FEED_CAT", targetId = "cat" })).Rejected(HttpStatusCode.UnprocessableEntity, "LOCKED");
        var s = await p.Get();
        Assert.False(s.Bool("cat.unlocked"));
        Assert.Equal(15, s.Int("coins"));
    }

    [Fact]
    public async Task BefriendingTheCatTakesThreeFeedsAndHungerIsGentle()
    {
        var p = await RepairBakery();
        var s = await p.Get();
        Assert.True(s.Bool("cat.unlocked"));
        var coins = s.Int("coins");

        // Must physically be at the dairy.
        (await p.At("bakery", new { type = "BUY_MILK", targetId = "dairy" })).Rejected(HttpStatusCode.UnprocessableEntity, "OUT_OF_RANGE");
        // Feeding without milk is rejected and changes nothing.
        await p.Go("cat");
        var snap = await p.Snapshot();
        (await p.Act(new { type = "FEED_CAT", targetId = "cat" })).Rejected(HttpStatusCode.UnprocessableEntity, "NO_MILK");
        Assert.Equal(snap, await p.Snapshot());

        for (var i = 0; i < 3; i++) (await p.At("dairy", new { type = "BUY_MILK", targetId = "dairy" })).Ok();
        s = await p.Get();
        Assert.Equal(3, s.Int("inventory.milk"));
        Assert.Equal(coins - 30, s.Int("coins"));

        for (var i = 1; i <= 3; i++)
        {
            var fed = (await p.At("cat", new { type = "FEED_CAT", targetId = "cat" })).Ok();
            Assert.Equal(3 - i, fed.State.Int("inventory.milk"));
            Assert.Equal(i, fed.State.Int("cat.friendship"));
        }
        s = await p.Get();
        Assert.True(s.Bool("cat.adopted"));
        Assert.True(s.Bool("cat.following"));

        // The cat follows the player (server tracks its position) and never blocks movement.
        await p.Go("museum");
        s = await p.Get();
        Assert.Equal(320, s.Int("cat.catPosition.x"));

        // After 10 minutes it gets hungry: stops following but stays adopted.
        host.Clock.AdvanceSeconds(601);
        s = await p.Get();
        Assert.False(s.Bool("cat.following"));
        Assert.True(s.Bool("cat.adopted"));
        Assert.Equal(3, s.Int("cat.friendship"));
    }

    [Theory]
    [InlineData("success", "provider", null)]
    [InlineData("validation", "fallback", "validation")]
    [InlineData("timeout", "fallback", "timeout")]
    public async Task HintsFallBackAndNeverMutateState(string mode, string source, string? reason)
    {
        var p = await Player.NewAsync(http);
        var before = await p.Snapshot();
        var res = await Player.Read(await http.PostAsync($"/api/sessions/{p.Id}/hint?mode={mode}", null));
        Assert.Equal(HttpStatusCode.OK, res.Status);
        Assert.Equal(source, res.Body.Str("source"));
        Assert.Equal(reason, res.Body.Str("fallbackReason"));
        Assert.False(string.IsNullOrWhiteSpace(res.Body.Str("hint")));
        Assert.Equal(res.Response.Headers.GetValues("X-Request-ID").Single(), res.Body.Str("requestId"));
        Assert.Equal(before, await p.Snapshot());
    }

    [Fact]
    public async Task InvalidHintModeIsRejected()
    {
        var p = await Player.NewAsync(http);
        var res = await Player.Read(await http.PostAsync($"/api/sessions/{p.Id}/hint?mode=psychic", null));
        Assert.Equal(HttpStatusCode.BadRequest, res.Status);
    }

    [Fact]
    public async Task IncomingRequestIdIsHonouredForCorrelation()
    {
        var req = new HttpRequestMessage(HttpMethod.Get, $"/api/sessions/{new string('c', 32)}");
        req.Headers.Add("X-Request-ID", "trace-me-12345");
        var res = await Player.Read(await http.SendAsync(req));
        Assert.Equal("trace-me-12345", res.ErrorRequestId);
    }
}
