'use strict';

// Keep this table in opcode-byte order. It mirrors vig-bytecode/src/opcode.zig,
// which is the shared source behind vig-assembler/OPCODES.md.
const opcodes = [
  ['halt', 0, '', '', 'Stop execution.'],
  ['push', 1, 'value', '→ value', 'Push a signed 32-bit integer or label address.'],
  ['add', 2, '', 'a b → a + b', 'Add two values.'],
  ['sub', 3, '', 'a b → a - b', 'Subtract the top value from the next value.'],
  ['print', 4, '', 'a → a', 'Print the top value without removing it.'],
  ['dup', 5, '', 'a → a a', 'Duplicate the top value.'],
  ['pop', 6, '', 'a →', 'Discard the top value.'],
  ['swap', 7, '', 'a b → b a', 'Exchange the top two values.'],
  ['mul', 8, '', 'a b → a * b', 'Multiply two values.'],
  ['div', 9, '', 'a b → a / b', 'Signed integer division, truncated toward zero.'],
  ['mod', 10, '', 'a b → a % b', 'Signed remainder.'],
  ['eq', 11, '', 'a b → bool', 'Push 1 when a == b, otherwise 0.'],
  ['ne', 12, '', 'a b → bool', 'Push 1 when a != b, otherwise 0.'],
  ['lt', 13, '', 'a b → bool', 'Push 1 when a < b, otherwise 0.'],
  ['lte', 14, '', 'a b → bool', 'Push 1 when a <= b, otherwise 0.'],
  ['gt', 15, '', 'a b → bool', 'Push 1 when a > b, otherwise 0.'],
  ['gte', 16, '', 'a b → bool', 'Push 1 when a >= b, otherwise 0.'],
  ['jmp', 17, 'target', '', 'Jump unconditionally to an absolute code offset.'],
  ['jmp_zero', 18, 'target', 'condition →', 'Jump when condition is 0.'],
  ['jmp_not_zero', 19, 'target', 'condition →', 'Jump when condition is not 0.'],
  ['load', 20, 'address', '→ data[address]', 'Push a value from the data segment.'],
  ['store', 21, 'address', 'value →', 'Pop a value into the data segment.'],
  ['call', 22, 'target', '', 'Save the next instruction address and jump to target.'],
  ['ret', 23, '', '', 'Return to the address saved by call.'],
  ['foreign_call', 24, 'name', 'arg1 ... argN → result', 'Call a declared foreign function.'],
  ['print_string', 25, '', 'address → address', 'Print the NUL-terminated string at a program address.'],
  ['load_at', 26, '', 'address → data[address]', 'Push a data-segment value using an address from the stack.'],
  ['store_at', 27, '', 'value address →', 'Pop a value into the data segment using an address from the stack.'],
  ['and', 28, '', 'a b → a & b', 'Compute the bitwise AND of two values.'],
  ['or', 29, '', 'a b → a | b', 'Compute the bitwise OR of two values.'],
  ['xor', 30, '', 'a b → a ^ b', 'Compute the bitwise XOR of two values.'],
  ['not', 31, '', 'a → ~a', 'Invert every bit of a value.'],
  ['shl', 32, '', 'a b → a << (b mod 32)', 'Shift left by the low five bits of the shift count.'],
  ['shr_u', 33, '', 'a b → unsigned(a) >> (b mod 32)', 'Shift right logically by the low five bits of the shift count.'],
  ['rotl', 34, '', 'a b → rotate_left(a, b mod 32)', 'Rotate left by the low five bits of the rotation count.'],
  ['add_wrap', 35, '', 'a b → a +% b', 'Add two values and wrap modulo 2^32.'],
  ['read_i32', 36, '', '→ value', 'Read a signed decimal integer from the input stream.'],
  ['read_byte', 37, '', '→ byte', 'Read one input byte, or push -1 at end of input.'],
  ['print_hex', 38, '', 'a → a', 'Print the top value as eight lowercase hexadecimal digits without removing it.'],
  ['write_byte', 39, '', 'byte →', 'Pop one value and write its low byte to the output stream.']
].map(([mnemonic, byte, operand, stack, summary]) => ({ mnemonic, byte, operand, stack, summary }));

const opcodeByName = new Map(opcodes.map((opcode) => [opcode.mnemonic, opcode]));

const directives = new Map([
  ['extern', {
    syntax: 'extern local_name dll_name symbol_name [argument_type ...]',
    summary: 'Declare a Windows x64 DLL import. Supports zero to four arguments.'
  }],
  ['asciiz', {
    syntax: 'asciiz "text"',
    summary: 'Place a NUL-terminated string in the static-data region.'
  }],
  ['entry', {
    syntax: 'entry label',
    summary: 'Set the code label where execution starts. Without it, execution starts at offset 0.'
  }]
]);

const foreignTypes = new Map([
  ['i32', 'Signed 32-bit integer foreign-function argument.'],
  ['u32', 'Unsigned 32-bit integer foreign-function argument.'],
  ['ptr', 'Program offset passed as a pointer; 0 becomes NULL.'],
  ['cstr', 'Program offset to a NUL-terminated string; 0 becomes NULL.']
]);

function stripComment(line) {
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    if (line[index] === '"') quoted = !quoted;
    if (!quoted && (line[index] === '#' || line[index] === ';')) return line.slice(0, index);
  }
  return line;
}

function parseDocument(text) {
  const labels = [];
  const imports = [];

  text.split(/\r?\n/).forEach((rawLine, line) => {
    const source = stripComment(rawLine).trim();
    const label = source.match(/^([^\s,:]+)\s*:\s*$/);
    if (label) labels.push({ name: label[1], line });

    const declaration = source.match(/^extern(?:\s+|,)([^\s,]+)(?:\s+|,)([^\s,]+)(?:\s+|,)([^\s,]+)((?:\s+|,).*)?$/);
    if (declaration) {
      const args = (declaration[4] || '').split(/[\s,]+/).filter(Boolean);
      imports.push({
        name: declaration[1],
        library: declaration[2],
        symbol: declaration[3],
        args,
        line
      });
    }
  });

  return { labels, imports };
}

function completionContext(linePrefix) {
  const source = stripComment(linePrefix);
  const tokens = source.trim().split(/[\s,]+/).filter(Boolean);
  const endsWithSeparator = /[\s,]$/.test(source);

  if (tokens.length === 0 || (tokens.length === 1 && !endsWithSeparator)) return { kind: 'statement' };

  const head = tokens[0];
  const isEditingFirstOperand = (tokens.length === 1 && endsWithSeparator) ||
    (tokens.length === 2 && !endsWithSeparator);
  if (['jmp', 'jmp_zero', 'jmp_not_zero', 'call', 'push', 'entry'].includes(head)) {
    return { kind: isEditingFirstOperand ? 'label' : 'none' };
  }
  if (head === 'foreign_call') return { kind: isEditingFirstOperand ? 'import' : 'none' };
  if (head === 'extern' && (tokens.length >= 4 || (tokens.length === 3 && endsWithSeparator))) return { kind: 'foreignType' };
  return { kind: 'none' };
}

module.exports = {
  completionContext,
  directives,
  foreignTypes,
  opcodeByName,
  opcodes,
  parseDocument,
  stripComment
};
