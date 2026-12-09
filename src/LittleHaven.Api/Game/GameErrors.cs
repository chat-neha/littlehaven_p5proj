namespace LittleHaven.Api.Game;

/// <summary>A rejected request. Thrown before any state is persisted, so stored state is unchanged.</summary>
public sealed class GameRuleException(int status, string code, string message, object? details = null) : Exception(message)
{
    public int Status { get; } = status;
    public string Code { get; } = code;
    public object? Details { get; } = details;

    public static GameRuleException Malformed(string message) => new(400, "MALFORMED_REQUEST", message);
    public static GameRuleException Invalid(string code, string message, object? details = null) => new(422, code, message, details);
    public static GameRuleException Conflict(string code, string message) => new(409, code, message);
}

public sealed record GameEvent(string Kind, string Text, string? Speaker = null, string? Target = null, int? Amount = null);
