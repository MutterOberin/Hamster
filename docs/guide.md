# Hamster lab

## Run locally

Install the .NET 11 SDK specified in `global.json`, then run these commands from the repository root.

```powershell
dotnet run --project src/Hamster.Web/Hamster.Web.csproj --urls http://localhost:5178
```

Open [Hamster lab](http://localhost:5178). The home page introduces the workspace. The level viewer provides manual controls and program execution. The program editor saves source in browser storage, and the viewer runs the saved program. Reset restores the level's initial state. Stop interrupts a running program while preserving its latest position and batteries.

Each room uses a PNG from `assets/images/maze_tiles` matching its doors. The filename suffix lists north, east, south, and west in that order. Each tile fills one grid cell. The viewer uses a dark grid with blue door markers while a tile loads or if it cannot load. Battery sprites show available batteries. The viewer currently ignores level colors.

The transparent areas of the room tiles reveal a world-aligned background grid. Each grid cell matches one room tile. The grid is hidden at very low zoom levels. Room artwork and battery markers are dimmed throughout the viewer. Unexplored rooms are darker until the rover visits them. Resetting or loading a level clears the visit history, with the starting room marked as explored.

Battery sprites load on demand from the 64, 128, and 256 pixel wide PNGs. The viewer chooses a resolution using the room's displayed width and screen pixel density. At close zoom levels it shows the exact battery count beside the sprites.

The viewer uses the eight transparent rover sprites in `assets/images/Rover_*.png`. Their angles are measured clockwise from north. A left turn displays the 45° sprite before reaching the next 90° direction. At very low zoom or while a sprite loads, the viewer uses a position marker.

Drag the map to pan. Use the mouse wheel, pinch gesture, or zoom buttons to zoom. Fit shows the whole level, Locate centers on the robot, and Follow keeps the camera centered as it moves. With the map focused, use the arrow keys to pan, plus and minus to zoom, 0 to fit, and F to locate.

The canvas indexes rooms by position and draws the visible area. The viewer downloads the full level when needed and receives compact updates for movement and changed batteries during execution.

Run the core checks with

```powershell
dotnet run --project tests/Hamster.Tests/Hamster.Tests.csproj
```

The viewport and editor file checks use Node.js's built-in test runner.

```powershell
node --test tests/map.test.cjs tests/rover.test.cjs tests/maze-tiles.test.cjs tests/room-visibility.test.cjs tests/batteries.test.cjs tests/program-files.test.mjs tests/editor-files-ui.test.mjs tests/console-output-ui.test.mjs
```

The solution is `Hamster.sln`. To build all projects with a single MSBuild node, run

```powershell
dotnet build Hamster.sln -m:1
```

After a Debug build, run the console integration check with

```powershell
node --test tests/console-output.test.mjs
```

Set `HAMSTER_WEB_DLL` to the built web DLL if using a custom build output directory.

## Editor files

Open a `.cs` file in the program editor to link it to the editor. **Save** writes changes to the linked file, and **Refresh from disk** reads that same file again. **Save as** chooses a different file. The editor asks before replacing unsaved edits or overwriting a file changed on disk. Browser drafts are still saved automatically for use in the viewer.

Linked files require a browser with the File System Access API, such as a current Chromium-based browser, on localhost or HTTPS. Other browsers can import a `.cs` file and download the edited source. They cannot refresh or overwrite the original file. A restored file link may ask for permission again.

## Learner programs

Programs are ordinary C# console programs with a `Main` entry point. Reference `Hamster.Core` when developing a program in a separate C# project. The editor compiles source with Roslyn and runs the resulting assembly in a separate local process. The SDK's Roslyn assemblies are used at build time and copied with the web application.

```csharp
using Hamster;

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

The interface exposes `StepForward`, `TurnLeft`, `TakeBatteries`, `DepositBatteries`, and `UseBatteries`. Queries are `IsWall`, `IsRoomEmpty`, `IsRoomExit`, `IsBatteryStorageFull`, `IsBatteryStorageEmpty`, and `GetRoomName`. `IsRoomExit()` returns true when the current room is marked as an exit. `GetRoomName()` returns the current room's name as a string.

The initial simulation rules use 100 energy points. A successful step costs one point. Turning and battery actions are free. A blocked step or a step with no energy leaves the hamster in place. Taking batteries fills storage up to 100 units. Depositing transfers all carried batteries to the room. Using batteries consumes as many as needed to reach 100 energy, restoring five points per battery and capping the result at 100. These choices can be adjusted as the model evolves.

The lab has one shared session and is intended for local use with trusted learner programs. Programs execute with the permissions of the local application. The separate process enables stopping loops and reporting failures.

The level viewer displays `Console.Write`, `Console.WriteLine`, and standard error output in its **Console output** panel while a program runs. Output remains visible after the program stops or finishes. Starting another run or resetting the level clears it. The panel retains the most recent 32,768 characters.

## XML levels

Place XML files in `src/Hamster.Web/Levels`. Each file appears in the level selector when the application starts. The filename without its extension is the level ID.

```xml
<level>
  <header name="Two rooms" size="2" startRoom="1" startDirection="East">
    <description>A small example.</description>
  </header>
  <rooms>
    <room id="1" name="Entrance" x="0" y="0" batteries="6" color="#BFE3B4">
      <door direction="East" to="2" />
    </room>
    <room id="2" name="East Hall" x="1" y="0" batteries="0" exit="true" color="#D5D5F4">
      <door direction="West" to="1" />
    </room>
  </rooms>
</level>
```

Room IDs and coordinates must be unique. Coordinates increase eastward and southward. Each room has one to four doors, with directions `North`, `East`, `South`, or `West`. Doors must point to an adjacent room with a reciprocal door. The header's size must match the room count. Batteries default to zero when omitted.

The optional room attribute `exit="true"` marks an exit. Rooms without the attribute are not exits. The viewer's learner API can check the current room with `IsRoomExit()`.

The optional room `name` attribute supplies the value returned by `GetRoomName()`. Missing or blank names default to `Room <id>`.

The optional `color` attribute accepts a hexadecimal `#RRGGBB` value and defaults to `#B8D5EA`. It is stored with the room but currently ignored by the viewer. Resetting or loading a level clears the visit history.

The included `courtyard.xml` has 16 rooms in a 4 × 4 grid, with doors between every pair of orthogonal neighbors.

The `maze-6x6.xml` test level has 36 rooms, two dead ends at the entrance and exit, and alternate routes through the maze.

The `stress-128.xml` level contains 16,384 rooms in a fully connected 128 × 128 grid. Regenerate it with `node tools/generate-stress-level.mjs`.

## Project layout

- `src/Hamster.Core` contains the learner interface, XML loader, and simulation.
- `src/Hamster.Web` hosts the HTTP API, program runner, levels, and browser assets.
- `tests/Hamster.Tests` runs dependency-free checks of the core model.
