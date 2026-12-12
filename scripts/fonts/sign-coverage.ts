import ts from 'typescript'
import { SIGN_GLYPHS } from '../../src/game/glyphs'

const signCharacters = new Set(Object.values(SIGN_GLYPHS).join(''))
const scriptCharacter = /[\p{Script=Han}\p{Script=Hangul}\p{Script=Tamil}←→↓]/u
const latinText = /^[\u0000-\u00ff\u2000-\u206f]$/u
const ascii = /^[\u0020-\u007e]$/

/** Script lines use the SC face for Latin punctuation too. Other lines start with Barlow. */
export function missingSignCharacters(text: string, scriptLine: boolean) {
  return [...text].filter(ch => !signCharacters.has(ch) && !(scriptLine ? ascii : latinText).test(ch))
}

function isScriptProperty(node: ts.Node) {
  for (let parent = node.parent; parent && !ts.isStatement(parent); parent = parent.parent) {
    if (ts.isPropertyAssignment(parent) || ts.isJsxAttribute(parent)) {
      return ['zh', 'native'].includes(parent.name.getText())
    }
  }
  return false
}

/** TypeScript supplies the decoded value of string literals and template segments. */
export function missingSourceCharacters(file: string, source: string) {
  const missing = new Set<string>()
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true)
  function visit(node: ts.Node) {
    if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
      const scriptLine = scriptCharacter.test(node.text) || isScriptProperty(node)
      for (const ch of missingSignCharacters(node.text, scriptLine)) missing.add(ch)
    }
    ts.forEachChild(node, visit)
  }
  visit(tree)
  return [...missing]
}

/** Sign faces advertise explicit Unicode code points or inclusive intervals. */
export function* cssCodePoints(descriptor: string) {
  for (const token of descriptor.split(',')) {
    const match = /^U\+([0-9a-f]{1,6})(?:-([0-9a-f]{1,6}))?$/i.exec(token.trim())
    if (!match) throw new Error('Invalid sign unicode-range: ' + token)
    const first = parseInt(match[1], 16)
    const last = parseInt(match[2] ?? match[1], 16)
    if (last < first || last > 0x10ffff) throw new Error('Invalid sign unicode-range: ' + token)
    for (let cp = first; cp <= last; cp++) yield cp
  }
}
