import path from 'path';
import { compile } from 'sass';

it("doesn't leave room for hours and days around previews on phones", () => {
  const { css } = compile(path.join(__dirname, 'stylesheet.scss'));
  document.head.innerHTML = `<style>${css}</style>`;
  document.body.innerHTML =
    '<div class="mobile"><div class="Calendar"></div><div class="Calendar preview"></div></div>';

  const [calendar, preview] = Array.from(
    document.querySelectorAll('.Calendar')
  ).map((element) => getComputedStyle(element));
  expect(calendar?.marginTop).toBe('40px');
  expect(calendar?.marginLeft).toBe('48px');
  expect(preview?.marginTop).toBe('0px');
  expect(preview?.marginLeft).toBe('0px');
});
