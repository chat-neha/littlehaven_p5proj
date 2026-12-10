using System.Diagnostics;
using LittleHaven.Api.Game;
using LittleHaven.Api.Observability;
using Microsoft.Extensions.Options;

namespace LittleHaven.Api.Hints;

public static class HintModes
{
    public const string Success = "success";
    public const string Validation = "validation";
    public const string Timeout = "timeout";
    public static readonly string[] All = [Success, Validation, Timeout];
}

public sealed class HintOptions
{
    /// <summary>Default simulated provider behaviour: success | validation | timeout.</summary>
    public string Mode { get; set; } = HintModes.Success;
    public int TimeoutMs { get; set; } = 800;
}

public sealed record HintRequest(string QuestId, string StepId, string Context);
public sealed record HintResponse(string Hint, string Source, string? FallbackReason, string QuestId, string StepId, string RequestId);

public interface IHintProvider
{
    Task<string?> GetHintAsync(HintRequest request, string mode, CancellationToken ct);
}

/// <summary>
/// Simulated external hint handoff. "success" returns a friendly hint, "validation" returns a payload that fails
/// validation, "timeout" never answers within the deadline. It has no access to game state beyond the request.
/// </summary>
public sealed class SimulatedHintProvider : IHintProvider
{
    public async Task<string?> GetHintAsync(HintRequest request, string mode, CancellationToken ct)
    {
        switch (mode)
        {
            case HintModes.Timeout:
                await Task.Delay(TimeSpan.FromSeconds(30), ct);
                return null;
            case HintModes.Validation:
                return "<script>" + new string('?', 600); // deliberately invalid (markup + too long)
            default:
                await Task.Delay(40, ct);
                return $"The Heartwood whispers: {request.Context}";
        }
    }
}

/// <summary>Read-only: builds a hint from state, calls the provider, validates, and falls back. Never mutates state.</summary>
public sealed class HintService(IHintProvider provider, IOptions<HintOptions> options, ILogger<HintService> logger)
{
    public async Task<HintResponse> GetAsync(GameSession s, string? modeOverride, string requestId, CancellationToken ct)
    {
        var mode = modeOverride ?? options.Value.Mode;
        if (!HintModes.All.Contains(mode))
            throw new GameRuleException(400, "INVALID_ARGUMENT", "mode must be success, validation or timeout.");

        var (questId, stepId, text) = HintCatalog.For(s);
        using var activity = Telemetry.Source.StartActivity("hint.request");
        activity?.SetTag("hint.mode", mode);
        activity?.SetTag("request.id", requestId);
        activity?.SetTag("session.id", s.SessionId);

        using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        cts.CancelAfter(options.Value.TimeoutMs);
        string? reason = null;
        string? hint = null;
        try
        {
            hint = await provider.GetHintAsync(new HintRequest(questId, stepId, text), mode, cts.Token);
            if (!IsValid(hint)) { reason = "validation"; hint = null; }
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            reason = "timeout";
        }

        if (reason is not null)
        {
            activity?.AddEvent(new ActivityEvent("hint.fallback", tags: new ActivityTagsCollection { ["reason"] = reason }));
            logger.LogWarning("Hint fallback used: request_id={request_id} session_id={session_id} reason={reason} quest={quest} step={step}",
                requestId, s.SessionId, reason, questId, stepId);
            return new HintResponse(text, "fallback", reason, questId, stepId, requestId);
        }
        logger.LogInformation("Hint served: request_id={request_id} session_id={session_id} quest={quest} step={step}",
            requestId, s.SessionId, questId, stepId);
        return new HintResponse(hint!, "provider", null, questId, stepId, requestId);
    }

    private static bool IsValid(string? hint) =>
        !string.IsNullOrWhiteSpace(hint) && hint.Length <= 300 && !hint.Contains('<') && !hint.Contains('>');
}

public static class HintCatalog
{
    public static (string QuestId, string StepId, string Text) For(GameSession s)
    {
        if (!s.IntroComplete) return ("intro", "intro", "Finish the introduction to arrive in Willowmere.");
        if (!s.HeartwoodVisited) return ("explore", "heartwood", "Walk to the great withered tree in the middle of the village and press E.");
        var t = s.Tutorial;
        switch (s.ActiveQuestId)
        {
            case Quests.LearnTheLand:
                if (!t.Planted) return (Quests.LearnTheLand, "plant", "Stand by an empty farm plot and press E to plant a carrot - it grows fastest.");
                if (!t.Watered) return (Quests.LearnTheLand, "water", "Crops only grow once watered. Press E on your planted crop.");
                if (!t.Chopped) return (Quests.LearnTheLand, "chop", "While your crop grows, chop a tree in the forest (top left) for wood and a seed.");
                if (!t.Mined) return (Quests.LearnTheLand, "mine", "Mine a grey stone in the middle of the forest.");
                if (!t.TreeReplanted) return (Quests.LearnTheLand, "replant", "Plant your tree seed on an empty forest spot, then press E again to water it.");
                if (!t.Harvested) return (Quests.LearnTheLand, "harvest", "When the countdown finishes, press E on the crop to harvest it.");
                return (Quests.LearnTheLand, "sell", "Take your harvest to My Shop (right of the farm) and sell it.");
            case Quests.RestoreBakery:
            case Quests.RestoreMuseum:
            case Quests.RestoreFlowerShop:
                var building = s.ActiveQuestId switch
                {
                    Quests.RestoreBakery => Buildings.Bakery,
                    Quests.RestoreMuseum => Buildings.Museum,
                    _ => Buildings.FlowerShop
                };
                var npc = Npcs.NpcFor(building);
                if (s.PendingVisitor == npc) return (s.ActiveQuestId, "talk", $"{Story.Name(npc)} is waiting in My Shop. Go and talk to them.");
                if (!s.Npc(npc).Met) return (s.ActiveQuestId, "sell", "Sell some produce at My Shop - a new customer may visit.");
                if (building == Buildings.FlowerShop && s.Inventory.Flower < 6)
                    return (s.ActiveQuestId, "gather", "Pluck flowers in the top-right meadow and replant the seeds - you need 6 flowers.");
                return (s.ActiveQuestId, "gather", "Gather wood, stone and coins, then press E at the building's door to repair it.");
            default:
                if (s.Cat.Unlocked && !s.Cat.Adopted)
                    return ("befriend_cat", "feed", "Buy milk at the dairy farm (west of the Heartwood) and feed the stray cat near the bakery.");
                return (Quests.WelcomeHome, "free_play", "Willowmere is home now. Keep farming, or visit your neighbours.");
        }
    }
}
