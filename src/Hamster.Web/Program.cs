using System.Text.Json;
using System.Text.Json.Serialization;
using Hamster;
using Hamster.Web;

if (args.Contains("--worker"))
{
    ProgramWorker.Run();
    return;
}

var builder = WebApplication.CreateBuilder(args);
builder.Services.ConfigureHttpJsonOptions(options =>
    options.SerializerOptions.Converters.Add(new JsonStringEnumConverter()));
builder.Services.AddSingleton<LabSession>();
var app = builder.Build();
app.UseDefaultFiles();
app.UseStaticFiles();

app.MapGet("/api/levels", (LabSession session) => session.Levels.Select(pair =>
    new { id = pair.Key, name = pair.Value.Name, description = pair.Value.Description, size = pair.Value.Rooms.Count }));
app.MapGet("/api/state", (LabSession session) => session.State());
app.MapGet("/api/view", (long? since, LabSession session) => session.View(since));
app.MapPost("/api/level", (LevelRequest request, long? since, LabSession session) =>
    Result(() => session.Load(request.Id), session, since));
app.MapPost("/api/reset", (long? since, LabSession session) => Result(session.Reset, session, since));
app.MapPost("/api/action", (ActionRequest request, long? since, LabSession session) =>
    Result(() => session.Action(request.Action), session, since));
app.MapPost("/api/run", (RunRequest request, long? since, LabSession session) =>
    Result(() => session.Run(request.Source), session, since));
app.MapPost("/api/stop", (long? since, LabSession session) => Result(session.Stop, session, since));
app.Lifetime.ApplicationStopping.Register(() => app.Services.GetRequiredService<LabSession>().Stop());
app.Run();

static IResult Result(Func<SessionState> action, LabSession session, long? since)
{
    try { var state = action(); return since.HasValue ? Results.Ok(session.View(since)) : Results.Ok(state); }
    catch (InvalidOperationException ex) { return Results.BadRequest(new { error = ex.Message }); }
}

namespace Hamster.Web
{
    public sealed record LevelRequest(string Id);
    public sealed record ActionRequest(string Action);
    public sealed record RunRequest(string Source);
    public sealed record SessionState(string LevelId, Level Level, Snapshot Snapshot, bool Running, string Status, string? Error);
    public sealed record WorkerRequest(Level Level, Snapshot Initial, string Source);
    public sealed record ViewState(string SessionId, long Version, string LevelId, Level? Level, Frame Frame,
        List<GrainChange> Changes, List<int> Visited, bool Running, string Status, string? Error,
        string ConsoleOutput, bool ConsoleTruncated);
    public sealed record WorkerMessage(string Kind, Frame? Frame = null, string? Error = null, string? Text = null);

    public static class Wire
    {
        public static readonly JsonSerializerOptions Json = new()
        {
            PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
            Converters = { new JsonStringEnumConverter() }
        };
    }
}
