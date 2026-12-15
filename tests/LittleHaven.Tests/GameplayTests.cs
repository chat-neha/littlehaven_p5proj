using System.Net;
using System.Text.Json.Nodes;

namespace LittleHaven.Tests;

public sealed class GameplayTests : IDisposable
{
    private readonly GameHost host = new();
    private readonly HttpClient http;

    public GameplayTests() { http = host.CreateClient(); }
    public void Dispose() => host.Dispose();

    /// <summary>Completes Level 1 and returns the player with Mia waiting in the shop.</summary>
    internal static async Task<Player> CompleteLevelOne(HttpClient http, ManualClock clock)
    {
        var p = await Player.NewAsync(http);
        (await p.At("heartwood", new { type = "TALK", targetId = "heartwood" })).Ok();
        (await p.At("plot-1", new { type = "PLANT", targetId = "plot-1", cropType = "carrot" })).Ok();
        (await p.Act(new { type = "WATER", targetId = "plot-1" })).Ok();
        (await p.At("tree-1", new { type = "CHOP", targetId = "tree-1" })).Ok();
        (await p.Act(new { type = "REPLANT", targetId = "tree-1" })).Ok();
        (await p.Act(new { type = "WATER", targetId = "tree-1" })).Ok();
        (await p.At("stone-1", new { type = "MINE", targetId = "stone-1" })).Ok();
        clock.AdvanceSeconds(120);
        (await p.At("plot-1", new { type = "HARVEST", targetId = "plot-1" })).Ok();
        var sale = (await p.At("shop", new { type = "SELL", targetId = "shop", item = "carrot", quantity = 1 })).Ok();
        Assert.Equal("mia", sale.State.Str("pendingVisitor"));
        return p;
    }

    /// <summary>Grows and harvests n carrots in parallel on the farm (n &lt;= 4).</summary>
    internal static async Task FarmCarrots(Player p, ManualClock clock, int n)
    {
        var plots = new[] { "plot-1", "plot-2", "plot-3", "plot-4" }.Take(n).ToArray();
        foreach (var plot in plots)
        {
            (await p.At(plot, new { type = "PLANT", targetId = plot, cropType = "carrot" })).Ok();
            (await p.Act(new { type = "WATER", targetId = plot })).Ok();
        }
        clock.AdvanceSeconds(121);
        foreach (var plot in plots) (await p.At(plot, new { type = "HARVEST", targetId = plot })).Ok();
    }

    internal static async Task GatherWoodAndStone(Player p, ManualClock clock, int wood, int stone)
    {
        var trees = new[] { "tree-1", "tree-2", "tree-3", "tree-4" };
        while ((await p.Get()).Int("inventory.wood") < wood)
        {
            var s = await p.Get();
            var tree = trees.FirstOrDefault(t => s["trees"]!.AsArray().First(x => x!["id"]!.GetValue<string>() == t)!["status"]!.GetValue<string>() == "mature");
            if (tree is null) { clock.AdvanceSeconds(121); continue; }
            (await p.At(tree, new { type = "CHOP", targetId = tree })).Ok();
            (await p.Act(new { type = "REPLANT", targetId = tree })).Ok();
            (await p.Act(new { type = "WATER", targetId = tree })).Ok();
        }
        var stones = new[] { "stone-1", "stone-2", "stone-3" };
        var i = 0;
        while ((await p.Get()).Int("inventory.stone") < stone)
        {
            var node = stones[i++ % 3];
            if (i % 3 == 1) clock.AdvanceSeconds(31);
            (await p.At(node, new { type = "MINE", targetId = node })).Ok();
        }
    }

