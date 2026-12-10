using System.Diagnostics;
using System.Text.Json;
using LittleHaven.Api.Game;
using LittleHaven.Api.Hints;
using LittleHaven.Api.Storage;

namespace LittleHaven.Api.Api;

public static class GameEndpoints
{
    public static void MapGameEndpoints(this WebApplication app)
    {
        app.MapGet("/healthz", () => Results.Ok(new { status = "healthy" }));

        var api = app.MapGroup("/api");

        api.MapGet("/world", () => Results.Ok(new
        {
            width = World.Width,
            height = World.Height,
            tile = World.Tile,
            spawn = new { x = World.SpawnX, y = World.SpawnY },
            catSpawn = new { x = World.CatSpawnX, y = World.CatSpawnY },
            playerBox = new { offsetX = -5, offsetY = -6, w = 10, h = 6 },
            objects = World.Objects,
            solids = World.Solids,
            zones = World.Zones,
            props = World.Props,
        }));

        api.MapPost("/sessions", (GameService game, HttpContext ctx, CancellationToken ct) => Handle(ctx, async () =>
        {
            var s = await game.CreateAsync(ct);
            return Results.Created($"/api/sessions/{s.SessionId}", View(game, s, ctx));
        }));

        api.MapGet("/sessions/latest", (GameService game, HttpContext ctx, CancellationToken ct) => Handle(ctx, async () =>
        {
            var id = await game.LatestAsync(ct) ?? throw new GameRuleException(404, "SESSION_NOT_FOUND", "No saved sessions yet.");
            return Results.Ok(View(game, await game.GetAsync(id, ct), ctx));
        }));

        api.MapGet("/sessions/{id}", (string id, GameService game, HttpContext ctx, CancellationToken ct) => Handle(ctx, async () =>
            Results.Ok(View(game, await game.GetAsync(id, ct), ctx))));

        api.MapPost("/sessions/{id}/actions", (string id, GameService game, HttpContext ctx, CancellationToken ct) => Handle(ctx, async () =>
        {
            ActionRequest? request;
            try
            {
                request = await JsonSerializer.DeserializeAsync<ActionRequest>(ctx.Request.Body, SessionJson.Options, ct);
            }
            catch (JsonException ex)
            {
                throw GameRuleException.Malformed("Request body is not valid JSON for an action: " + ex.Message);
            }
            if (request is null) throw GameRuleException.Malformed("Request body is required.");
            var (session, events) = await game.ApplyAsync(id, request, ctx.TraceIdentifier, ct);
            return Results.Ok(new { requestId = ctx.TraceIdentifier, events, state = StateView.Build(session, game.Engine, game.Now) });
        }));

        api.MapPost("/sessions/{id}/freeplay", (string id, GameService game, HttpContext ctx, CancellationToken ct) => Handle(ctx, async () =>
        {
            var s = await game.StartFreePlayAsync(id, ct);
            return Results.Created($"/api/sessions/{s.SessionId}", View(game, s, ctx));
        }));

        api.MapPost("/sessions/{id}/hint", (string id, string? mode, GameService game, HintService hints, HttpContext ctx, CancellationToken ct) => Handle(ctx, async () =>
        {
            var s = await game.GetAsync(id, ct);
            return Results.Ok(await hints.GetAsync(s, mode, ctx.TraceIdentifier, ct));
        }));
    }

    private static object View(GameService game, GameSession s, HttpContext ctx) => StateView.Build(s, game.Engine, game.Now);

    private static async Task<IResult> Handle(HttpContext ctx, Func<Task<IResult>> action)
    {
        ctx.Response.Headers.CacheControl = "no-store";
        try
        {
            return await action();
        }
        catch (GameRuleException ex)
        {
            return Results.Json(new
            {
                error = new
                {
                    code = ex.Code,
                    message = ex.Message,
                    requestId = ctx.TraceIdentifier,
                    traceId = Activity.Current?.TraceId.ToString(),
                    details = ex.Details,
                }
            }, statusCode: ex.Status);
        }
    }
}
