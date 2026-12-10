using System.Globalization;
using System.Text.Json.Nodes;
using LittleHaven.Api.Game;
using Microsoft.Data.Sqlite;

namespace LittleHaven.Api.Storage;

/// <summary>
/// One row per session in a local SQLite database. The session is stored as its JSON document (so
/// <see cref="SessionMigrator"/> keeps upgrading old shapes on load), with the id, schema version and timestamps
/// alongside for querying. Each save is a single atomic upsert. Sessions are never deleted: New Game adds a row.
/// </summary>
public sealed class SqliteSessionStore : ISessionStore
{
    public const string DatabaseFileName = "littlehaven.db";

    private readonly string connectionString;
    private readonly ILogger<SqliteSessionStore> logger;

    public string DatabasePath { get; }

    /// <param name="directory">Folder holding the database. Legacy <c>&lt;sessionId&gt;.json</c> files found here are imported once.</param>
    public SqliteSessionStore(string directory, ILogger<SqliteSessionStore> logger)
    {
        directory = Path.GetFullPath(directory);
        Directory.CreateDirectory(directory);
        DatabasePath = Path.Combine(directory, DatabaseFileName);
        connectionString = new SqliteConnectionStringBuilder
        {
            DataSource = DatabasePath,
            Mode = SqliteOpenMode.ReadWriteCreate,
            DefaultTimeout = 30, // waits on a busy database instead of failing a concurrent save
        }.ToString();
        this.logger = logger;

        Initialize();
        ImportLegacyJsonFiles(directory);
    }

    private SqliteConnection Open()
    {
        var connection = new SqliteConnection(connectionString);
        connection.Open();
        return connection;
    }

    private void Initialize()
    {
        using var connection = Open();
        using var command = connection.CreateCommand();
        command.CommandText = """
            PRAGMA journal_mode = WAL;
            CREATE TABLE IF NOT EXISTS sessions (
                session_id     TEXT    NOT NULL PRIMARY KEY,
                schema_version INTEGER NOT NULL,
                document       TEXT    NOT NULL,
                created_at     TEXT    NOT NULL,
                updated_at     TEXT    NOT NULL,
                save_seq       INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS ix_sessions_save_seq ON sessions (save_seq);
            """;
        command.ExecuteNonQuery();
    }

    /// <summary>
    /// Copies sessions saved by the old JSON-file store into the database. Rows that already exist are left alone,
    /// so this is safe on every start. The JSON files are read only and never modified or deleted.
    /// </summary>
    private void ImportLegacyJsonFiles(string directory)
    {
        var files = new DirectoryInfo(directory).EnumerateFiles("*.json")
            .Where(f => SessionJson.SessionIdPattern().IsMatch(Path.GetFileNameWithoutExtension(f.Name)))
            .OrderBy(f => f.LastWriteTimeUtc) // oldest first, so "latest session" ordering is preserved
            .ToList();
        if (files.Count == 0) return;

        using var connection = Open();
        using var tx = connection.BeginTransaction();
        var imported = 0;
        foreach (var file in files)
        {
            var id = Path.GetFileNameWithoutExtension(file.Name);
            try
            {
                var text = File.ReadAllText(file.FullName);
                var doc = JsonNode.Parse(text)!.AsObject();
                var written = file.LastWriteTimeUtc.ToString("O", CultureInfo.InvariantCulture);
                using var command = connection.CreateCommand();
                command.Transaction = tx;
                command.CommandText = """
                    INSERT OR IGNORE INTO sessions (session_id, schema_version, document, created_at, updated_at, save_seq)
                    VALUES ($id, $version, $document, $createdAt, $updatedAt,
                            (SELECT COALESCE(MAX(save_seq), 0) + 1 FROM sessions));
                    """;
                command.Parameters.AddWithValue("$id", id);
                command.Parameters.AddWithValue("$version", doc["schemaVersion"]?.GetValue<int>() ?? 1);
                command.Parameters.AddWithValue("$document", text);
                command.Parameters.AddWithValue("$createdAt", doc["createdAt"]?.GetValue<string>() ?? written);
                command.Parameters.AddWithValue("$updatedAt", doc["updatedAt"]?.GetValue<string>() ?? written);
                imported += command.ExecuteNonQuery();
            }
            catch (Exception e) when (e is IOException or System.Text.Json.JsonException or InvalidOperationException)
            {
                logger.LogWarning(e, "Skipped legacy session file {file} during SQLite import", file.Name);
            }
        }
        tx.Commit();
        if (imported > 0)
            logger.LogInformation("Imported {count} legacy JSON session(s) into {database}", imported, DatabasePath);
    }

    private static void ValidateId(string id)
    {
        if (!SessionJson.SessionIdPattern().IsMatch(id)) throw new ArgumentException("Invalid session id.", nameof(id));
    }

    public async Task<GameSession?> LoadAsync(string sessionId, CancellationToken ct = default)
    {
        ValidateId(sessionId);
        await using var connection = Open();
        await using var command = connection.CreateCommand();
        command.CommandText = "SELECT document FROM sessions WHERE session_id = $id;";
        command.Parameters.AddWithValue("$id", sessionId);
        var text = await command.ExecuteScalarAsync(ct) as string;
        return text is null ? null : SessionJson.Deserialize(text, sessionId, logger);
    }

    public async Task SaveAsync(GameSession session, CancellationToken ct = default)
    {
        ValidateId(session.SessionId);
        await using var connection = Open();
        await using var command = connection.CreateCommand();
        command.CommandText = """
            INSERT INTO sessions (session_id, schema_version, document, created_at, updated_at, save_seq)
            VALUES ($id, $version, $document, $createdAt, $updatedAt,
                    (SELECT COALESCE(MAX(save_seq), 0) + 1 FROM sessions))
            ON CONFLICT (session_id) DO UPDATE SET
                schema_version = excluded.schema_version,
                document       = excluded.document,
                updated_at     = excluded.updated_at,
                save_seq       = excluded.save_seq;
            """;
        command.Parameters.AddWithValue("$id", session.SessionId);
        command.Parameters.AddWithValue("$version", session.SchemaVersion);
        command.Parameters.AddWithValue("$document", SessionJson.Serialize(session));
        command.Parameters.AddWithValue("$createdAt", session.CreatedAt.ToString("O", CultureInfo.InvariantCulture));
        command.Parameters.AddWithValue("$updatedAt", session.UpdatedAt.ToString("O", CultureInfo.InvariantCulture));
        await command.ExecuteNonQueryAsync(ct);
    }

    /// <summary>The most recently saved session (by save order, not game time).</summary>
    public async Task<string?> GetLatestSessionIdAsync(CancellationToken ct = default)
    {
        await using var connection = Open();
        await using var command = connection.CreateCommand();
        command.CommandText = "SELECT session_id FROM sessions ORDER BY save_seq DESC LIMIT 1;";
        return await command.ExecuteScalarAsync(ct) as string;
    }
}
