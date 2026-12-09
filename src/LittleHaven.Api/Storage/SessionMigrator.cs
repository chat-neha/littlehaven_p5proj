using System.Text.Json.Nodes;

namespace LittleHaven.Api.Storage;

/// <summary>
/// Explicit, ordered, forward-only migrations applied to stored JSON on load.
/// v1: base game (farming, forest, shop, repairs).
/// v2: companion cat + dairy farm (cat block, milk inventory, milk stats).
/// Upgraded documents are written back in the new shape on the next successful save.
/// </summary>
public static class SessionMigrator
{
    public const int CurrentVersion = 2;

    private static readonly SortedDictionary<int, Action<JsonObject>> Migrations = new()
    {
        [2] = doc =>
        {
            var inv = doc["inventory"] as JsonObject ?? new JsonObject();
            inv["milk"] ??= 0;
            doc["inventory"] = inv;
            doc["cat"] ??= new JsonObject
            {
                ["unlocked"] = false, ["discovered"] = false, ["friendship"] = 0, ["adopted"] = false,
                ["lastFedAt"] = null, ["x"] = Game.World.CatSpawnX, ["y"] = Game.World.CatSpawnY,
            };
            // Players who already repaired the bakery under v1 get the cat unlocked immediately.
            if (doc["repairedBuildings"] is JsonArray repaired && repaired.Any(r => r?.GetValue<string>() == Game.Buildings.Bakery))
                doc["cat"]!["unlocked"] = true;
            var stats = doc["stats"] as JsonObject ?? new JsonObject();
            stats["milkBought"] ??= 0;
            doc["stats"] = stats;
        },
    };

    /// <returns>True if the document was changed.</returns>
    public static bool Migrate(JsonObject doc)
    {
        var version = doc["schemaVersion"]?.GetValue<int>() ?? 1;
        if (version > CurrentVersion)
            throw new InvalidOperationException($"Stored session schema v{version} is newer than this server (v{CurrentVersion}).");
        var changed = false;
        foreach (var (target, migrate) in Migrations)
        {
            if (target <= version) continue;
            migrate(doc);
            doc["schemaVersion"] = target;
            version = target;
            changed = true;
        }
        return changed;
    }
}
