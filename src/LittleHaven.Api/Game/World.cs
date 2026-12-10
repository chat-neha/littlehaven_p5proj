namespace LittleHaven.Api.Game;

public sealed record Rect(double X, double Y, double W, double H)
{
    public bool Intersects(Rect o) => X < o.X + o.W && X + W > o.X && Y < o.Y + o.H && Y + H > o.Y;
}

/// <summary>A static object on the map. (X, Y) is the interaction anchor; Bounds is the drawn footprint.</summary>
public sealed record WorldObject(
    string Id, string Type, string Label, double X, double Y, double InteractRadius, Rect Bounds, bool Solid);

public sealed record Zone(string Kind, Rect Area);

/// <summary>Non-interactable scenery (forest decor). Kind: pine, roundtree, boulder, stump, log. (X, Y) is the base/feet point.</summary>
public sealed record Prop(string Kind, double X, double Y);

/// <summary>
/// The single scroll-free map of Willowmere (40x30 tiles of 16px). Shared with the browser via GET /api/world,
/// so the client renders exactly the geometry the server validates against.
/// Rows (top to bottom): enchanted forest, house/farm/shop, dairy farm + Heartwood, bakery/museum/flower shop, meadow.
/// </summary>
public static class World
{
    public const int Tile = 16;
    public const int Width = 640;
    public const int Height = 480;
    public const double SpawnX = 14;
    public const double SpawnY = 234;
    public const double CatSpawnX = 172;
    public const double CatSpawnY = 424;

    /// <summary>Player collision box relative to the feet position.</summary>
    public static Rect PlayerBox(double x, double y) => new(x - 5, y - 6, 10, 6);

    public static readonly IReadOnlyList<WorldObject> Objects = BuildObjects();
    public static readonly IReadOnlyList<Zone> Zones =
    [
        new("forest", new Rect(0, 0, Width, 112)),
        new("path", new Rect(0, 112, Width, 28)),
        new("path", new Rect(0, 216, Width, 32)),
        new("plaza", new Rect(224, 248, 192, 72)),
        new("path", new Rect(0, 320, Width, 24)),
        new("path", new Rect(0, 414, Width, 20)),
        new("soil", new Rect(248, 152, 144, 64)),
        new("meadow", new Rect(0, 434, Width, 46)),
        new("path", new Rect(80, 208, 16, 8)),
        new("path", new Rect(528, 208, 16, 8)),
        new("path", new Rect(84, 408, 16, 6)),
        new("path", new Rect(312, 408, 16, 6)),
        new("path", new Rect(532, 408, 16, 6)),
        // small forest ponds (solid: the player walks around them)
        new("pond", new Rect(184, 66, 50, 30)),
        new("pond", new Rect(404, 30, 34, 20)),
        new("pond", new Rect(590, 58, 42, 34)),
    ];

    /// <summary>
    /// Forest scenery that cannot be interacted with. Placed clear of every tree/stone/flower interaction spot and the ponds;
    /// trunks and boulders get small solid footprints so they read as real objects.
    /// </summary>
    public static readonly IReadOnlyList<Prop> Props =
    [
        // back row of pines along the dense forest edge
        new("pine", 20, 26), new("pine", 176, 26), new("pine", 212, 26), new("pine", 250, 26), new("pine", 290, 26),
        new("pine", 352, 26), new("pine", 394, 26), new("pine", 440, 26), new("pine", 488, 26), new("pine", 536, 26),
        new("pine", 584, 26), new("pine", 624, 26),
        // a few round trees of other species, boulders, stumps and a fallen log
        new("roundtree", 172, 42), new("roundtree", 18, 100), new("roundtree", 244, 104), new("roundtree", 396, 104),
        new("boulder", 300, 96), new("boulder", 424, 72),
        new("stump", 164, 100), new("stump", 226, 42),
        new("log", 448, 106),
    ];

    // Declared after Zones and Props: static fields initialise in order, and the solids are built from both.
    public static readonly IReadOnlyList<Rect> Solids = BuildSolids();

    public static WorldObject? Find(string id) => Objects.FirstOrDefault(o => o.Id == id);

    public static bool InBounds(double x, double y) => x >= 5 && x <= Width - 5 && y >= 22 && y <= Height - 2;

    public static bool Collides(double x, double y)
    {
        var box = PlayerBox(x, y);
        return Solids.Any(s => s.Intersects(box));
    }

    /// <summary>True if the player box can slide from A to B without touching a solid (sampled every 2px).</summary>
    public static bool SegmentClear(double x0, double y0, double x1, double y1)
    {
        var steps = Math.Max(1, (int)Math.Ceiling(Distance(x0, y0, x1, y1) / 2));
        for (var i = 1; i <= steps; i++)
            if (Collides(x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps)) return false;
        return true;
    }

    /// <summary>A move is walkable if the straight line, or either axis-aligned L (how the client slides along walls), is clear.</summary>
    public static bool PathClear(double x0, double y0, double x1, double y1) =>
        SegmentClear(x0, y0, x1, y1) ||
        (SegmentClear(x0, y0, x1, y0) && SegmentClear(x1, y0, x1, y1)) ||
        (SegmentClear(x0, y0, x0, y1) && SegmentClear(x0, y1, x1, y1));

