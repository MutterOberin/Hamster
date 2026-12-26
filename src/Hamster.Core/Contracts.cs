namespace Hamster.Learning;

/// <summary>Commands and observations available to a learner's program.</summary>
public interface IHamster
{
    void StepForward();
    void TurnLeft();
    void TakeGrains();
    void DepositGrains();
    void EatGrains();
    bool IsWall();
    bool IsRoomEmpty();
    bool IsMouthFull();
    bool IsMouthEmpty();
}

/// <summary>Provides the hamster for the currently running program.</summary>
public static class HamsterWorld
{
    private static IHamster? current;
    public static IHamster Current => current ?? throw new InvalidOperationException("No hamster is running.");
    public static void Attach(IHamster hamster) => current = hamster;
}

public enum Direction { North, East, South, West }
public sealed record Room(int Id, int X, int Y, int Grains, Dictionary<Direction, int> Doors);
public sealed record Level(string Name, string Description, int StartRoom, Direction StartDirection, List<Room> Rooms);
public sealed record Snapshot(int RoomId, Direction Direction, int Mouth, int Energy, List<Room> Rooms, string Action);
