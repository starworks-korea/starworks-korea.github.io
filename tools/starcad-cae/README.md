# Starworks CAE solver set for StarCAD on a PC

Program files only (no source). Installed by the StarCAD link program (`starcad-mcp` 0.3.3 or later) when the user agrees:
the AI calls `cae_solver install`, the user says yes, the file is downloaded, checked against `SHA256SUMS.txt` and unpacked to
`%LOCALAPPDATA%\StarCAD\cae` (Windows) or `~/.starcad/cae` (Linux).

| File | For |
|---|---|
| `starworks-cae-windows-x64.tar.gz` | Windows 10 or later, x64 |
| `starworks-cae-linux-x64.tar.gz` | Linux x64 |
| `SHA256SUMS.txt` | checksums of the two files |

macOS is not supported.

Inside: `bin/` (26 programs: heat and cure, composite failure, resin filling, blanking, PCM hemisphere draping `swdrape`, sheet-metal forming `swform` with the round-punch deck generator `rdcup`, STEP meshing, result pictures), `guides/` (how to use each), `examples/`, `materials/` (material cards), `TERMS.md`, `THIRD_PARTY_NOTICES.md`.

Results are calculated values that no person has checked. Free for your own use; redistribution and commercial services
need agreement with Starworks (see `TERMS.md`). Questions and verification requests: https://starworks-korea.github.io/ko/contact.html
