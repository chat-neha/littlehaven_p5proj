using System.Text.RegularExpressions;
using Microsoft.Extensions.Options;

namespace LittleHaven.Api.Game;

/// <summary>Body of POST /api/sessions/{id}/actions.</summary>
public sealed class ActionRequest
{
    /// <summary>Client-generated unique id; replaying an accepted id is rejected.</summary>
    public string? ActionId { get; set; }
    public string? Type { get; set; }
    public string? TargetId { get; set; }
    /// <summary>Optional player position; applied (and validated) as a move before the action.</summary>
    public double? X { get; set; }
    public double? Y { get; set; }
    public string? Facing { get; set; }
    public bool? Moving { get; set; }
    public string? CropType { get; set; }
    public string? Item { get; set; }
    public int? Quantity { get; set; }
    public bool? All { get; set; }
}

public static class ActionTypes
{
    public const string IntroComplete = "INTRO_COMPLETE";
    public const string Move = "MOVE";
    public const string Plant = "PLANT";
    public const string Water = "WATER";
    public const string Chop = "CHOP";
    public const string Replant = "REPLANT";
    public const string Mine = "MINE";
    public const string Harvest = "HARVEST";
    public const string Sell = "SELL";
    public const string Talk = "TALK";
    public const string Repair = "REPAIR";
    public const string BuyMilk = "BUY_MILK";
    public const string FeedCat = "FEED_CAT";

    public static readonly HashSet<string> All =
        [IntroComplete, Move, Plant, Water, Chop, Replant, Mine, Harvest, Sell, Talk, Repair, BuyMilk, FeedCat];
}

/// <summary>Pure game rules. Mutates the session it is given; callers pass a working copy and persist only on success.</summary>
public sealed partial class GameEngine(IOptions<GameConfig> options)
{
    private const double RangeTolerance = 4;
    private const double CatRadius = 28;
    private static readonly string[] Facings = ["up", "down", "left", "right"];

    public GameConfig Config { get; } = options.Value;

    [GeneratedRegex("^[A-Za-z0-9_.:-]{1,64}$")]
    private static partial Regex ActionIdPattern();

    public GameSession NewSession(string id, DateTimeOffset now, string? parentId = null)
    {
        var s = new GameSession
        {
            SchemaVersion = Storage.SessionMigrator.CurrentVersion,
            SessionId = id,
            ParentSessionId = parentId,
            CreatedAt = now,
            UpdatedAt = now,
            Coins = Config.StartingCoins,
        };
        foreach (var o in World.Objects)
        {
            switch (o.Type)
            {
                case "plot": s.Plots.Add(new CropPlot { Id = o.Id }); break;
                case "tree": s.Trees.Add(new RegrowPlot { Id = o.Id, Mature = o.Id != "tree-5" }); break;
                case "flower": s.Flowers.Add(new RegrowPlot { Id = o.Id, Mature = o.Id is not ("flower-5" or "flower-6") }); break;
                case "stone": s.Stones.Add(new StoneNode { Id = o.Id }); break;
            }
        }
        foreach (var npc in Npcs.Order) s.Npc(npc);
        return s;
    }

    // ---------- derived state helpers (also used by the state view) ----------

    public DateTimeOffset? CropReadyAt(CropPlot p) =>
        p.CropType is null || p.WateredAt is null ? null : p.WateredAt.Value.AddSeconds(Config.GrowSecondsFor(p.CropType));

    public static string CropStatus(CropPlot p, DateTimeOffset? readyAt, DateTimeOffset now) =>
        p.CropType is null ? "empty"
        : p.WateredAt is null ? "planted"
        : readyAt <= now ? "mature" : "growing";

    public DateTimeOffset? RegrowReadyAt(RegrowPlot p, int seconds) =>
        p.WateredAt is null ? null : p.WateredAt.Value.AddSeconds(seconds);

    public static string RegrowStatus(RegrowPlot p, DateTimeOffset? readyAt, DateTimeOffset now) =>
        p.Mature ? "mature"
        : p.PlantedAt is null ? "empty"
        : p.WateredAt is null ? "planted"
        : readyAt <= now ? "mature" : "growing";

