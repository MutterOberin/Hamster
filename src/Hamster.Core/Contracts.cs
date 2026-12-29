namespace Hamster;

/// <summary>
/// Main Hamster Interface
/// </summary>
public interface IHamster
{
    /// <summary>
    /// Performs a step in forward direction
    /// </summary>
    void StepForward();

    /// <summary>
    /// Turns Left by 90 degrees
    /// </summary>
    void TurnLeft();

    /// <summary>
    /// Takes batteries from the current room into the battery storage.
    /// </summary>
    void TakeBatteries();

    /// <summary>
    /// Deposits all carried batteries into the current room.
    /// </summary>
    void DepositBatteries();

    /// <summary>
    /// Uses carried batteries to restore energy.
    /// </summary>
    void UseBatteries();

    /// <summary>
    /// Returns true if there is a wall directly in front of the hamster
    /// </summary>
    bool IsWall();

    /// <summary>
    /// Returns true if there are exactly 0 batteries in the current room
    /// </summary>
    bool IsRoomEmpty();

    /// <summary>
    /// Returns true if the current room is marked as an exit in the level.
    /// </summary>
    bool IsRoomExit();

    /// <summary>
    /// Returns true if the battery storage contains 100 batteries.
    /// </summary>
    bool IsBatteryStorageFull();

    /// <summary>
    /// Returns true if the battery storage is empty.
    /// </summary>
    bool IsBatteryStorageEmpty();

    /// <summary>
    /// Returns the name of the current room
    /// </summary>
    string GetRoomName();
}

/// <summary>Provides the hamster for the currently running program.</summary>
public static class HamsterWorld
{
    private static IHamster? current;
    public static IHamster Current => current ?? throw new InvalidOperationException("No hamster is running.");
    public static void Attach(IHamster hamster) => current = hamster;
}

public enum Direction { North, East, South, West }
public sealed record Room(int Id, int X, int Y, int Batteries, Dictionary<Direction, int> Doors, string Color = "#B8D5EA")
{
    public string Name { get; init; } = $"Room {Id}";
    public bool IsExit { get; init; }
}
public sealed record Level(string Name, string Description, int StartRoom, Direction StartDirection, List<Room> Rooms);
public sealed record Snapshot(int RoomId, Direction Direction, int CarriedBatteries, int Energy, List<Room> Rooms, string Action, List<int>? Visited = null);
public sealed record BatteryChange(int RoomId, int Batteries);
public sealed record Frame(int RoomId, Direction Direction, int CarriedBatteries, int Energy, string Action,
    BatteryChange? Change = null, int? VisitedRoomId = null, int? Rotation = null);
