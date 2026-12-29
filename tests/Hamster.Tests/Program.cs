using Hamster;

static void Check(bool condition, string message)
{
    if (!condition) throw new Exception(message);
}

var level = LevelLoader.Load(Path.Combine(AppContext.BaseDirectory, "courtyard.xml"));
Check(level.Rooms.Count == 16, "Expected 16 rooms.");
Check(level.Rooms[0].Name == "Room 1", "Unnamed XML rooms receive a default name.");
Check(level.Rooms.Select(r => r.Color).Distinct().Count() == 16, "Example rooms have individual colors.");
foreach (var room in level.Rooms)
{
    int expected = (room.X > 0 ? 1 : 0) + (room.X < 3 ? 1 : 0) +
                   (room.Y > 0 ? 1 : 0) + (room.Y < 3 ? 1 : 0);
    Check(room.Doors.Count == expected, $"Unexpected door count in room {room.Id}.");
}
var simulation = new Simulation(level);
Check(simulation.GetRoomName() == "Room 1", "Initial room name.");
Check(!simulation.IsWall() && simulation.IsMouthEmpty(), "Initial state.");
simulation.TakeGrains();
Check(simulation.GetSnapshot().Mouth == 6 && simulation.IsRoomEmpty(), "Taking grains.");
simulation.StepForward();
Check(simulation.GetSnapshot().RoomId == 2 && simulation.GetSnapshot().Energy == 99, "Moving east.");
Check(simulation.GetRoomName() == "Room 2", "Room name follows movement.");
simulation.TurnLeft();
Check(simulation.GetSnapshot().Direction == Direction.North && simulation.IsWall(), "Left turn.");
simulation.StepForward();
Check(simulation.GetSnapshot().RoomId == 2 && simulation.GetSnapshot().Energy == 99, "Wall blocks movement.");
Check(simulation.GetRoomName() == "Room 2", "Blocked movement preserves the room name.");
simulation.EatGrains();
Check(simulation.GetSnapshot().Mouth == 5 && simulation.GetSnapshot().Energy == 100, "Eating restores energy up to 100.");
simulation.DepositGrains();
Check(simulation.IsMouthEmpty() && simulation.GetSnapshot().Rooms.Single(r => r.Id == 2).Grains == 5, "Deposit.");

var largeRoom = new Room(1, 0, 0, 150, new Dictionary<Direction, int> { [Direction.East] = 2 });
var otherRoom = new Room(2, 1, 0, 0, new Dictionary<Direction, int> { [Direction.West] = 1 });
var capacity = new Simulation(new Level("Capacity", "", 1, Direction.East, new() { largeRoom, otherRoom }));
capacity.TakeGrains();
Check(capacity.IsMouthFull() && capacity.GetSnapshot().Rooms.Single(r => r.Id == 1).Grains == 50, "Mouth capacity.");
capacity.DepositGrains();
Check(capacity.GetSnapshot().Rooms.Single(r => r.Id == 1).Grains == 150, "Unlimited room storage.");

var invalidPath = Path.GetTempFileName();
try
{
    File.WriteAllText(invalidPath, """
        <level><header name="Invalid" size="2" startRoom="1" startDirection="East" />
        <rooms><room id="1" x="0" y="0"><door direction="East" to="2" /></room>
        <room id="2" x="1" y="0"><door direction="East" to="1" /></room></rooms></level>
        """);
    bool rejected = false;
    try { LevelLoader.Load(invalidPath); } catch (FormatException) { rejected = true; }
    Check(rejected, "Nonreciprocal doors must be rejected.");

    File.WriteAllText(invalidPath, """
        <level><header name="Named" size="3" startRoom="1" startDirection="East" />
        <rooms>
          <room id="1" name="  Entrance  " x="0" y="0" grains="2"><door direction="East" to="2" /></room>
          <room id="2" name="East Hall" x="1" y="0"><door direction="West" to="1" /><door direction="East" to="3" /></room>
          <room id="3" x="2" y="0"><door direction="West" to="2" /></room>
        </rooms></level>
        """);
    var namedLevel = LevelLoader.Load(invalidPath);
    var namedSimulation = new Simulation(namedLevel);
    IHamster namedHamster = namedSimulation;
    Check(namedHamster.GetRoomName() == "Entrance", "Explicit room names are trimmed.");
    namedHamster.TakeGrains();
    Check(namedHamster.GetRoomName() == "Entrance", "Grain changes preserve room names.");
    namedHamster.StepForward();
    Check(namedHamster.GetRoomName() == "East Hall", "Named room after moving.");
    var serialized = System.Text.Json.JsonSerializer.Serialize(namedSimulation.GetSnapshot());
    var restored = System.Text.Json.JsonSerializer.Deserialize<Snapshot>(serialized)!;
    Check(new Simulation(namedLevel, initial: restored).GetRoomName() == "East Hall", "Names survive snapshot serialization.");
    namedHamster.StepForward();
    Check(namedHamster.GetRoomName() == "Room 3", "Unnamed room fallback after moving.");
}
finally { File.Delete(invalidPath); }
Console.WriteLine("All Hamster core checks passed.");

// Movement notifications stay small even for a large level.
var largeRooms = new List<Room>();
for (int y = 0; y < 80; y++)
for (int x = 0; x < 200; x++)
{
    int id = y * 200 + x + 1;
    var doors = new Dictionary<Direction, int>();
    if (y > 0) doors[Direction.North] = id - 200;
    if (x < 199) doors[Direction.East] = id + 1;
    if (y < 79) doors[Direction.South] = id + 200;
    if (x > 0) doors[Direction.West] = id - 1;
    largeRooms.Add(new Room(id, x, y, id == 1 ? 12 : 0, doors));
}
var frames = new List<Frame>();
var large = new Simulation(new Level("Large", "", 1, Direction.East, largeRooms), frames.Add);
large.TakeGrains();
large.StepForward();
Check(frames.Count == 2 && frames[0].Change == new GrainChange(1, 0), "Grain change frame.");
Check(frames[1].RoomId == 2 && frames[1].Change is null, "Movement frame.");
Check(frames[1].VisitedRoomId == 2, "First visit is reported.");
large.TurnLeft(); large.TurnLeft(); large.StepForward();
Check(frames[^1].VisitedRoomId is null && large.GetSnapshot().Visited!.Count == 2, "Revisits are retained.");
Console.WriteLine("16,000-room simulation checks passed.");

var stress = LevelLoader.Load(Path.Combine(AppContext.BaseDirectory, "stress-128.xml"));
Check(stress.Rooms.Count == 128 * 128, "Stress level size.");
foreach (var room in stress.Rooms)
{
    int expected = (room.X > 0 ? 1 : 0) + (room.X < 127 ? 1 : 0) +
                   (room.Y > 0 ? 1 : 0) + (room.Y < 127 ? 1 : 0);
    Check(room.Doors.Count == expected, $"Stress room {room.Id} is missing a neighbor.");
}
Console.WriteLine("128 × 128 stress level checks passed.");