    public DateTimeOffset? StoneAvailableAt(StoneNode n) => n.MinedAt?.AddSeconds(Config.StoneCooldownSeconds);

    public bool CatContent(GameSession s, DateTimeOffset now) =>
        s.Cat.LastFedAt is { } fed && now < fed.AddMinutes(Config.CatContentMinutes);

    public bool CatFollowing(GameSession s, DateTimeOffset now) => s.Cat.Adopted && CatContent(s, now);

    public static int HeartwoodStage(GameSession s) => s.RepairedBuildings.Count(b => Buildings.Repairable.Contains(b));

    public int ComputeScore(GameSession s) =>
        1000 + s.Stats.CoinsEarned + 25 * s.Stats.TreesReplanted + 15 * s.Stats.FlowersReplanted + (s.Cat.Adopted ? 100 : 0);

    public static bool HasResources(GameSession s, RepairCost c) =>
        s.Inventory.Wood >= c.Wood && s.Inventory.Stone >= c.Stone && s.Coins >= c.Coins && s.Inventory.Flower >= c.Flowers;

    /// <summary>Why a repair is not yet allowed by the story (null when the story allows it).</summary>
    public static string? RepairStoryBlock(GameSession s, string building)
    {
        var npc = Npcs.NpcFor(building);
        var quest = building switch
        {
            Buildings.Bakery => Quests.RestoreBakery,
            Buildings.Museum => Quests.RestoreMuseum,
            _ => Quests.RestoreFlowerShop
        };
        if (s.ActiveQuestId != quest) return $"The {Label(building)} can't be repaired yet. Keep following your current quest.";
        if (!s.Npc(npc).Met) return $"Sell produce at My Shop and speak with {Story.Name(npc)} first.";
        return null;
    }

    private static string Label(string building) => World.Find(building)?.Label.ToLowerInvariant() ?? building;

    // ---------- action pipeline ----------

    public List<GameEvent> Apply(GameSession s, ActionRequest req, DateTimeOffset now)
    {
        if (string.IsNullOrWhiteSpace(req.ActionId) || !ActionIdPattern().IsMatch(req.ActionId))
            throw GameRuleException.Malformed("actionId is required (1-64 chars: letters, digits, _ . : -).");
        if (string.IsNullOrWhiteSpace(req.Type))
            throw GameRuleException.Malformed("type is required.");
        var type = req.Type.Trim().ToUpperInvariant();
        if (type == "PLUCK") type = ActionTypes.Harvest;
        if (!ActionTypes.All.Contains(type))
            throw new GameRuleException(400, "UNKNOWN_ACTION", $"Unknown action type '{req.Type}'.");
        if ((req.X is null) != (req.Y is null))
            throw GameRuleException.Malformed("x and y must be supplied together.");
        if (req.X is { } rx && (!double.IsFinite(rx) || !double.IsFinite(req.Y!.Value)))
            throw GameRuleException.Malformed("x and y must be finite numbers.");
        if (req.Facing is not null && !Facings.Contains(req.Facing))
            throw GameRuleException.Malformed("facing must be one of up, down, left, right.");

        if (s.Mode == GameModes.Completed)
            throw GameRuleException.Conflict("GAME_COMPLETED",
                "This story session is complete. Start free play to keep farming.");
        if (s.ProcessedActionIds.Contains(req.ActionId))
            throw GameRuleException.Conflict("DUPLICATE_ACTION", $"Action '{req.ActionId}' was already applied.");
        if (!s.IntroComplete && type != ActionTypes.IntroComplete)
            throw GameRuleException.Conflict("INTRO_REQUIRED", "Finish (or skip) the introduction first.");
        // Until the Heartwood is touched the player may only walk to it and touch it. (Sessions that already have a
        // quest - e.g. older saves - are never locked out.)
        if (!s.HeartwoodVisited && s.ActiveQuestId is null && type != ActionTypes.IntroComplete && type != ActionTypes.Move &&
            !(type == ActionTypes.Talk && req.TargetId == "heartwood"))
            throw GameRuleException.Conflict("HEARTWOOD_FIRST", "Touch the Heartwood at the centre of the village first.");

        var events = new List<GameEvent>();
        if (type == ActionTypes.Move && req.X is null)
            throw GameRuleException.Malformed("MOVE requires x and y.");
        if (req.X is not null) ApplyMove(s, req, now);

        switch (type)
        {
            case ActionTypes.IntroComplete:
                if (!s.IntroComplete)
                {
                    s.IntroComplete = true;
                    s.Player.X = World.SpawnX; s.Player.Y = World.SpawnY; s.Player.LastMoveAt = now;
                    events.Add(new("toast", "Welcome to Willowmere. Explore the village - the Heartwood waits at its centre."));
                }
                break;
            case ActionTypes.Move: break;
            case ActionTypes.Plant: Plant(s, req, now, events); break;
            case ActionTypes.Water: Water(s, req, now, events); break;
            case ActionTypes.Chop: Chop(s, req, now, events); break;
            case ActionTypes.Replant: Replant(s, req, now, events); break;
            case ActionTypes.Mine: Mine(s, req, now, events); break;
            case ActionTypes.Harvest: Harvest(s, req, now, events); break;
            case ActionTypes.Sell: Sell(s, req, events); break;
            case ActionTypes.Talk: Talk(s, req, now, events); break;
            case ActionTypes.Repair: Repair(s, req, now, events); break;
            case ActionTypes.BuyMilk: BuyMilk(s, req, events); break;
            case ActionTypes.FeedCat: FeedCat(s, req, now, events); break;
        }

        // MOVE is naturally idempotent and very frequent, so only other actions are recorded for replay protection.
        if (type != ActionTypes.Move) s.ProcessedActionIds.Add(req.ActionId);
        s.UpdatedAt = now;
        return events;
    }

