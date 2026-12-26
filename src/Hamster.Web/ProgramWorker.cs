using System.Reflection;
using System.Text.Json;
using Hamster.Learning;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;

namespace Hamster.Web;

public static class ProgramWorker
{
    public static void Run()
    {
        var channel = Console.Out;
        Console.SetOut(TextWriter.Null);
        void Send(WorkerMessage message)
        {
            channel.WriteLine(JsonSerializer.Serialize(message, Wire.Json));
            channel.Flush();
        }
        try
        {
            var request = JsonSerializer.Deserialize<WorkerRequest>(Console.ReadLine() ?? "", Wire.Json)
                ?? throw new InvalidOperationException("Missing program request.");
            var tree = CSharpSyntaxTree.ParseText(request.Source);
            var paths = ((string?)AppContext.GetData("TRUSTED_PLATFORM_ASSEMBLIES") ?? "")
                .Split(Path.PathSeparator, StringSplitOptions.RemoveEmptyEntries)
                .Append(typeof(IHamster).Assembly.Location).Distinct(StringComparer.OrdinalIgnoreCase);
            var references = paths.Select(path => MetadataReference.CreateFromFile(path));
            var compilation = CSharpCompilation.Create("LearnerProgram", new[] { tree }, references,
                new CSharpCompilationOptions(OutputKind.ConsoleApplication));
            using var image = new MemoryStream();
            var result = compilation.Emit(image);
            if (!result.Success)
            {
                Send(new WorkerMessage("error", Error: string.Join(Environment.NewLine,
                    result.Diagnostics.Where(d => d.Severity == DiagnosticSeverity.Error).Select(d => d.ToString()))));
                return;
            }
            var simulation = new Simulation(request.Level, snapshot =>
            {
                Send(new WorkerMessage("snapshot", snapshot));
                Thread.Sleep(220);
            }, request.Initial);
            HamsterWorld.Attach(simulation);
            var assembly = Assembly.Load(image.ToArray());
            var entry = assembly.EntryPoint ?? throw new InvalidOperationException("Program needs an entry point.");
            var value = entry.Invoke(null, entry.GetParameters().Length == 0 ? null : new object[] { Array.Empty<string>() });
            if (value is Task task) task.GetAwaiter().GetResult();
            Send(new WorkerMessage("done"));
        }
        catch (Exception ex)
        {
            Send(new WorkerMessage("error", Error: (ex is TargetInvocationException ? ex.InnerException ?? ex : ex).Message));
        }
    }
}