    [Fact]
    public async Task QuestsStayHiddenUntilTheHeartwoodIsTouched()
    {
        var p = await Player.NewAsync(http, visitHeartwood: false);
        var s = await p.Get();
        Assert.Null(s["activeQuest"]);
        Assert.False(s.Bool("heartwoodVisited"));

        // Before the Heartwood the player may only walk: every other action is rejected without changing state.
        await p.Go("plot-1");
        var before = await p.Snapshot();
        (await p.Act(new { type = "PLANT", targetId = "plot-1", cropType = "carrot" })).Rejected(HttpStatusCode.Conflict, "HEARTWOOD_FIRST");
        (await p.Act(new { type = "TALK", targetId = "house" })).Rejected(HttpStatusCode.Conflict, "HEARTWOOD_FIRST");
        Assert.Equal(before, await p.Snapshot());
        Assert.Null((await p.Get())["activeQuest"]);

        var talk = (await p.At("heartwood", new { type = "TALK", targetId = "heartwood" })).Ok();
        Assert.Contains(talk.Body!["events"]!.AsArray(), e => e!["speaker"]?.GetValue<string>() == "Grandma");
        Assert.Equal("learn_the_land", talk.State.Str("activeQuest.id"));

        // Trigger fires only once: a second visit shows status, not the journal again.
        var again = (await p.Act(new { type = "TALK", targetId = "heartwood" })).Ok();
        Assert.DoesNotContain(again.Body!["events"]!.AsArray(), e => e!["speaker"]?.GetValue<string>() == "Grandma");
        Assert.Single((await p.Get())["journal"]!.AsArray());
    }

    [Fact]
    public async Task IntroMustCompleteBeforePlaying()
    {
        var p = await Player.NewAsync(http, skipIntro: false);
        (await p.Act(new { type = "MOVE", x = 20, y = 234 })).Rejected(HttpStatusCode.Conflict, "INTRO_REQUIRED");
        (await p.Act(new { type = "INTRO_COMPLETE" })).Ok();
        Assert.True((await p.Get()).Bool("introComplete"));
    }

    [Theory]
    [InlineData("carrot", 120)]
    [InlineData("strawberry", 300)]
    public async Task CropsBecomeHarvestableExactlyAfterTheirTimerOnceWatered(string crop, int seconds)
    {
        var p = await Player.NewAsync(http);
        (await p.At("plot-2", new { type = "PLANT", targetId = "plot-2", cropType = crop })).Ok();

        // Unwatered crops never progress.
        host.Clock.AdvanceSeconds(seconds * 3);
        (await p.Act(new { type = "HARVEST", targetId = "plot-2" })).Rejected(HttpStatusCode.UnprocessableEntity, "NOT_READY");

        (await p.Act(new { type = "WATER", targetId = "plot-2" })).Ok();
        host.Clock.AdvanceSeconds(seconds - 1);
        var early = await p.Snapshot();
        (await p.Act(new { type = "HARVEST", targetId = "plot-2" })).Rejected(HttpStatusCode.UnprocessableEntity, "NOT_READY");
        Assert.Equal(early, await p.Snapshot());

        host.Clock.AdvanceSeconds(1);
        var res = (await p.Act(new { type = "HARVEST", targetId = "plot-2" })).Ok();
        Assert.Equal(1, res.State.Int($"inventory.{crop}"));
        Assert.Equal(0, res.State.Int("coins")); // harvesting never awards coins
    }

    [Fact]
    public async Task OnlySellingAtMyShopAwardsCoins()
    {
        var p = await Player.NewAsync(http);
        await FarmCarrots(p, host.Clock, 2);
        Assert.Equal(0, (await p.Get()).Int("coins"));

        // Selling away from the shop is rejected and changes nothing.
        var before = await p.Snapshot();
        (await p.Act(new { type = "SELL", targetId = "shop", item = "carrot", quantity = 1 })).Rejected(HttpStatusCode.UnprocessableEntity, "OUT_OF_RANGE");
        Assert.Equal(before, await p.Snapshot());

        var sold = (await p.At("shop", new { type = "SELL", targetId = "shop", item = "carrot", all = true })).Ok();
        Assert.Equal(30, sold.State.Int("coins"));
        Assert.Equal(0, sold.State.Int("inventory.carrot"));

        // No negative stock.
        before = await p.Snapshot();
        (await p.Act(new { type = "SELL", targetId = "shop", item = "carrot", quantity = 1 })).Rejected(HttpStatusCode.UnprocessableEntity, "INSUFFICIENT_STOCK");
        (await p.Act(new { type = "SELL", targetId = "shop", item = "strawberry", quantity = 5 })).Rejected(HttpStatusCode.UnprocessableEntity, "INSUFFICIENT_STOCK");
        Assert.Equal(before, await p.Snapshot());
    }