    private void ApplyMove(GameSession s, ActionRequest req, DateTimeOffset now)
    {
        double x = req.X!.Value, y = req.Y!.Value;
        if (!World.InBounds(x, y))
            throw GameRuleException.Invalid("OUT_OF_BOUNDS", "That position is outside Willowmere.");
        // A player already overlapping a solid (e.g. an older save, before a fence became solid) may always walk out.
        var stuck = World.Collides(s.Player.X, s.Player.Y);
        if (!stuck && (World.Collides(x, y) || !World.PathClear(s.Player.X, s.Player.Y, x, y)))
            throw GameRuleException.Invalid("BLOCKED_MOVE", "Something solid is in the way.");
        var elapsed = s.Player.LastMoveAt is { } last ? Math.Max(0, (now - last).TotalSeconds) : 3600;
        var allowed = Config.PlayerSpeed * elapsed * 1.5 + Config.MoveSlackPixels;
        if (World.Distance(s.Player.X, s.Player.Y, x, y) > allowed)
            throw GameRuleException.Invalid("MOVE_TOO_FAR", "You can't move that far that quickly.");
        s.Player.X = x; s.Player.Y = y; s.Player.LastMoveAt = now;
        if (req.Facing is not null) s.Player.Facing = req.Facing;
        s.Player.Moving = req.Moving ?? false;
        if (CatFollowing(s, now)) { s.Cat.X = x; s.Cat.Y = y; }
    }

    private static WorldObject RequireInRange(GameSession s, string? targetId, params string[] types)
    {
        if (string.IsNullOrWhiteSpace(targetId)) throw GameRuleException.Malformed("targetId is required.");
        var obj = World.Find(targetId);
        if (obj is null || (types.Length > 0 && !types.Contains(obj.Type)))
            throw GameRuleException.Invalid("INVALID_TARGET", $"'{targetId}' is not a valid target for this action.");
        if (World.Distance(s.Player.X, s.Player.Y, obj.X, obj.Y) > obj.InteractRadius + RangeTolerance)
            throw GameRuleException.Invalid("OUT_OF_RANGE", $"Walk closer first ({obj.Label}).");
        return obj;
    }

    private static T Lookup<T>(List<T> list, Func<T, string> id, string target) => list.First(x => id(x) == target);

