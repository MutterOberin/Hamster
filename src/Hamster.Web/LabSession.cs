using System.Diagnostics;
using System.Text.Json;
using Hamster.Learning;

namespace Hamster.Web;

public sealed class LabSession
{
    private readonly object gate = new();
    public IReadOnlyDictionary<string, Level> Levels { get; }
    private string levelId;
    private Snapshot snapshot;
    private Process? process;
    private int generation;
    private string status = "Ready";
    private string? error;

    public LabSession(IWebHostEnvironment environment)
    {
        Levels = Directory.GetFiles(Path.Combine(environment.ContentRootPath, "Levels"), "*.xml")
            .OrderBy(p => p, StringComparer.Ordinal).ToDictionary(p => Path.GetFileNameWithoutExtension(p)!, LevelLoader.Load);
        if (Levels.Count == 0) throw new InvalidOperationException("No levels found.");
        levelId = Levels.Keys.First();
        snapshot = new Simulation(Levels[levelId]).GetSnapshot();
    }
    private SessionState Current() => new(levelId, Levels[levelId], snapshot, process is not null, status, error);
    public SessionState State() { lock (gate) return Current(); }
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
        status = "Ready"; error = null;
        return Current();
    }
    public SessionState Reset() { lock (gate) { StopLocked(); return ResetLocked(); } }
    public SessionState Action(string action)
    {
        lock (gate)
        {
            if (process is not null) throw new InvalidOperationException("Stop the program before using manual controls.");
            var simulation = new Simulation(Levels[levelId], initial: snapshot);
            switch (action)
            {
                case "step": simulation.StepForward(); break;
                case "left": simulation.TurnLeft(); break;
                case "take": simulation.TakeGrains(); break;
                case "deposit": simulation.DepositGrains(); break;
                case "eat": simulation.EatGrains(); break;
                default: throw new InvalidOperationException("Unknown action.");
            }
            snapshot = simulation.GetSnapshot(action switch
            {
                "step" => simulation.GetSnapshot().RoomId != snapshot.RoomId ? "Step forward" : snapshot.Energy == 0 ? "No energy" : "Wall ahead",
                "left" => "Turn left", "take" => "Take grains", "deposit" => "Deposit grains", _ => "Eat grains"
            });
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
            var request = new WorkerRequest(Levels[levelId], snapshot, source);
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
                    if (message.Kind == "snapshot" && message.Snapshot is not null) snapshot = message.Snapshot;
                    if (message.Kind == "done") { status = "Finished"; terminal = true; }
                    if (message.Kind == "error") { status = "Error"; error = message.Error; terminal = true; }
                }
            }
            await child.WaitForExitAsync();
            var diagnostic = await stderr;
            lock (gate)
            {
                if (run == generation && !terminal)
                {
                    status = "Error"; error = string.IsNullOrWhiteSpace(diagnostic) ? "Program runner exited unexpectedly." : diagnostic;
                }
            }
        }
        catch (Exception ex)
        {
            lock (gate) if (run == generation) { status = "Error"; error = ex.Message; }
        }
        finally
        {
            lock (gate) { if (run == generation) process = null; }
            child.Dispose();
        }
    }
    private void StopLocked()
    {
        if (process is null) return;
        var child = process;
        process = null; generation++;
        try { if (!child.HasExited) child.Kill(entireProcessTree: true); }
        catch (InvalidOperationException) { }
        status = "Stopped"; error = null;
    }
    public SessionState Stop() { lock (gate) { StopLocked(); return Current(); } }
}
