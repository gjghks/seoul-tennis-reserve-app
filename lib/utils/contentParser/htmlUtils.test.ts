import { expect, it } from 'vitest';
import { getSanitizedHtml } from './htmlUtils';

const render = (content: string) => {
  const root = document.createElement('div');
  root.innerHTML = getSanitizedHtml(content);
  return root;
};

it('style 안의 내용은 화면에 다시 넣지 않는다', () => {
  const inputs = [
    '<style>a {}</style <meta charset="x">><img src=x onerror=alert(1)><</style><p>안내</p>',
    '<style>a {}</sty<meta charset="utf-8">le><img src=x onerror=alert(1)></style><p>안내</p>',
    'style type="text/css" a {}</style ><img src=x onerror=alert(1)>/style<p>안내</p>',
    '<style>p { position: fixed }</style><p>안내</p>',
  ];
  for (const input of inputs) {
    expect(render(input).querySelector('style, [onerror]'), input).toBeNull();
  }
});

it('글과 표는 그대로 보여준다', () => {
  const root = render('<style>td { color: red }</style><h2>이용 안내</h2><table><tbody><tr><td style="color: blue">평일</td></tr></tbody></table>');
  expect(root.querySelector('.seoul-detail-content h2')?.textContent).toContain('이용 안내');
  expect(root.querySelector('td')?.getAttribute('style')).toBe('color: blue');
  expect(root.textContent).not.toContain('color: red');
});

it('온전한 닫는 태그 옆에 괄호를 남기지 않고, 꺾쇠가 빠진 태그는 되살린다', () => {
  expect(render('<h2>이용 안내</h2><p>월요일 휴장</p>').textContent).toBe('이용 안내월요일 휴장');
  expect(render('h2 class="t" 이용 안내/h2').querySelector('h2')?.textContent).toBe('이용 안내');
});