    private void Plant(GameSession s, ActionRequest req, DateTimeOffset now, List<GameEvent> events)
    {
        var target = World.Find(req.TargetId ?? "");
        if (target?.Type is "tree" or "flower")
            throw GameRuleException.Invalid("INVALID_TARGET", "Crops can only be planted on farm plots. Use REPLANT for seeds in the forest.");
        var obj = RequireInRange(s, req.TargetId, "plot");
        var crop = req.CropType?.ToLowerInvariant();
        if (crop is null || !Crops.All.Contains(crop))
            throw new GameRuleException(400, "INVALID_ARGUMENT", "cropType must be 'carrot' or 'strawberry'.");
        var plot = Lookup(s.Plots, p => p.Id, obj.Id);
        if (plot.CropType is not null) throw GameRuleException.Invalid("PLOT_OCCUPIED", "Something is already growing here.");
        plot.CropType = crop; plot.PlantedAt = now; plot.WateredAt = null; plot.Harvested = false;
        s.Tutorial.Planted = true;
        events.Add(new("toast", $"Planted a {crop}. Water it to start it growing.", Target: obj.Id));
    }

    private void Water(GameSession s, ActionRequest req, DateTimeOffset now, List<GameEvent> events)
    {
        var obj = RequireInRange(s, req.TargetId, "plot", "tree", "flower");
        if (obj.Type == "plot")
        {
            var plot = Lookup(s.Plots, p => p.Id, obj.Id);
            if (plot.CropType is null) throw GameRuleException.Invalid("NOT_PLANTED", "Plant a crop here first.");
            if (plot.WateredAt is not null) throw GameRuleException.Invalid("ALREADY_WATERED", "This crop is already watered.");
            plot.WateredAt = now;
            s.Tutorial.Watered = true;
            events.Add(new("toast", $"Watered the {plot.CropType}. Ready in {FormatSeconds(Config.GrowSecondsFor(plot.CropType))}.", Target: obj.Id));
            return;
        }
        var list = obj.Type == "tree" ? s.Trees : s.Flowers;
        var spot = Lookup(list, p => p.Id, obj.Id);
        if (spot.Mature || spot.PlantedAt is null)
            throw GameRuleException.Invalid("NOT_PLANTED", obj.Type == "tree" ? "Plant a tree seed here first." : "Plant a flower seed here first.");
        if (spot.WateredAt is not null) throw GameRuleException.Invalid("ALREADY_WATERED", "This seedling is already watered.");
        spot.WateredAt = now;
        if (obj.Type == "tree")
        {
            s.Tutorial.TreeReplanted = true;
            s.Stats.TreesReplanted++;
            events.Add(new("toast", $"Watered the sapling. It will grow into a tree in {FormatSeconds(Config.SaplingGrowSeconds)}.", Target: obj.Id));
        }
        else
        {
            s.Stats.FlowersReplanted++;
            events.Add(new("toast", $"Watered the flower seeds. They will bloom in {FormatSeconds(Config.FlowerGrowSeconds)}.", Target: obj.Id));
        }
    }

    private void Chop(GameSession s, ActionRequest req, DateTimeOffset now, List<GameEvent> events)
    {
        var obj = RequireInRange(s, req.TargetId, "tree");
        var tree = Lookup(s.Trees, t => t.Id, obj.Id);
        var status = RegrowStatus(tree, RegrowReadyAt(tree, Config.SaplingGrowSeconds), now);
        if (status != "mature")
            throw GameRuleException.Invalid("NOT_READY", status == "empty" ? "There is no tree here. Replant a tree seed." : "This sapling is still growing.");
        tree.Mature = false; tree.PlantedAt = null; tree.WateredAt = null;
        s.Inventory.Wood += Config.WoodPerChop;
        s.Inventory.TreeSeed += Config.TreeSeedsPerChop;
        s.Tutorial.Chopped = true;
        events.Add(new("item", $"+{Config.WoodPerChop} wood, +{Config.TreeSeedsPerChop} tree seed. Replant it to keep the forest healthy.", Target: obj.Id, Amount: Config.WoodPerChop));
    }

