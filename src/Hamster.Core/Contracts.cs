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
    /// Takes the grains from the current room and puts them into the hamster's mouth.
    /// </summary>
    void TakeGrains();

    /// <summary>
    /// Deposits the grains from the hamster's mouth into the current room.
    /// </summary>
    void DepositGrains();

    /// <summary>
    /// Eats a grain from the hamster's mouth to restore its energy
    /// </summary>
    void EatGrains();

    /// <summary>
    /// Returns true if there is a wall directly in front of the hamster
    /// </summary>
    bool IsWall();

    /// <summary>
    /// Returns true if there are exactly 0 grains in the current room
    /// </summary>
    bool IsRoomEmpty();

    /// <summary>
    /// Returns true if there are 100 grains in the hamsters mouth
    /// </summary>
    bool IsMouthFull();

    /// <summary>
    /// Returns true if there are 0 grains in the hamsters mouth
    /// </summary>
    bool IsMouthEmpty();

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
public sealed record Room(int Id, int X, int Y, int Grains, Dictionary<Direction, int> Doors, string Color = "#B8D5EA")
{
    public string Name { get; init; } = $"Room {Id}";
}
public sealed record Level(string Name, string Description, int StartRoom, Direction StartDirection, List<Room> Rooms);
public sealed record Snapshot(int RoomId, Direction Direction, int Mouth, int Energy, List<Room> Rooms, string Action, List<int>? Visited = null);
public sealed record GrainChange(int RoomId, int Grains);
public sealed record Frame(int RoomId, Direction Direction, int Mouth, int Energy, string Action, GrainChange? Change = null, int? VisitedRoomId = null);
