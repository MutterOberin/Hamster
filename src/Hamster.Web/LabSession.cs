using System.Diagnostics;
using System.Text;
using System.Text.Json;
using Hamster;

namespace Hamster.Web;

public sealed class LabSession
{
    private readonly object gate = new();
    public IReadOnlyDictionary<string, Level> Levels { get; }
    private string levelId;
    private Snapshot snapshot;
    private int? rotation;
    private Process? process;
    private int generation;
    private string status = "Ready";
    private string? error;
    private const int ConsoleLimit = 32768;
    private readonly StringBuilder consoleOutput = new();
    private bool consoleTruncated;
    private long version = 1, fullVersion = 1;
    private readonly string sessionId = Guid.NewGuid().ToString("N");
    private readonly Dictionary<int, int> roomIndexes = new();
    private readonly Dictionary<int, long> changedAt = new();
    private readonly Dictionary<int, long> visitedAt = new();

    public LabSession(IWebHostEnvironment environment)
    {
        Levels = Directory.GetFiles(Path.Combine(environment.ContentRootPath, "Levels"), "*.xml")
            .OrderBy(p => p, StringComparer.Ordinal).ToDictionary(p => Path.GetFileNameWithoutExtension(p)!, LevelLoader.Load);
        if (Levels.Count == 0) throw new InvalidOperationException("No levels found.");
        levelId = Levels.Keys.First();
        snapshot = new Simulation(Levels[levelId]).GetSnapshot();
        IndexRooms();
        visitedAt[snapshot.RoomId] = version;
    }
    private void IndexRooms()
    {
        roomIndexes.Clear();
        for (int i = 0; i < snapshot.Rooms.Count; i++) roomIndexes[snapshot.Rooms[i].Id] = i;
    }
    private Snapshot CurrentSnapshot() => snapshot with { Visited = visitedAt.Keys.ToList() };
    private SessionState Current() => new(levelId, Levels[levelId], CurrentSnapshot(), process is not null, status, error);
    public SessionState State() { lock (gate) return Current(); }
    public ViewState View(long? since)
    {
        lock (gate)
        {
            bool full = !since.HasValue || since < fullVersion || since > version;
            var level = full ? Levels[levelId] with { Rooms = snapshot.Rooms } : null;
            var changes = full ? new List<BatteryChange>() : changedAt
                .Where(pair => pair.Value > since!.Value)
                .Select(pair => new BatteryChange(pair.Key, snapshot.Rooms[roomIndexes[pair.Key]].Batteries)).ToList();
            var visited = full ? visitedAt.Keys.ToList() : visitedAt
                .Where(pair => pair.Value > since!.Value).Select(pair => pair.Key).ToList();
            return new ViewState(sessionId, version, levelId, level,
                new Frame(snapshot.RoomId, snapshot.Direction, snapshot.CarriedBatteries, snapshot.Energy, snapshot.Action, Rotation: rotation),
                changes, visited, process is not null, status, error, consoleOutput.ToString(), consoleTruncated);
        }
    }
    private void ApplyFrame(Frame frame)
    {
        version++;
        rotation = frame.Rotation;
        if (frame.VisitedRoomId is int visited) visitedAt.TryAdd(visited, version);
        var rooms = snapshot.Rooms;
        if (frame.Change is { } change)
        {
            int index = roomIndexes[change.RoomId];
            rooms = new List<Room>(rooms);
            rooms[index] = rooms[index] with { Batteries = change.Batteries };
            changedAt[change.RoomId] = version;
        }
        snapshot = new Snapshot(frame.RoomId, frame.Direction, frame.CarriedBatteries, frame.Energy, rooms, frame.Action);
    }
    public SessionState Load(string id)
    {
        lock (gate)
        {
            if (!Levels.ContainsKey(id)) throw new InvalidOperationException("Unknown level.");
            StopLocked();
            levelId = id;
            return ResetLocked();
        }
    }
    private SessionState ResetLocked()
    {
        snapshot = new Simulation(Levels[levelId]).GetSnapshot();
        rotation = null;
        IndexRooms();
        changedAt.Clear();
        fullVersion = ++version;
        visitedAt.Clear();
        visitedAt[snapshot.RoomId] = version;
        status = "Ready"; error = null;
        ClearConsole();
        return Current();
    }
    private void ClearConsole()
    {
        consoleOutput.Clear();
        consoleTruncated = false;
    }
    private void AppendConsole(string text)
    {
        consoleOutput.Append(text);
        if (consoleOutput.Length > ConsoleLimit)
        {
            int remove = consoleOutput.Length - ConsoleLimit;
            if (char.IsLowSurrogate(consoleOutput[remove])) remove++;
            consoleOutput.Remove(0, remove);
            consoleTruncated = true;
        }
        version++;
    }
    public SessionState Reset() { lock (gate) { StopLocked(); return ResetLocked(); } }
    public SessionState Action(string action)
    {
        lock (gate)
        {
            if (process is not null) throw new InvalidOperationException("Stop the program before using manual controls.");
            Frame? frame = null;
            var simulation = new Simulation(Levels[levelId], f => frame = f, CurrentSnapshot());
            switch (action)
            {
                case "step": simulation.StepForward(); break;
                case "left": simulation.TurnLeft(); break;
                case "take": simulation.TakeBatteries(); break;
                case "deposit": simulation.DepositBatteries(); break;
                case "use": simulation.UseBatteries(); break;
                default: throw new InvalidOperationException("Unknown action.");
            }
            ApplyFrame(frame!);
            status = "Ready"; error = null;
            return Current();
        }
    }
    public SessionState Run(string source)
    {
        lock (gate)
        {
            if (process is not null) throw new InvalidOperationException("A program is already running.");
            if (string.IsNullOrWhiteSpace(source)) throw new InvalidOperationException("Enter a C# program first.");
            var start = new ProcessStartInfo("dotnet")
            {
                RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true,
                UseShellExecute = false, CreateNoWindow = true
            };
            start.ArgumentList.Add(typeof(LabSession).Assembly.Location);
            start.ArgumentList.Add("--worker");
            var child = Process.Start(start) ?? throw new InvalidOperationException("Could not start the program runner.");
            process = child;
            int run = ++generation;
            status = "Running"; error = null;
            ClearConsole();
            version++;
            var request = new WorkerRequest(Levels[levelId], CurrentSnapshot(), source);
            _ = ReadWorker(child, run, request);
            return Current();
        }
    }
    private async Task ReadWorker(Process child, int run, WorkerRequest request)
    {
        try
        {
            var stderr = child.StandardError.ReadToEndAsync();
            await child.StandardInput.WriteLineAsync(JsonSerializer.Serialize(request, Wire.Json));
            child.StandardInput.Close();
            string? line;
            bool terminal = false;
            while ((line = await child.StandardOutput.ReadLineAsync()) is not null)
            {
                WorkerMessage? message;
                try { message = JsonSerializer.Deserialize<WorkerMessage>(line, Wire.Json); }
                catch (JsonException) { continue; }
                if (message is null) continue;
                lock (gate)
                {
                    if (run != generation) return;
                    if (message.Kind == "frame" && message.Frame is not null) ApplyFrame(message.Frame);
                    if (message.Kind == "output" && message.Text is not null) AppendConsole(message.Text);
                    if (message.Kind == "done") { status = "Finished"; terminal = true; version++; }
                    if (message.Kind == "error") { status = "Error"; error = message.Error; terminal = true; version++; }
                }
            }
            await child.WaitForExitAsync();
            var diagnostic = await stderr;
            lock (gate)
            {
                if (run == generation && !terminal)
                {
                    status = "Error"; error = string.IsNullOrWhiteSpace(diagnostic) ? "Program runner exited unexpectedly." : diagnostic; version++;
                }
            }
        }
        catch (Exception ex)
        {
            lock (gate) if (run == generation) { status = "Error"; error = ex.Message; version++; }
        }
        finally
        {
            lock (gate) { if (run == generation) { process = null; rotation = null; version++; } }
            child.Dispose();
        }
    }
    private void StopLocked()
    {
        if (process is null) return;
        var child = process;
        process = null; generation++;
        rotation = null;
        try { if (!child.HasExited) child.Kill(entireProcessTree: true); }
        catch (InvalidOperationException) { }
        status = "Stopped"; error = null;
        version++;
    }
    public SessionState Stop() { lock (gate) { StopLocked(); return Current(); } }
}
