using System;
using Hamster;

class Program
{
    static void Main()
    {
        IHamster hamster = HamsterWorld.Current;

        // Collect grains along the first row.
        for (int i = 0; i < 4; i++)
        {
            // Get the current room name for testing
            // Output not yet supported in the Hamster Simulator, but will be in the future.
            Console.WriteLine("Room" + hamster.GetRoomName());        

            if (!hamster.IsRoomEmpty())
                hamster.TakeGrains();

            if (!hamster.IsWall())
                hamster.StepForward();
        }
    }
}
