import { rewriteMediaUrls } from './media-url.interceptor';

describe('rewriteMediaUrls', () => {
  const rewrite = { from: 'https://api.freightmove.au/storage/', to: '/media.php?p=' };

  it('rewrites photo URLs wherever they sit in a response', () => {
    const body = {
      success: true,
      data: {
        id: 212,
        first_image_url: 'https://api.freightmove.au/storage/loads/212/abc.jpg',
        images: [
          { path: 'loads/212/abc.jpg', url: 'https://api.freightmove.au/storage/loads/212/abc.jpg' },
          { path: 'legacy.jpg', url: null },
        ],
      },
    };

    const out = rewriteMediaUrls(body, rewrite);

    expect(out.data.first_image_url).toBe('/media.php?p=loads/212/abc.jpg');
    expect(out.data.images[0].url).toBe('/media.php?p=loads/212/abc.jpg');
    expect(out.data.images[0].path).toBe('loads/212/abc.jpg');
    expect(out.data.images[1].url).toBeNull();
    expect(out.data.id).toBe(212);
  });

  it('leaves other URLs, including other paths on the API host, alone', () => {
    const body = {
      link: 'https://www.freightmove.au/load-board/FM-000212',
      api: 'https://api.freightmove.au/api/v1/public/loads',
      text: 'see https://api.freightmove.au/storage/loads/1/a.jpg',
    };

    expect(rewriteMediaUrls(body, rewrite)).toEqual(body);
  });

  it('does not modify the original response object', () => {
    const body = { url: 'https://api.freightmove.au/storage/loads/1/a.png' };

    rewriteMediaUrls(body, rewrite);

    expect(body.url).toBe('https://api.freightmove.au/storage/loads/1/a.png');
  });
});
