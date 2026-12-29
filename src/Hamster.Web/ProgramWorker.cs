using System.Reflection;
using System.Text;
using System.Text.Json;
using Hamster;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;

namespace Hamster.Web;

public static class ProgramWorker
{
    public static void Run()
    {
        var channel = Console.Out;
        var channelLock = new object();
        void Send(WorkerMessage message)
        {
            lock (channelLock)
            {
                channel.WriteLine(JsonSerializer.Serialize(message, Wire.Json));
                channel.Flush();
            }
        }
        // Keep the worker's stdout reserved for messages sent to the web server.
        var programConsole = new ProgramConsoleWriter(text => Send(new WorkerMessage("output", Text: text)));
        Console.SetOut(programConsole);
        Console.SetError(programConsole);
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
            var simulation = new Simulation(request.Level, frame =>
            {
                Send(new WorkerMessage("frame", Frame: frame));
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

    private sealed class ProgramConsoleWriter(Action<string> send) : TextWriter
    {
        public override Encoding Encoding => Encoding.UTF8;

        public override void Write(char value) => send(value.ToString());
        public override void Write(char[] buffer, int index, int count) => Write(new string(buffer, index, count));
        public override void WriteLine() => Write(NewLine);
        public override void WriteLine(string? value) => Write((value ?? "") + NewLine);

        public override void Write(string? value)
        {
            if (string.IsNullOrEmpty(value)) return;
            const int chunkSize = 4096;
            for (int offset = 0; offset < value.Length;)
            {
                int count = Math.Min(chunkSize, value.Length - offset);
                if (offset + count < value.Length && char.IsHighSurrogate(value[offset + count - 1])
                    && char.IsLowSurrogate(value[offset + count])) count--;
                send(value.Substring(offset, count));
                offset += count;
            }
        }
    }
}
