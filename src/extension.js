'use strict';

const vscode = require('vscode');
const {
  completionContext,
  directives,
  foreignTypes,
  opcodeByName,
  opcodes,
  parseDocument
} = require('./language');

const selector = { language: 'vigasm' };

function opcodeMarkdown(opcode) {
  const markdown = new vscode.MarkdownString();
  const syntax = opcode.operand ? `${opcode.mnemonic} ${opcode.operand}` : opcode.mnemonic;
  markdown.appendCodeblock(syntax, 'vigasm');
  markdown.appendMarkdown(`${opcode.summary}\n\n`);
  markdown.appendMarkdown(`**Opcode byte:** \`${opcode.byte}\``);
  if (opcode.stack) markdown.appendMarkdown(`  \n**Stack:** \`${opcode.stack}\``);
  return markdown;
}

function directiveMarkdown(name, directive) {
  const markdown = new vscode.MarkdownString();
  markdown.appendCodeblock(directive.syntax, 'vigasm');
  markdown.appendMarkdown(directive.summary);
  return markdown;
}

function opcodeCompletion(opcode) {
  const item = new vscode.CompletionItem(opcode.mnemonic, vscode.CompletionItemKind.Keyword);
  item.detail = opcode.operand ? `${opcode.mnemonic} ${opcode.operand}` : opcode.mnemonic;
  item.documentation = opcodeMarkdown(opcode);
  item.sortText = `0-${String(opcode.byte).padStart(2, '0')}`;
  if (opcode.operand) {
    item.insertText = new vscode.SnippetString(`${opcode.mnemonic} \${1:${opcode.operand}}`);
    item.command = { command: 'editor.action.triggerSuggest', title: 'Suggest operands' };
  }
  return item;
}

function directiveCompletion(name, directive) {
  const item = new vscode.CompletionItem(name, vscode.CompletionItemKind.Keyword);
  item.detail = directive.syntax;
  item.documentation = directiveMarkdown(name, directive);
  item.sortText = `1-${name}`;
  if (name === 'extern') item.insertText = new vscode.SnippetString('extern ${1:local_name} ${2:dll_name} ${3:symbol_name} ${4:argument_types}');
  if (name === 'asciiz') item.insertText = new vscode.SnippetString('asciiz "${1:text}"');
  if (name === 'entry') item.insertText = new vscode.SnippetString('entry ${1:label}');
  return item;
}

function activate(context) {
  const completionProvider = vscode.languages.registerCompletionItemProvider(selector, {
    provideCompletionItems(document, position) {
      const prefix = document.lineAt(position.line).text.slice(0, position.character);
      const completion = completionContext(prefix);
      const symbols = parseDocument(document.getText());

      if (completion.kind === 'statement') {
        return [
          ...opcodes.map(opcodeCompletion),
          ...[...directives].map(([name, directive]) => directiveCompletion(name, directive))
        ];
      }

      if (completion.kind === 'label') {
        return symbols.labels.map((label) => {
          const item = new vscode.CompletionItem(label.name, vscode.CompletionItemKind.Reference);
          item.detail = `Label (line ${label.line + 1})`;
          return item;
        });
      }

      if (completion.kind === 'import') {
        return symbols.imports.map((entry) => {
          const item = new vscode.CompletionItem(entry.name, vscode.CompletionItemKind.Function);
          item.detail = `${entry.library}!${entry.symbol}(${entry.args.join(', ')})`;
          return item;
        });
      }

      if (completion.kind === 'foreignType') {
        return [...foreignTypes].map(([name, documentation]) => {
          const item = new vscode.CompletionItem(name, vscode.CompletionItemKind.TypeParameter);
          item.documentation = documentation;
          return item;
        });
      }

      return undefined;
    }
  }, ' ', ',');

  const hoverProvider = vscode.languages.registerHoverProvider(selector, {
    provideHover(document, position) {
      const range = document.getWordRangeAtPosition(position, /[A-Za-z_.$][A-Za-z0-9_.$-]*/);
      if (!range) return undefined;
      const word = document.getText(range);

      const opcode = opcodeByName.get(word);
      if (opcode) return new vscode.Hover(opcodeMarkdown(opcode), range);

      const directive = directives.get(word);
      if (directive) return new vscode.Hover(directiveMarkdown(word, directive), range);

      const foreignType = foreignTypes.get(word);
      if (foreignType) return new vscode.Hover(foreignType, range);

      const symbols = parseDocument(document.getText());
      const label = symbols.labels.find((candidate) => candidate.name === word);
      if (label) return new vscode.Hover(`**Label** \`${word}\` — defined on line ${label.line + 1}.`, range);

      const entry = symbols.imports.find((candidate) => candidate.name === word);
      if (entry) {
        const signature = `${entry.name}(${entry.args.join(', ')})`;
        return new vscode.Hover([
          { language: 'vigasm', value: signature },
          `Foreign import of \`${entry.library}!${entry.symbol}\`, declared on line ${entry.line + 1}.`
        ], range);
      }

      return undefined;
    }
  });

  context.subscriptions.push(completionProvider, hoverProvider);
}

function deactivate() {}

module.exports = { activate, deactivate };
