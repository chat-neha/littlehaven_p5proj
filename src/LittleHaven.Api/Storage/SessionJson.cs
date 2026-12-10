using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using LittleHaven.Api.Game;

namespace LittleHaven.Api.Storage;

/// <summary>Serializer settings and session-id rules shared by the API and every storage implementation.</summary>
public static partial class SessionJson
{
    public static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web) { WriteIndented = true };

    [GeneratedRegex("^[a-f0-9]{32}$")]
    public static partial Regex SessionIdPattern();

    public static string Serialize(GameSession session) => JsonSerializer.Serialize(session, Options);

    /// <summary>Parses a stored document, applies forward migrations, and deserializes it.</summary>
    public static GameSession Deserialize(string text, string sessionId, ILogger logger)
    {
        var doc = JsonNode.Parse(text)!.AsObject();
        var from = doc["schemaVersion"]?.GetValue<int>() ?? 1;
        if (SessionMigrator.Migrate(doc))
            logger.LogInformation("Migrated session {session_id} from schema v{from} to v{to}", sessionId, from, SessionMigrator.CurrentVersion);
        return doc.Deserialize<GameSession>(Options)!;
    }
}
