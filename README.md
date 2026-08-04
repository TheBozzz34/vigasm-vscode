# VIGasm Language Support

VS Code language support for the VIG assembler source format.

## Features

- Syntax highlighting for all VIG instructions, directives, labels, operands,
  strings, numbers, foreign argument types, and both `#` and `;` comments.
- Opcode and directive completions at the beginning of a statement.
- Context-aware label, foreign import, and foreign argument-type completions.
- Hover documentation with syntax, opcode byte, stack effect, and description.
- Hover information for labels and locally declared foreign imports.

The extension recognizes `.vigas` and `.vigasm` files. Its instruction metadata
tracks `../vig-bytecode/src/opcode.zig`, the shared opcode definition referenced
by `../vig-assembler/OPCODES.md`.

## Run locally

1. Open this directory in VS Code.
2. Press `F5` and choose **Run Extension** if VS Code asks for a debug target.
3. In the Extension Development Host, open a `.vigas` file from
   `../vig-assembler/examples`.

To verify the language metadata and source parser:

```powershell
npm test
```

No install step or runtime package dependency is required.
