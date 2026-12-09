namespace LittleHaven.Api.Game;

/// <summary>All narrative text, kept in one place.</summary>
public static class Story
{
    public const string HeartwoodJournal =
        "Grandma's journal: \"The Heartwood keeps every memory of Willowmere. I could not wake it alone. " +
        "Tend the land, help our neighbours, and it may bloom again.\"";

    public const string QuestStart = "A new path opens. Learn the land: plant, water, gather, replant and sell.";

    public static string Encounter(string npc) => npc switch
    {
        Npcs.Mia => "Thank you for the fresh harvest. I wish I could bake again, but the bakery roof has fallen in.",
        Npcs.Sam => "These crops remind me of the old festivals. Our museum is falling apart, and the village's history is being lost.",
        Npcs.Rachel => "I would love to fill Willowmere with flowers again, but my shop needs repairs.",
        _ => ""
    };

    public static string Resolution(string npc) => npc switch
    {
        Npcs.Mia => "The ovens are warm again. Your grandma always said bread tastes better when shared.",
        Npcs.Sam => "The exhibits are safe. Perhaps the village can remember who it was.",
        Npcs.Rachel => "Look at the colors returning! The village feels alive.",
        _ => ""
    };

    public static string Memory(string building) => building switch
    {
        Buildings.Bakery => "A memory stirs in the Heartwood: Grandma and Mia's mother laughing over flour-dusted tables at dawn.",
        Buildings.Museum => "A memory stirs in the Heartwood: lanterns strung across the square for the first harvest festival.",
        Buildings.FlowerShop => "The Heartwood remembers everything at once - every bloom, every neighbour, every homecoming.",
        _ => ""
    };

    public static string Name(string npc) => npc switch
    {
        Npcs.Mia => "Mia",
        Npcs.Sam => "Sam",
        Npcs.Rachel => "Rachel",
        _ => npc
    };

    public static string HeartwoodStatus(int stage) => stage switch
    {
        0 => "The Heartwood is withered and grey, but you can feel it listening.",
        1 => "Fresh green leaves are budding along the Heartwood's branches.",
        2 => "The Heartwood's canopy is thick and green again. It hums softly.",
        _ => "The Heartwood is in full bloom. Petals drift over Willowmere."
    };

    public const string CatDiscovered = "A stray cat is sitting near the old path.";
    public const string CatHungry = "The stray cat looks at you with hungry eyes. Maybe some milk from the dairy farm?";
    public const string CatTrusts = "The cat trusts you now!";
    public const string GrandmaFinal =
        "I spent so long trying to bring this village back to what it used to be. But you have helped it become something new.";
    public const string WelcomeHome = "Welcome Home";
}