    private void Replant(GameSession s, ActionRequest req, DateTimeOffset now, List<GameEvent> events)
    {
        var target = World.Find(req.TargetId ?? "");
        if (target?.Type == "plot")
            throw GameRuleException.Invalid("INVALID_TARGET", "Tree and flower seeds can only be planted in the forest.");
        var obj = RequireInRange(s, req.TargetId, "tree", "flower");
        var isTree = obj.Type == "tree";
        var spot = Lookup(isTree ? s.Trees : s.Flowers, p => p.Id, obj.Id);
        if (spot.Mature || spot.PlantedAt is not null)
            throw GameRuleException.Invalid("PLOT_OCCUPIED", "Something is already growing here.");
        if (isTree)
        {
            if (s.Inventory.TreeSeed < 1) throw GameRuleException.Invalid("NO_SEEDS", "You need a tree seed. Chop a tree to get one.");
            s.Inventory.TreeSeed--;
        }
        else
        {
            if (s.Inventory.FlowerSeed < 1) throw GameRuleException.Invalid("NO_SEEDS", "You need flower seeds. Pluck a flower to get some.");
            s.Inventory.FlowerSeed--;
        }
        spot.PlantedAt = now; spot.WateredAt = null;
        events.Add(new("toast", isTree ? "Planted a tree seed. Water it!" : "Planted flower seeds. Water them!", Target: obj.Id));
    }

    private void Mine(GameSession s, ActionRequest req, DateTimeOffset now, List<GameEvent> events)
    {
        var obj = RequireInRange(s, req.TargetId, "stone");
        var node = Lookup(s.Stones, n => n.Id, obj.Id);
        if (StoneAvailableAt(node) is { } at && at > now)
            throw GameRuleException.Invalid("NOT_READY", $"This stone is regrowing ({Math.Ceiling((at - now).TotalSeconds)}s).");
        node.MinedAt = now;
        s.Inventory.Stone += Config.StonePerMine;
        s.Tutorial.Mined = true;
        events.Add(new("item", $"+{Config.StonePerMine} stone", Target: obj.Id, Amount: Config.StonePerMine));
    }

    private void Harvest(GameSession s, ActionRequest req, DateTimeOffset now, List<GameEvent> events)
    {
        var obj = RequireInRange(s, req.TargetId, "plot", "flower", "tree");
        if (obj.Type == "tree") throw GameRuleException.Invalid("INVALID_TARGET", "Use CHOP to gather wood from trees.");
        if (obj.Type == "plot")
        {
            var plot = Lookup(s.Plots, p => p.Id, obj.Id);
            var readyAt = CropReadyAt(plot);
            var status = CropStatus(plot, readyAt, now);
            if (status != "mature")
                throw GameRuleException.Invalid("NOT_READY", status switch
                {
                    "empty" => "Nothing is planted here.",
                    "planted" => "This crop needs water before it can grow.",
                    _ => $"Not ready yet - {FormatSeconds((int)Math.Ceiling((readyAt!.Value - now).TotalSeconds))} to go."
                });
            var crop = plot.CropType!;
            s.Inventory.Add(crop, 1);
            plot.CropType = null; plot.PlantedAt = null; plot.WateredAt = null; plot.Harvested = true;
            s.Tutorial.Harvested = true;
            s.Stats.CropsHarvested++;
            events.Add(new("item", $"+1 {crop}", Target: obj.Id, Amount: 1));
            return;
        }
        var patch = Lookup(s.Flowers, f => f.Id, obj.Id);
        var fStatus = RegrowStatus(patch, RegrowReadyAt(patch, Config.FlowerGrowSeconds), now);
        if (fStatus != "mature")
            throw GameRuleException.Invalid("NOT_READY", fStatus == "empty" ? "This patch is empty. Plant flower seeds here." : "These flowers haven't bloomed yet.");
        patch.Mature = false; patch.PlantedAt = null; patch.WateredAt = null;
        s.Inventory.Flower++;
        s.Inventory.FlowerSeed += Config.FlowerSeedsPerPluck;
        events.Add(new("item", $"+1 flower, +{Config.FlowerSeedsPerPluck} flower seeds", Target: obj.Id, Amount: 1));
    }

