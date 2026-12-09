namespace LittleHaven.Api.Game;

/// <summary>Tunable balancing values. Bound from the "Game" configuration section.</summary>
public sealed class GameConfig
{
    public int CarrotGrowSeconds { get; set; } = 120;
    public int StrawberryGrowSeconds { get; set; } = 300;
    public int SaplingGrowSeconds { get; set; } = 120;
    public int FlowerGrowSeconds { get; set; } = 120;
    public int StoneCooldownSeconds { get; set; } = 30;

    public int CarrotPrice { get; set; } = 15;
    public int StrawberryPrice { get; set; } = 40;
    public int MilkPrice { get; set; } = 10;
    public int StartingCoins { get; set; } = 0;

    public int WoodPerChop { get; set; } = 2;
    public int TreeSeedsPerChop { get; set; } = 1;
    public int StonePerMine { get; set; } = 1;
    public int FlowerSeedsPerPluck { get; set; } = 2;

    public int CatFriendshipThreshold { get; set; } = 3;
    public int CatContentMinutes { get; set; } = 10;

    /// <summary>Movement speed used by the client; the server allows generous slack on top.</summary>
    public double PlayerSpeed { get; set; } = 80;
    public double MoveSlackPixels { get; set; } = 48;

    public RepairCost Bakery { get; set; } = new() { Wood = 3, Stone = 2, Coins = 30 };
    public RepairCost Museum { get; set; } = new() { Wood = 5, Stone = 3, Coins = 60 };
    public RepairCost FlowerShop { get; set; } = new() { Wood = 7, Stone = 4, Coins = 90, Flowers = 6 };

    public int GrowSecondsFor(string cropType) => cropType switch
    {
        Crops.Carrot => CarrotGrowSeconds,
        Crops.Strawberry => StrawberryGrowSeconds,
        _ => throw new ArgumentOutOfRangeException(nameof(cropType))
    };

    public int PriceFor(string item) => item switch
    {
        Crops.Carrot => CarrotPrice,
        Crops.Strawberry => StrawberryPrice,
        _ => throw new ArgumentOutOfRangeException(nameof(item))
    };

    public RepairCost CostFor(string building) => building switch
    {
        Buildings.Bakery => Bakery,
        Buildings.Museum => Museum,
        Buildings.FlowerShop => FlowerShop,
        _ => throw new ArgumentOutOfRangeException(nameof(building))
    };
}

public sealed class RepairCost
{
    public int Wood { get; set; }
    public int Stone { get; set; }
    public int Coins { get; set; }
    public int Flowers { get; set; }
}

public static class Crops
{
    public const string Carrot = "carrot";
    public const string Strawberry = "strawberry";
    public static readonly string[] All = [Carrot, Strawberry];
}

public static class Buildings
{
    public const string Bakery = "bakery";
    public const string Museum = "museum";
    public const string FlowerShop = "flower_shop";
    public static readonly string[] Repairable = [Bakery, Museum, FlowerShop];
}
