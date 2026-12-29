using System.Xml;
using System.Xml.Linq;

namespace Hamster;

public static class LevelLoader
{
    public static Level Load(string path)
    {
        using var reader = XmlReader.Create(path, new XmlReaderSettings { DtdProcessing = DtdProcessing.Prohibit, XmlResolver = null });
        var root = XDocument.Load(reader).Root ?? throw new FormatException("Missing level root.");
        if (root.Name != "level") throw new FormatException("Expected level root.");
        var header = root.Element("header") ?? throw new FormatException("Missing header.");
        string Required(XElement e, string key) => (string?)e.Attribute(key) ?? throw new FormatException($"Missing {key} on {e.Name}.");
        int Number(XElement e, string key) => int.Parse(Required(e, key), System.Globalization.CultureInfo.InvariantCulture);
        Direction Dir(string s) => Enum.TryParse<Direction>(s, true, out var d) && Enum.IsDefined(typeof(Direction), d)
            ? d : throw new FormatException($"Invalid direction {s}.");
        string Color(XElement e)
        {
            string color = (string?)e.Attribute("color") ?? "#B8D5EA";
            if (color.Length != 7 || color[0] != '#' || !color.Skip(1).All(Uri.IsHexDigit))
                throw new FormatException($"Invalid room color {color}. Use #RRGGBB.");
            return color.ToUpperInvariant();
        }
        Room ParseRoom(XElement e)
        {
            int id = Number(e, "id");
            string? name = (string?)e.Attribute("name");
            bool isExit = false;
            if (e.Attribute("exit") is { } exit)
            {
                try { isExit = XmlConvert.ToBoolean(exit.Value); }
                catch (FormatException) { throw new FormatException($"Invalid exit flag for room {id}. Use true or false."); }
            }
            return new Room(id, Number(e, "x"), Number(e, "y"),
                e.Attribute("batteries") is null ? 0 : Number(e, "batteries"),
                e.Elements("door").ToDictionary(d => Dir(Required(d, "direction")), d => Number(d, "to")), Color(e))
            {
                Name = string.IsNullOrWhiteSpace(name) ? $"Room {id}" : name.Trim(),
                IsExit = isExit
            };
        }
        var rooms = (root.Element("rooms") ?? throw new FormatException("Missing rooms."))
            .Elements("room").Select(ParseRoom).ToList();
        if (rooms.Count != Number(header, "size") || rooms.Count == 0) throw new FormatException("Header size must match the room count.");
        var byId = rooms.ToDictionary(r => r.Id);
        if (rooms.Select(r => (r.X, r.Y)).Distinct().Count() != rooms.Count) throw new FormatException("Room coordinates must be unique.");
        foreach (var room in rooms)
        {
            if (room.Batteries < 0 || room.Doors.Count is < 1 or > 4) throw new FormatException($"Invalid room {room.Id}.");
            foreach (var (direction, targetId) in room.Doors)
            {
                if (!byId.TryGetValue(targetId, out var target)) throw new FormatException($"Unknown room {targetId}.");
                var (dx, dy) = direction switch { Direction.North => (0, -1), Direction.East => (1, 0), Direction.South => (0, 1), _ => (-1, 0) };
                var reverse = (Direction)(((int)direction + 2) % 4);
                if ((long)room.X + dx != target.X || (long)room.Y + dy != target.Y ||
                    !target.Doors.TryGetValue(reverse, out var back) || back != room.Id)
                    throw new FormatException($"Door from {room.Id} to {targetId} must be adjacent and reciprocal.");
            }
        }
        int start = Number(header, "startRoom");
        if (!byId.ContainsKey(start)) throw new FormatException("Unknown start room.");
        return new Level(Required(header, "name"), (string?)header.Element("description") ?? "", start,
            Dir(Required(header, "startDirection")), rooms);
    }
}
