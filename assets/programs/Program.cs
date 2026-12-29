using System;
using Hamster;

class Program
{
    static void Main()
    {
        IHamster hamster = HamsterWorld.Current;

        while(true)
        {
            // Get the current room name for testing
            Console.WriteLine("Room" + hamster.GetRoomName());

            if (hamster.IsRoomExit())
            {
                Console.WriteLine("Exit Found");      

                break;
            }

            while (hamster.IsWall())
            {
                hamster.TurnLeft();
            }

            hamster.StepForward();
        }
    }
}
