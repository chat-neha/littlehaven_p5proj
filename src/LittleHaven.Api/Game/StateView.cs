namespace LittleHaven.Api.Game;

public sealed record QuestStep(string Id, string Label, bool Done);
public sealed record QuestView(string Id, string Title, string Objective, IReadOnlyList<QuestStep> Steps);

/// <summary>Builds the GET session response. Everything is derived from stored authoritative state + server time.</summary>
public static class StateView
{
    public static object Build(GameSession s, GameEngine engine, DateTimeOffset now)
    {
        var cfg = engine.Config;
        return new
        {
            s.SessionId,
            s.ParentSessionId,
            s.SchemaVersion,
            s.Mode,
            s.Outcome,
            s.Score,
            s.CompletedAt,
            ServerTime = now,
            s.CreatedAt,
            s.UpdatedAt,
            s.IntroComplete,
            s.HeartwoodVisited,
            s.ActiveQuestId,
            ActiveQuest = ActiveQuest(s, engine),
            SideQuest = CatQuest(s, engine, now),
            s.CompletedQuestIds,
            s.Coins,
            Inventory = new
            {
                s.Inventory.Carrot,
                s.Inventory.Strawberry,
                s.Inventory.Wood,
                s.Inventory.Stone,
                s.Inventory.Flower,
                s.Inventory.TreeSeed,
                s.Inventory.FlowerSeed,
                s.Inventory.Milk,
                CatFriendship = s.Cat.Friendship,
                s.Coins,
            },
            s.RepairedBuildings,
            HeartwoodStage = GameEngine.HeartwoodStage(s),
            s.NpcEncounterFlags,
            s.PendingVisitor,
            PlayerPosition = new { s.Player.X, s.Player.Y, s.Player.Facing, s.Player.Moving },
            Plots = s.Plots.Select(p =>
            {
                var readyAt = engine.CropReadyAt(p);
                var status = GameEngine.CropStatus(p, readyAt, now);
                return new
                {
                    p.Id, p.CropType, p.PlantedAt, p.WateredAt, p.Harvested, ReadyAt = readyAt, Status = status,
                    Mature = status == "mature",
                    RemainingSeconds = status == "growing" ? Math.Ceiling((readyAt!.Value - now).TotalSeconds) : 0
                };
            }),
            Trees = s.Trees.Select(t => Regrow(t, engine.RegrowReadyAt(t, cfg.SaplingGrowSeconds), now)),
            Flowers = s.Flowers.Select(f => Regrow(f, engine.RegrowReadyAt(f, cfg.FlowerGrowSeconds), now)),
            Stones = s.Stones.Select(n =>
            {
                var at = engine.StoneAvailableAt(n);
                return new { n.Id, n.MinedAt, AvailableAt = at, Available = at is null || at <= now };
            }),
            Cat = new
            {
                s.Cat.Unlocked,
                s.Cat.Discovered,
                s.Cat.Friendship,
                FriendshipThreshold = cfg.CatFriendshipThreshold,
                s.Cat.Adopted,
                Following = engine.CatFollowing(s, now),
                Content = engine.CatContent(s, now),
                s.Cat.LastFedAt,
                ContentUntil = s.Cat.LastFedAt?.AddMinutes(cfg.CatContentMinutes),
                CatPosition = new { s.Cat.X, s.Cat.Y },
            },
            MilkQuantity = s.Inventory.Milk,
            DairyMilkPrice = cfg.MilkPrice,
            Prices = new { Carrot = cfg.CarrotPrice, Strawberry = cfg.StrawberryPrice },
            GrowSeconds = new { Carrot = cfg.CarrotGrowSeconds, Strawberry = cfg.StrawberryGrowSeconds, Sapling = cfg.SaplingGrowSeconds, Flower = cfg.FlowerGrowSeconds },
            Repairs = Buildings.Repairable.ToDictionary(b => b, b =>
            {
                var cost = cfg.CostFor(b);
                var block = s.IsRepaired(b) ? null : GameEngine.RepairStoryBlock(s, b);
                return new
                {
                    Cost = cost,
                    Repaired = s.IsRepaired(b),
                    StoryUnlocked = block is null && !s.IsRepaired(b),
                    HasResources = GameEngine.HasResources(s, cost),
                    CanRepair = !s.IsRepaired(b) && block is null && GameEngine.HasResources(s, cost) && s.Mode != GameModes.Completed,
                    LockedReason = block,
                };
            }),
            s.Stats,
            s.Journal,
        };
    }