    private void Sell(GameSession s, ActionRequest req, List<GameEvent> events)
    {
        RequireInRange(s, req.TargetId ?? "shop", "shop");
        var item = req.Item?.ToLowerInvariant();
        if (item is null || !Crops.All.Contains(item))
            throw new GameRuleException(400, "INVALID_ARGUMENT", "item must be 'carrot' or 'strawberry'.");
        var have = s.Inventory.CountOf(item);
        int qty;
        if (req.All == true) qty = have;
        else
        {
            qty = req.Quantity ?? 1;
            if (qty < 1) throw new GameRuleException(400, "INVALID_ARGUMENT", "quantity must be at least 1.");
        }
        if (qty < 1 || have < qty)
            throw GameRuleException.Invalid("INSUFFICIENT_STOCK", $"You don't have {(qty < 1 ? "any" : qty.ToString())} {item} to sell.");

        var earned = qty * Config.PriceFor(item);
        s.Inventory.Add(item, -qty);
        s.Coins += earned;
        s.Stats.CoinsEarned += earned;
        s.Stats.CropsSold += qty;
        events.Add(new("coins", $"Sold {qty} {item} for {earned} coins.", Amount: earned));

        // Story progression is driven by eligible sales, never by harvesting.
        if (s.ActiveQuestId == Quests.LearnTheLand && s.Tutorial.ReadyForFirstSale && !s.Tutorial.Sold)
        {
            s.Tutorial.Sold = true;
            CompleteQuest(s, Quests.LearnTheLand, Quests.RestoreBakery);
            ArriveVisitor(s, Npcs.Mia, events);
        }
        else if (s.ActiveQuestId == Quests.LearnTheLand && !s.Tutorial.ReadyForFirstSale)
        {
            events.Add(new("toast", "Finish the rest of your Level 1 checklist - then someone may stop by the shop."));
        }
        else if (s.ActiveQuestId == Quests.RestoreMuseum && !s.Npc(Npcs.Sam).Met && s.PendingVisitor is null)
            ArriveVisitor(s, Npcs.Sam, events);
        else if (s.ActiveQuestId == Quests.RestoreFlowerShop && !s.Npc(Npcs.Rachel).Met && s.PendingVisitor is null)
            ArriveVisitor(s, Npcs.Rachel, events);
    }

    private static void ArriveVisitor(GameSession s, string npc, List<GameEvent> events)
    {
        s.PendingVisitor = npc;
        events.Add(new("npc_arrived", $"{Story.Name(npc)} has come into your shop. Speak with them!", Speaker: Story.Name(npc), Target: $"npc:{npc}"));
    }

    private static void CompleteQuest(GameSession s, string quest, string next)
    {
        if (!s.CompletedQuestIds.Contains(quest)) s.CompletedQuestIds.Add(quest);
        s.ActiveQuestId = next;
    }

