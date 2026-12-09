using LittleHaven.Api.Game;

namespace LittleHaven.Api.Storage;

/// <summary>
/// Persistence boundary. The default implementation is a durable file store; replace it with an adapter over the
/// supplied Week 5 storage without touching game rules.
/// </summary>
public interface ISessionStore
{
    Task<GameSession?> LoadAsync(string sessionId, CancellationToken ct = default);
    Task SaveAsync(GameSession session, CancellationToken ct = default);
    Task<string?> GetLatestSessionIdAsync(CancellationToken ct = default);
}