    [Fact]
    public async Task ChoppingYieldsWoodAndASeedThatOnlyGrowsInTheForest()
    {
        var p = await Player.NewAsync(http);
        var chop = (await p.At("tree-2", new { type = "CHOP", targetId = "tree-2" })).Ok();
        Assert.Equal(2, chop.State.Int("inventory.wood"));
        Assert.Equal(1, chop.State.Int("inventory.treeSeed"));

        // Seeds cannot go on farm plots, and crops cannot go in the forest.
        (await p.At("plot-1", new { type = "REPLANT", targetId = "plot-1" })).Rejected(HttpStatusCode.UnprocessableEntity, "INVALID_TARGET");
        (await p.At("tree-2", new { type = "PLANT", targetId = "tree-2", cropType = "carrot" })).Rejected(HttpStatusCode.UnprocessableEntity, "INVALID_TARGET");

        (await p.Act(new { type = "REPLANT", targetId = "tree-2" })).Ok();
        (await p.Act(new { type = "CHOP", targetId = "tree-2" })).Rejected(HttpStatusCode.UnprocessableEntity, "NOT_READY");
        (await p.Act(new { type = "WATER", targetId = "tree-2" })).Ok();
        host.Clock.AdvanceSeconds(120);
        var regrown = (await p.Act(new { type = "CHOP", targetId = "tree-2" })).Ok();
        Assert.Equal(4, regrown.State.Int("inventory.wood"));

        // No seeds left after replanting the first one -> clear error.
        (await p.At("tree-5", new { type = "REPLANT", targetId = "tree-5" })).Ok();
        var s = await p.Get();
        Assert.Equal(0, s.Int("inventory.treeSeed"));
    }

    [Fact]
    public async Task StoneRegeneratesAfterCooldown()
    {
        var p = await Player.NewAsync(http);
        (await p.At("stone-2", new { type = "MINE", targetId = "stone-2" })).Ok();
        host.Clock.AdvanceSeconds(29);
        (await p.Act(new { type = "MINE", targetId = "stone-2" })).Rejected(HttpStatusCode.UnprocessableEntity, "NOT_READY");
        host.Clock.AdvanceSeconds(1);
        var r = (await p.Act(new { type = "MINE", targetId = "stone-2" })).Ok();
        Assert.Equal(2, r.State.Int("inventory.stone"));
    }

    [Fact]
    public async Task FlowersPluckReplantAndRegrow()
    {
        var p = await Player.NewAsync(http);
        var pluck = (await p.At("flower-1", new { type = "HARVEST", targetId = "flower-1" })).Ok();
        Assert.Equal(1, pluck.State.Int("inventory.flower"));
        Assert.Equal(2, pluck.State.Int("inventory.flowerSeed"));

        (await p.Act(new { type = "HARVEST", targetId = "flower-1" })).Rejected(HttpStatusCode.UnprocessableEntity, "NOT_READY");
        (await p.Act(new { type = "REPLANT", targetId = "flower-1" })).Ok();
        (await p.Act(new { type = "WATER", targetId = "flower-1" })).Ok();
        host.Clock.AdvanceSeconds(119);
        (await p.Act(new { type = "HARVEST", targetId = "flower-1" })).Rejected(HttpStatusCode.UnprocessableEntity, "NOT_READY");
        host.Clock.AdvanceSeconds(1);
        var again = (await p.Act(new { type = "PLUCK", targetId = "flower-1" })).Ok();
        Assert.Equal(2, again.State.Int("inventory.flower"));
        Assert.Equal(3, again.State.Int("inventory.flowerSeed"));
    }

