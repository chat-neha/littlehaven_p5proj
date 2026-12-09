using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using LittleHaven.Api.Game;

namespace LittleHaven.Api.Storage;

/// <summary>
/// One JSON document per session on disk. Writes go to a temp file then atomically replace the original, so a crash
/// mid-write never leaves a torn session. Sessions are never deleted: New Game simply creates another document.
/// </summary>
public sealed partial class JsonFileSessionStore : ISessionStore
{
    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { WriteIndented = true };

    private readonly string directory;
    private readonly ILogger<JsonFileSessionStore> logger;

    public JsonFileSessionStore(string directory, ILogger<JsonFileSessionStore> logger)
    {
        this.directory = Path.GetFullPath(directory);
        this.logger = logger;
        Directory.CreateDirectory(this.directory);
    }

    [GeneratedRegex("^[a-f0-9]{32}$")]
    public static partial Regex SessionIdPattern();

    private string PathFor(string id)
    {
        if (!SessionIdPattern().IsMatch(id)) throw new ArgumentException("Invalid session id.", nameof(id));
        return Path.Combine(directory, id + ".json");
    }

    public async Task<GameSession?> LoadAsync(string sessionId, CancellationToken ct = default)
    {
        var path = PathFor(sessionId);
        if (!File.Exists(path)) return null;
        var text = await File.ReadAllTextAsync(path, ct);
        var doc = JsonNode.Parse(text)!.AsObject();
        var from = doc["schemaVersion"]?.GetValue<int>() ?? 1;
        if (SessionMigrator.Migrate(doc))
            logger.LogInformation("Migrated session {session_id} from schema v{from} to v{to}", sessionId, from, SessionMigrator.CurrentVersion);
        return doc.Deserialize<GameSession>(Json);
    }

    public async Task SaveAsync(GameSession session, CancellationToken ct = default)
    {
        var path = PathFor(session.SessionId);
        var temp = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
        await File.WriteAllTextAsync(temp, JsonSerializer.Serialize(session, Json), ct);
        // On Windows a scanner/indexer can briefly hold the just-written destination, so the atomic replace is retried.
        for (var attempt = 1; ; attempt++)
        {
            try { File.Move(temp, path, overwrite: true); return; }
            catch (Exception e) when (e is UnauthorizedAccessException or IOException && attempt < 8)
            {
                await Task.Delay(15 * attempt, ct);
            }
        }
    }

    public Task<string?> GetLatestSessionIdAsync(CancellationToken ct = default)
    {
        var latest = new DirectoryInfo(directory).EnumerateFiles("*.json")
            .Where(f => SessionIdPattern().IsMatch(Path.GetFileNameWithoutExtension(f.Name)))
            .OrderByDescending(f => f.LastWriteTimeUtc)
            .FirstOrDefault();
        return Task.FromResult(latest is null ? null : Path.GetFileNameWithoutExtension(latest.Name));
    }
}
