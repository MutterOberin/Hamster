using Hamster.Learning;

static void Check(bool condition, string message)
{
    if (!condition) throw new Exception(message);
}

var level = LevelLoader.Load(Path.Combine(AppContext.BaseDirectory, "courtyard.xml"));
Check(level.Rooms.Count == 16, "Expected 16 rooms.");
foreach (var room in level.Rooms)
{
    int expected = (room.X > 0 ? 1 : 0) + (room.X < 3 ? 1 : 0) +
                   (room.Y > 0 ? 1 : 0) + (room.Y < 3 ? 1 : 0);
    Check(room.Doors.Count == expected, $"Unexpected door count in room {room.Id}.");
}
var simulation = new Simulation(level);
Check(!simulation.IsWall() && simulation.IsMouthEmpty(), "Initial state.");
simulation.TakeGrains();
Check(simulation.GetSnapshot().Mouth == 6 && simulation.IsRoomEmpty(), "Taking grains.");
simulation.StepForward();
Check(simulation.GetSnapshot().RoomId == 2 && simulation.GetSnapshot().Energy == 99, "Moving east.");
simulation.TurnLeft();
Check(simulation.GetSnapshot().Direction == Direction.North && simulation.IsWall(), "Left turn.");
simulation.StepForward();
Check(simulation.GetSnapshot().RoomId == 2 && simulation.GetSnapshot().Energy == 99, "Wall blocks movement.");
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
}
finally { File.Delete(invalidPath); }
Console.WriteLine("All Hamster core checks passed.");