    [Fact]
    public async Task FirstSaleOnlyAdvancesTheStoryOnceTheChecklistIsDone()
    {
        var p = await Player.NewAsync(http);
        (await p.At("heartwood", new { type = "TALK", targetId = "heartwood" })).Ok();
        await FarmCarrots(p, host.Clock, 2);
        var sale = (await p.At("shop", new { type = "SELL", targetId = "shop", item = "carrot", quantity = 1 })).Ok();
        Assert.Null(sale.State["pendingVisitor"]);
        Assert.Equal("learn_the_land", sale.State.Str("activeQuestId"));

        var mia = await CompleteLevelOne(http, host.Clock);
        var s = await mia.Get();
        Assert.Equal("restore_bakery", s.Str("activeQuestId"));
        Assert.Contains("learn_the_land", s["completedQuestIds"]!.AsArray().Select(x => x!.GetValue<string>()));
    }

    [Fact]
    public async Task RepairRefusalTellsThePlayerExactlyWhatIsStillMissing()
    {
        // After Level 1 the player holds 2 wood, 1 stone, 15 coins; the bakery costs 3 wood, 2 stone, 30 coins.
        var p = await CompleteLevelOne(http, host.Clock);
        (await p.At("shop", new { type = "TALK", targetId = "npc:mia" })).Ok();
        await p.Go("bakery");
        var before = await p.Snapshot();

        var refused = (await p.Act(new { type = "REPAIR", targetId = "bakery" }))
            .Rejected(HttpStatusCode.UnprocessableEntity, "INSUFFICIENT_RESOURCES");

        // The toast the player sees is error.message: it must name the shortfall, not just repeat the full cost.
        var message = refused.Body!["error"]!["message"]!.GetValue<string>();
        Assert.Contains("Still missing: 1 wood, 1 stone, 15 coins", message);
        Assert.Equal(before, await p.Snapshot()); // nothing consumed
    }