    private static object Regrow(RegrowPlot p, DateTimeOffset? readyAt, DateTimeOffset now)
    {
        var status = GameEngine.RegrowStatus(p, readyAt, now);
        return new
        {
            p.Id, p.PlantedAt, p.WateredAt, ReadyAt = readyAt, Status = status, Mature = status == "mature",
            RemainingSeconds = status == "growing" ? Math.Ceiling((readyAt!.Value - now).TotalSeconds) : 0
        };
    }

    public static QuestView? ActiveQuest(GameSession s, GameEngine engine)
    {
        var cfg = engine.Config;
        QuestView Restore(string id, string title, string npc, string building, bool needsSale)
        {
            var cost = cfg.CostFor(building);
            var met = s.Npc(npc).Met;
            var steps = new List<QuestStep>();
            if (needsSale)
                steps.Add(new("sell", "Sell produce at My Shop - a customer may visit", met || s.PendingVisitor == npc));
            steps.Add(new("talk", $"Speak with {Story.Name(npc)} at My Shop", met));
            steps.Add(new("gather", $"Gather {GameEngine.CostText(cost)}", GameEngine.HasResources(s, cost) || s.IsRepaired(building)));
            steps.Add(new("repair", $"Repair the {World.Find(building)!.Label}", s.IsRepaired(building)));
            return Make(id, title, steps);
        }

        return s.ActiveQuestId switch
        {
            Quests.LearnTheLand => Make(Quests.LearnTheLand, "Level 1 - Learn the Land",
            [
                new("plant", "Plant a crop on the farm", s.Tutorial.Planted),
                new("water", "Water your crop", s.Tutorial.Watered),
                new("chop", "Chop a tree in the forest", s.Tutorial.Chopped),
                new("mine", "Mine some stone", s.Tutorial.Mined),
                new("replant", "Replant and water a tree seed", s.Tutorial.TreeReplanted),
                new("harvest", "Harvest a grown crop", s.Tutorial.Harvested),
                new("sell", "Sell produce at My Shop", s.Tutorial.Sold),
            ]),
            Quests.RestoreBakery => Restore(Quests.RestoreBakery, "Level 2 - The Bakery", Npcs.Mia, Buildings.Bakery, false),
            Quests.RestoreMuseum => Restore(Quests.RestoreMuseum, "Level 3 - The Museum", Npcs.Sam, Buildings.Museum, true),
            Quests.RestoreFlowerShop => Restore(Quests.RestoreFlowerShop, "Level 4 - The Flower Shop", Npcs.Rachel, Buildings.FlowerShop, true),
            Quests.WelcomeHome => new QuestView(Quests.WelcomeHome, "Welcome Home",
                "Willowmere is alive again. Keep farming and enjoy the village!", []),
            _ => null
        };
    }

    private static QuestView Make(string id, string title, List<QuestStep> steps) =>
        new(id, title, steps.FirstOrDefault(x => !x.Done)?.Label ?? "All done!", steps);

    private static QuestView? CatQuest(GameSession s, GameEngine engine, DateTimeOffset now)
    {
        if (!s.Cat.Unlocked) return null;
        var t = engine.Config.CatFriendshipThreshold;
        if (s.Cat.Adopted)
            return new QuestView("cat_care", "Companion Cat",
                engine.CatContent(s, now) ? "Your cat is content and following you." : "Your cat is hungry and waiting. Feed it some milk.", []);
        var steps = new List<QuestStep>
        {
            new("milk", "Buy milk at the Dairy Farm", s.Inventory.Milk > 0 || s.Cat.Friendship > 0),
            new("feed", $"Feed the stray cat ({s.Cat.Friendship}/{t})", s.Cat.Friendship >= t),
        };
        return Make("befriend_cat", "A Stray Cat", steps);
    }
}
