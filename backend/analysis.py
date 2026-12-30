"""Hält den Dateinamen in den rekordbox-Analysedateien aktuell.

pyrekordbox kennt nicht alle Abschnitte dieser Dateien und könnte beim Neuschreiben welche verlieren.
Deshalb wird hier nur der Pfad-Abschnitt ersetzt, alle übrigen Bytes bleiben unverändert.
"""
from __future__ import annotations

import struct
from pathlib import Path

FILE_MAGIC = b"PMAI"
PATH_TAG = b"PPTH"

#: Kennung, Länge des Kopfes und Gesamtlänge, sowohl für die Datei als auch für jeden Abschnitt
HEADER = struct.Struct(">4sII")

#: Kopf des Pfad-Abschnitts: allgemeiner Kopf und die Länge des Pfads
PATH_HEADER = struct.Struct(">4sIII")


def replace_file_name(data: bytes, file_name: str) -> bytes:
    """Ersetzt den Dateinamen im Pfad-Abschnitt. Dateien ohne diesen Abschnitt bleiben gleich."""
    # Dateien mit der Endung .3EX haben ein eigenes Format und enthalten keinen Dateinamen.
    if not data.startswith(FILE_MAGIC):
        return data
    magic, position, file_length = HEADER.unpack_from(data)
    if file_length != len(data):
        raise ValueError("Beschädigte Analysedatei")

    while position < len(data):
        tag, _, tag_length = HEADER.unpack_from(data, position)
        if tag_length < HEADER.size:
            raise ValueError("Beschädigte Analysedatei")
        if tag == PATH_TAG:
            section = _rename(data[position:position + tag_length], file_name)
            result = bytearray(data[:position] + section + data[position + tag_length:])
            HEADER.pack_into(result, 0, magic, HEADER.unpack_from(data)[1], len(result))
            return bytes(result)
        position += tag_length
    return data


def _rename(section: bytes, file_name: str) -> bytes:
    _, header_length, _, path_length = PATH_HEADER.unpack_from(section)
    path = section[header_length:header_length + path_length].decode("utf-16-be").rstrip("\0")
    folder, separator, _ = path.rpartition("/")
    encoded = f"{folder}{separator}{file_name}\0".encode("utf-16-be")
    header = PATH_HEADER.pack(PATH_TAG, header_length, header_length + len(encoded), len(encoded))
    return header + section[PATH_HEADER.size:header_length] + encoded


class AnalysisFiles:
    """Analysedateien eines Tracks. Merkt sich den alten Stand, um ihn bei Fehlern wiederherzustellen."""

    def __init__(self, directory: Path | None) -> None:
        paths = sorted(directory.glob("ANLZ*.*")) if directory and directory.is_dir() else []
        self._originals = {path: path.read_bytes() for path in paths}

    def rename(self, file_name: str) -> None:
        renamed = {path: replace_file_name(data, file_name) for path, data in self._originals.items()}
        for path, data in renamed.items():
            if data != self._originals[path]:
                path.write_bytes(data)

    def restore(self) -> None:
        for path, data in self._originals.items():
            path.write_bytes(data)
