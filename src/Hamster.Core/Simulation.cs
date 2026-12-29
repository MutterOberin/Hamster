namespace Hamster;

public sealed class Simulation : IHamster
{
    private readonly Dictionary<int, Room> rooms;
    private int roomId, carriedBatteries, energy = 100;
    private Direction direction;
    private readonly HashSet<int> visited;
    private readonly Action<Frame>? onAction;
    public Simulation(Level level, Action<Frame>? onAction = null, Snapshot? initial = null)
    {
        rooms = (initial?.Rooms ?? level.Rooms).ToDictionary(r => r.Id);
        roomId = initial?.RoomId ?? level.StartRoom;
        direction = initial?.Direction ?? level.StartDirection;
        carriedBatteries = initial?.CarriedBatteries ?? 0;
        energy = initial?.Energy ?? 100;
        visited = initial?.Visited is { } previous ? new HashSet<int>(previous) : new HashSet<int>();
        visited.Add(roomId);
        this.onAction = onAction;
    }
    public Snapshot GetSnapshot(string action = "Ready") => new(roomId, direction, carriedBatteries, energy, rooms.Values.ToList(), action, visited.ToList());
    private void Changed(string action, BatteryChange? change = null, int? visitedRoom = null, int? rotation = null) =>
        onAction?.Invoke(new Frame(roomId, direction, carriedBatteries, energy, action, change, visitedRoom, rotation));
    public void StepForward()
    {
        if (energy > 0 && rooms[roomId].Doors.TryGetValue(direction, out var target))
        {
            roomId = target; energy--;
            Changed("Step forward", visitedRoom: visited.Add(target) ? target : null);
        }
        else Changed(energy == 0 ? "No energy" : "Wall ahead");
    }
    public void TurnLeft()
    {
        int intermediate = ((int)direction * 90 + 315) % 360;
        direction = (Direction)(((int)direction + 3) % 4);
        Changed("Turn left", rotation: intermediate);
        Changed("Turn left");
    }
    public void TakeBatteries()
    {
        var room = rooms[roomId];
        int taken = Math.Min(100 - carriedBatteries, room.Batteries);
        carriedBatteries += taken; rooms[roomId] = room with { Batteries = room.Batteries - taken };
        Changed("Take batteries", taken == 0 ? null : new BatteryChange(roomId, room.Batteries - taken));
    }
    public void DepositBatteries()
    {
        var room = rooms[roomId];
        int batteries = checked(room.Batteries + carriedBatteries);
        rooms[roomId] = room with { Batteries = batteries };
        var change = carriedBatteries == 0 ? null : new BatteryChange(roomId, batteries);
        carriedBatteries = 0; Changed("Deposit batteries", change);
    }
    public void UseBatteries()
    {
        int used = Math.Min(carriedBatteries, (100 - energy + 4) / 5);
        carriedBatteries -= used; energy = Math.Min(100, energy + used * 5); Changed("Use batteries");
    }
    public bool IsWall() => !rooms[roomId].Doors.ContainsKey(direction);
    public bool IsRoomEmpty() => rooms[roomId].Batteries == 0;
    public bool IsRoomExit() => rooms[roomId].IsExit;
    public bool IsBatteryStorageFull() => carriedBatteries == 100;
    public bool IsBatteryStorageEmpty() => carriedBatteries == 0;
    public string GetRoomName() => rooms[roomId].Name;
}