    [Fact]
    public async Task FullStoryReachesCompletionWithNpcsInOrderAndExactRepairCosts()
    {
        var clock = host.Clock;
        var p = await CompleteLevelOne(http, clock);

        // Bakery cannot be repaired before speaking with Mia.
        (await p.At("bakery", new { type = "REPAIR", targetId = "bakery" })).Rejected(HttpStatusCode.UnprocessableEntity, "REPAIR_LOCKED");
        (await p.At("shop", new { type = "TALK", targetId = "npc:mia" })).Ok();
        Assert.True((await p.Get()).Bool("npcEncounterFlags.mia.met"));

        // Selling again before the bakery is repaired must not summon Sam (no bypass by selling).
        await FarmCarrots(p, clock, 3);
        (await p.At("shop", new { type = "SELL", targetId = "shop", item = "carrot", quantity = 1 })).Ok();
        Assert.Null((await p.Get())["pendingVisitor"]);
        (await p.At("museum", new { type = "REPAIR", targetId = "museum" })).Rejected(HttpStatusCode.UnprocessableEntity, "REPAIR_LOCKED");

        await GatherWoodAndStone(p, clock, 3, 2);
        (await p.At("shop", new { type = "SELL", targetId = "shop", item = "carrot", all = true })).Ok();
        var before = await p.Get();
        var repair = (await p.At("bakery", new { type = "REPAIR", targetId = "bakery" })).Ok();
        var after = repair.State;
        Assert.Equal(before.Int("inventory.wood") - 3, after.Int("inventory.wood"));
        Assert.Equal(before.Int("inventory.stone") - 2, after.Int("inventory.stone"));
        Assert.Equal(before.Int("coins") - 30, after.Int("coins"));
        Assert.Equal(1, after.Int("heartwoodStage"));
        Assert.True(after.Bool("cat.unlocked"));
        (await p.Act(new { type = "REPAIR", targetId = "bakery" })).Rejected(HttpStatusCode.Conflict, "ALREADY_REPAIRED");

        // Sam appears on the next sale.
        await FarmCarrots(p, clock, 4);
        var samSale = (await p.At("shop", new { type = "SELL", targetId = "shop", item = "carrot", quantity = 1 })).Ok();
        Assert.Equal("sam", samSale.State.Str("pendingVisitor"));
        (await p.Act(new { type = "TALK", targetId = "npc:sam" })).Ok();
        (await p.Act(new { type = "SELL", targetId = "shop", item = "carrot", all = true })).Ok();
        await FarmCarrots(p, clock, 4);
        (await p.At("shop", new { type = "SELL", targetId = "shop", item = "carrot", all = true })).Ok();
        await GatherWoodAndStone(p, clock, 5, 3);
        var museum = (await p.At("museum", new { type = "REPAIR", targetId = "museum" })).Ok();
        Assert.Equal(2, museum.State.Int("heartwoodStage"));

        // Rachel last; the flower shop needs 6 flowers.
        await FarmCarrots(p, clock, 1);
        var rachelSale = (await p.At("shop", new { type = "SELL", targetId = "shop", item = "carrot", quantity = 1 })).Ok();
        Assert.Equal("rachel", rachelSale.State.Str("pendingVisitor"));
        (await p.Act(new { type = "TALK", targetId = "npc:rachel" })).Ok();
        for (var round = 0; round < 3; round++)
        {
            await FarmCarrots(p, clock, 4);
            (await p.At("shop", new { type = "SELL", targetId = "shop", item = "carrot", all = true })).Ok();
        }
        await GatherWoodAndStone(p, clock, 7, 4);
        foreach (var f in new[] { "flower-1", "flower-2", "flower-3", "flower-4" })
            (await p.At(f, new { type = "HARVEST", targetId = f })).Ok();
        await p.Go("flower_shop");
        var snap = await p.Snapshot();
        var short2 = (await p.Act(new { type = "REPAIR", targetId = "flower_shop" })).Rejected(HttpStatusCode.UnprocessableEntity, "INSUFFICIENT_RESOURCES");
        Assert.EndsWith("Still missing: 2 flowers.", short2.Body!["error"]!["message"]!.GetValue<string>()); // only the shortfall
        Assert.Equal(snap, await p.Snapshot()); // 4 of 6 flowers: nothing consumed
        foreach (var f in new[] { "flower-5", "flower-6" })
        {
            (await p.At(f, new { type = "REPLANT", targetId = f })).Ok();
            (await p.Act(new { type = "WATER", targetId = f })).Ok();
        }
        clock.AdvanceSeconds(120);
        foreach (var f in new[] { "flower-5", "flower-6" }) (await p.At(f, new { type = "HARVEST", targetId = f })).Ok();

        before = await p.Get();
        Assert.Equal(6, before.Int("inventory.flower"));
        var final = (await p.At("flower_shop", new { type = "REPAIR", targetId = "flower_shop" })).Ok();
        Assert.Equal(0, final.State.Int("inventory.flower"));
        Assert.Equal(before.Int("coins") - 90, final.State.Int("coins"));
        Assert.Equal(3, final.State.Int("heartwoodStage"));
        Assert.Equal("completed", final.State.Str("outcome"));
        Assert.Equal("completed", final.State.Str("mode"));
        Assert.Contains(final.Body!["events"]!.AsArray(), e => e!["kind"]!.GetValue<string>() == "ending");

        // Browser view (action response) and an independent GET agree on outcome and score.
        var get = await p.Get();
        Assert.Equal(final.State.Int("score"), get.Int("score"));
        Assert.Equal("completed", get.Str("outcome"));

        // Post-completion actions are rejected in the assessed session and leave state unchanged.
        var locked = await p.Snapshot();
        (await p.Act(new { type = "REPAIR", targetId = "flower_shop" })).Rejected(HttpStatusCode.Conflict, "GAME_COMPLETED");
        (await p.Act(new { type = "MOVE", x = 540, y = 418 })).Rejected(HttpStatusCode.Conflict, "GAME_COMPLETED");
        Assert.Equal(locked, await p.Snapshot());

        // Free play continues in a separate linked session.
        var fp = await Player.Read(await http.PostAsync($"/api/sessions/{p.Id}/freeplay", null));
        Assert.Equal(HttpStatusCode.Created, fp.Status);
        Assert.Equal("freeplay", fp.Body.Str("mode"));
        Assert.Equal(p.Id, fp.Body.Str("parentSessionId"));
        var free = new Player(http, fp.Body.Str("sessionId")!); // cloned position: still at the flower shop
        (await free.Act(new { type = "REPAIR", targetId = "flower_shop" })).Rejected(HttpStatusCode.Conflict, "ALREADY_REPAIRED");
        Assert.Equal(locked, await p.Snapshot());
    }
}
