using System.Collections.Concurrent;
using System.Diagnostics;
using System.Text.Json;
using LittleHaven.Api.Game;
using LittleHaven.Api.Observability;
using LittleHaven.Api.Storage;

namespace LittleHaven.Api;

/// <summary>
/// Orchestrates load -> validate/apply on a working copy -> persist. Each session is serialised behind its own lock,
/// so a sale or repair is applied exactly once and a rejected action never touches stored state.
/// </summary>
public sealed class GameService(ISessionStore store, GameEngine engine, TimeProvider time, ILogger<GameService> logger)
{
    private readonly ConcurrentDictionary<string, SemaphoreSlim> locks = new();

    public GameEngine Engine => engine;
    public DateTimeOffset Now => time.GetUtcNow();

    public static void ValidateId(string id)
    {
        if (!JsonFileSessionStore.SessionIdPattern().IsMatch(id))
            throw new GameRuleException(400, "INVALID_SESSION_ID", "Session ids are 32 lowercase hex characters.");
    }

    public async Task<GameSession> CreateAsync(CancellationToken ct)
    {
        var session = engine.NewSession(Guid.NewGuid().ToString("N"), Now);
        await store.SaveAsync(session, ct);
        logger.LogInformation("Created session {session_id}", session.SessionId);
        return session;
    }

    public async Task<GameSession> GetAsync(string id, CancellationToken ct)
    {
        ValidateId(id);
        return await store.LoadAsync(id, ct)
               ?? throw new GameRuleException(404, "SESSION_NOT_FOUND", $"No session '{id}'.");
    }

    public Task<string?> LatestAsync(CancellationToken ct) => store.GetLatestSessionIdAsync(ct);

    /// <summary>Creates a new free-play session from a completed one. The completed session is left untouched.</summary>
    public async Task<GameSession> StartFreePlayAsync(string id, CancellationToken ct)
    {
        var source = await GetAsync(id, ct);
        if (source.Outcome != Outcomes.Completed)
            throw GameRuleException.Conflict("NOT_COMPLETED", "Free play unlocks after the flower shop is restored.");
        var copy = Clone(source);
        copy.SessionId = Guid.NewGuid().ToString("N");
        copy.ParentSessionId = source.SessionId;
        copy.Mode = GameModes.FreePlay;
        copy.CreatedAt = copy.UpdatedAt = Now;
        copy.ProcessedActionIds = [];
        await store.SaveAsync(copy, ct);
        logger.LogInformation("Started free play session {session_id} from {parent_id}", copy.SessionId, source.SessionId);
        return copy;
    }

    public async Task<(GameSession Session, List<GameEvent> Events)> ApplyAsync(string id, ActionRequest request, string requestId, CancellationToken ct)
    {
        ValidateId(id);
        using var activity = Telemetry.Source.StartActivity("game.action");
        activity?.SetTag("session.id", id);
        activity?.SetTag("request.id", requestId);
        activity?.SetTag("action.type", request.Type);
        activity?.SetTag("action.target", request.TargetId);

        var gate = locks.GetOrAdd(id, _ => new SemaphoreSlim(1, 1));
        await gate.WaitAsync(ct);
        try
        {
            var stored = await store.LoadAsync(id, ct)
                         ?? throw new GameRuleException(404, "SESSION_NOT_FOUND", $"No session '{id}'.");
            var working = Clone(stored);
            var now = Now;
            List<GameEvent> events;
            try
            {
                events = engine.Apply(working, request, now);
            }
            catch (GameRuleException ex)
            {
                activity?.SetStatus(ActivityStatusCode.Error, ex.Code);
                activity?.SetTag("error.code", ex.Code);
                activity?.AddEvent(new ActivityEvent("action.rejected", tags: new ActivityTagsCollection
                {
                    ["error.code"] = ex.Code, ["http.status"] = ex.Status, ["request.id"] = requestId,
                }));
                logger.LogWarning("Action rejected: request_id={request_id} session_id={session_id} action={action} target={target} error_code={error_code} status={status} message={message}",
                    requestId, id, request.Type, request.TargetId, ex.Code, ex.Status, ex.Message);
                throw;
            }
            await store.SaveAsync(working, ct);
            activity?.AddEvent(new ActivityEvent("action.applied"));
            if (!string.Equals(request.Type, ActionTypes.Move, StringComparison.OrdinalIgnoreCase))
                logger.LogInformation("Action applied: request_id={request_id} session_id={session_id} action={action} target={target} coins={coins} quest={quest}",
                    requestId, id, request.Type, request.TargetId, working.Coins, working.ActiveQuestId);
            return (working, events);
        }
        finally
        {
            gate.Release();
        }
    }

    private static GameSession Clone(GameSession s) =>
        JsonSerializer.Deserialize<GameSession>(JsonSerializer.Serialize(s, JsonFileSessionStore.Json), JsonFileSessionStore.Json)!;
}
