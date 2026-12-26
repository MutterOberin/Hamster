namespace Hamster.Learning;

public sealed class Simulation : IHamster
{
    private readonly Dictionary<int, Room> rooms;
    private int roomId, mouth, energy = 100;
    private Direction direction;
    private readonly Action<Snapshot>? onAction;
    public Simulation(Level level, Action<Snapshot>? onAction = null, Snapshot? initial = null)
    {
        rooms = (initial?.Rooms ?? level.Rooms).ToDictionary(r => r.Id);
        roomId = initial?.RoomId ?? level.StartRoom;
        direction = initial?.Direction ?? level.StartDirection;
        mouth = initial?.Mouth ?? 0;
        energy = initial?.Energy ?? 100;
        this.onAction = onAction;
    }
    public Snapshot GetSnapshot(string action = "Ready") => new(roomId, direction, mouth, energy, rooms.Values.ToList(), action);
    private void Changed(string action) => onAction?.Invoke(GetSnapshot(action));
    public void StepForward()
    {
        if (energy > 0 && rooms[roomId].Doors.TryGetValue(direction, out var target)) { roomId = target; energy--; Changed("Step forward"); }
        else Changed(energy == 0 ? "No energy" : "Wall ahead");
    }
    public void TurnLeft() { direction = (Direction)(((int)direction + 3) % 4); Changed("Turn left"); }
    public void TakeGrains()
    {
        var room = rooms[roomId];
        int taken = Math.Min(100 - mouth, room.Grains);
        mouth += taken; rooms[roomId] = room with { Grains = room.Grains - taken }; Changed("Take grains");
    }
    public void DepositGrains()
    {
        var room = rooms[roomId];
        rooms[roomId] = room with { Grains = checked(room.Grains + mouth) }; mouth = 0; Changed("Deposit grains");
    }
    public void EatGrains()
    {
        int eaten = Math.Min(mouth, (100 - energy + 4) / 5);
        mouth -= eaten; energy = Math.Min(100, energy + eaten * 5); Changed("Eat grains");
    }
    public bool IsWall() => !rooms[roomId].Doors.ContainsKey(direction);
    public bool IsRoomEmpty() => rooms[roomId].Grains == 0;
    public bool IsMouthFull() => mouth == 100;
    public bool IsMouthEmpty() => mouth == 0;
}