    public static double Distance(double x1, double y1, double x2, double y2)
    {
        var dx = x1 - x2; var dy = y1 - y2;
        return Math.Sqrt(dx * dx + dy * dy);
    }

    private static List<WorldObject> BuildObjects()
    {
        var list = new List<WorldObject>();
        // Enchanted forest: trees (left), stone (middle), flowers (right).
        (double x, double y)[] trees = [(48, 52), (96, 42), (144, 54), (72, 94), (124, 98)];
        for (var i = 0; i < trees.Length; i++)
            list.Add(new($"tree-{i + 1}", "tree", "Forest tree", trees[i].x, trees[i].y, 24,
                new Rect(trees[i].x - 12, trees[i].y - 30, 24, 32), false));
        (double x, double y)[] stones = [(264, 60), (320, 46), (376, 66)];
        for (var i = 0; i < stones.Length; i++)
            list.Add(new($"stone-{i + 1}", "stone", "Stone node", stones[i].x, stones[i].y, 24,
                new Rect(stones[i].x - 9, stones[i].y - 12, 18, 12), false));
        (double x, double y)[] flowers = [(464, 50), (512, 50), (560, 50), (464, 92), (512, 92), (560, 92)];
        for (var i = 0; i < flowers.Length; i++)
            list.Add(new($"flower-{i + 1}", "flower", "Flower patch", flowers[i].x, flowers[i].y, 20,
                new Rect(flowers[i].x - 8, flowers[i].y - 14, 16, 16), false));

        // Middle row: house, farm, my shop.
        list.Add(new("house", "house", "Grandma's cottage", 88, 214, 24, new Rect(40, 144, 96, 64), true));
        (double x, double y)[] plots = [(272, 172), (320, 172), (368, 172), (272, 206), (320, 206), (368, 206)];
        for (var i = 0; i < plots.Length; i++)
            list.Add(new($"plot-{i + 1}", "plot", "Farm plot", plots[i].x, plots[i].y, 20,
                new Rect(plots[i].x - 8, plots[i].y - 14, 16, 16), false));
        list.Add(new("shop", "shop", "My Shop", 536, 214, 26, new Rect(480, 144, 112, 64), true));

        // Heartwood plaza.
        list.Add(new("heartwood", "heartwood", "Heartwood Tree", 320, 312, 34, new Rect(264, 232, 112, 80), true));

        // Lower row: bakery, museum, flower shop.
        list.Add(new(Buildings.Bakery, "building", "Bakery", 92, 414, 26, new Rect(40, 344, 104, 64), true));
        list.Add(new(Buildings.Museum, "building", "Museum", 320, 414, 26, new Rect(264, 344, 112, 64), true));
        list.Add(new(Buildings.FlowerShop, "building", "Flower Shop", 540, 414, 26, new Rect(488, 344, 104, 64), true));

        // Dairy farm on the grass west of the Heartwood plaza. The anchor is the centre of the stall's solid footprint
        // (136..192 x 272..294) and the radius reaches every side, so milk can be bought from the front, back or ends.
        list.Add(new("dairy", "dairy", "Dairy Farm", 164, 283, 40, new Rect(136, 266, 56, 26), true));
        return list;
    }

    private static List<Rect> BuildSolids()
    {
        var solids = new List<Rect>
        {
            new(0, 0, Width, 16), // dense forest edge
            new(40, 156, 96, 52), // house
            new(480, 156, 112, 52), // my shop
            new(300, 290, 40, 16), // heartwood trunk
            new(246, 146, 148, 6), // farm fence, north side (the farm is entered from the west/east sides only)
            new(246, 214, 148, 6), // farm fence, south side
            new(40, 356, 104, 52), // bakery
            new(264, 356, 112, 52), // museum
            new(488, 356, 104, 52), // flower shop
            new(136, 272, 56, 22), // milk stall
            new(507, 292, 30, 7), // well's stone ring (drawn by well.js at bottom-centre 522,300)
            new(16, 272, 98, 30), // cow pen (west of the milk stall)
        };
        foreach (var z in Zones.Where(z => z.Kind == "pond")) solids.Add(z.Area);
        foreach (var p in Props)
            solids.Add(p.Kind switch
            {
                "boulder" => new Rect(p.X - 7, p.Y - 6, 14, 5),
                "stump" => new Rect(p.X - 4, p.Y - 4, 8, 3),
                "log" => new Rect(p.X - 9, p.Y - 4, 18, 4),
                _ => new Rect(p.X - 3, p.Y - 5, 6, 4), // tree trunks
            });
        foreach (var o in BuildObjects())
        {
            if (o.Type == "tree") solids.Add(new Rect(o.X - 4, o.Y - 7, 8, 6));
            if (o.Type == "stone") solids.Add(new Rect(o.X - 7, o.Y - 8, 14, 7));
        }
        return solids;
    }
}
