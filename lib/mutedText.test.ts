import { readdirSync, readFileSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/**
 * 미니멀 테마에서 너무 흐린 안내 글자를 막는다.
 * 흰 바탕의 gray-300·gray-400(1.5:1, 2.5:1)과 어두운 바탕의 slate-500·slate-600은 기준(4.5:1)에 못 미친다.
 * 흰색·gray-50 위에는 gray-500, gray-100 이상이나 색이 있는 바탕에는 gray-600, 다크 모드에는 slate-400을 쓴다.
 *
 * 글자가 아닌 것은 스스로 걸러진다: svg와 aria-hidden, 글자·숫자가 없는 기호(· | ★)나 아이콘만 든 요소,
 * 누를 수 없는 버튼(cursor-not-allowed), placeholder:·hover: 색, themeClass의 첫 번째 값(네오 테마).
 */
const FAINT_TEXT = /(?<![\w:-])(?:text-gray-[34]00|dark:text-slate-[56]00)(?![\w/])/;

// 파일별 개수. 늘리기 전에: 정말 읽을 필요가 없는 글자인지 확인하고 이유를 적는다.
const ALLOWED: Record<string, number> = {};

function parse(name: string, code: string) {
  return ts.createSourceFile(name, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
}

function isDecorative(tag: ts.JsxOpeningLikeElement): boolean {
  return tag.tagName.getText() === 'svg' || tag.attributes.properties.some((attribute) =>
    ts.isJsxAttribute(attribute) && attribute.name.getText() === 'aria-hidden' && !attribute.initializer?.getText().includes('false'));
}

/** 읽을 내용이 있는가. {값}은 글자로 본다. */
function hasWords(node: ts.JsxChild): boolean {
  if (ts.isJsxText(node)) return /[\p{L}\p{N}]/u.test(node.text);
  if (ts.isJsxExpression(node)) return node.expression !== undefined;
  if (ts.isJsxSelfClosingElement(node)) return !isDecorative(node);
  if (ts.isJsxElement(node) && isDecorative(node.openingElement)) return false;
  return node.children.some(hasWords);
}

function faintText(name: string, code: string): string[] {
  const source = parse(name, code);
  const found: string[] = [];
  const visit = (node: ts.Node, tag?: ts.JsxOpeningLikeElement) => {
    if (ts.isCallExpression(node) && node.expression.getText() === 'themeClass' && node.arguments.length === 2) {
      visit(node.arguments[1], tag);
      return;
    }
    const current = ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node) ? node : tag;
    if (
      (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node)) &&
      FAINT_TEXT.test(node.text) && !node.text.includes('cursor-not-allowed') &&
      !(current && (isDecorative(current) || (ts.isJsxOpeningElement(current) && !current.parent.children.some(hasWords))))
    ) {
      found.push(`${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}행 "${node.text.trim().slice(0, 60)}"`);
    }
    ts.forEachChild(node, (child) => visit(child, current));
  };
  visit(source);
  return found;
}

const files = ['app', 'components']
  .flatMap((dir) => readdirSync(dir, { recursive: true, encoding: 'utf8' }).map((name) => `${dir}/${name}`))
  .filter((file) => /\.tsx?$/.test(file) && !/\.test\.|app\/privacy\/\d/.test(file))
  .sort();

describe('미니멀 테마의 안내 글자', () => {
  it('흐린 회색을 쓰지 않는다', () => {
    const wrong = files.flatMap((file) => {
      const found = faintText(file, readFileSync(file, 'utf8'));
      return found.length === (ALLOWED[file] ?? 0) ? [] : [`${file}: ${found.length}곳 (허용 ${ALLOWED[file] ?? 0}) ${found.join(', ')}`];
    });
    expect(wrong).toEqual([]);
  });

  it.each([
    ['안내 글자', `<p className="text-gray-400">안내</p>`, 1],
    ['값', `<p className={themeClass('text-black', 'text-gray-300')}>{count}</p>`, 1],
    ['다크 모드', `<p className="text-gray-500 dark:text-slate-500">안내</p>`, 1],
    ['아이콘 옆 글자', `<p className="text-gray-400"><svg /><span>3장</span></p>`, 1],
    ['네오 테마 값', `<p className={themeClass('text-gray-400', 'text-gray-500')}>안내</p>`, 0],
    ['구분 기호', `<span className="text-gray-300">·</span>`, 0],
    ['aria-hidden', `<span className="text-gray-300" aria-hidden="true">vs</span>`, 0],
    ['아이콘만 든 버튼', `<button className="text-gray-400"><svg><title>삭제</title></svg></button>`, 0],
    ['누를 수 없는 버튼', `<button className="text-gray-400 cursor-not-allowed">등록</button>`, 0],
    ['placeholder', `<input className="placeholder:text-gray-400" />`, 0],
  ])('%s을(를) 구분한다', (_, code, count) => {
    expect(faintText('sample.tsx', `const sample = ${code};`)).toHaveLength(count);
  });
});