    private void Talk(GameSession s, ActionRequest req, DateTimeOffset now, List<GameEvent> events)
    {
        var targetId = req.TargetId;
        if (string.IsNullOrWhiteSpace(targetId)) throw GameRuleException.Malformed("targetId is required.");

        if (targetId.StartsWith("npc:", StringComparison.Ordinal))
        {
            var npc = targetId[4..];
            if (!Npcs.Order.Contains(npc)) throw GameRuleException.Invalid("INVALID_TARGET", $"Nobody called '{npc}' lives here.");
            if (s.PendingVisitor == npc)
            {
                RequireInRange(s, "shop", "shop");
                s.PendingVisitor = null;
                s.Npc(npc).Met = true;
                AddDialogue(s, now, events, Story.Name(npc), Story.Encounter(npc));
                var building = Npcs.BuildingFor(npc);
                var c = Config.CostFor(building);
                events.Add(new("quest", $"New objective: repair the {Label(building)} ({CostText(c)})."));
                return;
            }
            if (s.Npc(npc).Resolved)
            {
                RequireInRange(s, Npcs.BuildingFor(npc), "building");
                events.Add(new("dialogue", Story.Resolution(npc), Speaker: Story.Name(npc)));
                return;
            }
            throw GameRuleException.Invalid("NO_VISITOR", $"{Story.Name(npc)} isn't here right now.");
        }

        if (targetId == "cat")
        {
            RequireCat(s);
            s.Cat.Discovered = true;
            var text = s.Cat.Adopted
                ? (CatContent(s, now) ? "Your cat purrs and bumps your hand." : "Your cat is a little hungry and is waiting here. Some milk would help.")
                : Story.CatHungry;
            events.Add(new("cat", text, Speaker: "Cat"));
            return;
        }

        var obj = RequireInRange(s, targetId, "heartwood", "house", "dairy", "shop", "building");
        switch (obj.Type)
        {
            case "heartwood":
                if (!s.HeartwoodVisited)
                {
                    s.HeartwoodVisited = true;
                    s.ActiveQuestId ??= Quests.LearnTheLand; // never rewind an older save that already has a quest
                    AddDialogue(s, now, events, "Grandma", Story.HeartwoodJournal);
                    events.Add(new("quest", Story.QuestStart));
                }
                else
                {
                    events.Add(new("heartwood", Story.HeartwoodStatus(HeartwoodStage(s))));
                }
                break;
            case "house":
                events.Add(new("toast", "Grandma's cottage. It still smells of lavender and old books. (Press J to read your journal.)"));
                break;
            case "dairy":
                events.Add(new("toast", s.Cat.Unlocked
                    ? $"Farmer Joan: \"Fresh milk, {Config.MilkPrice} coins a bottle!\""
                    : "Farmer Joan: \"Not much call for milk these days. Come back if you ever need some.\""));
                break;
            case "shop":
                events.Add(new("toast", "My Shop. Sell your produce here."));
                break;
            default:
                events.Add(new("toast", s.IsRepaired(obj.Id) ? $"The {obj.Label} is open and welcoming." : $"The {obj.Label} is boarded up and dark."));
                break;
        }
    }

    private void Repair(GameSession s, ActionRequest req, DateTimeOffset now, List<GameEvent> events)
    {
        var obj = RequireInRange(s, req.TargetId, "building");
        var building = obj.Id;
        if (s.IsRepaired(building))
            throw GameRuleException.Conflict("ALREADY_REPAIRED", $"The {obj.Label} has already been restored.");
        if (RepairStoryBlock(s, building) is { } block)
            throw GameRuleException.Invalid("REPAIR_LOCKED", block);
        var cost = Config.CostFor(building);
        if (!HasResources(s, cost))
            throw GameRuleException.Invalid("INSUFFICIENT_RESOURCES", $"You need {CostText(cost)}. Still missing: {MissingText(s, cost)}.", new
            {
                required = cost,
                have = new { wood = s.Inventory.Wood, stone = s.Inventory.Stone, coins = s.Coins, flowers = s.Inventory.Flower }
            });

        s.Inventory.Wood -= cost.Wood;
        s.Inventory.Stone -= cost.Stone;
        s.Coins -= cost.Coins;
        s.Inventory.Flower -= cost.Flowers;
        s.RepairedBuildings.Add(building);
        var npc = Npcs.NpcFor(building);
        s.Npc(npc).Resolved = true;

        events.Add(new("repair", $"The {obj.Label} is restored!", Target: building));
        AddDialogue(s, now, events, Story.Name(npc), Story.Resolution(npc));
        AddDialogue(s, now, events, "Heartwood", Story.Memory(building));
        events.Add(new("heartwood", Story.HeartwoodStatus(HeartwoodStage(s)), Amount: HeartwoodStage(s)));

        switch (building)
        {
            case Buildings.Bakery:
                CompleteQuest(s, Quests.RestoreBakery, Quests.RestoreMuseum);
                s.Cat.Unlocked = true;
                s.Cat.X = World.CatSpawnX; s.Cat.Y = World.CatSpawnY;
                events.Add(new("cat", Story.CatDiscovered + " Quest: find something to feed it.", Speaker: "Cat"));
                break;
            case Buildings.Museum:
                CompleteQuest(s, Quests.RestoreMuseum, Quests.RestoreFlowerShop);
                break;
            case Buildings.FlowerShop:
                CompleteQuest(s, Quests.RestoreFlowerShop, Quests.WelcomeHome);
                s.Outcome = Outcomes.Completed;
                s.CompletedAt = now;
                s.Score = ComputeScore(s);
                if (s.Mode == GameModes.Story) s.Mode = GameModes.Completed;
                AddDialogue(s, now, events, "Grandma", Story.GrandmaFinal);
                events.Add(new("ending", Story.WelcomeHome, Amount: s.Score));
                break;
        }
    }

