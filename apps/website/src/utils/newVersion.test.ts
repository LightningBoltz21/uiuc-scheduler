import { isOutdated } from './newVersion';

const makePage = (script: string): string =>
  `<html><script defer="defer" src="./static/js/${script}"></script></html>`;

const serve = (html: string): void => {
  window.fetch = jest
    .fn()
    .mockResolvedValue({ text: () => Promise.resolve(html) });
};

describe('isOutdated', () => {
  beforeEach(() => {
    // The page that is open
    document.documentElement.innerHTML = makePage('main.11111111.js');
  });

  it('notices a new version', async () => {
    serve(makePage('main.22222222.js'));
    expect(await isOutdated()).toBe(true);
  });

  it('is false for the same version', async () => {
    serve(makePage('main.11111111.js'));
    expect(await isOutdated()).toBe(false);
  });

  it('ignores pages that are not ours', async () => {
    serve('<html>Sign in to use this wifi</html>');
    expect(await isOutdated()).toBe(false);
  });

  it('is false without a connection', async () => {
    window.fetch = jest.fn().mockRejectedValue(new TypeError('Failed'));
    expect(await isOutdated()).toBe(false);
  });
});
