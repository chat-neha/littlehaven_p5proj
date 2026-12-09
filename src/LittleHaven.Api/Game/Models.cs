namespace LittleHaven.Api.Game;

public static class GameModes
{
    public const string Story = "story";
    /// <summary>The assessed story session after the flower shop repair; every action is rejected.</summary>
    public const string Completed = "completed";
    /// <summary>A separate session cloned from a completed one so the player can keep farming.</summary>
    public const string FreePlay = "freeplay";
}

public static class Outcomes
{
    public const string InProgress = "in_progress";
    public const string Completed = "completed";
}

public static class Quests
{
    public const string LearnTheLand = "learn_the_land";
    public const string RestoreBakery = "restore_bakery";
    public const string RestoreMuseum = "restore_museum";
    public const string RestoreFlowerShop = "restore_flower_shop";
    public const string WelcomeHome = "welcome_home";
}

public static class Npcs
{
    public const string Mia = "mia";
    public const string Sam = "sam";
    public const string Rachel = "rachel";
    public static readonly string[] Order = [Mia, Sam, Rachel];

    public static string BuildingFor(string npc) => npc switch
    {
        Mia => Buildings.Bakery,
        Sam => Buildings.Museum,
        Rachel => Buildings.FlowerShop,
        _ => throw new ArgumentOutOfRangeException(nameof(npc))
    };

    public static string NpcFor(string building) => building switch
    {
        Buildings.Bakery => Mia,
        Buildings.Museum => Sam,
        Buildings.FlowerShop => Rachel,
        _ => throw new ArgumentOutOfRangeException(nameof(building))
    };
}

/// <summary>Authoritative persisted state for one play session.</summary>
public sealed class GameSession
{
    public int SchemaVersion { get; set; }
    public string SessionId { get; set; } = "";
    public string? ParentSessionId { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
    public string Mode { get; set; } = GameModes.Story;
    public string Outcome { get; set; } = Outcomes.InProgress;
    public int? Score { get; set; }
    public DateTimeOffset? CompletedAt { get; set; }

    public bool IntroComplete { get; set; }
    public bool HeartwoodVisited { get; set; }
    public string? ActiveQuestId { get; set; }
    public List<string> CompletedQuestIds { get; set; } = [];
    public TutorialProgress Tutorial { get; set; } = new();

    public int Coins { get; set; }
    public Inventory Inventory { get; set; } = new();
    public List<string> RepairedBuildings { get; set; } = [];
    public Dictionary<string, NpcFlags> NpcEncounterFlags { get; set; } = new();
    /// <summary>Customer currently waiting at My Shop to be spoken to.</summary>
    public string? PendingVisitor { get; set; }

    public PlayerState Player { get; set; } = new();
    public List<CropPlot> Plots { get; set; } = [];
    public List<RegrowPlot> Trees { get; set; } = [];
    public List<RegrowPlot> Flowers { get; set; } = [];
    public List<StoneNode> Stones { get; set; } = [];
    public CatState Cat { get; set; } = new();
    public SessionStats Stats { get; set; } = new();
    public List<JournalEntry> Journal { get; set; } = [];
    /// <summary>Ids of every accepted state-changing action, used to reject request replay.</summary>
    public List<string> ProcessedActionIds { get; set; } = [];

    public NpcFlags Npc(string id)
    {
        if (!NpcEncounterFlags.TryGetValue(id, out var flags))
            NpcEncounterFlags[id] = flags = new NpcFlags();
        return flags;
    }

    public bool IsRepaired(string building) => RepairedBuildings.Contains(building);
}

public sealed class TutorialProgress
{
    public bool Planted { get; set; }
    public bool Watered { get; set; }
    public bool Chopped { get; set; }
    public bool Mined { get; set; }
    public bool TreeReplanted { get; set; }
    public bool Harvested { get; set; }
    public bool Sold { get; set; }

    public bool ReadyForFirstSale => Planted && Watered && Chopped && Mined && TreeReplanted && Harvested;
}

public sealed class Inventory
{
    public int Carrot { get; set; }
    public int Strawberry { get; set; }
    public int Wood { get; set; }
    public int Stone { get; set; }
    public int Flower { get; set; }
    public int TreeSeed { get; set; }
    public int FlowerSeed { get; set; }
    public int Milk { get; set; }

    public int CountOf(string crop) => crop switch
    {
        Crops.Carrot => Carrot,
        Crops.Strawberry => Strawberry,
        _ => 0
    };

    public void Add(string crop, int amount)
    {
        switch (crop)
        {
            case Crops.Carrot: Carrot += amount; break;
            case Crops.Strawberry: Strawberry += amount; break;
            default: throw new ArgumentOutOfRangeException(nameof(crop));
        }
    }
}

public sealed class NpcFlags
{
    public bool Met { get; set; }
    public bool Resolved { get; set; }
}

public sealed class PlayerState
{
    public double X { get; set; } = World.SpawnX;
    public double Y { get; set; } = World.SpawnY;
    public string Facing { get; set; } = "right";
    public bool Moving { get; set; }
    public DateTimeOffset? LastMoveAt { get; set; }
}

public sealed class CropPlot
{
    public string Id { get; set; } = "";
    public string? CropType { get; set; }
    public DateTimeOffset? PlantedAt { get; set; }
    public DateTimeOffset? WateredAt { get; set; }
    public bool Harvested { get; set; }
}

/// <summary>Forest tree spot or flower patch: starts mature or empty, regrows via replant + water + timer.</summary>
public sealed class RegrowPlot
{
    public string Id { get; set; } = "";
    /// <summary>True for an original, fully grown tree/flower that has not been harvested yet.</summary>
    public bool Mature { get; set; }
    public DateTimeOffset? PlantedAt { get; set; }
    public DateTimeOffset? WateredAt { get; set; }
}

public sealed class StoneNode
{
    public string Id { get; set; } = "";
    public DateTimeOffset? MinedAt { get; set; }
}

public sealed class CatState
{
    public bool Unlocked { get; set; }
    public bool Discovered { get; set; }
    public int Friendship { get; set; }
    public bool Adopted { get; set; }
    public DateTimeOffset? LastFedAt { get; set; }
    public double X { get; set; } = World.CatSpawnX;
    public double Y { get; set; } = World.CatSpawnY;
}

public sealed class SessionStats
{
    public int CoinsEarned { get; set; }
    public int CropsSold { get; set; }
    public int CropsHarvested { get; set; }
    public int TreesReplanted { get; set; }
    public int FlowersReplanted { get; set; }
    public int MilkBought { get; set; }
}

public sealed record JournalEntry(DateTimeOffset At, string Speaker, string Text);
