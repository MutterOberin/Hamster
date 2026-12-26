# Hamster lab

## Run locally

Install the .NET 7 SDK specified in `global.json`, then run these commands from the repository root.

```powershell
dotnet run --project src/Hamster.Web/Hamster.Web.csproj --urls http://localhost:5178
```

Open [Hamster lab](http://localhost:5178). Select a level, use the manual controls, or edit and run the C# example. Reset restores the level's initial state. Stop interrupts a running program while preserving its latest position and grains.

Run the core checks with

```powershell
dotnet run --project tests/Hamster.Tests/Hamster.Tests.csproj
```

The solution is `Hamster.sln`. To build all projects with a single MSBuild node, run

```powershell
dotnet build Hamster.sln -m:1
```

## Learner programs

Programs are ordinary C# console programs with a `Main` entry point. Reference `Hamster.Core` when developing a program in a separate C# project. The editor compiles source with Roslyn and runs the resulting assembly in a separate local process. The SDK's Roslyn assemblies are used at build time and copied with the web application.

```csharp
using Hamster.Learning;

class Program
{
    static void Main()
    {
        IHamster hamster = HamsterWorld.Current;
        if (!hamster.IsWall())
            hamster.StepForward();
    }
}
```

The interface exposes `StepForward`, `TurnLeft`, `TakeGrains`, `DepositGrains`, and `EatGrains`. Queries are `IsWall`, `IsRoomEmpty`, `IsMouthFull`, and `IsMouthEmpty`.

The initial simulation rules use 100 energy points. A successful step costs one point. Turning and grain actions are free. A blocked step or a step with no energy leaves the hamster in place. Taking grains fills the mouth up to 100. Depositing transfers the entire mouth contents. Eating consumes as many carried grains as needed to reach 100 energy, restoring five points per grain and capping the result at 100. These choices can be adjusted as the model evolves.

The lab has one shared session and is intended for local use with trusted learner programs. Programs execute with the permissions of the local application. The separate process enables stopping loops and reporting failures.

## XML levels

Place XML files in `src/Hamster.Web/Levels`. Each file appears in the level selector when the application starts. The filename without its extension is the level ID.

```xml
<level>
  <header name="Two rooms" size="2" startRoom="1" startDirection="East">
    <description>A small example.</description>
  </header>
  <rooms>
    <room id="1" x="0" y="0" grains="6">
      <door direction="East" to="2" />
    </room>
    <room id="2" x="1" y="0" grains="0">
      <door direction="West" to="1" />
    </room>
  </rooms>
</level>
```

Room IDs and coordinates must be unique. Coordinates increase eastward and southward. Each room has one to four doors, with directions `North`, `East`, `South`, or `West`. Doors must point to an adjacent room with a reciprocal door. The header's size must match the room count. Grains default to zero when omitted.

The included `courtyard.xml` has 16 rooms in a 4 × 4 grid, with doors between every pair of orthogonal neighbors.

## Project layout

- `src/Hamster.Core` contains the learner interface, XML loader, and simulation.
- `src/Hamster.Web` hosts the HTTP API, program runner, levels, and browser assets.
- `tests/Hamster.Tests` runs dependency-free checks of the core model.
