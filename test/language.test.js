'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  completionContext,
  opcodeByName,
  opcodes,
  parseDocument,
  stripComment
} = require('../src/language');
const grammar = require('../syntaxes/vigasm.tmLanguage.json');

test('opcode metadata is complete, ordered, and unique', () => {
  assert.equal(opcodes.length, 40);
  assert.deepEqual(opcodes.map((opcode) => opcode.byte), [...Array(40).keys()]);
  assert.equal(opcodeByName.size, opcodes.length);
  assert.equal(opcodeByName.get('jmp_not_zero').operand, 'target');
  assert.equal(opcodeByName.get('print_hex').stack, 'a → a');
});

test('document symbols include labels and foreign imports', () => {
  const result = parseDocument(`
extern MessageBoxA user32.dll MessageBoxA ptr cstr cstr u32
start: # code label
  push message
message:
  asciiz "Hello # not a comment"
`);

  assert.deepEqual(result.labels.map((label) => label.name), ['start', 'message']);
  assert.deepEqual(result.imports[0], {
    name: 'MessageBoxA',
    library: 'user32.dll',
    symbol: 'MessageBoxA',
    args: ['ptr', 'cstr', 'cstr', 'u32'],
    line: 1
  });
});

test('comments inside strings are preserved', () => {
  assert.equal(stripComment('asciiz "#;" # comment'), 'asciiz "#;" ');
  assert.equal(stripComment('push 1 ; comment'), 'push 1 ');
});

test('completion context follows operand type', () => {
  assert.equal(completionContext('  jm').kind, 'statement');
  assert.equal(completionContext('  jmp ').kind, 'label');
  assert.equal(completionContext('foreign_call ').kind, 'import');
  assert.equal(completionContext('extern Foo foo.dll Foo ').kind, 'foreignType');
  assert.equal(completionContext('push label').kind, 'label');
  assert.equal(completionContext('push 1 ').kind, 'none');
  assert.equal(completionContext('load ').kind, 'none');
});

test('opcode grammar uses a visible keyword scope, including operand rules', () => {
  const instruction = grammar.repository.instructions.patterns[0];
  const [labelReference, foreignCall] = grammar.repository.labels.patterns.slice(1);

  assert.equal(instruction.name, 'keyword.control.instruction.vigasm');
  assert.equal(labelReference.captures['1'].name, 'keyword.control.instruction.vigasm');
  assert.equal(foreignCall.captures['1'].name, 'keyword.control.instruction.vigasm');
});
