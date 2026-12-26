using System.Text.Json;
using System.Text.Json.Serialization;
using Hamster.Learning;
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
app.MapPost("/api/level", (LevelRequest request, LabSession session) =>
    Result(() => session.Load(request.Id)));
app.MapPost("/api/reset", (LabSession session) => Result(session.Reset));
app.MapPost("/api/action", (ActionRequest request, LabSession session) =>
    Result(() => session.Action(request.Action)));
app.MapPost("/api/run", (RunRequest request, LabSession session) =>
    Result(() => session.Run(request.Source)));
app.MapPost("/api/stop", (LabSession session) => Result(session.Stop));
app.Lifetime.ApplicationStopping.Register(() => app.Services.GetRequiredService<LabSession>().Stop());
app.Run();

static IResult Result(Func<SessionState> action)
{
    try { return Results.Ok(action()); }
    catch (InvalidOperationException ex) { return Results.BadRequest(new { error = ex.Message }); }
}

namespace Hamster.Web
{
    public sealed record LevelRequest(string Id);
    public sealed record ActionRequest(string Action);
    public sealed record RunRequest(string Source);
    public sealed record SessionState(string LevelId, Level Level, Snapshot Snapshot, bool Running, string Status, string? Error);
    public sealed record WorkerRequest(Level Level, Snapshot Initial, string Source);
    public sealed record WorkerMessage(string Kind, Snapshot? Snapshot = null, string? Error = null);

    public static class Wire
    {
        public static readonly JsonSerializerOptions Json = new()
        {
            PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
            Converters = { new JsonStringEnumConverter() }
        };
    }
}
