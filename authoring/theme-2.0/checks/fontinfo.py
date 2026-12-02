"""Reads the PostScript name, family name and variation axes of TrueType files (name and fvar tables)."""
import json
import struct
import sys


def tables(data):
    count = struct.unpack(">H", data[4:6])[0]
    out = {}
    for i in range(count):
        tag, _, offset, length = struct.unpack(">4sIII", data[12 + 16 * i: 28 + 16 * i])
        out[tag.decode("latin-1")] = (offset, length)
    return out


def names(data, table):
    offset, _ = table
    _, count, strings = struct.unpack(">HHH", data[offset: offset + 6])
    found = {}
    for i in range(count):
        platform, encoding, language, name_id, length, start = struct.unpack(">HHHHHH", data[offset + 6 + 12 * i: offset + 18 + 12 * i])
        raw = data[offset + strings + start: offset + strings + start + length]
        if platform == 3 and encoding in (1, 10) and language == 0x409:
            found.setdefault(name_id, raw.decode("utf-16-be"))
        elif platform == 1 and encoding == 0 and language == 0:
            found.setdefault(name_id, raw.decode("mac-roman"))
    return found


def axes(data, table, name_table):
    offset, _ = table
    _, _, axes_offset, _, axis_count, axis_size, instance_count, instance_size = struct.unpack(">HHHHHHHH", data[offset: offset + 16])
    out = []
    for i in range(axis_count):
        start = offset + axes_offset + i * axis_size
        tag, low, default, high, _, _ = struct.unpack(">4siiiHH", data[start: start + 20])
        out.append({"tag": tag.decode("latin-1"), "min": low / 65536, "default": default / 65536, "max": high / 65536})
    return out


def info(path):
    data = open(path, "rb").read()
    found = tables(data)
    n = names(data, found["name"])
    result = {"file": path, "family": n.get(16) or n.get(1), "subfamily": n.get(17) or n.get(2), "postScriptName": n.get(6),
              "version": n.get(5), "copyright": n.get(0)}
    if "fvar" in found:
        result["axes"] = axes(data, found["fvar"], found["name"])
    if "OS/2" in found:
        offset, _ = found["OS/2"]
        result["usWeightClass"] = struct.unpack(">H", data[offset + 4: offset + 6])[0]
    return result


if __name__ == "__main__":
    print(json.dumps([info(path) for path in sys.argv[1:]], indent=1, ensure_ascii=False))