    private void BuyMilk(GameSession s, ActionRequest req, List<GameEvent> events)
    {
        RequireInRange(s, req.TargetId ?? "dairy", "dairy");
        if (!s.Cat.Unlocked) throw GameRuleException.Invalid("LOCKED", "The dairy isn't selling milk yet.");
        if (s.Coins < Config.MilkPrice)
            throw GameRuleException.Invalid("INSUFFICIENT_COINS", $"Milk costs {Config.MilkPrice} coins.");
        s.Coins -= Config.MilkPrice;
        s.Inventory.Milk++;
        s.Stats.MilkBought++;
        events.Add(new("item", $"Bought a bottle of milk (-{Config.MilkPrice} coins).", Amount: 1));
    }

    private void FeedCat(GameSession s, ActionRequest req, DateTimeOffset now, List<GameEvent> events)
    {
        RequireCat(s);
        if (s.Inventory.Milk < 1) throw GameRuleException.Invalid("NO_MILK", "You don't have any milk. Buy some at the dairy farm.");
        s.Inventory.Milk--;
        s.Cat.Discovered = true;
        s.Cat.LastFedAt = now;
        if (s.Cat.Friendship < Config.CatFriendshipThreshold) s.Cat.Friendship++;
        if (!s.Cat.Adopted && s.Cat.Friendship >= Config.CatFriendshipThreshold)
        {
            s.Cat.Adopted = true;
            s.Cat.X = s.Player.X; s.Cat.Y = s.Player.Y;
            events.Add(new("cat", Story.CatTrusts + " The cat will follow you now.", Speaker: "Cat", Amount: s.Cat.Friendship));
        }
        else if (s.Cat.Adopted)
            events.Add(new("cat", "Your cat laps up the milk happily. ♥", Speaker: "Cat", Amount: s.Cat.Friendship));
        else
            events.Add(new("cat", $"The cat drinks the milk. Friendship {s.Cat.Friendship}/{Config.CatFriendshipThreshold}.", Speaker: "Cat", Amount: s.Cat.Friendship));
    }

    private static void RequireCat(GameSession s)
    {
        if (!s.Cat.Unlocked) throw GameRuleException.Invalid("LOCKED", "There's no cat here yet.");
        if (World.Distance(s.Player.X, s.Player.Y, s.Cat.X, s.Cat.Y) > CatRadius + RangeTolerance)
            throw GameRuleException.Invalid("OUT_OF_RANGE", "Walk closer to the cat.");
    }

    private static void AddDialogue(GameSession s, DateTimeOffset now, List<GameEvent> events, string speaker, string text)
    {
        s.Journal.Add(new JournalEntry(now, speaker, text));
        events.Add(new("dialogue", text, Speaker: speaker));
    }

    public static string CostText(RepairCost c) =>
        $"{c.Wood} wood, {c.Stone} stone, {c.Coins} coins" + (c.Flowers > 0 ? $", {c.Flowers} flowers" : "");

    /// <summary>Only the resources the player is still short of, e.g. "1 wood, 15 coins".</summary>
    private static string MissingText(GameSession s, RepairCost c) => string.Join(", ", new[]
    {
        (c.Wood - s.Inventory.Wood, "wood"), (c.Stone - s.Inventory.Stone, "stone"),
        (c.Coins - s.Coins, "coins"), (c.Flowers - s.Inventory.Flower, "flowers"),
    }.Where(x => x.Item1 > 0).Select(x => $"{x.Item1} {x.Item2}"));

    private static string FormatSeconds(int seconds) => seconds >= 60
        ? $"{seconds / 60}:{seconds % 60:00}"
        : $"{seconds}s";
}
